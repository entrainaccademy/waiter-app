import React, { useLayoutEffect, useMemo } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useData } from '../context/DataContext.js';
import { useCart } from '../context/CartContext.js';
import ConnectionBanner from '../components/ConnectionBanner.js';
import { Button, Card, EmptyState, Notice, Row, StatusBadge } from '../components/ui.js';
import { computeTotals, formatMoney } from '../domain/money.js';
import { totalQuantity } from '../domain/cart.js';
import { getTableView } from '../domain/tableStatus.js';
import { colors, font, radius, space, TOUCH } from '../theme/index.js';

const BROWN = '#3B1D10';
const Ico = ({ children, color = '#EA580C', size = 22, sw = 1.9 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">{children}</Svg>
);

export default function CartScreen({ route, navigation }) {
  const { tableId } = route.params;
  const { tables, settings, online, catalog } = useData();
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

  const imageById = useMemo(() => { const m = {}; for (const i of catalog?.items || []) if (i.image) m[i.id] = i.image; return m; }, [catalog]);

  // Showcase 'Order Summary' top bar: back arrow + centred table title.
  useLayoutEffect(() => {
    if (table) navigation.setOptions({ title: `Table ${table.name}`, headerTitleAlign: 'center', headerShown: sub.phase !== 'sent' });
  }, [table, navigation, sub.phase]);
  const insets = useSafeAreaInsets();
  const { width: screenW } = useWindowDimensions();

  // Start another order: go to the table list (this table's draft stays saved per table).
  const newOrder = () => { navigation.popToTop(); navigation.navigate('Main', { screen: 'Tables' }); };

  if (!table) return <EmptyState title="Table not found" actionTitle="Back" onAction={() => navigation.goBack()} />;

  // ---------- result panels ----------
  if (sub.phase === 'sent') {
    const kot = sub.newKot?.kotNumber || sub.order?.kotRecords?.[sub.order.kotRecords.length - 1]?.kotNumber;
    const orderNo = sub.order?.orderNumber;
    // radial spark dashes around the tick (showcase step 6)
    const sparkDefs = [[-150, '#22A945'], [-110, '#22A945'], [-70, '#3B82F6'], [-30, '#F97316'], [30, '#22A945'], [150, '#F97316'], [-190, '#F97316'], [190, '#22A945']];
    const SPARK_R = 78;
    return (
      <View style={{ flex: 1, backgroundColor: '#FCF1E6' }}>
        <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" viewBox="0 0 400 800" preserveAspectRatio="none" pointerEvents="none">
          <Path d="M0 0H400V150C330 190 270 130 200 165C130 200 60 160 0 190Z" fill="#4A2312" />
          <Path d="M0 0H400V120C330 160 270 100 200 135C130 170 60 130 0 160Z" fill="#7A3E1D" opacity={0.85} />
          <Path d="M0 0H400V80C330 115 270 60 200 95C130 130 60 90 0 115Z" fill="#8B4F24" opacity={0.7} />
          <Path d="M0 800V735C70 715 130 760 200 740C270 720 340 750 400 725V800Z" fill="#F5D9BF" opacity={0.8} />
          <Path d="M0 800V765C80 745 140 785 210 768C280 750 340 775 400 755V800Z" fill="#EFC49F" opacity={0.7} />
        </Svg>
        <ScrollView contentContainerStyle={[styles.sentWrap, { paddingTop: Math.max(190, screenW * 0.5) + insets.top * 0 }]}>
          <View style={styles.checkBox}>
            {sparkDefs.map(([deg, c], i) => (
              <View key={i} style={{ position: 'absolute', left: 80 - 7, top: 80 - 2, width: 14, height: 4, borderRadius: 2, backgroundColor: c, transform: [{ rotate: deg + 'deg' }, { translateX: SPARK_R }] }} />
            ))}
            <View style={styles.checkCircle}>
              <Svg width={56} height={56} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round"><Path d="M5 12.5l4.5 4.5L19 7.5" /></Svg>
            </View>
          </View>
          <Text style={styles.sentTitle}>{sub.mode === 'add' ? 'Items Added!' : 'Order Sent to Kitchen!'}</Text>
          {kot ? <Text style={styles.sentKot}>KOT #{kot}</Text> : null}
          <View style={styles.sentMeta}>
            <Ico color="#475569" size={18}><Path d="M4 9h16M6 9v10M18 9v10M3 9l1-4h16l1 4" /></Ico>
            <Text style={styles.metaText}>Table {table.name}</Text>
            {orderNo ? <><View style={styles.metaDiv} /><Text style={styles.metaText}>Order #{orderNo}</Text></> : null}
          </View>
          {sub.recovered ? <Text style={styles.sentNote}>The server confirmed this order was received.</Text> : null}
          {sub.duplicate ? <Text style={styles.sentNote}>This order had already been received - no duplicate was created.</Text> : null}

          <Pressable onPress={() => { cart.dismissResult(tableId); navigation.replace('OrderDetail', { tableId }); }} accessibilityRole="button" style={[styles.sentBtn, styles.sentBtnGhost]}>
            <Ico color="#C2410C"><Path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h4" /></Ico>
            <Text style={[styles.sentBtnText, { color: '#C2410C' }]}>View KOT Status</Text>
          </Pressable>
          <Pressable onPress={() => { cart.dismissResult(tableId); newOrder(); }} accessibilityRole="button" style={[styles.sentBtn, styles.sentBtnPrimary]}>
            <Ico color="#fff"><Path d="M4 9h16M6 9v10M18 9v10M3 9l1-4h16l1 4" /></Ico>
            <Text style={[styles.sentBtnText, { color: '#fff' }]}>Back to Tables</Text>
          </Pressable>
          <Text style={[styles.sentNote, { marginTop: space.lg }]}>The kitchen ticket is generated and printed by the existing NexPOS workflow.</Text>
        </ScrollView>
      </View>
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
    <View style={{ flex: 1, backgroundColor: BROWN }}>
      <View style={styles.sheet}>
      <ConnectionBanner />
      <ScrollView contentContainerStyle={styles.pad} keyboardShouldPersistTaps="handled">
        {live ? (
          <Card style={{ marginBottom: space.md }}>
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
        <Text style={styles.heading}>{live ? 'New Items' : 'Order Items'} ({qty})</Text>
        {lines.length === 0 ? (
          <Text style={[font.small, { paddingVertical: space.lg }]}>No items yet. Go back to the menu to add some.</Text>
        ) : (
          lines.map((l) => (
            <View key={l.key} style={styles.line}>
              <View style={styles.lineTop}>
                <View style={styles.thumb}>
                  {imageById[l.itemId] ? <Image source={{ uri: imageById[l.itemId] }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : <Text style={styles.noPhoto}>NexPOS</Text>}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.lineName} numberOfLines={2}>{l.name}</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 3 }}>
                    <Text style={styles.linePrice}>{formatMoney(l.price * l.quantity)}</Text>
                    <Text style={styles.each}>{formatMoney(l.price)} each</Text>
                  </View>
                </View>
                <Pressable disabled={frozen} onPress={() => cart.removeLine(tableId, l.key)} accessibilityRole="button" accessibilityLabel={`Remove ${l.name}`} hitSlop={10} style={[styles.trash, frozen && { opacity: 0.4 }]}>
                  <Ico><Path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></Ico>
                </Pressable>
              </View>
              <View style={styles.stepperRow}>
                <Stepper disabled={frozen} onMinus={() => cart.setQuantity(tableId, l.key, l.quantity - 1)} onPlus={() => cart.setQuantity(tableId, l.key, l.quantity + 1)} value={l.quantity} />
                <TextInput
                  style={styles.lineNote}
                  value={l.notes}
                  editable={!frozen}
                  onChangeText={(t) => cart.setNote(tableId, l.key, t)}
                  placeholder="Note (e.g. no onion)"
                  placeholderTextColor="#94A3B8"
                  maxLength={120}
                />
              </View>
            </View>
          ))
        )}

        <Text style={[font.label, { marginTop: space.md, marginBottom: space.xs }]}>Order note (optional)</Text>
        <TextInput style={styles.note} value={draft?.kitchenNotes || ''} editable={!frozen} onChangeText={(t) => cart.setKitchenNotes(tableId, t)} placeholder="Note for the whole ticket" placeholderTextColor={colors.textMuted} maxLength={200} />

        {/* ----- totals (presentation only) ----- */}
        {lines.length > 0 ? (
          <View style={styles.totals}>
            <View style={styles.totRow}><Text style={styles.totLabel}>{live ? 'New items subtotal' : 'Subtotal'}</Text><Text style={styles.totValue}>{formatMoney(totals.subtotal, { decimals: 2 })}</Text></View>
            {totals.gstEnabled ? <View style={styles.totRow}><Text style={styles.totLabel}>{`Tax (${totals.taxRate}%${totals.taxPricingType === 'inclusive' ? ', included' : ''})`}</Text><Text style={styles.totValue}>{formatMoney(totals.tax, { decimals: 2 })}</Text></View> : null}
            <View style={styles.totDiv} />
            <View style={styles.totRow}><Text style={styles.grandLabel}>{live ? 'New items total' : 'Total'}</Text><Text style={styles.grandValue}>{formatMoney(totals.total)}</Text></View>
            <Text style={[font.small, { marginTop: space.sm }]}>Estimate only. The final bill is calculated by the system and settled by the cashier.</Text>
          </View>
        ) : null}
      </ScrollView>

      <View style={styles.bar}>
        {!online ? <Text style={[font.small, { color: colors.danger, marginBottom: space.sm }]}>You are offline. Sending is disabled.</Text> : null}
        <View style={{ flexDirection: 'row', gap: space.md }}>
          <Pressable
            onPress={() => Alert.alert('Clear order', 'Remove all items from this draft?', [{ text: 'Cancel', style: 'cancel' }, { text: 'Clear', style: 'destructive', onPress: () => cart.clearDraft(tableId) }])}
            disabled={lines.length === 0 || frozen}
            accessibilityRole="button"
            style={[styles.clearBtn, (lines.length === 0 || frozen) && { opacity: 0.4 }]}
          >
            <Ico color="#B91C1C"><Path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></Ico>
            <Text style={styles.clearText}>Clear</Text>
          </Pressable>
          <Pressable
            onPress={confirmSend}
            disabled={!canSend || sending}
            accessibilityRole="button"
            style={[styles.sendBtn, (!canSend || sending) && { backgroundColor: '#CBD5E1' }]}
          >
            <Text style={styles.sendText}>{sending ? 'Sending…' : sub.phase === 'absent' ? 'Send again' : live ? `Add ${qty || ''} item${qty === 1 ? '' : 's'}` : 'Send to Kitchen'}</Text>
          </Pressable>
        </View>
        <Pressable onPress={newOrder} disabled={sending || checking} accessibilityRole="button" style={{ alignSelf: 'center', paddingTop: space.md, opacity: sending || checking ? 0.4 : 1 }}>
          <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 14 }}>+ New order</Text>
        </Pressable>
      </View>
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
  sentWrap: { alignItems: 'stretch', paddingHorizontal: 24, paddingBottom: 60 },
  checkBox: { alignSelf: 'center', width: 160, height: 160, marginBottom: 14 },
  checkCircle: { position: 'absolute', left: 30, top: 30, width: 100, height: 100, borderRadius: 50, backgroundColor: '#22C55E', alignItems: 'center', justifyContent: 'center', elevation: 6 },
  sentTitle: { fontSize: 26, fontWeight: '800', color: '#0F172A', textAlign: 'center' },
  sentKot: { fontSize: 18, color: '#1E293B', textAlign: 'center', marginTop: 10 },
  sentMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 14 },
  metaText: { fontSize: 14, color: '#334155' },
  metaDiv: { width: 1, height: 16, backgroundColor: '#CBD5E1' },
  sentNote: { fontSize: 13, color: '#64748B', textAlign: 'center', marginTop: 8 },
  sentBtn: { height: 58, borderRadius: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 14 },
  sentBtnGhost: { borderWidth: 1.5, borderColor: '#EA580C', backgroundColor: '#FFF7F0', marginTop: 56 },
  sentBtnPrimary: { backgroundColor: '#D97706', elevation: 4 },
  sentBtnText: { fontSize: 17, fontWeight: '800' },
  pad: { padding: space.lg, paddingBottom: 220 },
  sheet: { flex: 1, backgroundColor: '#FFFBF7', borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: 'hidden' },
  heading: { fontSize: 20, fontWeight: '800', color: '#0F172A', marginBottom: space.sm, marginTop: space.sm },
  line: { paddingVertical: 14, borderTopWidth: 1, borderTopColor: '#F1E7DF' },
  lineTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  thumb: { width: 72, height: 64, borderRadius: 12, backgroundColor: '#F1F5F9', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  noPhoto: { fontSize: 11, fontWeight: '800', color: '#CBD5E1' },
  lineName: { fontSize: 16, fontWeight: '800', color: '#0F172A' },
  linePrice: { fontSize: 15, fontWeight: '700', color: '#1E293B' },
  each: { fontSize: 13, color: '#64748B' },
  trash: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  stepperRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: 10 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#FFEDD5', alignItems: 'center', justifyContent: 'center' },
  stepText: { fontSize: 22, fontWeight: '700', color: '#C2410C', marginTop: -2 },
  stepValue: { minWidth: 30, textAlign: 'center', fontSize: 17, fontWeight: '800', color: '#0F172A' },
  lineNote: { flex: 1, height: 38, backgroundColor: '#fff', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 12, paddingHorizontal: 12, fontSize: 13, color: '#0F172A' },
  note: { minHeight: TOUCH, backgroundColor: '#fff', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: radius.md, paddingHorizontal: space.md, fontSize: 15, color: colors.text, marginTop: space.sm },
  totals: { marginTop: space.lg, borderTopWidth: 1, borderTopColor: '#F1E7DF', paddingTop: space.md },
  totRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4 },
  totLabel: { fontSize: 16, color: '#334155' },
  totValue: { fontSize: 16, color: '#0F172A' },
  totDiv: { height: 1, backgroundColor: '#F1E7DF', marginVertical: 8 },
  grandLabel: { fontSize: 20, fontWeight: '800', color: '#0F172A' },
  grandValue: { fontSize: 20, fontWeight: '800', color: '#0F172A' },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.md, backgroundColor: '#FFFBF7', borderTopWidth: 1, borderTopColor: '#F1E7DF' },
  clearBtn: { flex: 1, height: 56, borderRadius: 16, backgroundColor: '#FFEDD5', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  clearText: { color: '#B91C1C', fontSize: 16, fontWeight: '800' },
  sendBtn: { flex: 2, height: 56, borderRadius: 16, backgroundColor: '#D97706', alignItems: 'center', justifyContent: 'center', elevation: 4 },
  sendText: { color: '#fff', fontSize: 16, fontWeight: '800' },
});
