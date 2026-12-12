import React, { useMemo } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useData } from '../context/DataContext.js';
import { useCart } from '../context/CartContext.js';
import ConnectionBanner from '../components/ConnectionBanner.js';
import { Button, Card, EmptyState, Notice, Row, StatusBadge } from '../components/ui.js';
import { computeTotals, formatMoney } from '../domain/money.js';
import { totalQuantity } from '../domain/cart.js';
import { getTableView } from '../domain/tableStatus.js';
import { colors, font, radius, space, TOUCH } from '../theme/index.js';

export default function CartScreen({ route, navigation }) {
  const { tableId } = route.params;
  const { tables, settings, online } = useData();
  const cart = useCart();
  const table = tables.find((t) => t._id === tableId);
  const draft = cart.getDraft(tableId);
  const sub = cart.getSubmit(tableId);
  const lines = draft?.lines || [];
  const frozen = cart.isFrozen(tableId);
  const totals = useMemo(() => computeTotals(lines, settings || {}), [lines, settings]);
  const qty = totalQuantity(lines);
  const live = table?.activeOrder || null;
  const view = table ? getTableView(table) : null;

  // Start another order: go to the table list (this table's draft stays saved per table).
  const newOrder = () => { navigation.popToTop(); navigation.navigate('Main', { screen: 'Tables' }); };

  if (!table) return <EmptyState title="Table not found" actionTitle="Back" onAction={() => navigation.goBack()} />;

  // ---------- result panels ----------
  if (sub.phase === 'sent') {
    const kot = sub.newKot?.kotNumber || sub.order?.kotRecords?.[sub.order.kotRecords.length - 1]?.kotNumber;
    return (
      <ScrollView contentContainerStyle={styles.pad}>
        <Card style={{ borderColor: colors.success }}>
          <Text style={[font.title, { color: colors.success }]}>{sub.mode === 'add' ? 'Items added' : 'Order sent to kitchen'}</Text>
          {sub.recovered ? <Text style={[font.small, { marginTop: space.sm }]}>The server confirmed this order was received.</Text> : null}
          {sub.duplicate ? <Text style={[font.small, { marginTop: space.sm }]}>This order had already been received - no duplicate was created.</Text> : null}
          <View style={{ marginTop: space.md, gap: space.sm }}>
            <Row left="Table" right={table.name} />
            <Row left="Order" right={sub.order?.orderNumber || '-'} />
            {kot ? <Row left="KOT" right={kot} /> : null}
            <Row left="Order total" right={formatMoney(sub.order?.total)} />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={font.small}>Status</Text>
              <StatusBadge status={sub.order?.orderStatus} />
            </View>
          </View>
          <Text style={[font.small, { marginTop: space.md }]}>The kitchen ticket is generated and printed by the existing NexPOS workflow.</Text>
        </Card>
        <Button title="+ New order" onPress={() => { cart.dismissResult(tableId); newOrder(); }} style={{ marginTop: space.lg }} />
        <Button title="View order" variant="ghost" onPress={() => { cart.dismissResult(tableId); navigation.replace('OrderDetail', { tableId }); }} style={{ marginTop: space.md }} />
      </ScrollView>
    );
  }

  const confirmSend = () => {
    const what = live ? `Add ${qty} item${qty === 1 ? '' : 's'} to order ${live.orderNumber}?` : `Send ${qty} item${qty === 1 ? '' : 's'} to the kitchen for table ${table.name}?`;
    Alert.alert('Confirm', `${what}\n\nSent items cannot be removed or reduced by a waiter.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: live ? 'Add items' : 'Send to kitchen', onPress: () => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}); cart.submit(table); } },
    ]);
  };

  const sending = sub.phase === 'sending';
  const checking = sub.phase === 'checking';
  const canSend = qty > 0 && !frozen && online && !!settings && (!view || view.canOrder);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ConnectionBanner />
      <ScrollView contentContainerStyle={styles.pad} keyboardShouldPersistTaps="handled">
        <Text style={font.title}>Table {table.name}</Text>
        {live ? (
          <Card style={{ marginTop: space.md }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={font.h2}>Order {live.orderNumber}</Text>
              <StatusBadge status={live.orderStatus} />
            </View>
            <Text style={[font.small, { marginTop: space.xs }]}>
              {live.items.reduce((s, i) => s + i.quantity, 0)} items already sent - total {formatMoney(live.total)}. New items below are added as a new KOT.
            </Text>
          </Card>
        ) : null}

        {/* ----- outcome panels ----- */}
        {sending ? <Notice tone="info">Sending... please wait. Do not tap again.</Notice> : null}
        {checking ? <Notice tone="info">Checking with the server...</Notice> : null}
        {sub.phase === 'failed' ? (
          <View style={{ marginTop: space.md }}>
            <Notice tone="danger">{sub.message}{sub.shortages ? `\n\n${sub.shortages}` : ''}</Notice>
          </View>
        ) : null}
        {sub.phase === 'unknown' ? (
          <View style={{ marginTop: space.md, gap: space.md }}>
            <Notice tone="warn">{sub.message}</Notice>
            <Button title="Check order status" onPress={() => cart.checkOutcome(tableId)} />
            <Button title="Open order list" variant="ghost" onPress={() => navigation.navigate('Main', { screen: 'Orders' })} />
          </View>
        ) : null}
        {sub.phase === 'absent' ? (
          <View style={{ marginTop: space.md }}>
            <Notice tone="warn">{sub.message}</Notice>
          </View>
        ) : null}
        {sub.phase === 'blocked' ? (
          <View style={{ marginTop: space.md, gap: space.md }}>
            <Notice tone="warn">{sub.message}</Notice>
            <Button title="Open the table's order" onPress={() => { cart.resolveAmbiguous(tableId, { added: false }); navigation.replace('OrderDetail', { tableId }); }} />
          </View>
        ) : null}
        {sub.phase === 'ambiguous' ? (
          <View style={{ marginTop: space.md, gap: space.md }}>
            <Notice tone="warn">{sub.message}</Notice>
            <Button title="Open the order to check" onPress={() => navigation.navigate('OrderDetail', { tableId })} />
            <Button title="My items ARE on the order" variant="ghost" onPress={() => cart.resolveAmbiguous(tableId, { added: true })} />
            <Button title="My items are NOT on the order" variant="ghost" onPress={() => cart.resolveAmbiguous(tableId, { added: false })} />
          </View>
        ) : null}

        {/* ----- lines ----- */}
        <Text style={[font.h2, { marginTop: space.lg, marginBottom: space.sm }]}>{live ? 'New items' : 'Items'}</Text>
        {lines.length === 0 ? (
          <Card><Text style={font.small}>No items yet. Go back to the menu to add some.</Text></Card>
        ) : (
          lines.map((l) => (
            <Card key={l.key} style={{ marginBottom: space.sm }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={[styles.lineName, { flex: 1 }]}>{l.name}</Text>
                <Text style={styles.lineName}>{formatMoney(l.price * l.quantity)}</Text>
              </View>
              <Text style={font.small}>{formatMoney(l.price)} each</Text>
              <View style={styles.stepperRow}>
                <Stepper disabled={frozen} onMinus={() => cart.setQuantity(tableId, l.key, l.quantity - 1)} onPlus={() => cart.setQuantity(tableId, l.key, l.quantity + 1)} value={l.quantity} />
                <Pressable disabled={frozen} onPress={() => cart.removeLine(tableId, l.key)} accessibilityRole="button" hitSlop={8} style={styles.remove}>
                  <Text style={{ color: frozen ? colors.textMuted : colors.danger, fontWeight: '600' }}>Remove</Text>
                </Pressable>
              </View>
              <TextInput
                style={styles.note}
                value={l.notes}
                editable={!frozen}
                onChangeText={(t) => cart.setNote(tableId, l.key, t)}
                placeholder="Note for kitchen (e.g. no onion)"
                placeholderTextColor={colors.textMuted}
                maxLength={120}
              />
            </Card>
          ))
        )}

        <Text style={[font.label, { marginTop: space.md, marginBottom: space.xs }]}>Order note (optional)</Text>
        <TextInput style={styles.note} value={draft?.kitchenNotes || ''} editable={!frozen} onChangeText={(t) => cart.setKitchenNotes(tableId, t)} placeholder="Note for the whole ticket" placeholderTextColor={colors.textMuted} maxLength={200} />

        {/* ----- totals (presentation only) ----- */}
        {lines.length > 0 ? (
          <Card style={{ marginTop: space.lg, gap: space.sm }}>
            <Row left={live ? 'New items subtotal' : 'Subtotal'} right={formatMoney(totals.subtotal, { decimals: 2 })} />
            {totals.gstEnabled ? <Row left={`Tax (${totals.taxRate}%${totals.taxPricingType === 'inclusive' ? ', included' : ''})`} right={formatMoney(totals.tax, { decimals: 2 })} /> : null}
            <Row left={live ? 'New items total' : 'Total'} right={formatMoney(totals.total)} />
            <Text style={font.small}>Estimate only. The final bill is calculated by the system and settled by the cashier.</Text>
          </Card>
        ) : null}
      </ScrollView>

      <View style={styles.bar}>
        {!online ? <Text style={[font.small, { color: colors.danger, marginBottom: space.sm }]}>You are offline. Sending is disabled.</Text> : null}
        <Button
          title={sub.phase === 'absent' ? 'Send again' : live ? `Add ${qty || ''} item${qty === 1 ? '' : 's'} to order` : `Send to kitchen${qty ? ` (${qty})` : ''}`}
          onPress={confirmSend}
          disabled={!canSend}
          loading={sending}
        />
        <Button title="+ New order" variant="ghost" onPress={newOrder} disabled={sending || checking} style={{ marginTop: space.sm }} />
      </View>
    </View>
  );
}

function Stepper({ value, onMinus, onPlus, disabled }) {
  return (
    <View style={styles.stepper}>
      <Pressable onPress={onMinus} disabled={disabled} accessibilityRole="button" accessibilityLabel="Decrease quantity" style={[styles.stepBtn, disabled && { opacity: 0.4 }]}>
        <Text style={styles.stepText}>-</Text>
      </Pressable>
      <Text style={styles.stepValue}>{value}</Text>
      <Pressable onPress={onPlus} disabled={disabled} accessibilityRole="button" accessibilityLabel="Increase quantity" style={[styles.stepBtn, disabled && { opacity: 0.4 }]}>
        <Text style={styles.stepText}>+</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  pad: { padding: space.lg, paddingBottom: 200 },
  lineName: { fontSize: 16, fontWeight: '600', color: colors.text },
  stepperRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space.sm },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  stepBtn: { width: TOUCH, height: TOUCH, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontSize: 24, fontWeight: '600', color: colors.primary },
  stepValue: { minWidth: 36, textAlign: 'center', fontSize: 18, fontWeight: '700', color: colors.text },
  remove: { minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: space.sm },
  note: { minHeight: TOUCH, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: space.md, fontSize: 15, color: colors.text, marginTop: space.sm },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: space.md, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
});
