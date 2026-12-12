// One authenticated Socket.IO connection to the EXISTING NexPOS server (default namespace, default path).
// The server places the socket in room `tenant:<tenantId>` itself; this client NEVER emits anything.
// A single `onAny` binding fans out to subscriber sets, so screens mounting/unmounting can never duplicate
// listeners on the socket. Healthy = connected AND `realtime:ready` received.
//
// Reconnection:
//  - transport drops: socket.io's own reconnection (exponential backoff + jitter, unlimited attempts).
//  - SERVER-initiated disconnects ('io server disconnect': authorization sweep, revoke, restart handshake rejection)
//    are NOT retried by socket.io, so we schedule our own backoff reconnect.
//  - auth rejections are reported to the app (which confirms the session with /auth/me and signs out if truly
//    invalid) but never permanently stop the socket unless the server says the session/account is gone.
//  - resumeSocket() (app foreground / network restored) reconnects immediately when not connected.

import { io } from 'socket.io-client';
import { SOCKET_URL } from '../config/env.js';

const AUTH_REJECT = /^(Unauthorized|Forbidden)/;
const STOP_CODES = ['SESSION_REVOKED', 'ACCOUNT_REVOKED', 'TOKEN_EXPIRED', 'SHOP_NOT_ACTIVE', 'SHOP_DEACTIVATED'];
const REJECT_NOTIFY_MIN_MS = 60000;

export const BACKOFF = { base: 1000, max: 30000, factor: 2, jitter: 0.3 };

// Exponential backoff with +/- jitter: attempt 0 -> ~1 s, 1 -> ~2 s ... capped at 30 s.
export function backoffDelay(attempt, rand = Math.random, cfg = BACKOFF) {
  const raw = Math.min(cfg.max, cfg.base * cfg.factor ** Math.max(0, attempt));
  const spread = raw * cfg.jitter;
  return Math.max(0, Math.round(raw - spread + rand() * spread * 2));
}

let socket = null;
let currentToken = null;
let retryTimer = null;
let retryAttempt = 0;
let lastRejectNotice = 0;
const eventListeners = new Map(); // event -> Set<fn>
const statusListeners = new Set();
const rejectListeners = new Set();
// state: idle (no socket) | connecting | connected | reconnecting
let status = { connected: false, healthy: false, state: 'idle', attempt: 0, lastEventAt: 0 };

function setStatus(patch) {
  const next = { ...status, ...patch };
  // lastEventAt alone must not re-render every consumer on every socket event
  const changed = ['connected', 'healthy', 'state', 'attempt'].some((k) => next[k] !== status[k]);
  status = next;
  if (!changed) return;
  for (const fn of statusListeners) fn(status);
}

export const getSocketStatus = () => status;

export function onSocketStatus(fn) {
  statusListeners.add(fn);
  fn(status);
  return () => statusListeners.delete(fn);
}

export function onSocketAuthRejected(fn) {
  rejectListeners.add(fn);
  return () => rejectListeners.delete(fn);
}

export function onSocketEvent(event, fn) {
  if (!eventListeners.has(event)) eventListeners.set(event, new Set());
  eventListeners.get(event).add(fn);
  return () => eventListeners.get(event)?.delete(fn);
}

function clearRetry() {
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
}

// Our own backoff reconnect, used where socket.io will not retry by itself. Single timer = no duplicate connects.
function scheduleReconnect() {
  if (!socket || retryTimer) return;
  const delay = backoffDelay(retryAttempt);
  retryAttempt += 1;
  setStatus({ state: 'reconnecting', attempt: retryAttempt });
  retryTimer = setTimeout(() => {
    retryTimer = null;
    if (socket && !socket.connected && !socket.active) socket.connect();
  }, delay);
}

function notifyReject(reason) {
  const now = Date.now();
  if (now - lastRejectNotice < REJECT_NOTIFY_MIN_MS) return;
  lastRejectNotice = now;
  for (const fn of rejectListeners) fn(reason);
}

function stopForAuth(reason) {
  if (!socket) return;
  clearRetry();
  socket.io.opts.reconnection = false;
  socket.disconnect();
  setStatus({ connected: false, healthy: false, state: 'idle' });
  for (const fn of rejectListeners) fn(reason);
}

export function connectSocket(token) {
  if (!token || !SOCKET_URL) return;
  if (socket && currentToken === token) {
    if (!socket.connected && !socket.active) socket.connect();
    return;
  }
  disconnectSocket();
  currentToken = token;
  retryAttempt = 0;
  setStatus({ state: 'connecting', attempt: 0 });
  socket = io(SOCKET_URL, {
    auth: { token },
    // Polling FIRST, then try to upgrade to websocket. React Native Android adds an `Origin` header to WebSockets
    // (not to XHR polling); the backend's CORS check rejects that origin (HTTP 400 "websocket error"), and
    // socket.io does not fall back to polling when websocket is tried first. Polling-first connects reliably and
    // upgrades when the server allows it. Authentication is unchanged (JWT in the handshake).
    transports: ['polling', 'websocket'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: BACKOFF.base,
    reconnectionDelayMax: BACKOFF.max,
    randomizationFactor: BACKOFF.jitter,
    timeout: 15000,
    autoConnect: true,
  });

  socket.on('connect', () => {
    clearRetry();
    retryAttempt = 0;
    setStatus({ connected: true, state: 'connected', attempt: 0 });
  });
  socket.on('disconnect', (reason) => {
    setStatus({ connected: false, healthy: false, state: 'reconnecting' });
    // 'io server disconnect' (authorization sweep, revoke, ...): socket.io will NOT reconnect -> we do.
    if (reason === 'io server disconnect') scheduleReconnect();
  });
  socket.on('connect_error', (err) => {
    setStatus({ connected: false, healthy: false, state: 'reconnecting' });
    if (AUTH_REJECT.test(String(err?.message || ''))) {
      // Let the app confirm the session. A valid session keeps retrying with backoff (transient DB/session hiccups).
      notifyReject(String(err.message));
    }
    // Transport failures: socket.io keeps retrying itself (socket.active). A handshake DENIED by server middleware
    // ('Unauthorized...', 'Service unavailable' during a DB outage) is NOT retried by socket.io -> our own backoff.
    // Never a logout from here: the app confirms the session separately.
    if (!socket.active) scheduleReconnect();
  });
  socket.on('realtime:ready', () => {
    setStatus({ healthy: true, lastEventAt: Date.now() });
  });
  socket.on('realtime:error', (p) => {
    const code = p?.code;
    setStatus({ healthy: false });
    if (STOP_CODES.includes(code)) stopForAuth(code);
  });
  socket.onAny((event, payload) => {
    status.lastEventAt = Date.now();
    const set = eventListeners.get(event);
    if (set) for (const fn of set) { try { fn(payload, event); } catch { /* handler errors must not break the stream */ } }
  });
}

// App returned to the foreground or the network came back: reconnect now instead of waiting for the next backoff tick.
export function resumeSocket() {
  if (!socket || !currentToken) return;
  if (socket.connected) return;
  clearRetry();
  retryAttempt = 0;
  setStatus({ state: 'reconnecting', attempt: 0 });
  if (!socket.active) socket.connect(); // socket.active => socket.io is already mid-retry; connect() would duplicate
  else {
    // a retry may be sleeping in a long backoff: restart it now (still one socket, one manager)
    socket.disconnect();
    socket.connect();
  }
}

export function disconnectSocket() {
  clearRetry();
  retryAttempt = 0;
  if (socket) {
    socket.removeAllListeners();
    socket.offAny();
    socket.disconnect();
    socket = null;
  }
  currentToken = null;
  setStatus({ connected: false, healthy: false, state: 'idle', attempt: 0 });
}
