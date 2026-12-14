import React, { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Svg, { Path, Circle } from 'react-native-svg';
import { useData } from '../context/DataContext.js';
import { useCart } from '../context/CartContext.js';
import ConnectionBanner from '../components/ConnectionBanner.js';
import { EmptyState, ErrorState, Skeleton } from '../components/ui.js';
import { getTableView, resolveTable } from '../domain/tableStatus.js';
import { totalQuantity } from '../domain/cart.js';
import { colors, radius, space } from '../theme/index.js';

const FILTERS = [
  ['all', 'All'],
  ['available', 'Free'],
  ['occupied', 'Occupied'],
  ['billed', 'Billed'],
];

// Web portal display groups: Billed | Occupied (any live order) | Available. Reserved shows muted.
const groupOf = (v) => (v.key === 'available' ? 'available' : v.key === 'billed' ? 'billed' : v.key === 'reserved' ? 'reserved' : 'occupied');
const KITCHEN = {
  pending: { label: 'Order Pending', color: '#B45309' },
  preparing: { label: 'Preparing', color: '#C2410C' },
  ready: { label: 'Ready to Serve', color: '#15803D' },
};
const BROWN = '#3B1D10';
const Icon = ({ children }) => (
  <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">{children}</Svg>
);
export default function TablesScreen({ navigation }) {
  const { tables, loading, error, refreshAll, lastSync } = useData();
  const { getDraft } = useCart();
  const [filter, setFilter] = useState('all');
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');

  // Showcase 'Table Map' top bar: back arrow, centred title, search icon.
  useLayoutEffect(() => {
    navigation.setOptions({
      headerTitleAlign: 'center',
      headerTitle: () => <Text style={{ color: '#fff', fontSize: 18, fontWeight: '700' }}>Tables</Text>,
      headerLeft: () => (
        <Pressable onPress={() => navigation.navigate('Home')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back to home" style={{ marginLeft: 16 }}>
          <Icon><Path d="M19 12H5M12 19l-7-7 7-7" /></Icon>
        </Pressable>
      ),
      headerRight: () => (
        <Pressable onPress={() => { setSearching((v) => !v); setQuery(''); }} hitSlop={10} accessibilityRole="button" accessibilityLabel="Search tables" style={{ marginRight: 16 }}>
          <Icon><Circle cx="11" cy="11" r="7" /><Path d="M21 21l-4.3-4.3" /></Icon>
        </Pressable>
      ),
    });
  }, [navigation]);

  const primaries = useMemo(() => tables.filter((t) => !(t.mergedWithTableId && !t.isMergedPrimary)), [tables]); // secondaries show through their primary
  const counts = useMemo(() => {
    const c = { all: primaries.length, available: 0, occupied: 0, billed: 0 };
    for (const t of primaries) { const g = groupOf(getTableView(t)); if (c[g] != null) c[g] += 1; }
    return c;
  }, [primaries]);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return primaries
      .filter((t) => filter === 'all' || groupOf(getTableView(t)) === filter)
      .filter((t) => !q || String(t.mergedTableNames?.length ? t.mergedTableNames.join(' ') : t.name).toLowerCase().includes(q));
  }, [primaries, filter, query]);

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
    <View style={{ flex: 1, backgroundColor: BROWN }}>
      <View style={styles.sheet}>
      <ConnectionBanner />
      {searching ? (
        <TextInput autoFocus value={query} onChangeText={setQuery} placeholder="Search table…" placeholderTextColor="#94A3B8" style={styles.search} returnKeyType="search" />
      ) : null}
      <View style={styles.panel}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 4, alignItems: 'center' }}>
          {FILTERS.map(([key, label]) => (
            <Pressable key={key} onPress={() => setFilter(key)} accessibilityRole="button" accessibilityState={{ selected: filter === key }} style={[styles.chip, filter === key && styles.chipOn]}>
              <Text style={[styles.chipText, filter === key && { color: '#fff' }]}>{label} ({counts[key]})</Text>
            </Pressable>
          ))}
        </ScrollView>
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
          contentContainerStyle={{ padding: space.lg, paddingTop: space.md, flexGrow: 1 }}
          columnWrapperStyle={{ gap: space.md }}
          ItemSeparatorComponent={() => <View style={{ height: space.md }} />}
          refreshControl={<RefreshControl refreshing={loading && !!lastSync} onRefresh={refreshAll} colors={[colors.primary]} />}
          ListEmptyComponent={<EmptyState title="No tables" message={filter === 'all' ? 'Ask your manager to add tables in NexPOS.' : 'No tables match this filter.'} />}
        />
      )}
      </View>
    </View>
  );
}

const TableCard = React.memo(function TableCard({ table, view, draftQty, onPress }) {
  const seats = Number(table.combinedCapacity || table.capacity || 0);
  const names = table.mergedTableNames?.length ? table.mergedTableNames.join(' + ') : table.name;
  const group = groupOf(view);
  const kitchen = group === 'occupied' ? KITCHEN[view.key] : null;
  const tone = group === 'occupied' ? styles.cardOccupied : group === 'billed' || group === 'reserved' ? styles.cardBilled : styles.cardAvailable;
  const seatLabel = seats > 0 ? `${seats} ${seats === 1 ? 'Seat' : 'Seats'}` : '';
  const statusText = kitchen ? kitchen.label : group === 'occupied' ? 'Occupied' : group === 'available' ? 'Free' : group === 'billed' ? 'Billed' : 'Reserved';
  const statusColor = kitchen ? kitchen.color : group === 'occupied' ? '#B91C1C' : group === 'available' ? '#15803D' : '#1D4ED8';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Table ${names}, ${view.label}`}
      style={({ pressed }) => [styles.card, tone, pressed && { opacity: 0.85 }, group === 'reserved' && { opacity: 0.55 }]}
    >
      {draftQty > 0 ? (
        <View style={styles.draftBadge}><Text style={styles.draftText}>{draftQty}</Text></View>
      ) : null}
      <Text style={styles.tableName} numberOfLines={1}>{names}</Text>
      {seatLabel ? <Text style={styles.sub} numberOfLines={1}>{seatLabel}</Text> : null}
      <Text style={[styles.status, { color: statusColor }]} numberOfLines={1}>{statusText}</Text>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: '#FFFBF7', borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: 'hidden' },
  search: { marginHorizontal: space.lg, marginTop: space.md, height: 44, borderRadius: 22, backgroundColor: '#fff', borderWidth: 1, borderColor: '#E2E8F0', paddingHorizontal: 16, fontSize: 15, color: colors.text },
  panel: { marginHorizontal: space.lg, marginTop: space.lg },
  chip: { minHeight: 38, paddingHorizontal: 16, borderRadius: 19, backgroundColor: '#F1F5F9', justifyContent: 'center' },
  chipOn: { backgroundColor: '#D97706' },
  chipText: { fontSize: 13, fontWeight: '700', color: '#334155' },
  card: { flex: 1, aspectRatio: 1, borderRadius: 16, borderWidth: 1, padding: 6, alignItems: 'center', justifyContent: 'center', gap: 3 },
  cardAvailable: { backgroundColor: '#E3F6E1', borderColor: '#CBEBC7' },
  cardOccupied: { backgroundColor: '#FDE3E3', borderColor: '#F8CACA' },
  cardBilled: { backgroundColor: '#DDEBFF', borderColor: '#BFD8FB' },
  draftBadge: { position: 'absolute', top: 6, left: 6, minWidth: 18, paddingHorizontal: 5, paddingVertical: 2, borderRadius: 9, backgroundColor: colors.primary, alignItems: 'center' },
  draftText: { fontSize: 10, fontWeight: '800', color: '#fff' },
  tableName: { fontSize: 20, fontWeight: '800', color: '#0F172A', width: '100%', textAlign: 'center' },
  sub: { fontSize: 12, fontWeight: '500', color: '#475569', width: '100%', textAlign: 'center' },
  status: { fontSize: 13, fontWeight: '800', width: '100%', textAlign: 'center' },
});
