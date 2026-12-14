import React, { useMemo } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Circle } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext.js';
import { useData } from '../context/DataContext.js';
import ConnectionBanner from '../components/ConnectionBanner.js';
import { Card, ErrorState, Skeleton } from '../components/ui.js';
import { TabIcon } from '../components/Brand.js';
import { BellButton, HeaderRight } from '../components/HeaderParts.js';
import { tableCounts } from '../domain/tableStatus.js';
import { isLiveOrder } from '../domain/orders.js';
import { colors, font, radius, space } from '../theme/index.js';

const BROWN = '#3B1D10';
const INK = '#1E293B';

const Ico = ({ children, color = INK, size = 30, sw = 1.8 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">{children}</Svg>
);

export default function DashboardScreen({ navigation }) {
  const { user } = useAuth();
  const { tables, loading, error, refreshAll, lastSync } = useData();
  const insets = useSafeAreaInsets();

  const stats = useMemo(() => {
    const counts = tableCounts(tables);
    const seen = new Set();
    let active = 0;
    let preparing = 0;
    let ready = 0;
    for (const t of tables) {
      const o = t.activeOrder;
      if (!o || seen.has(o._id) || !isLiveOrder(o)) continue;
      seen.add(o._id);
      active += 1;
      if (o.orderStatus === 'PREPARING') preparing += 1;
      if (o.orderStatus === 'READY') ready += 1;
    }
    return { ...counts, active, preparing, ready };
  }, [tables]);

  const first = loading && !lastSync;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening';
  const firstName = String(user?.name || 'Waiter').trim().split(/\s+/)[0];
  const soon = (what) => () => Alert.alert(what, 'This is not available in the waiter app yet.');

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: space.xl }}
        refreshControl={<RefreshControl refreshing={loading && !!lastSync} onRefresh={refreshAll} colors={[colors.primary]} progressViewOffset={insets.top} />}
      >
        {/* Brown header: brand, restaurant, bell, greeting */}
        <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
          <View style={styles.topRow}>
            <View style={styles.brandRow}>
              <View style={styles.logo}>
                <Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="M7 3v7a2 2 0 0 0 2 2v9M11 3v7a2 2 0 0 1-2 2M9 3v6" />
                  <Path d="M17 21V3c-2.2 1-3.5 3.5-3.5 7 0 1.7.6 2.5 1.5 3h2" />
                </Svg>
              </View>
              <View style={{ flexShrink: 1 }}>
                <Text style={styles.brandName}>NexPOS Waiter</Text>
                {user?.shopName ? (
                  <View style={styles.shopRow}>
                    <Ico size={13} color="#FDBA74" sw={2}><Path d="M12 21s7-6.2 7-11a7 7 0 0 0-14 0c0 4.8 7 11 7 11z" /><Circle cx="12" cy="10" r="2.5" /></Ico>
                    <Text numberOfLines={1} style={styles.shopName}>{user.shopName}</Text>
                  </View>
                ) : null}
              </View>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <HeaderRight />
              <BellButton ready={stats.ready} preparing={stats.preparing} />
            </View>
          </View>
          <Text style={styles.hello}>{greeting}, {firstName} 👋</Text>
          <Text style={styles.sub}>Ready to take orders?</Text>
          <View style={styles.sheet} />
        </View>

        <ConnectionBanner />

        <View style={styles.body}>
          {first ? (
            <View style={{ gap: space.md, marginTop: space.xl }}>
              <Skeleton />
              <Skeleton />
              <Skeleton />
            </View>
          ) : error && !lastSync ? (
            <View style={{ marginTop: space.xl }}><ErrorState message={error} onRetry={refreshAll} /></View>
          ) : tables.length === 0 ? (
            <Card style={{ marginTop: space.xl }}>
              <Text style={font.h2}>No tables yet</Text>
              <Text style={[font.small, { marginTop: space.sm }]}>Ask your manager to add tables in NexPOS.</Text>
            </Card>
          ) : (
            <>
              {/* Wide row: New Order / Tables */}
              <View style={styles.wideRow}>
                <Pressable accessibilityRole="button" accessibilityLabel="New Order" onPress={() => navigation.navigate('Tables')}
                  style={({ pressed }) => [styles.wide, styles.widePrimary, pressed && { opacity: 0.85 }]}>
                  <View style={styles.plus}><Ico size={22} color="#fff" sw={2.6}><Path d="M12 5v14M5 12h14" /></Ico></View>
                  <Text style={styles.wideText}>New Order</Text>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Tables" onPress={() => navigation.navigate('Tables')}
                  style={({ pressed }) => [styles.wide, pressed && { opacity: 0.85 }]}>
                  <TabIcon name="Tables" color={INK} size={32} />
                  <Text style={styles.wideText}>Tables</Text>
                </Pressable>
              </View>

              {/* 2 x 2 tiles */}
              <View style={styles.grid}>
                <Tile label="Orders" onPress={() => navigation.navigate('Orders')} icon={<TabIcon name="Orders" color={INK} size={32} />} />
                <Tile label="KOT Status" badge={stats.ready} onPress={() => navigation.navigate('Orders')}
                  icon={<Ico><Path d="M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-6l-4 4v-4H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" /><Path d="M9 9.5h.01M15 9.5h.01M9.5 13c1.5 1 3.5 1 5 0" /></Ico>} />
                <Tile label="Reservations" soon onPress={soon('Reservations')}
                  icon={<Ico><Path d="M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3 10h18M8 3v4M16 3v4M8 15h.01M12 15h.01M16 15h.01" /></Ico>} />
                <Tile label="Today's Summary" soon onPress={soon("Today's Summary")}
                  icon={<Ico><Path d="M9 4h6a1 1 0 0 1 1 1v1H8V5a1 1 0 0 1 1-1zM8 6H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-2M8 12h8M8 16h5" /></Ico>} />
              </View>

              {/* Stats strip */}
              <View style={styles.strip}>
                <Pressable style={styles.stripCell} onPress={() => navigation.navigate('Orders')}>
                  <Text style={styles.stripNum}>{stats.active}</Text>
                  <Text style={styles.stripLabel}>Active Orders</Text>
                </Pressable>
                <View style={styles.stripDiv} />
                <Pressable style={styles.stripCell} onPress={() => navigation.navigate('Orders')}>
                  <Text style={styles.stripNum}>{stats.preparing}</Text>
                  <Text style={[styles.stripLabel, { color: colors.primary, fontWeight: '700' }]}>Preparing</Text>
                </Pressable>
              </View>

              {error ? <Text style={[font.small, { color: colors.danger, marginTop: space.md }]}>{error}</Text> : null}
            </>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

function Tile({ label, icon, onPress, badge, soon }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={({ pressed }) => [styles.tile, pressed && { opacity: 0.85 }]}>
      {icon}
      <Text style={styles.tileLabel}>{label}</Text>
      {badge > 0 ? <View style={styles.badge}><Text style={styles.badgeText}>{badge}</Text></View> : null}
      {soon ? <Text style={styles.soon}>Soon</Text> : null}
    </Pressable>
  );
}

const SHADOW = { shadowColor: '#7C2D12', shadowOpacity: 0.1, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 3 };

const styles = StyleSheet.create({
  header: { backgroundColor: BROWN, paddingHorizontal: space.lg, paddingBottom: 64 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brandRow: { flexDirection: 'row', alignItems: 'center', flexShrink: 1 },
  logo: { width: 46, height: 46, borderRadius: 12, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  brandName: { color: '#fff', fontSize: 18, fontWeight: '800' },
  shopRow: { flexDirection: 'row', alignItems: 'center', marginTop: 2, maxWidth: 190 },
  shopName: { color: '#FDBA74', fontSize: 12, marginLeft: 4 },
  hello: { color: '#fff', fontSize: 24, fontWeight: '800', marginTop: space.xl },
  sub: { color: '#F3DCCB', fontSize: 15, marginTop: 4 },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 28, backgroundColor: colors.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  body: { paddingHorizontal: space.lg, marginTop: -44 },
  wideRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  wide: { width: '47.8%', height: 108, borderRadius: 18, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', gap: 10, ...SHADOW },
  widePrimary: { backgroundColor: '#FFEDD5', borderWidth: 1, borderColor: colors.primaryBorder },
  plus: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  wideText: { fontSize: 15, fontWeight: '700', color: INK },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, marginTop: space.md },
  tile: { width: '47.8%', height: 108, borderRadius: 18, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', gap: 10, ...SHADOW },
  tileLabel: { fontSize: 15, fontWeight: '700', color: INK },
  badge: { position: 'absolute', top: 10, right: 12, minWidth: 22, height: 22, borderRadius: 11, backgroundColor: colors.success, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  badgeText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  soon: { position: 'absolute', top: 10, right: 12, fontSize: 10, fontWeight: '700', color: colors.primaryDark, backgroundColor: '#FFEDD5', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8, overflow: 'hidden' },
  strip: { flexDirection: 'row', backgroundColor: '#FFEDD5', borderRadius: 18, marginTop: space.lg, paddingVertical: space.lg },
  stripCell: { flex: 1, alignItems: 'center' },
  stripDiv: { width: 1, backgroundColor: '#E7C9AE', marginVertical: 4 },
  stripNum: { fontSize: 34, fontWeight: '800', color: '#111827' },
  stripLabel: { fontSize: 16, color: '#475569', marginTop: 2 },
});
