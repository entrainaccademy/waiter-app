import React, { useMemo, useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { useAuth } from '../context/AuthContext.js';
import { useData } from '../context/DataContext.js';
import { Button, Card, Row } from '../components/ui.js';
import { decodeClaims } from '../services/authService.js';
import { getToken } from '../services/session.js';
import { colors, font, space } from '../theme/index.js';

export default function ProfileScreen() {
  const { user, logout } = useAuth();
  const { live, online } = useData();
  const [busy, setBusy] = useState(false);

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

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: space.lg, gap: space.md }}>
      <Card style={{ gap: space.md }}>
        <Text style={font.title}>{user?.name}</Text>
        <Row left="Role" right="Waiter" />
        {user?.email ? <Row left="Email" right={user.email} /> : null}
        <Row left="Restaurant" right={user?.shopName || '-'} />
        {user?.branch ? <Row left="Branch" right={user.branch} /> : null}
      </Card>
      <Card style={{ gap: space.md }}>
        <Row left="Connection" right={!online ? 'Offline' : live.healthy ? 'Live' : 'Reconnecting'} />
        {expires ? <Row left="Session valid until" right={expires.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} /> : null}
        <Text style={font.small}>Sessions last up to 12 hours. After that you need to sign in again.</Text>
      </Card>
      <Button title="Sign out" variant="danger" onPress={confirmLogout} loading={busy} />
      <View style={{ height: space.xl }} />
    </ScrollView>
  );
}
