// Auth flow built on the EXISTING NexPOS authentication (POST /auth/login, GET /auth/me, POST /auth/logout).
// There is no second auth system. The backend decides the role; this app additionally refuses anything but
// `waiter` (the backend re-checks the role on every protected request, so local state alone grants nothing).

import { ApiError } from '../domain/errors.js';

export const WAITER_ROLE = 'waiter';
export const NOT_WAITER_MESSAGE = 'This app is for waiter accounts only. Please use the NexPOS web app.';

export class NotWaiterError extends Error {
  constructor() {
    super(NOT_WAITER_MESSAGE);
    this.name = 'NotWaiterError';
  }
}

export function isWaiter(user) {
  return String(user?.role || '').toLowerCase() === WAITER_ROLE;
}

export function minimalUser(u) {
  return {
    id: String(u.id),
    name: String(u.name || ''),
    email: String(u.email || ''),
    role: String(u.role || '').toLowerCase(),
    tenantId: String(u.tenantId || ''),
    shopName: String(u.shopName || ''),
    branch: String(u.branch || ''),
  };
}

// Decode JWT payload for DISPLAY bookkeeping only (expiry, ids). Never used for authorisation.
export function decodeClaims(token, atobImpl = globalThis.atob) {
  try {
    const part = String(token).split('.')[1];
    if (!part) return null;
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=');
    return JSON.parse(atobImpl(b64));
  } catch {
    return null;
  }
}

export function createAuthService({ api, tokenStore, session, abortAll }) {
  async function verify(token, expectId) {
    session.setToken(token);
    const me = await api.me();
    const user = minimalUser(me.user || {});
    if (!user.id || !user.tenantId) throw new ApiError({ kind: 'server', message: 'Invalid profile response.' });
    if (expectId && user.id !== expectId) throw new ApiError({ kind: 'auth', status: 401, message: 'Identity mismatch.' });
    if (!isWaiter(user)) throw new NotWaiterError();
    return user;
  }

  async function revokeQuietly(token) {
    try {
      session.setToken(token);
      await api.logout();
    } catch {
      /* best effort */
    } finally {
      session.setToken(null);
    }
  }

  async function login(email, password) {
    const res = await api.login(String(email).trim(), String(password));
    const token = res.token;
    const loginUser = res.user || {};
    if (!token || !loginUser.id) throw new ApiError({ kind: 'server', message: 'Invalid login response.' });
    if (!isWaiter({ role: loginUser.role || res.role })) {
      await revokeQuietly(token); // do not leave a live session behind for a non-waiter account
      throw new NotWaiterError();
    }
    let user;
    try {
      user = await verify(token, String(loginUser.id));
    } catch (e) {
      await revokeQuietly(token);
      throw e;
    }
    await tokenStore.saveSession(token, user);
    return { token, user };
  }

  // Cold start. Network/5xx keeps the stored token (returns offline); 401/403/non-waiter wipes it.
  async function restore() {
    const stored = await tokenStore.loadSession();
    if (!stored) return { status: 'signedOut' };
    try {
      const user = await verify(stored.token, String(stored.user?.id || ''));
      return { status: 'signedIn', token: stored.token, user };
    } catch (e) {
      if (e instanceof NotWaiterError || (e instanceof ApiError && (e.kind === 'auth' || e.kind === 'forbidden'))) {
        session.setToken(null);
        await tokenStore.clearSession();
        return { status: 'signedOut', reason: e instanceof NotWaiterError ? 'not-waiter' : 'expired' };
      }
      return { status: 'offline', token: stored.token, user: stored.user };
    }
  }

  // Confirm after a 401 / socket rejection. Only a confirmed 401/403 signs the user out.
  async function confirmSession() {
    try {
      await api.me();
      return 'valid';
    } catch (e) {
      if (e instanceof ApiError && (e.kind === 'auth' || e.kind === 'forbidden')) return 'invalid';
      return 'unknown';
    }
  }

  // Always signs out locally. Reports whether the server revoked the session.
  async function logout() {
    let revoked = false;
    let reason = '';
    try {
      await api.logout();
      revoked = true;
    } catch (e) {
      if (e instanceof ApiError && e.kind === 'auth') revoked = true; // already invalid
      else reason = e instanceof ApiError ? e.kind : 'unknown';
    }
    abortAll?.();
    session.setToken(null);
    await tokenStore.clearSession();
    return { revoked, reason };
  }

  return { login, restore, logout, confirmSession };
}
