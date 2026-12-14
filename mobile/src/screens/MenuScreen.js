import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Image, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import Svg, { Path, Circle } from 'react-native-svg';
import { useData } from '../context/DataContext.js';
import { useCart } from '../context/CartContext.js';
import ConnectionBanner from '../components/ConnectionBanner.js';
import { Button, EmptyState, ErrorState, Notice, Skeleton, StatusBadge } from '../components/ui.js';
import { filterItems, priceRange } from '../domain/catalog.js';
import { quantityByItem, totalQuantity } from '../domain/cart.js';
import { computeTotals, formatMoney } from '../domain/money.js';
import { getTableView } from '../domain/tableStatus.js';
import { colors, font, radius, space, TOUCH } from '../theme/index.js';

const BROWN = '#3B1D10';
const Ico = ({ children, color = '#1E293B', size = 24, sw = 2 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">{children}</Svg>
);

export default function MenuScreen({ route, navigation }) {
  const { tableId } = route.params;
  const { tables, catalog, loading, catalogError, refreshCatalog, ensureFreshCatalog, settings } = useData();
  const cart = useCart();
  const table = tables.find((t) => t._id === tableId);
  const draft = cart.getDraft(tableId);
  const frozen = cart.isFrozen(tableId);
  const lines = draft?.lines || [];

  const [category, setCategory] = useState('All');
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [picker, setPicker] = useState(null);
  const searchRef = useRef(null);

  useEffect(() => {
    // a finished "sent" panel must not linger when starting a new draft for this table
    if (cart.getSubmit(tableId).phase === 'sent') cart.dismissResult(tableId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tableId]);

  useEffect(() => {
    ensureFreshCatalog(); // menu availability can be stale (selling emits no menu events): re-read when old
  }, [ensureFreshCatalog]);

  useEffect(() => {
    if (!table) return;
    // Showcase 'Menu / Order Taking' top bar: back arrow, centred title, search icon.
    navigation.setOptions({
      title: `Table ${table.name} – New Order`,
      headerTitleAlign: 'center',
      headerRight: () => (
        <Pressable onPress={() => searchRef.current?.focus()} hitSlop={10} accessibilityRole="button" accessibilityLabel="Search menu" style={{ marginRight: 4 }}>
          <Ico color="#fff"><Circle cx="11" cy="11" r="7" /><Path d="M21 21l-4.3-4.3" /></Ico>
        </Pressable>
      ),
    });
  }, [table, navigation]);

  const items = useMemo(() => filterItems(catalog.items, { category, query: deferredQuery }), [catalog.items, category, deferredQuery]);
  const qtyMap = useMemo(() => quantityByItem(lines), [lines]);
  const view = table ? getTableView(table) : null;
  const qty = totalQuantity(lines);
  const totals = useMemo(() => computeTotals(lines, settings || {}), [lines, settings]);

  const add = useCallback(
    (item) => {
      if (frozen || !item.available) return;
      if (item.hasVariants) return setPicker(item);
      cart.addItem(tableId, item, null);
      Haptics.selectionAsync().catch(() => {});
    },
    [cart, tableId, frozen]
  );

  const renderItem = useCallback(
    ({ item }) => <MenuRow item={item} qty={qtyMap[item.id] || 0} disabled={frozen} onAdd={add} />,
    [qtyMap, add, frozen]
  );

  if (!table) return <EmptyState title="Table not found" message="It may have been removed. Go back and refresh." actionTitle="Back" onAction={() => navigation.goBack()} />;
  if (view && !view.canOrder) {
    return <EmptyState title={`Table ${table.name} is ${view.label}`} message="Items cannot be added to this table." actionTitle="Back" onAction={() => navigation.goBack()} />;
  }

  const cartLabel = qty ? `View Order  •  ${qty} item${qty === 1 ? '' : 's'}` : 'Cart is empty';
  const cartOff = !qty && !frozen;

  return (
    <View style={{ flex: 1, backgroundColor: BROWN }}>
      <View style={styles.sheet}>
      <ConnectionBanner />
      {table.activeOrder ? (
        <View style={styles.adding}>
          <Text style={{ color: colors.primaryDark, fontWeight: '700', flex: 1 }}>Adding to order {table.activeOrder.orderNumber}</Text>
          <StatusBadge status={table.activeOrder.orderStatus} />
        </View>
      ) : null}
      {frozen ? <View style={{ padding: space.md }}><Notice tone="warn">An order for this table is being sent or needs checking. Open the cart to continue.</Notice></View> : null}

      <View style={{ height: 64 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {['All', ...catalog.categories].map((c) => (
            <Pressable key={c} onPress={() => setCategory(c)} accessibilityRole="button" accessibilityState={{ selected: category === c }} style={[styles.chip, category === c && styles.chipOn]}>
              <Text style={[styles.chipText, category === c && { color: '#fff' }]}>{c}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      <View style={styles.searchBox}>
        <Ico color="#64748B" size={20}><Circle cx="11" cy="11" r="7" /><Path d="M21 21l-4.3-4.3" /></Ico>
        <TextInput
          ref={searchRef}
          style={styles.searchInput}
          value={query}
          onChangeText={setQuery}
          placeholder="Search menu item..."
          placeholderTextColor="#94A3B8"
          autoCorrect={false}
          clearButtonMode="while-editing"
          returnKeyType="search"
        />
      </View>

      {loading && !catalog.items.length ? (
        <View style={{ padding: space.lg, gap: space.md }}>
          <Skeleton />
          <Skeleton />
          <Skeleton />
        </View>
      ) : catalogError && !catalog.items.length ? (
        <ErrorState message={catalogError} onRetry={() => refreshCatalog().catch(() => {})} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(i) => i.id}
          renderItem={renderItem}
          extraData={qtyMap}
          contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: 110, flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={10}
          windowSize={7}
          ListEmptyComponent={<EmptyState title="No items" message={query ? 'Nothing matches your search.' : 'This category has no items.'} />}
        />
      )}

      <View style={styles.bar}>
        <Pressable
          onPress={() => navigation.navigate('Cart', { tableId })}
          disabled={cartOff}
          accessibilityRole="button"
          accessibilityState={{ disabled: cartOff }}
          style={({ pressed }) => [styles.cartBtn, cartOff && { backgroundColor: '#CBD5E1' }, pressed && !cartOff && { opacity: 0.9 }]}
        >
          <Ico color="#fff" size={22}><Circle cx="9" cy="20" r="1.5" /><Circle cx="18" cy="20" r="1.5" /><Path d="M2 3h3l2.6 12.4a1 1 0 0 0 1 .8h8.8a1 1 0 0 0 1-.8L20 8H6" /></Ico>
          <Text style={styles.cartText}>{cartLabel}</Text>
          {qty ? <Text style={styles.cartTotal}>{formatMoney(totals.total)}</Text> : null}
        </Pressable>
      </View>
      </View>

      <VariantPicker
        item={picker}
        onClose={() => setPicker(null)}
        onPick={(v) => {
          cart.addItem(tableId, picker, v);
          Haptics.selectionAsync().catch(() => {});
          setPicker(null);
        }}
      />
    </View>
  );
}

const MenuRow = React.memo(function MenuRow({ item, qty, disabled, onAdd }) {
  const r = priceRange(item);
  const price = item.hasVariants && r.min !== r.max ? `${formatMoney(r.min)} - ${formatMoney(r.max)}` : formatMoney(r.min);
  const off = !item.available || disabled;
  const note = !item.available ? 'Unavailable' : item.hasVariants ? `${item.variants.length} options` : item.popular ? 'Popular' : '';
  return (
    <Pressable
      onPress={() => onAdd(item)}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={`${item.name}, ${price}${item.available ? '' : ', unavailable'}`}
      style={({ pressed }) => [styles.row, !item.available && { opacity: 0.55 }, pressed && { backgroundColor: '#FFF7ED' }]}
    >
      <View style={styles.photo}>
        {item.image ? <Image source={{ uri: item.image }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : <Text style={styles.noPhoto}>NexPOS</Text>}
        {qty > 0 ? <View style={styles.qtyTag}><Text style={styles.qtyTagText}>{qty}</Text></View> : null}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowName} numberOfLines={2}>{item.name}</Text>
        <Text style={styles.price} numberOfLines={1}>{price}</Text>
        {note ? <Text style={[styles.note, !item.available && { color: colors.danger }]}>{note}</Text> : null}
      </View>
      <View style={[styles.plus, off && { backgroundColor: '#CBD5E1' }]}>
        <Ico color="#fff" size={20} sw={2.6}><Path d="M12 5v14M5 12h14" /></Ico>
      </View>
    </Pressable>
  );
});

function VariantPicker({ item, onClose, onPick }) {
  return (
    <Modal visible={!!item} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <Text style={font.h2}>{item?.name}</Text>
          <Text style={[font.small, { marginBottom: space.md }]}>Choose an option</Text>
          {(item?.variants || []).map((v) => {
            const ok = v.available && (!v.trackStock || v.stock == null || v.stock > 0);
            return (
              <Pressable key={v.key} disabled={!ok} onPress={() => onPick(v)} accessibilityRole="button" style={[styles.variant, !ok && { opacity: 0.5 }]}>
                <Text style={[styles.itemName, { minHeight: 0, fontSize: 16 }]}>{v.name}{ok ? '' : '  (unavailable)'}</Text>
                <Text style={[font.body, { fontWeight: '800', color: colors.primary }]}>{formatMoney(v.price)}</Text>
              </Pressable>
            );
          })}
          <Button title="Cancel" variant="ghost" onPress={onClose} style={{ marginTop: space.md }} />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: '#FFFBF7', borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: 'hidden' },
  adding: { flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: colors.primarySoft, borderBottomWidth: 1, borderBottomColor: colors.primaryBorder, paddingVertical: space.sm, paddingHorizontal: space.lg },
  chips: { paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.sm, gap: 8, alignItems: 'center' },
  chip: { minHeight: 38, paddingHorizontal: 18, borderRadius: 19, backgroundColor: '#F1F5F9', justifyContent: 'center' },
  chipOn: { backgroundColor: '#D97706' },
  chipText: { fontSize: 14, fontWeight: '700', color: '#334155' },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: space.lg, marginBottom: space.sm, height: 48, backgroundColor: '#fff', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 16, paddingHorizontal: 14 },
  searchInput: { flex: 1, fontSize: 15, color: '#0F172A', paddingVertical: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#F1E7DF' },
  photo: { width: 84, height: 72, borderRadius: 12, backgroundColor: '#F1F5F9', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  noPhoto: { fontSize: 12, fontWeight: '800', color: '#CBD5E1' },
  qtyTag: { position: 'absolute', top: 4, left: 4, minWidth: 22, height: 22, borderRadius: 11, backgroundColor: '#0F172A', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  qtyTagText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  rowName: { fontSize: 16, fontWeight: '800', color: '#0F172A' },
  price: { fontSize: 15, fontWeight: '700', color: '#1E293B', marginTop: 4 },
  note: { fontSize: 12, color: '#C2410C', marginTop: 2, fontWeight: '600' },
  plus: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#D97706', alignItems: 'center', justifyContent: 'center' },
  itemName: { fontSize: 13, fontWeight: '600', color: colors.text, minHeight: 34 },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space.lg, paddingVertical: space.md },
  cartBtn: { height: 56, borderRadius: 16, backgroundColor: '#D97706', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, gap: 10, elevation: 6 },
  cartText: { flex: 1, color: '#fff', fontSize: 16, fontWeight: '700' },
  cartTotal: { color: '#fff', fontSize: 17, fontWeight: '800' },
  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.5)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.surface, padding: space.lg, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  variant: { minHeight: TOUCH + 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: colors.border },
});
