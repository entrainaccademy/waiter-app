import test from 'node:test';
import assert from 'node:assert/strict';
import { createHttp } from '../src/services/http.js';
import { createAuthService, NotWaiterError, decodeClaims } from '../src/services/authService.js';
import { ApiError } from '../src/domain/errors.js';

function resp(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => { if (body === undefined) throw new Error('not json'); return body; } };
}

function mkHttp({ token = 't1', fetchImpl, onUnauthorized }) {
  const state = { token };
  const http = createHttp({ getBaseUrl: () => 'https://x.test/api', getToken: () => state.token, onUnauthorized, fetchImpl });
  return { http, state };
}

test('http: sends Bearer token and no tenant identifiers', async () => {
  let seen;
  const { http } = mkHttp({ fetchImpl: async (url, init) => { seen = { url, init }; return resp(200, { success: true }); } });
  await http.request('/tables?activeOnly=true');
  assert.equal(seen.init.headers.Authorization, 'Bearer t1');
  assert.ok(!Object.keys(seen.init.headers).some((h) => /tenant|shop/i.test(h)));
  assert.ok(!/tenant|shopId/i.test(seen.url));
});

test('http: no token => auth error without any network call', async () => {
  let called = 0;
  const { http } = mkHttp({ token: null, fetchImpl: async () => { called++; return resp(200, {}); } });
  await assert.rejects(http.request('/tables'), (e) => e.kind === 'auth');
  assert.equal(called, 0);
});

test('http: classifies errors; never retries by itself', async () => {
  let calls = 0;
  const { http } = mkHttp({ fetchImpl: async () => { calls++; return resp(500, undefined); } });
  await assert.rejects(http.request('/orders', { method: 'POST', body: {} }), (e) => e.kind === 'server' && e.status === 500);
  assert.equal(calls, 1);
  const { http: h2 } = mkHttp({ fetchImpl: async () => resp(409, { success: false, error: 'Table taken' }) });
  await assert.rejects(h2.request('/orders'), (e) => e.kind === 'conflict' && e.message === 'Table taken');
  const { http: h3 } = mkHttp({ fetchImpl: async () => resp(200, { success: false, error: 'nope' }) });
  await assert.rejects(h3.request('/x'));
});

test('http: network failure and timeout map to network/timeout', async () => {
  const { http } = mkHttp({ fetchImpl: async () => { throw new TypeError('Network request failed'); } });
  await assert.rejects(http.request('/x'), (e) => e.kind === 'network');
  const slow = mkHttp({ fetchImpl: (url, init) => new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(new Error('aborted')))) });
  await assert.rejects(slow.http.request('/x', { timeoutMs: 20 }), (e) => e.kind === 'timeout');
});

test('http: late response after the session changed is discarded (identity safety)', async () => {
  const ctx = mkHttp({ fetchImpl: async () => { ctx.state.token = 'other-user'; return resp(200, { success: true, data: ['secret-shop-data'] }); } });
  await assert.rejects(ctx.http.request('/tables'), (e) => e.kind === 'stale');
});

test('http: 401 raises the unauthorized hook (confirmation handled by caller)', async () => {
  let fired = 0;
  const { http } = mkHttp({ onUnauthorized: () => fired++, fetchImpl: async () => resp(401, { success: false, error: 'Session expired' }) });
  await assert.rejects(http.request('/tables'), (e) => e.kind === 'auth');
  assert.equal(fired, 1);
});

// ---------------- auth service ----------------
function mkAuth({ loginRes, meRes, meErr, logoutErr }) {
  const calls = [];
  const state = { token: null, saved: null, cleared: 0 };
  const api = {
    login: async () => { calls.push('login'); return loginRes; },
    me: async () => { calls.push('me'); if (meErr) throw meErr; return meRes; },
    logout: async () => { calls.push('logout'); if (logoutErr) throw logoutErr; return { success: true }; },
  };
  const tokenStore = {
    saveSession: async (t, u) => { state.saved = { t, u }; },
    loadSession: async () => state.stored || null,
    clearSession: async () => { state.cleared++; state.saved = null; },
  };
  const session = { setToken: (t) => { state.token = t; } };
  return { svc: createAuthService({ api, tokenStore, session, abortAll: () => calls.push('abort') }), calls, state };
}
const user = (role, extra = {}) => ({ id: 'u1', name: 'Asha', email: 'a@x.test', role, tenantId: 'shop_1', shopName: 'Cafe', ...extra });

test('login: valid waiter signs in, stores only minimal user, verifies via /me', async () => {
  const { svc, state, calls } = mkAuth({ loginRes: { token: 'jwt', role: 'waiter', user: user('waiter', { rawPermissions: { a: 1 }, databaseName: 'db' }) }, meRes: { user: user('waiter') } });
  const r = await svc.login('  a@x.test ', 'pw');
  assert.equal(r.user.role, 'waiter');
  assert.deepEqual(calls, ['login', 'me']);
  assert.equal(state.saved.t, 'jwt');
  assert.deepEqual(Object.keys(state.saved.u).sort(), ['branch', 'email', 'id', 'name', 'role', 'shopName', 'tenantId']);
});

for (const role of ['cashier', 'manager', 'admin', 'shopadmin', 'superadmin', 'kitchen']) {
  test(`login: ${role} is rejected and its fresh session is revoked, nothing persisted`, async () => {
    const { svc, state, calls } = mkAuth({ loginRes: { token: 'jwt', role, user: user(role) }, meRes: { user: user(role) } });
    await assert.rejects(svc.login('a@x.test', 'pw'), NotWaiterError);
    assert.deepEqual(calls, ['login', 'logout']);
    assert.equal(state.saved, null);
    assert.equal(state.token, null);
  });
}

test('login: a role downgraded between login and /me is still rejected (server is the authority)', async () => {
  const { svc, state } = mkAuth({ loginRes: { token: 'jwt', user: user('waiter') }, meRes: { user: user('manager') } });
  await assert.rejects(svc.login('a@x.test', 'pw'), NotWaiterError);
  assert.equal(state.saved, null);
});

test('login: invalid credentials surface as an auth error', async () => {
  const svc = createAuthService({
    api: { login: async () => { throw new ApiError({ kind: 'auth', status: 401, message: 'Invalid email or password.' }); } },
    tokenStore: {}, session: { setToken() {} },
  });
  await assert.rejects(svc.login('a@x.test', 'bad'), (e) => e.kind === 'auth');
});

test('restore: no stored session => signedOut; valid => signedIn', async () => {
  const a = mkAuth({ meRes: { user: user('waiter') } });
  assert.equal((await a.svc.restore()).status, 'signedOut');
  a.state.stored = { token: 'jwt', user: user('waiter') };
  assert.equal((await a.svc.restore()).status, 'signedIn');
});

test('restore: expired token (401) wipes storage; network error keeps it; non-waiter wipes', async () => {
  const exp = mkAuth({ meErr: new ApiError({ kind: 'auth', status: 401 }) });
  exp.state.stored = { token: 'jwt', user: user('waiter') };
  assert.deepEqual(await exp.svc.restore(), { status: 'signedOut', reason: 'expired' });
  assert.equal(exp.state.cleared, 1);

  const off = mkAuth({ meErr: new ApiError({ kind: 'network' }) });
  off.state.stored = { token: 'jwt', user: user('waiter') };
  assert.equal((await off.svc.restore()).status, 'offline');
  assert.equal(off.state.cleared, 0);

  const srv = mkAuth({ meErr: new ApiError({ kind: 'unavailable', status: 503 }) });
  srv.state.stored = { token: 'jwt', user: user('waiter') };
  assert.equal((await srv.svc.restore()).status, 'offline');

  const nw = mkAuth({ meRes: { user: user('cashier') } });
  nw.state.stored = { token: 'jwt', user: user('waiter') };
  assert.deepEqual(await nw.svc.restore(), { status: 'signedOut', reason: 'not-waiter' });
  assert.equal(nw.state.cleared, 1);
});

test('restore: a tampered local user id (identity swap) is rejected', async () => {
  const a = mkAuth({ meRes: { user: user('waiter', { id: 'someone-else' }) } });
  a.state.stored = { token: 'jwt', user: user('waiter') };
  assert.equal((await a.svc.restore()).status, 'signedOut');
});

test('confirmSession: only a confirmed 401/403 invalidates; network/503 does not', async () => {
  assert.equal(await mkAuth({ meRes: { user: user('waiter') } }).svc.confirmSession(), 'valid');
  assert.equal(await mkAuth({ meErr: new ApiError({ kind: 'auth', status: 401 }) }).svc.confirmSession(), 'invalid');
  assert.equal(await mkAuth({ meErr: new ApiError({ kind: 'forbidden', status: 403 }) }).svc.confirmSession(), 'invalid');
  assert.equal(await mkAuth({ meErr: new ApiError({ kind: 'network' }) }).svc.confirmSession(), 'unknown');
  assert.equal(await mkAuth({ meErr: new ApiError({ kind: 'unavailable', status: 503 }) }).svc.confirmSession(), 'unknown');
});

test('logout: always clears locally; reports when the server could not confirm', async () => {
  const ok = mkAuth({});
  assert.deepEqual(await ok.svc.logout(), { revoked: true, reason: '' });
  assert.equal(ok.state.token, null);
  assert.equal(ok.state.cleared, 1);
  const down = mkAuth({ logoutErr: new ApiError({ kind: 'network' }) });
  const r = await down.svc.logout();
  assert.equal(r.revoked, false);
  assert.equal(down.state.cleared, 1);
  assert.equal(down.state.token, null);
});

test('decodeClaims reads exp for display only and tolerates garbage', () => {
  const payload = Buffer.from(JSON.stringify({ exp: 123, id: 'u1' })).toString('base64url');
  assert.equal(decodeClaims(`h.${payload}.s`, (s) => Buffer.from(s, 'base64').toString('binary')).exp, 123);
  assert.equal(decodeClaims('garbage'), null);
});
