import React, { useEffect, useState } from 'react';
import { Pressable, Text } from 'react-native';
import { useData } from '../context/DataContext.js';
import { colors, space } from '../theme/index.js';

// Persistent warning when live updates are not flowing. Never claims data is current when it is not.
export default function ConnectionBanner() {
  const { live, online, refreshAll, lastSync } = useData();
  const [grace, setGrace] = useState(false); // avoid flashing during the first connect
  useEffect(() => {
    const t = setTimeout(() => setGrace(true), 5000);
    return () => clearTimeout(t);
  }, []);

  if (!online) {
    const when = lastSync ? ` Showing data from ${new Date(lastSync).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.` : '';
    return <Banner color={colors.danger} bg={colors.dangerSoft} text={`No internet connection.${when} Orders cannot be sent.`} />;
  }
  if (grace && !live.healthy) {
    // Tap = manual refresh (fallback) while the live connection retries in the background.
    return <Banner color={colors.warn} bg={colors.warnSoft} text="Reconnecting to server..." hint="Tap to refresh now" onPress={() => refreshAll()} />;
  }
  return null;
}

function Banner({ color, bg, text, hint, onPress }) {
  return (
    <Pressable onPress={onPress} accessibilityRole={onPress ? 'button' : 'text'} style={{ backgroundColor: bg, paddingVertical: space.sm, paddingHorizontal: space.lg, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm }}>
      <Text style={{ color, fontSize: 14, fontWeight: '600', flexShrink: 1 }}>{text}</Text>
      {hint ? <Text style={{ color, fontSize: 12 }}>{hint}</Text> : null}
    </Pressable>
  );
}
