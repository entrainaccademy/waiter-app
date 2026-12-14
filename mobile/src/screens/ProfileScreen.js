import React, { useLayoutEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Circle, Rect } from 'react-native-svg';
import { useAuth } from '../context/AuthContext.js';
import { useData } from '../context/DataContext.js';
import { Button } from '../components/ui.js';
import { decodeClaims } from '../services/authService.js';
import { getToken } from '../services/session.js';
import { colors, space } from '../theme/index.js';

const BROWN = '#3B1D10';
const INK = '#1E293B';

const Ico = ({ children, color = INK, size = 24 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">{children}</Svg>
);

const initials = (name) =>
  String(name || 'W').trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() || '').join('') || 'W';

export default function ProfileScreen({ navigation }) {
  const { user, logout } = useAuth();
  const { live, online } = useData();
  const [busy, setBusy] = useState(false);

  // Showcase 'My Profile' top bar: back arrow + title on the brown bar.
  useLayoutEffect(() => {
    navigation.setOptions({
      headerTitleAlign: 'left',
      headerTitle: () => <Text style={{ color: '#fff', fontSize: 20, fontWeight: '700' }}>My Profile</Text>,
      headerLeft: () => (
        <Pressable onPress={() => navigation.goBack()} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back" style={{ marginLeft: 16, marginRight: 6 }}>
          <Ico color="#fff"><Path d="M19 12H5M12 19l-7-7 7-7" /></Ico>
        </Pressable>
      ),
      headerRight: () => null,
    });
  }, [navigation]);

  // JWT expiry for DISPLAY only (the server decides validity; sessions last at most 12 h).
  const expires = useMemo(() => {
    const c = decodeClaims(getToken());
    return c?.exp ? new Date(c.exp * 1000) : null;
  }, [user]);

  const confirmLogout = () =>
    Alert.alert('Sign out', 'Sign out of this device?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: async () => { setBusy(true); await logout(); } },
    ]);

  const rows = [
    user?.email ? { key: 'email', label: 'Email', value: user.email, icon: <><Rect x="3" y="5" width="18" height="14" rx="2" /><Path d="M3 7l9 6 9-6" /></> } : null,
    { key: 'shop', label: 'Restaurant', value: user?.shopName || '-', icon: <><Path d="M3 10l1.5-5h15L21 10M4 10v10h16V10M9 20v-6h6v6" /></> },
    user?.branch ? { key: 'branch', label: 'Branch', value: user.branch, icon: <><Path d="M12 21s7-6.2 7-11a7 7 0 0 0-14 0c0 4.8 7 11 7 11z" /><Circle cx="12" cy="10" r="2.5" /></> } : null,
  ].filter(Boolean);

  const conn = !online ? 'Offline' : live.healthy ? 'Live' : 'Reconnecting';
  const connColor = !online ? colors.danger : live.healthy ? '#15803D' : '#B45309';

  return (
    <View style={{ flex: 1, backgroundColor: BROWN }}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }}>
        <View style={styles.avatarWrap}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initials(user?.name)}</Text>
          </View>
        </View>
        <View style={styles.sheet}>
          <Text style={styles.name}>{user?.name}</Text>
          <View style={styles.pill}><Text style={styles.pillText}>Waiter</Text></View>

          <View style={styles.card}>
            {rows.map((r, i) => (
              <View key={r.key} style={[styles.row, i > 0 && styles.rowDiv]}>
                <View style={styles.rowIcon}><Ico>{r.icon}</Ico></View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowLabel}>{r.label}</Text>
                  <Text style={styles.rowValue} numberOfLines={2}>{r.value}</Text>
                </View>
              </View>
            ))}
          </View>

          <View style={styles.card}>
            <View style={styles.row}>
              <View style={styles.rowIcon}><Ico><Path d="M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 19.5h.01" /></Ico></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowLabel}>Connection</Text>
                <Text style={[styles.rowValue, { color: connColor }]}>{conn}</Text>
              </View>
            </View>
            {expires ? (
              <View style={[styles.row, styles.rowDiv]}>
                <View style={styles.rowIcon}><Ico><Circle cx="12" cy="12" r="9" /><Path d="M12 7v5l3 2" /></Ico></View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowLabel}>Session valid until</Text>
                  <Text style={styles.rowValue}>{expires.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
                </View>
              </View>
            ) : null}
          </View>
          <Text style={styles.note}>Sessions last up to 12 hours. After that you need to sign in again.</Text>

          <Button title="Sign out" variant="danger" onPress={confirmLogout} loading={busy} style={{ marginTop: space.lg }} />
          <View style={{ height: space.xl }} />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  avatarWrap: { height: 70, backgroundColor: BROWN },
  avatar: { position: 'absolute', alignSelf: 'center', bottom: -52, zIndex: 2, width: 112, height: 112, borderRadius: 56, backgroundColor: colors.primary, borderWidth: 4, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontSize: 40, fontWeight: '800' },
  sheet: { flexGrow: 1, backgroundColor: '#FFFBF7', borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 66, paddingHorizontal: space.lg, alignItems: 'stretch' },
  name: { fontSize: 26, fontWeight: '800', color: '#0F172A', textAlign: 'center' },
  pill: { alignSelf: 'center', backgroundColor: '#FFE4CC', borderRadius: 18, paddingHorizontal: 22, paddingVertical: 6, marginTop: 10, marginBottom: space.xl },
  pillText: { color: '#3B1D10', fontSize: 15, fontWeight: '700' },
  card: { backgroundColor: '#fff', borderRadius: 18, paddingHorizontal: space.lg, marginBottom: space.md, shadowColor: '#7C2D12', shadowOpacity: 0.08, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, gap: 16 },
  rowDiv: { borderTopWidth: 1, borderTopColor: '#F1F5F9' },
  rowIcon: { width: 32, alignItems: 'center' },
  rowLabel: { fontSize: 14, color: '#475569' },
  rowValue: { fontSize: 16, fontWeight: '700', color: '#0F172A', marginTop: 1 },
  note: { fontSize: 12, color: '#64748B', textAlign: 'center', marginTop: 4 },
});
