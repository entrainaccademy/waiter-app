import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useData } from '../context/DataContext.js';
import { useCart } from '../context/CartContext.js';
import ConnectionBanner from '../components/ConnectionBanner.js';
import { EmptyState, ErrorState, Skeleton } from '../components/ui.js';
import { getTableView, resolveTable } from '../domain/tableStatus.js';
import { totalQuantity } from '../domain/cart.js';
import { TableIcon } from '../components/Brand.js';
import { colors, radius, space } from '../theme/index.js';

const FILTERS = [
  ['all', 'All'],
  ['available', 'Available'],
  ['occupied', 'Occupied'],
  ['billed', 'Billed'],
];

// Web portal display groups: Billed | Occupied (any live order) | Available. Reserved shows muted.
const groupOf = (v) => (v.key === 'available' ? 'available' : v.key === 'billed' ? 'billed' : v.key === 'reserved' ? 'reserved' : 'occupied');
const KITCHEN = {
  pending: { label: 'Order Pending', color: colors.info },
  preparing: { label: 'Preparing', color: colors.primaryDark },
  ready: { label: 'Ready to Serve', color: colors.success },
};
export default function TablesScreen({ navigation }) {
  const { tables, loading, error, refreshAll, lastSync } = useData();
  const { getDraft } = useCart();
  const [filter, setFilter] = useState('all');

  const primaries = useMemo(() => tables.filter((t) => !(t.mergedWithTableId && !t.isMergedPrimary)), [tables]); // secondaries show through their primary
  const counts = useMemo(() => {
    const c = { all: primaries.length, available: 0, occupied: 0, billed: 0 };
    for (const t of primaries) { const g = groupOf(getTableView(t)); if (c[g] != null) c[g] += 1; }
    return c;
  }, [primaries]);
  const visible = useMemo(() => (filter === 'all' ? primaries : primaries.filter((t) => groupOf(getTableView(t)) === filter)), [primaries, filter]);

  const open = useCallback(
    (t) => {
      const target = resolveTable(tables, t);
      const v = getTableView(target);
      if (v.key === 'reserved') return; // reserved by management, no order possible
      if (v.key === 'billed' || (v.canView && !v.canOrder)) return navigation.navigate('OrderDetail', { tableId: target._id });
      if (v.unknownOrder) return; // occupied but order not loaded yet - refresh will resolve
      navigation.navigate('Menu', { tableId: target._id });
    },
    [tables, navigation]
  );

  const renderItem = useCallback(
    ({ item }) => {
      const v = getTableView(item);
      const draft = getDraft(item._id);
      const draftQty = draft ? totalQuantity(draft.lines) : 0;
      return <TableCard table={item} view={v} draftQty={draftQty} onPress={() => open(item)} />;
    },
    [getDraft, open]
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ConnectionBanner />
      <View style={styles.panel}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 4, alignItems: 'center' }}>
          {FILTERS.map(([key, label]) => (
            <Pressable key={key} onPress={() => setFilter(key)} accessibilityRole="button" accessibilityState={{ selected: filter === key }} style={[styles.chip, filter === key && styles.chipOn]}>
              <Text style={[styles.chipText, filter === key && { color: '#fff' }]}>{label} ({counts[key]})</Text>
            </Pressable>
          ))}
        </ScrollView>
        <Text style={styles.hint}>Select a table</Text>
      </View>
      {loading && !lastSync ? (
        <View style={{ padding: space.lg, gap: space.md }}>
          <Skeleton />
          <Skeleton />
          <Skeleton />
        </View>
      ) : error && !lastSync ? (
        <ErrorState message={error} onRetry={refreshAll} />
      ) : (
        <FlatList
          data={visible}
          keyExtractor={(t) => t._id}
          numColumns={3}
          renderItem={renderItem}
          contentContainerStyle={{ padding: space.sm, flexGrow: 1 }}
          columnWrapperStyle={{ gap: space.sm }}
          ItemSeparatorComponent={() => <View style={{ height: space.sm }} />}
          refreshControl={<RefreshControl refreshing={loading && !!lastSync} onRefresh={refreshAll} colors={[colors.primary]} />}
          ListEmptyComponent={<EmptyState title="No tables" message={filter === 'all' ? 'Ask your manager to add tables in NexPOS.' : 'No tables match this filter.'} />}
        />
      )}
    </View>
  );
}

const TableCard = React.memo(function TableCard({ table, view, draftQty, onPress }) {
  const order = table.activeOrder;
  const seats = Number(table.combinedCapacity || table.capacity || 0);
  const names = table.mergedTableNames?.length ? table.mergedTableNames.join(' + ') : table.name;
  const group = groupOf(view);
  const kitchen = group === 'occupied' ? KITCHEN[view.key] : null;
  const dot = group === 'occupied' ? colors.primary : group === 'billed' ? colors.blue : colors.emerald;
  const tone = group === 'occupied' ? styles.cardOccupied : group === 'billed' ? styles.cardBilled : styles.cardAvailable;
  const seatLabel = seats > 0 ? `${seats} ${seats === 1 ? 'seat' : 'seats'}` : '';
  const sub = kitchen ? kitchen.label : seatLabel || view.label;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Table ${names}, ${view.label}`}
      style={({ pressed }) => [styles.card, tone, pressed && { opacity: 0.85 }, group === 'reserved' && { opacity: 0.55 }]}
    >
      <View style={[styles.dot, { backgroundColor: dot }]} />
      {draftQty > 0 ? (
        <View style={styles.draftBadge}><Text style={styles.draftText}>{draftQty}</Text></View>
      ) : null}
      <TableIcon status={group} width={44} height={28} />
      <Text style={styles.tableName} numberOfLines={1}>{names}</Text>
      <Text style={[styles.sub, kitchen && { color: kitchen.color, fontWeight: '600' }]} numberOfLines={1}>{sub}</Text>
      {order?.orderNumber && group === 'occupied' ? <Text style={styles.orderNo} numberOfLines={1}>{order.orderNumber}</Text> : null}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  panel: { margin: space.sm, marginBottom: 0, padding: space.sm, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  chip: { minHeight: 36, paddingHorizontal: 10, borderRadius: radius.sm, backgroundColor: colors.slate100, justifyContent: 'center' },
  chipOn: { backgroundColor: colors.text },
  chipText: { fontSize: 12, fontWeight: '700', color: colors.slate700 },
  hint: { fontSize: 11, color: colors.slate400 },
  card: { flex: 1, aspectRatio: 1, borderRadius: radius.md, borderWidth: 1, padding: 6, alignItems: 'center', justifyContent: 'center', gap: 2 },
  cardAvailable: { backgroundColor: colors.surface, borderColor: colors.border },
  cardOccupied: { backgroundColor: '#FFF7ED', borderColor: '#FDBA74' },
  cardBilled: { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' },
  dot: { position: 'absolute', top: 8, right: 8, width: 8, height: 8, borderRadius: 4 },
  draftBadge: { position: 'absolute', top: 6, left: 6, minWidth: 18, paddingHorizontal: 5, paddingVertical: 2, borderRadius: 9, backgroundColor: colors.primary, alignItems: 'center' },
  draftText: { fontSize: 10, fontWeight: '800', color: '#fff' },
  tableName: { fontSize: 14, fontWeight: '800', color: colors.text, width: '100%', textAlign: 'center' },
  sub: { fontSize: 11, fontWeight: '500', color: colors.textMuted, width: '100%', textAlign: 'center' },
  orderNo: { fontSize: 10, fontFamily: 'monospace', color: colors.primaryDark },
});
