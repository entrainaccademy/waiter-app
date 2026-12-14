import React, { useEffect, useRef, useState } from 'react';
import { Alert, Animated, Easing, Pressable, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useAuth } from '../context/AuthContext.js';
import { useData } from '../context/DataContext.js';
import { RefreshIcon } from './Brand.js';
import { colors } from '../theme/index.js';

export function HeaderRight() {
  const { refreshAll, loading } = useData();
  const spin = useRef(new Animated.Value(0)).current;
  const [tapped, setTapped] = useState(false); // guarantees at least one full turn even if the refresh is instant
  const busy = loading || tapped;

  useEffect(() => {
    if (!busy) return undefined;
    spin.setValue(0);
    const loop = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 700, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    const t = setTimeout(() => setTapped(false), 700);
    return () => { clearTimeout(t); loop.stop(); };
  }, [busy, spin]);

  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <Pressable
        onPress={() => { if (busy) return; setTapped(true); refreshAll(); }}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={busy ? 'Refreshing' : 'Refresh tables and orders'}
        hitSlop={6}
        style={({ pressed }) => ({ width: 38, height: 38, borderRadius: 19, borderWidth: 1, borderColor: 'rgba(253,186,116,0.35)', backgroundColor: busy || pressed ? 'rgba(249,115,22,0.35)' : 'rgba(255,255,255,0.10)', alignItems: 'center', justifyContent: 'center', marginRight: 14 })}
      >
        <Animated.View style={{ transform: [{ rotate }] }}>
          <RefreshIcon color={busy ? '#FDBA74' : '#FFFFFF'} />
        </Animated.View>
      </Pressable>
    </View>
  );
}

// Brown top bar: orange logo tile, "NexPOS Waiter" and the restaurant name (same as the showcase).
export function BrandTitle() {
  const { user } = useAuth();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <View style={{ width: 38, height: 38, borderRadius: 10, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginRight: 10 }}>
        <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M7 3v7a2 2 0 0 0 2 2v9M11 3v7a2 2 0 0 1-2 2M9 3v6" />
          <Path d="M17 21V3c-2.2 1-3.5 3.5-3.5 7 0 1.7.6 2.5 1.5 3h2" />
        </Svg>
      </View>
      <View style={{ maxWidth: 190 }}>
        <Text style={{ color: '#fff', fontSize: 16, fontWeight: '800' }}>NexPOS Waiter</Text>
        {user?.shopName ? <Text numberOfLines={1} style={{ color: '#FDBA74', fontSize: 11, marginTop: 1 }}>{user.shopName}</Text> : null}
      </View>
    </View>
  );
}


// Notification bell. The backend has no notification feed, so it summarises what the waiter needs to act on
// from live table/order data (orders ready to serve). A red dot shows while something is ready.
export function BellButton({ ready = 0, preparing = 0 }) {
  const msg = ready > 0
    ? `${ready} order${ready === 1 ? ' is' : 's are'} ready to serve.${preparing ? `\n${preparing} still preparing.` : ''}`
    : preparing > 0 ? `No orders ready yet. ${preparing} preparing in the kitchen.` : 'No new notifications.';
  return (
    <Pressable
      onPress={() => Alert.alert('Notifications', msg)}
      accessibilityRole="button"
      accessibilityLabel="Notifications"
      hitSlop={6}
      style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' }}
    >
      <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
        <Path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0" />
      </Svg>
      {ready > 0 ? <View style={{ position: 'absolute', top: 7, right: 9, width: 9, height: 9, borderRadius: 5, backgroundColor: '#EF4444', borderWidth: 1.5, borderColor: '#4A2312' }} /> : null}
    </Pressable>
  );
}
