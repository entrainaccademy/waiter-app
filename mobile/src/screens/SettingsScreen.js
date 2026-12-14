import React, { useLayoutEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Circle, Rect } from 'react-native-svg';
import { useAuth } from '../context/AuthContext.js';
import { api } from '../services/api.js';
import appJson from '../../app.json';

const BROWN = '#3B1D10';
const INK = '#1E293B';

const Ico = ({ children, color = INK, size = 24 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">{children}</Svg>
);

export default function SettingsScreen({ navigation }) {
  const { user, logout } = useAuth();
  const [busy, setBusy] = useState(false);
  const version = appJson?.expo?.version || '1.0.0';

  // Showcase 'Settings' top bar: back arrow + title.
  useLayoutEffect(() => {
    navigation.setOptions({
      headerTitleAlign: 'left',
      headerTitle: () => <Text style={{ color: '#fff', fontSize: 20, fontWeight: '700' }}>Settings</Text>,
      headerLeft: () => (
        <Pressable onPress={() => navigation.navigate('Home')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back to home" style={{ marginLeft: 16, marginRight: 6 }}>
          <Ico color="#fff"><Path d="M19 12H5M12 19l-7-7 7-7" /></Ico>
        </Pressable>
      ),
      headerRight: () => null,
    });
  }, [navigation]);

  const soon = (what) => () => Alert.alert(what, 'This is not available in the waiter app yet.');

  // Uses the existing NexPOS reset flow: a single-use link is emailed to the signed-in waiter.
  const changePassword = () => {
    if (!user?.email) return Alert.alert('Change Password', 'No email address is on this account.');
    Alert.alert('Change Password', `Send a password reset link to ${user.email}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Send link',
        onPress: async () => {
          try {
            await api.forgotPassword(user.email);
            Alert.alert('Check your email', 'If the account is active, a reset link has been sent. It works once and expires in 15 minutes.');
          } catch (e) {
            Alert.alert('Could not send', e?.kind === 'network' ? 'No internet connection.' : e?.message || 'Please try again.');
          }
        },
      },
    ]);
  };

  const confirmLogout = () =>
    Alert.alert('Logout', 'Sign out of this device?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Logout', style: 'destructive', onPress: async () => { setBusy(true); await logout(); } },
    ]);

  const items = [
    { key: 'profile', label: 'My Profile', onPress: () => navigation.navigate('Profile'), icon: <><Circle cx="12" cy="8" r="4" /><Path d="M4 21a8 8 0 0 1 16 0" /></> },
    { key: 'pw', label: 'Change Password', onPress: changePassword, icon: <><Rect x="5" y="11" width="14" height="10" rx="2" /><Path d="M8 11V7a4 4 0 0 1 8 0v4" /></> },
    { key: 'prefs', label: 'App Preferences', onPress: soon('App Preferences'), soon: true, icon: <><Circle cx="12" cy="12" r="3" /><Path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></> },
    { key: 'printer', label: 'Printer Settings', onPress: soon('Printer Settings'), soon: true, icon: <><Path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" /><Rect x="6" y="14" width="12" height="7" /></> },
    { key: 'sound', label: 'Sound & Alerts', onPress: soon('Sound & Alerts'), soon: true, icon: <><Path d="M11 5 6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" /></> },
    { key: 'lang', label: 'Language', right: 'English', onPress: soon('Language'), soon: true, icon: <><Circle cx="12" cy="12" r="9" /><Path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></> },
    { key: 'about', label: 'About App', right: `v${version}`, onPress: () => Alert.alert('NexPOS Waiter', `Version ${version}\nWaiter app for NexPOS.`), icon: <><Circle cx="12" cy="12" r="9" /><Path d="M12 11v5M12 8h.01" /></> },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: BROWN }}>
      <ScrollView style={styles.sheet} contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
        <View style={styles.card}>
          {items.map((it, i) => (
            <Pressable key={it.key} onPress={it.onPress} accessibilityRole="button" style={({ pressed }) => [styles.row, i > 0 && styles.div, pressed && { backgroundColor: '#FFF7ED' }]}>
              <View style={styles.icon}><Ico>{it.icon}</Ico></View>
              <Text style={styles.label}>{it.label}</Text>
              {it.soon ? <Text style={styles.soon}>Soon</Text> : null}
              {it.right ? <Text style={styles.right}>{it.right}</Text> : null}
              {!it.right ? <Ico color="#64748B" size={20}><Path d="M9 6l6 6-6 6" /></Ico> : null}
            </Pressable>
          ))}
        </View>

        <Pressable onPress={confirmLogout} disabled={busy} accessibilityRole="button" style={({ pressed }) => [styles.card, styles.logout, pressed && { opacity: 0.85 }, busy && { opacity: 0.5 }]}>
          <View style={styles.icon}><Ico color="#DC2626"><Path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" /></Ico></View>
          <Text style={[styles.label, { color: '#DC2626' }]}>Logout</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: '#FFFBF7', borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  card: { backgroundColor: '#fff', borderRadius: 16, borderWidth: 1, borderColor: '#F1E7DF', overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 60, paddingHorizontal: 16, gap: 14 },
  div: { borderTopWidth: 1, borderTopColor: '#F1E7DF' },
  icon: { width: 30, alignItems: 'center' },
  label: { flex: 1, fontSize: 16, fontWeight: '600', color: '#0F172A' },
  right: { fontSize: 14, color: '#64748B' },
  soon: { fontSize: 10, fontWeight: '700', color: '#C2410C', backgroundColor: '#FFEDD5', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8, overflow: 'hidden' },
  logout: { flexDirection: 'row', alignItems: 'center', minHeight: 60, paddingHorizontal: 16, gap: 14, marginTop: 16 },
});
