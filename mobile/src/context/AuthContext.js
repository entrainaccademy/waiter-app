import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { authService } from '../services/authInstance.js';
import { onAuthRejected, resetAuthEvents } from '../services/authEvents.js';
import { connectSocket, disconnectSocket, onSocketAuthRejected } from '../services/socket.js';
import { getToken } from '../services/session.js';
import { NotWaiterError } from '../services/authService.js';
import { ApiError, userMessage } from '../domain/errors.js';
import { IS_CONFIGURED } from '../config/env.js';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  // status: booting | signedOut | signedIn | offline (token kept, server unreachable at start)
  const [status, setStatus] = useState('booting');
  const [user, setUser] = useState(null);
  const [notice, setNotice] = useState('');
  const confirming = useRef(false);

  const enterSignedIn = useCallback((token, u) => {
    setUser(u);
    setStatus('signedIn');
    connectSocket(token); // only after /auth/me succeeded
  }, []);

  const boot = useCallback(async () => {
    if (!IS_CONFIGURED) {
      setStatus('signedOut');
      return;
    }
    setStatus('booting');
    const r = await authService.restore();
    if (r.status === 'signedIn') enterSignedIn(r.token, r.user);
    else if (r.status === 'offline') {
      setUser(r.user);
      setStatus('offline');
    } else {
      setUser(null);
      setStatus('signedOut');
      if (r.reason === 'expired') setNotice('Your session has expired. Please sign in again.');
      if (r.reason === 'not-waiter') setNotice('This app is for waiter accounts only.');
    }
  }, [enterSignedIn]);

  useEffect(() => {
    boot();
  }, [boot]);

  const signOutLocal = useCallback((message) => {
    disconnectSocket();
    setUser(null);
    setStatus('signedOut');
    setNotice(message || '');
  }, []);

  const login = useCallback(
    async (email, password) => {
      resetAuthEvents();
      try {
        const { token, user: u } = await authService.login(email, password);
        setNotice('');
        enterSignedIn(token, u);
        return { ok: true };
      } catch (e) {
        if (e instanceof NotWaiterError) return { ok: false, message: e.message };
        if (e instanceof ApiError && e.kind === 'auth') return { ok: false, message: 'Invalid email or password.' };
        return { ok: false, message: userMessage(e) };
      }
    },
    [enterSignedIn]
  );

  const logout = useCallback(async () => {
    disconnectSocket();
    const r = await authService.logout();
    signOutLocal(
      r.revoked ? '' : 'You were signed out on this device, but the server could not confirm the session was ended.'
    );
  }, [signOutLocal]);

  // A single 401 / socket rejection is never trusted blindly: confirm with GET /auth/me first.
  const handleRejected = useCallback(async () => {
    if (confirming.current || !getToken()) return;
    confirming.current = true;
    try {
      const verdict = await authService.confirmSession();
      if (verdict === 'invalid') {
        await authService.logout().catch(() => {});
        signOutLocal('Your session has ended. Please sign in again.');
      }
    } finally {
      confirming.current = false;
    }
  }, [signOutLocal]);

  useEffect(() => {
    const a = onAuthRejected(handleRejected);
    const b = onSocketAuthRejected(handleRejected);
    return () => {
      a();
      b();
    };
  }, [handleRejected]);

  const value = useMemo(() => ({ status, user, notice, login, logout, retryBoot: boot, clearNotice: () => setNotice('') }), [status, user, notice, login, logout, boot]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
