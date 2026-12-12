import React, { useEffect } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { useData } from '../context/DataContext.js';
import ConnectionBanner from '../components/ConnectionBanner.js';
import { Button, Card, EmptyState, Notice, Row, StatusBadge } from '../components/ui.js';
import { formatMoney } from '../domain/money.js';
import { getTableView } from '../domain/tableStatus.js';
import { colors, font, space } from '../theme/index.js';

export default function OrderDetailScreen({ route, navigation }) {
  const { tableId, orderId } = route.params || {};
  const { tables, history, refreshAll, loading } = useData();

  const table = tableId ? tables.find((t) => t._id === tableId) : null;
  const order = table?.activeOrder || (orderId ? history.orders.find((o) => o._id === orderId) || tables.map((t) => t.activeOrder).find((o) => o && o._id === orderId) : null);
  const view = table ? getTableView(table) : null;

  useEffect(() => {
    if (order) navigation.setOptions({ title: order.orderNumber });
  }, [order?.orderNumber, navigation]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!order) {
    return <EmptyState title="Order not available" message="It may have been completed or released. Refresh and check the tables." actionTitle="Refresh" onAction={refreshAll} />;
  }
  const created = order.createdAt ? new Date(order.createdAt).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
  const tableName = order.tableNames?.length ? order.tableNames.join(' + ') : order.tableNumber || table?.name || '-';

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ConnectionBanner />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }} refreshControl={<RefreshControl refreshing={loading} onRefresh={refreshAll} colors={[colors.primary]} />}>
        <Card>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={font.title}>Table {tableName}</Text>
            <StatusBadge status={order.orderStatus} />
          </View>
          <Text style={[font.small, { marginTop: space.xs }]}>{order.orderNumber}{created ? ` - ${created}` : ''}</Text>
        </Card>

        {view?.key === 'billed' ? <Notice tone="info">Bill requested. Settlement is handled at the cashier counter. No more items can be added.</Notice> : null}

        <Card>
          <Text style={[font.h2, { marginBottom: space.sm }]}>Items</Text>
          {order.items.map((i, idx) => (
            <View key={`${i.name}-${idx}`} style={{ paddingVertical: space.sm, borderTopWidth: idx ? 1 : 0, borderTopColor: colors.border }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={[font.body, { flex: 1 }]}>{i.quantity} x {i.name}</Text>
                <Text style={font.body}>{formatMoney(i.total)}</Text>
              </View>
              {i.notes ? <Text style={font.small}>Note: {i.notes}</Text> : null}
            </View>
          ))}
          {order.kitchenNotes ? <Text style={[font.small, { marginTop: space.sm }]}>Order note: {order.kitchenNotes}</Text> : null}
        </Card>

        <Card style={{ gap: space.sm }}>
          <Row left="Subtotal" right={formatMoney(order.subtotal, { decimals: 2 })} />
          {order.tax ? <Row left="Tax" right={formatMoney(order.tax, { decimals: 2 })} /> : null}
          <Row left="Total" right={formatMoney(order.total)} />
        </Card>

        <Card>
          <Text style={[font.h2, { marginBottom: space.sm }]}>Kitchen tickets (KOT)</Text>
          {order.kotRecords.length === 0 ? <Text style={font.small}>No KOT records.</Text> : null}
          {order.kotRecords.map((k, idx) => (
            <View key={`${k.kotNumber}-${idx}`} style={{ paddingVertical: space.sm, borderTopWidth: idx ? 1 : 0, borderTopColor: colors.border }}>
              <Text style={[font.body, { fontWeight: '600' }]}>{k.kotNumber}</Text>
              <Text style={font.small}>
                {k.printedAt ? new Date(k.printedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}{k.addedBy ? ` - ${k.addedBy}` : ''}
              </Text>
              {k.items.map((i, j) => (
                <Text key={j} style={font.small}>{i.quantity} x {i.name}{i.notes ? ` (${i.notes})` : ''}</Text>
              ))}
              {k.notes ? <Text style={font.small}>Note: {k.notes}</Text> : null}
            </View>
          ))}
        </Card>

        {view?.canOrder ? <Button title="Add items" onPress={() => navigation.navigate('Menu', { tableId })} /> : null}
      </ScrollView>
    </View>
  );
}
