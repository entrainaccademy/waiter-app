// JWT + minimal user profile live ONLY in Expo SecureStore (Android Keystore-backed). Never AsyncStorage.
// Any storage failure is treated as "signed out".
import * as SecureStore from 'expo-secure-store';

const TOKEN_KEY = 'nexpos_waiter_token';
const USER_KEY = 'nexpos_waiter_user';

export async function saveSession(token, user) {
  const minimal = { id: user.id, name: user.name, role: user.role, tenantId: user.tenantId, shopName: user.shopName };
  await SecureStore.setItemAsync(TOKEN_KEY, token);
  await SecureStore.setItemAsync(USER_KEY, JSON.stringify(minimal));
}

export async function loadSession() {
  try {
    const token = await SecureStore.getItemAsync(TOKEN_KEY);
    const raw = await SecureStore.getItemAsync(USER_KEY);
    if (!token || !raw) return null;
    return { token, user: JSON.parse(raw) };
  } catch {
    return null;
  }
}

export async function clearSession() {
  try { await SecureStore.deleteItemAsync(TOKEN_KEY); } catch { /* ignore */ }
  try { await SecureStore.deleteItemAsync(USER_KEY); } catch { /* ignore */ }
}
