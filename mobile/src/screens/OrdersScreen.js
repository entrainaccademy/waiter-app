import React, { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useData } from '../context/DataContext.js';
import ConnectionBanner from '../components/ConnectionBanner.js';
import { EmptyState, ErrorState, Notice, Skeleton } from '../components/ui.js';
import { isLiveOrder, orderStatusMeta } from '../domain/orders.js';
import { colors, space } from '../theme/index.js';

const BROWN = '#3B1D10';
const Icon = ({ children, color = '#fff', size = 24, sw = 2 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">{children}</Svg>
);

export default function OrdersScreen({ navigation }) {
  const { tables, loading, error, refreshAll, lastSync, history, loadHistory } = useData();
  const [filter, setFilter] = useState('all'); // all | preparing | ready | history
  const segment = filter === 'history' ? 'history' : 'active';

  // Showcase 'Kitchen Orders (KOT)' top bar: back arrow + title on the brown bar.
  useLayoutEffect(() => {
    navigation.setOptions({
      headerTitleAlign: 'left',
      headerTitle: () => <Text style={{ color: '#fff', fontSize: 20, fontWeight: '700' }}>Orders</Text>,
      headerLeft: () => (
        <Pressable onPress={() => navigation.navigate('Home')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back to home" style={{ marginLeft: 16, marginRight: 6 }}>
          <Icon><Path d="M19 12H5M12 19l-7-7 7-7" /></Icon>
        </Pressable>
      ),
      headerRight: () => null,
    });
  }, [navigation]);

  const active = useMemo(() => {
    const seen = new Set();
    const list = [];
    for (const t of tables) {
      const o = t.activeOrder;
      if (!o || seen.has(o._id) || !isLiveOrder(o)) continue;
      seen.add(o._id);
      list.push({ order: o, tableId: t._id, tableName: o.tableNames?.length ? o.tableNames.join(' + ') : t.name });
    }
    // READY first, then oldest first
    list.sort((a, b) => (b.order.orderStatus === 'READY') - (a.order.orderStatus === 'READY') || new Date(a.order.createdAt) - new Date(b.order.createdAt));
    return list;
  }, [tables]);

  const counts = useMemo(() => ({
    all: active.length,
    preparing: active.filter((a) => a.order.orderStatus === 'PREPARING').length,
    ready: active.filter((a) => a.order.orderStatus === 'READY').length,
  }), [active]);
  const shown = useMemo(() => (filter === 'preparing' ? active.filter((a) => a.order.orderStatus === 'PREPARING') : filter === 'ready' ? active.filter((a) => a.order.orderStatus === 'READY') : active), [active, filter]);

  useEffect(() => {
    if (segment === 'history' && history.page === 0 && !history.loading) loadHistory({ reset: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [segment]);

  const renderActive = useCallback(
    ({ item }) => <OrderCard order={item.order} tableName={item.tableName} onPress={() => navigation.navigate('OrderDetail', { tableId: item.tableId })} />,
    [navigation]
  );
  const renderHistory = useCallback(
    ({ item }) => <OrderCard order={item} tableName={item.tableNumber || '-'} onPress={() => navigation.navigate('OrderDetail', { orderId: item._id })} showDate />,
    [navigation]
  );

  const CHIPS = [['all', `All (${counts.all})`], ['preparing', `Preparing (${counts.preparing})`], ['ready', `Ready (${counts.ready})`], ['history', 'History']];

  return (
    <View style={{ flex: 1, backgroundColor: BROWN }}>
      <View style={styles.sheet}>
      <ConnectionBanner />
      <View style={{ height: 62 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {CHIPS.map(([k, label]) => (
            <Pressable key={k} onPress={() => setFilter(k)} accessibilityRole="button" accessibilityState={{ selected: filter === k }} style={[styles.chip, filter === k && styles.chipOn]}>
              <Text style={[styles.chipText, filter === k && { color: '#fff' }]}>{label}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {segment === 'active' ? (
        loading && !lastSync ? (
          <View style={{ padding: space.lg, gap: space.md }}><Skeleton /><Skeleton /></View>
        ) : error && !lastSync ? (
          <ErrorState message={error} onRetry={refreshAll} />
        ) : (
          <FlatList
            data={shown}
            keyExtractor={(i) => i.order._id}
            renderItem={renderActive}
            contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.lg, flexGrow: 1, gap: space.md }}
            refreshControl={<RefreshControl refreshing={loading && !!lastSync} onRefresh={refreshAll} colors={[colors.primary]} />}
            ListEmptyComponent={<EmptyState title={filter === 'all' ? 'No active orders' : 'No orders here'} message={filter === 'all' ? 'Orders you send to the kitchen appear here.' : 'No orders match this filter.'} />}
          />
        )
      ) : (
        <FlatList
          data={history.orders}
          keyExtractor={(o) => o._id}
          renderItem={renderHistory}
          contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.lg, flexGrow: 1, gap: space.md }}
          onEndReachedThreshold={0.4}
          onEndReached={() => loadHistory()}
          refreshControl={<RefreshControl refreshing={false} onRefresh={() => loadHistory({ reset: true })} colors={[colors.primary]} />}
          ListHeaderComponent={<Notice tone="info">Shows recent dine-in orders for the whole restaurant. Orders are not tied to individual waiters.</Notice>}
          ListFooterComponent={history.loading ? <ActivityIndicator color={colors.primary} style={{ margin: space.lg }} /> : history.error ? <ErrorState message={history.error} onRetry={() => loadHistory()} /> : null}
          ListEmptyComponent={history.loading ? null : <EmptyState title="No orders yet" />}
        />
      )}
      </View>
    </View>
  );
}

const OrderCard = React.memo(function OrderCard({ order, tableName, onPress, showDate }) {
  const qty = order.items.reduce((s, i) => s + i.quantity, 0);
  const created = order.createdAt ? new Date(order.createdAt) : null;
  const mins = created ? Math.max(0, Math.round((Date.now() - created.getTime()) / 60000)) : null;
  const when = created
    ? showDate
      ? created.toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
      : mins < 60 ? `${mins} min ago` : created.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : '';
  const st = order.orderStatus;
  const tone = st === 'READY' ? { bg: '#DCFCE7', fg: '#15803D', tile: '#DCFCE7', ic: '#16A34A' }
    : st === 'PREPARING' ? { bg: '#FFEDD5', fg: '#C2410C', tile: '#FFEDD5', ic: '#EA580C' }
    : { bg: '#F1F5F9', fg: '#475569', tile: '#F1F5F9', ic: '#64748B' };
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`Order ${order.orderNumber}, table ${tableName}, ${st}`}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}>
      <View style={[styles.tile, { backgroundColor: tone.tile }]}>
        <Icon color={tone.ic} size={26} sw={1.8}><Path d="M6 13.5V19h12v-5.5M6.5 13.5A3.5 3.5 0 0 1 7 6.6a4 4 0 0 1 7.6-1A3.5 3.5 0 0 1 17.5 13.5M6 17h12" /></Icon>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.title} numberOfLines={1}>{order.orderNumber}</Text>
        <Text style={styles.meta} numberOfLines={1}>Table {tableName} • {qty} Item{qty === 1 ? '' : 's'}{when ? ` • ${when}` : ''}</Text>
      </View>
      <View style={[styles.pill, { backgroundColor: tone.bg }]}>
        <Text style={[styles.pillText, { color: tone.fg }]}>{orderStatusMeta(st).label}</Text>
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: '#FFFBF7', borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: 'hidden' },
  chips: { paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.sm, gap: 8, alignItems: 'center' },
  chip: { minHeight: 38, paddingHorizontal: 16, borderRadius: 19, backgroundColor: '#F1F5F9', justifyContent: 'center' },
  chipOn: { backgroundColor: '#D97706' },
  chipText: { fontSize: 13, fontWeight: '700', color: '#334155' },
  card: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 16, borderWidth: 1, borderColor: '#F1E7DF', padding: 14, gap: 12 },
  tile: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 16, fontWeight: '800', color: '#0F172A' },
  meta: { fontSize: 13, color: '#475569', marginTop: 3 },
  pill: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
  pillText: { fontSize: 13, fontWeight: '800' },
});
