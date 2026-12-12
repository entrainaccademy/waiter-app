import React, { useMemo } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../context/AuthContext.js';
import { useData } from '../context/DataContext.js';
import ConnectionBanner from '../components/ConnectionBanner.js';
import { Card, ErrorState, Skeleton } from '../components/ui.js';
import { tableCounts } from '../domain/tableStatus.js';
import { isLiveOrder } from '../domain/orders.js';
import { colors, font, space } from '../theme/index.js';

export default function DashboardScreen({ navigation }) {
  const { user } = useAuth();
  const { tables, loading, error, refreshAll, lastSync } = useData();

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

  const today = new Date().toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const first = loading && !lastSync;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ConnectionBanner />
      <ScrollView contentContainerStyle={{ padding: space.lg }} refreshControl={<RefreshControl refreshing={loading && !!lastSync} onRefresh={refreshAll} colors={[colors.primary]} />}>
        <Text style={font.title}>Welcome, {user?.name || 'Waiter'}</Text>
        <Text style={[font.small, { marginTop: space.xs }]}>{user?.shopName}</Text>
        <Text style={[font.small, { marginBottom: space.lg }]}>{today}</Text>

        {first ? (
          <View style={{ gap: space.md }}>
            <Skeleton />
            <Skeleton />
            <Skeleton />
          </View>
        ) : error && !lastSync ? (
          <ErrorState message={error} onRetry={refreshAll} />
        ) : tables.length === 0 ? (
          <Card>
            <Text style={font.h2}>No tables yet</Text>
            <Text style={[font.small, { marginTop: space.sm }]}>Ask your manager to add tables in NexPOS.</Text>
          </Card>
        ) : (
          <>
            <View style={styles.grid}>
              <Stat label="Available tables" value={stats.available} onPress={() => navigation.navigate('Tables')} />
              <Stat label="Occupied tables" value={stats.occupied} onPress={() => navigation.navigate('Tables')} />
              <Stat label="Active orders" value={stats.active} onPress={() => navigation.navigate('Orders')} />
              <Stat label="Preparing" value={stats.preparing} tone={colors.warn} onPress={() => navigation.navigate('Orders')} />
              <Stat label="Ready to serve" value={stats.ready} tone={colors.success} onPress={() => navigation.navigate('Orders')} />
              <Stat label="Total tables" value={stats.total} />
            </View>
            {error ? <Text style={[font.small, { color: colors.danger, marginTop: space.md }]}>{error}</Text> : null}
            <Text style={[font.small, { marginTop: space.lg }]}>
              Counts cover the whole restaurant floor. Pull down to refresh.
            </Text>
          </>
        )}
      </ScrollView>
    </View>
  );
}

function Stat({ label, value, tone, onPress }) {
  return (
    <Card style={styles.stat}>
      <Text accessibilityRole={onPress ? 'button' : 'text'} onPress={onPress} style={{ fontSize: 30, fontWeight: '800', color: tone || colors.text }}>{value}</Text>
      <Text style={font.small}>{label}</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  stat: { width: '47.5%', minHeight: 92, justifyContent: 'center' },
});
