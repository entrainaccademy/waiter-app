import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Pressable, Text, View } from 'react-native';
import { NavigationContainer, DefaultTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useAuth } from '../context/AuthContext.js';
import { useData } from '../context/DataContext.js';
import { DataProvider } from '../context/DataContext.js';
import { CartProvider } from '../context/CartContext.js';
import LoginScreen from '../screens/LoginScreen.js';
import DashboardScreen from '../screens/DashboardScreen.js';
import TablesScreen from '../screens/TablesScreen.js';
import OrdersScreen from '../screens/OrdersScreen.js';
import ProfileScreen from '../screens/ProfileScreen.js';
import MenuScreen from '../screens/MenuScreen.js';
import CartScreen from '../screens/CartScreen.js';
import OrderDetailScreen from '../screens/OrderDetailScreen.js';
import { Button, Centered } from '../components/ui.js';
import { Logo, TabIcon, RefreshIcon } from '../components/Brand.js';
import { colors, font, space } from '../theme/index.js';

const Stack = createNativeStackNavigator();
const Tabs = createBottomTabNavigator();

const navTheme = { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: colors.bg, primary: colors.primary, card: colors.surface, text: colors.text, border: colors.border } };

function HeaderRight() {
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
        style={({ pressed }) => ({ width: 38, height: 38, borderRadius: 19, borderWidth: 1, borderColor: busy || pressed ? colors.primaryBorder : colors.border, backgroundColor: busy || pressed ? colors.primarySoft : colors.surface, alignItems: 'center', justifyContent: 'center', marginRight: 8 })}
      >
        <Animated.View style={{ transform: [{ rotate }] }}>
          <RefreshIcon color={busy ? colors.primary : '#475569'} />
        </Animated.View>
      </Pressable>
      <StaffChip />
    </View>
  );
}

function StaffChip() {
  const { user } = useAuth();
  return (
    <View style={{ marginRight: 12, maxWidth: 150, borderWidth: 1, borderColor: colors.border, borderRadius: 4, paddingHorizontal: 8, paddingVertical: 3 }}>
      <Text numberOfLines={1} style={{ fontSize: 12, color: colors.textMuted }}>Staff: <Text style={{ fontWeight: '700', color: colors.text }}>{user?.name || 'Waiter'}</Text></Text>
    </View>
  );
}

function MainTabs() {
  return (
    <Tabs.Navigator
      screenOptions={({ route }) => ({
        headerStyle: { backgroundColor: colors.surface },
        headerTitleStyle: { fontWeight: '700' },
        headerTitle: () => <Logo />,
        headerTitleAlign: 'left',
        headerRight: () => <HeaderRight />,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarLabelStyle: { fontSize: 12, fontWeight: '700' },
        tabBarIcon: ({ color, size }) => <TabIcon name={route.name} color={color} size={size} />,
        tabBarStyle: { height: 64, paddingTop: 6, paddingBottom: 8, borderTopColor: colors.border },
      })}
    >
      <Tabs.Screen name="Home" component={DashboardScreen} options={{ title: 'Home', tabBarLabel: 'Home' }} />
      <Tabs.Screen name="Tables" component={TablesScreen} options={{ tabBarLabel: 'Tables' }} />
      <Tabs.Screen name="Orders" component={OrdersScreen} options={{ tabBarLabel: 'Orders' }} />
      <Tabs.Screen name="Profile" component={ProfileScreen} options={{ tabBarLabel: 'Profile' }} />
    </Tabs.Navigator>
  );
}

// Authenticated area. Mounted only while signed in and keyed by user id, so every in-memory cache,
// draft cart and listener is discarded on sign-out or user change (no cross-user / cross-shop leakage).
function AppStack({ user }) {
  return (
    <DataProvider key={user.id}>
      <CartProvider>
        <Stack.Navigator screenOptions={{ headerStyle: { backgroundColor: colors.surface }, headerTitleStyle: { fontWeight: '700' } }}>
          <Stack.Screen name="Main" component={MainTabs} options={{ headerShown: false }} />
          <Stack.Screen name="Menu" component={MenuScreen} options={{ title: 'Menu' }} />
          <Stack.Screen name="Cart" component={CartScreen} options={{ title: 'Review order' }} />
          <Stack.Screen name="OrderDetail" component={OrderDetailScreen} options={{ title: 'Order' }} />
        </Stack.Navigator>
      </CartProvider>
    </DataProvider>
  );
}

export default function RootNavigator() {
  const { status, user, retryBoot, logout } = useAuth();

  if (status === 'booting') {
    return <Centered><ActivityIndicator size="large" color={colors.primary} /></Centered>;
  }
  if (status === 'offline') {
    return (
      <Centered>
        <Text style={[font.h2, { textAlign: 'center' }]}>Cannot reach the server</Text>
        <Text style={[font.small, { textAlign: 'center', marginVertical: space.md }]}>
          You are still signed in. Check the restaurant Wi-Fi and try again.
        </Text>
        <Button title="Retry" onPress={retryBoot} style={{ minWidth: 200 }} />
        <Button title="Sign out" variant="ghost" onPress={logout} style={{ minWidth: 200, marginTop: space.md }} />
      </Centered>
    );
  }
  return (
    <NavigationContainer theme={navTheme}>
      {status === 'signedIn' && user ? (
        <AppStack user={user} />
      ) : (
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="Login" component={LoginScreen} />
        </Stack.Navigator>
      )}
    </NavigationContainer>
  );
}
