import React from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer, DefaultTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useAuth } from '../context/AuthContext.js';
import { DataProvider } from '../context/DataContext.js';
import { CartProvider } from '../context/CartContext.js';
import LoginScreen from '../screens/LoginScreen.js';
import DashboardScreen from '../screens/DashboardScreen.js';
import TablesScreen from '../screens/TablesScreen.js';
import OrdersScreen from '../screens/OrdersScreen.js';
import ProfileScreen from '../screens/ProfileScreen.js';
import SettingsScreen from '../screens/SettingsScreen.js';
import MenuScreen from '../screens/MenuScreen.js';
import CartScreen from '../screens/CartScreen.js';
import OrderDetailScreen from '../screens/OrderDetailScreen.js';
import Svg, { Circle } from 'react-native-svg';
import { Button, Centered } from '../components/ui.js';
import { TabIcon } from '../components/Brand.js';
import { HeaderRight, BrandTitle } from '../components/HeaderParts.js';
import { colors, font, space } from '../theme/index.js';

const Stack = createNativeStackNavigator();
const Tabs = createBottomTabNavigator();

const BROWN = '#3B1D10';
const NAV_BG = '#FFFFFF';

const navTheme = { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: colors.bg, primary: colors.primary, card: colors.surface, text: colors.text, border: colors.border } };

function MainTabs() {
  return (
    <Tabs.Navigator
      screenOptions={({ route }) => ({
        headerStyle: { backgroundColor: BROWN, elevation: 0, shadowOpacity: 0 },
        headerTitleStyle: { fontWeight: '700', color: '#fff' },
        headerTitle: () => <BrandTitle />,
        headerTitleAlign: 'left',
        headerRight: () => <HeaderRight />,
        tabBarActiveTintColor: '#EA580C',
        tabBarInactiveTintColor: '#525252',
        tabBarLabelStyle: { fontSize: 12, fontWeight: '700' },
        tabBarIcon: ({ color, size, focused }) => (
          <View style={{ width: 54, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: focused ? '#FFEDD5' : 'transparent' }}>
            {route.name === 'More'
              ? <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}><Circle cx="5" cy="12" r="1.8" /><Circle cx="12" cy="12" r="1.8" /><Circle cx="19" cy="12" r="1.8" /></Svg>
              : <TabIcon name={route.name} color={color} size={size} />}
          </View>
        ),
        tabBarStyle: { height: 72, paddingTop: 8, paddingBottom: 10, backgroundColor: NAV_BG, borderTopWidth: 0, borderTopLeftRadius: 22, borderTopRightRadius: 22, elevation: 16 },
      })}
    >
      <Tabs.Screen name="Home" component={DashboardScreen} options={{ title: 'Home', tabBarLabel: 'Home', headerShown: false }} />
      <Tabs.Screen name="Tables" component={TablesScreen} options={{ tabBarLabel: 'Tables' }} />
      <Tabs.Screen name="Orders" component={OrdersScreen} options={{ tabBarLabel: 'Orders' }} />
      <Tabs.Screen name="More" component={SettingsScreen} options={{ tabBarLabel: 'More', title: 'Settings' }} />
    </Tabs.Navigator>
  );
}

// Authenticated area. Mounted only while signed in and keyed by user id, so every in-memory cache,
// draft cart and listener is discarded on sign-out or user change (no cross-user / cross-shop leakage).
function AppStack({ user }) {
  return (
    <DataProvider key={user.id}>
      <CartProvider>
        <StatusBar style="light" />
        <Stack.Navigator screenOptions={{ headerStyle: { backgroundColor: BROWN }, headerTintColor: '#fff', headerTitleStyle: { fontWeight: '700', color: '#fff' }, headerShadowVisible: false }}>
          <Stack.Screen name="Main" component={MainTabs} options={{ headerShown: false }} />
          <Stack.Screen name="Profile" component={ProfileScreen} options={{ title: 'My Profile' }} />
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
