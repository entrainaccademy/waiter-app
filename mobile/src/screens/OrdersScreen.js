import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useData } from '../context/DataContext.js';
import ConnectionBanner from '../components/ConnectionBanner.js';
import { Card, EmptyState, ErrorState, Notice, Skeleton, StatusBadge } from '../components/ui.js';
import { isLiveOrder } from '../domain/orders.js';
import { colors, font, radius, space } from '../theme/index.js';

const SEGMENTS = [['active', 'Active'], ['history', 'History']];

export default function OrdersScreen({ navigation }) {
  const { tables, loading, error, refreshAll, lastSync, history, loadHistory } = useData();
  const [segment, setSegment] = useState('active');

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

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ConnectionBanner />
      <View style={styles.seg}>
        {SEGMENTS.map(([k, label]) => (
          <Pressable key={k} onPress={() => setSegment(k)} accessibilityRole="button" accessibilityState={{ selected: segment === k }} style={[styles.segBtn, segment === k && styles.segOn]}>
            <Text style={[styles.segText, segment === k && { color: '#fff' }]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      {segment === 'active' ? (
        loading && !lastSync ? (
          <View style={{ padding: space.lg, gap: space.md }}><Skeleton /><Skeleton /></View>
        ) : error && !lastSync ? (
          <ErrorState message={error} onRetry={refreshAll} />
        ) : (
          <FlatList
            data={active}
            keyExtractor={(i) => i.order._id}
            renderItem={renderActive}
            contentContainerStyle={{ padding: space.md, flexGrow: 1, gap: space.sm }}
            refreshControl={<RefreshControl refreshing={loading && !!lastSync} onRefresh={refreshAll} colors={[colors.primary]} />}
            ListEmptyComponent={<EmptyState title="No active orders" message="Orders you send to the kitchen appear here." />}
          />
        )
      ) : (
        <FlatList
          data={history.orders}
          keyExtractor={(o) => o._id}
          renderItem={renderHistory}
          contentContainerStyle={{ padding: space.md, flexGrow: 1, gap: space.sm }}
          onEndReachedThreshold={0.4}
          onEndReached={() => loadHistory()}
          refreshControl={<RefreshControl refreshing={false} onRefresh={() => loadHistory({ reset: true })} colors={[colors.primary]} />}
          ListHeaderComponent={<Notice tone="info">Shows recent dine-in orders for the whole restaurant. Orders are not tied to individual waiters.</Notice>}
          ListFooterComponent={history.loading ? <ActivityIndicator color={colors.primary} style={{ margin: space.lg }} /> : history.error ? <ErrorState message={history.error} onRetry={() => loadHistory()} /> : null}
          ListEmptyComponent={history.loading ? null : <EmptyState title="No orders yet" />}
        />
      )}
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
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`Order ${order.orderNumber}, table ${tableName}, ${order.orderStatus}`}>
      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={font.h2}>Table {tableName}</Text>
          <StatusBadge status={order.orderStatus} />
        </View>
        <Text style={[font.small, { marginTop: space.xs }]}>
          {order.orderNumber} - {qty} item{qty === 1 ? '' : 's'} - {order.kotRecords.length} KOT{order.kotRecords.length === 1 ? '' : 's'}
        </Text>
        <Text style={font.small}>{when}</Text>
      </Card>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  seg: { flexDirection: 'row', margin: space.md, backgroundColor: colors.neutralSoft, borderRadius: radius.md, padding: 4 },
  segBtn: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
  segOn: { backgroundColor: colors.primary },
  segText: { fontSize: 15, fontWeight: '600', color: colors.text },
});
