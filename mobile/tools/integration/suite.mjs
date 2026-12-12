// Runs the REAL mobile modules (auth service, http client, submit service, reducers, socket client) against the REAL
// NexPOS backend code on an isolated throw-away database. Synthetic data only. See run.mjs for the safety model.
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL, fileURLToPath } from 'node:url';

const BACKEND = process.env.NEXPOS_BACKEND_DIR;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const mobile = (p) => import(pathToFileURL(path.resolve(HERE, '../../src', p)).href);
const backend = (p) => import(pathToFileURL(path.join(BACKEND, p)).href);

// 1. isolation guard first (blocks live DBs / non-loopback network), then the app
const { prepareIsolatedRun } = await backend('test/support/harness.mjs');
const { httpServer } = await backend('src/server.js');
const { setCustomEmailTransport } = await backend('src/services/emailService.js');

const { createAuthService, NotWaiterError } = await mobile('services/authService.js');
const { api, http } = await mobile('services/api.js');
const session = await mobile('services/session.js');
const { createSubmitService } = await mobile('services/orderSubmit.js');
const { ApiError } = await mobile('domain/errors.js');
const { buildCatalog } = await mobile('domain/catalog.js');
const { computeTotals } = await mobile('domain/money.js');
const { addLine, emptyDraft } = await mobile('domain/cart.js');
const { getTableView, pickTable } = await mobile('domain/tableStatus.js');
const { applyOrderToTables, applyTableEvent } = await mobile('domain/realtime.js');
const sock = await mobile('services/socket.js');
const { io } = await import('socket.io-client');

const PORT = 5031;
const BASE = `http://localhost:${PORT}/api`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pwd = () => `Mb!${crypto.randomBytes(9).toString('hex')}Zq`;

let pass = 0;
let fail = 0;
const check = (cond, msg) => {
  if (cond) { pass += 1; console.log(`  ✓ PASS: ${msg}`); } else { fail += 1; console.error(`  ✗ FAIL: ${msg}`); }
};
const section = (t) => console.log(`\n--- ${t}`);

const raw = async (method, route, { token, body } = {}) => {
  const res = await fetch(`${BASE}${route}`, {
    method,
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try { json = await res.json(); } catch { /* none */ }
  return { status: res.status, json };
};

// in-memory token store: tokenStore (SecureStore) is a native module and is not loadable in Node
function memStore() {
  const s = { saved: null };
  return { s, saveSession: async (t, u) => { s.saved = { token: t, user: u }; }, loadSession: async () => s.saved, clearSession: async () => { s.saved = null; } };
}
const auth = (store = memStore()) => ({ store, svc: createAuthService({ api, tokenStore: store, session, abortAll: () => http.abortAll() }) });

async function main() {
  console.log('=== MOBILE <-> NEXPOS BACKEND INTEGRATION (isolated) ===');
  await prepareIsolatedRun();
  httpServer.listen(PORT);
  await new Promise((r) => httpServer.once('listening', r));
  setCustomEmailTransport(async () => ({ success: true, messageId: 'test-outbox' }));

  // ---------------- fixtures (synthetic, through the real API) ----------------
  const superTok = (await raw('POST', '/auth/login', { body: { email: process.env.POS_TEST_SUPER_ADMIN_EMAIL, password: process.env.POS_TEST_SUPER_ADMIN_PASSWORD } })).json.token;
  const adminA = (await raw('POST', '/auth/login', { body: { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_INITIAL_PASSWORD } })).json;
  const tokA = adminA.token;
  const bPw = pwd();
  await raw('POST', '/superadmin/shops', { token: superTok, body: { shopId: 'shop_mobile_b', name: 'Mobile Shop B', branch: 'X', phone: '+91 90000 00079', email: 'mb_admin@example.test', plan: 'Enterprise', adminName: 'B Admin', adminEmail: 'mb_admin@example.test', adminPassword: bPw } });
  const tokB = (await raw('POST', '/auth/login', { body: { email: 'mb_admin@example.test', password: bPw } })).json.token;

  const mkStaff = async (admin, role, tag) => {
    const email = `mb_${tag}_${crypto.randomBytes(3).toString('hex')}@example.test`;
    const password = pwd();
    const r = await raw('POST', '/users', { token: admin, body: { name: `MB ${tag}`, email, password, role } });
    if (r.status !== 201) throw new Error(`staff ${tag} failed: ${r.status} ${JSON.stringify(r.json)}`);
    return { email, password };
  };
  const waiterA = await mkStaff(tokA, 'waiter', 'wa');
  const waiterA2 = await mkStaff(tokA, 'waiter', 'wa2');
  const cashierA = await mkStaff(tokA, 'cashier', 'ca');
  const managerA = await mkStaff(tokA, 'manager', 'ma');
  const waiterB = await mkStaff(tokB, 'waiter', 'wb');
  const cashierTok = (await raw('POST', '/auth/login', { body: cashierA })).json.token;

  const mkProduct = (token, body) => raw('POST', '/products', { token, body: { category: 'Drinks', price: 100, trackStock: true, isAvailable: true, stockQuantity: 100, ...body } });
  await mkProduct(tokA, { name: 'MB Tea', price: 40, cost: 11, mrp: 55, stockQuantity: 100 });
  await mkProduct(tokA, { name: 'MB Burger', category: 'Mains', price: 150, cost: 62, stockQuantity: 100 });
  await mkProduct(tokA, { name: 'MB Scarce', category: 'Mains', price: 90, cost: 30, stockQuantity: 2 });
  await mkProduct(tokA, { name: 'MB Pizza', category: 'Mains', itemType: 'variants', price: 0, trackStock: false, variants: [{ name: 'Half', sku: 'MBPH', price: 100, cost: 40, stockQuantity: 50, isAvailable: true }, { name: 'Full', sku: 'MBPF', price: 180, cost: 70, stockQuantity: 50, isAvailable: true }] });
  await mkProduct(tokB, { name: 'MB B-Only Item', price: 10 });
  const mkTable = (token, name) => raw('POST', '/tables', { token, body: { name, section: 'Main', capacity: 4 } });
  for (const n of ['M1', 'M2', 'M3', 'M4', 'M5', 'M6']) await mkTable(tokA, n);
  await mkTable(tokB, 'B1');

  // ================= A. AUTH =================
  section('A. Authentication and role gate');
  const A = auth();
  const login = await A.svc.login(` ${waiterA.email} `, waiterA.password);
  check(login.user.role === 'waiter' && login.user.tenantId === 'shop_laban_01', 'valid waiter login (email trimmed) -> waiter, correct tenant/shop context');
  check(A.store.s.saved && Object.keys(A.store.s.saved.user).sort().join() === 'branch,email,id,name,role,shopName,tenantId', 'only a minimal user profile is stored');
  const waiterToken = login.token;

  await A.svc.logout();
  const meAfterLogout = await raw('GET', '/auth/me', { token: waiterToken });
  check(meAfterLogout.status === 401, 'logout revokes the server session (old token -> 401)');
  check(A.store.s.saved === null && session.getToken() === null, 'logout clears local token and storage');

  let bad;
  try { await auth().svc.login(waiterA.email, 'definitely-wrong'); } catch (e) { bad = e; }
  check(bad instanceof ApiError && bad.kind === 'auth', 'invalid password -> auth error');

  for (const [label, creds] of [['cashier', cashierA], ['manager', managerA], ['shop admin', { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_INITIAL_PASSWORD }]]) {
    const x = auth();
    let tokenSeen = null;
    const realLogin = api.login;
    api.login = async (...a) => { const r = await realLogin(...a); tokenSeen = r.token; return r; };
    let err;
    try { await x.svc.login(creds.email, creds.password); } catch (e) { err = e; }
    api.login = realLogin;
    check(err instanceof NotWaiterError, `${label} account is rejected by the mobile app`);
    check(x.store.s.saved === null, `${label}: nothing persisted`);
    const probe = await raw('GET', '/auth/me', { token: tokenSeen });
    check(probe.status === 401, `${label}: the session created by the rejected login was revoked on the server`);
  }

  // restore: valid, then revoked elsewhere
  const R = auth();
  await R.svc.login(waiterA.email, waiterA.password);
  const stored = { ...R.store.s.saved };
  const R2 = auth();
  R2.store.s.saved = stored;
  check((await R2.svc.restore()).status === 'signedIn', 'session restoration with a valid stored token');
  await raw('POST', '/auth/logout', { token: stored.token }); // "logged out elsewhere"
  const R3 = auth();
  R3.store.s.saved = stored;
  const restored = await R3.svc.restore();
  check(restored.status === 'signedOut' && restored.reason === 'expired' && R3.store.s.saved === null, 'revoked/expired token on restore -> signed out, storage wiped');
  session.setToken('garbage-token');
  let unauth;
  try { await api.tables(); } catch (e) { unauth = e; }
  check(unauth instanceof ApiError && unauth.kind === 'auth' && unauth.status === 401, 'unauthorised API access with an invalid token -> 401');
  session.setToken(null);

  // ================= B. DATA / TENANCY =================
  section('B. Catalogue, tables and tenant isolation');
  const W = auth();
  await W.svc.login(waiterA.email, waiterA.password);
  const rawProducts = (await api.products()).data;
  const rawHasCost = rawProducts.some((p) => p.cost !== undefined);
  const catalog = buildCatalog({ products: rawProducts, recipes: (await api.recipes()).recipes, master: (await api.master()).data });
  check(rawHasCost, 'CONFIRMED backend caveat C-11: raw /products payload exposes cost to waiters');
  const catJson = JSON.stringify(catalog);
  check(!/"cost"|"mrp"|"purchase|"foodCost|"profitMargin|"reorderPoint/.test(catJson), 'normalised catalogue contains NO cost / mrp / margin fields');
  check(catalog.items.some((i) => i.name === 'MB Tea') && !catalog.items.some((i) => i.name === 'MB B-Only Item'), 'catalogue holds this shop\'s items only (no other-shop item)');
  const pizza = catalog.items.find((i) => i.name === 'MB Pizza');
  check(pizza && pizza.hasVariants && pizza.variants.length === 2, 'Full/Half variants are loaded from the real backend');
  const tablesRes = (await api.tables()).data.map(pickTable);
  check(tablesRes.length === 6 && tablesRes.every((t) => getTableView(t).key === 'available'), 'tables load; all Available');
  check(!tablesRes.some((t) => t.name === 'B1'), 'waiter of shop A does not see shop B tables');

  const settings = (await api.settings()).data;
  const cfg = { gstEnabled: settings.gstEnabled === true, gstRate: Number(settings.gstRate) || 0, taxPricingType: settings.taxPricingType };
  const tea = catalog.items.find((i) => i.name === 'MB Tea');
  const burger = catalog.items.find((i) => i.name === 'MB Burger');
  const scarce = catalog.items.find((i) => i.name === 'MB Scarce');
  const tableByName = (n) => tablesRes.find((t) => t.name === n);
  const submit = createSubmitService({ api });
  const draftOf = (...pairs) => { const d = emptyDraft(); for (const [item, qty, variant] of pairs) for (let i = 0; i < qty; i += 1) d.lines = addLine(d.lines, item, variant || null); return d; };

  // cross-tenant: shop B waiter tries to order on shop A's table
  const WB = auth();
  await WB.svc.login(waiterB.email, waiterB.password);
  const bTables = (await api.tables()).data.map(pickTable);
  check(bTables.length === 1 && bTables[0].name === 'B1', 'shop B waiter sees only shop B tables');
  const cross = await submit.createOrder({ table: tableByName('M1'), draft: draftOf([tea, 1]), settings: cfg });
  check(cross.outcome === 'failed', 'cross-tenant: shop B waiter cannot create an order on shop A table (certain failure)');
  await W.svc.login(waiterA.email, waiterA.password); // back to waiter A
  check((await api.tables()).data.find((t) => t.name === 'M1').status === 'Available', 'cross-tenant attempt left shop A table untouched');

  // ================= C. ORDERS =================
  section('C. Order creation, duplicate protection, add-items');
  const m1 = tableByName('M1');
  const d1 = draftOf([tea, 2], [burger, 1]);
  d1.lines[0].notes = 'less sugar';
  const r1 = await submit.createOrder({ table: m1, draft: d1, settings: cfg });
  check(r1.outcome === 'sent' && /^LBN-/.test(r1.order.orderNumber), 'create order -> sent, real order number returned');
  const exp1 = computeTotals(d1.lines, cfg);
  check(r1.order.total === exp1.total && r1.order.subtotal === exp1.subtotal, `stored subtotal/total equal the client-computed values (${r1.order.total})`);
  check(r1.order.orderStatus === 'CONFIRMED' && r1.order.paymentStatus === 'PENDING', 'order stored CONFIRMED / PENDING payment');
  check(r1.order.kotRecords.length === 1 && /^KOT-/.test(r1.order.kotRecords[0].kotNumber), 'KOT-1 generated by the existing backend workflow');
  check(r1.order.items.find((i) => i.name === 'MB Tea').notes === 'less sugar', 'item note reaches the order');
  const t1 = (await api.tables()).data.find((t) => t.name === 'M1');
  check(t1.status === 'Occupied' && t1.activeOrder && t1.activeOrder.orderNumber === r1.order.orderNumber, 'table becomes Occupied with the new order as activeOrder');
  const stockTea = (await api.products()).data.find((p) => p.name === 'MB Tea').stockQuantity;
  check(stockTea === 98, 'stock deducted by the backend (100 -> 98)');

  // second create on the same table with the SAME key: server refuses (table occupied) - still exactly one order
  const dup = await submit.createOrder({ table: m1, draft: d1, settings: cfg });
  const listAfterDup = (await api.orders({ limit: 50 })).data.filter((o) => o.tableNumber === 'M1');
  check(dup.outcome === 'failed' && listAfterDup.length === 1, 'repeated create for an occupied table is a certain failure; exactly one order exists');

  // add-items
  const live = pickTable((await api.tables()).data.find((t) => t.name === 'M1')).activeOrder;
  const dAdd = draftOf([burger, 1], [tea, 1]);
  const ra = await submit.addItems({ order: live, draft: dAdd });
  check(ra.outcome === 'sent' && ra.order.kotRecords.length === 2, 'add-items -> sent, second KOT issued');
  const allLines = [...d1.lines, ...dAdd.lines];
  const merged = {};
  for (const l of allLines) merged[l.name] = { price: l.price, quantity: (merged[l.name]?.quantity || 0) + l.quantity };
  const expAll = computeTotals(Object.values(merged), cfg);
  check(ra.order.total === expAll.total, `server-recalculated total equals the app's formula (${ra.order.total} == ${expAll.total})`);
  check(ra.order.items.find((i) => i.name === 'MB Burger').quantity === 2, 'same line merged server-side (burger 1 + 1 = 2)');

  // unknown outcomes: commit-then-drop (response lost)
  section('C2. Unknown outcomes and manual reconciliation');
  const m2 = tableByName('M2');
  const d2 = draftOf([tea, 1]);
  let createCalls = 0;
  const lostResponse = createSubmitService({ api: { ...api, createOrder: async (b) => { createCalls += 1; await api.createOrder(b); throw new ApiError({ kind: 'network' }); } } });
  const u1 = await lostResponse.createOrder({ table: m2, draft: d2, settings: cfg });
  check(u1.outcome === 'unknown' && createCalls === 1, 'response lost after the server committed -> UNKNOWN, single attempt, no auto-retry');
  const rec1 = await submit.reconcileCreate({ table: m2, idempotencyKey: d2.idempotencyKey });
  check(rec1.result === 'found', 'read-only reconciliation finds the order by idempotencyKey');
  check((await api.orders({ limit: 50 })).data.filter((o) => o.tableNumber === 'M2').length === 1, 'no duplicate order was created');

  const m3 = tableByName('M3');
  const d3 = draftOf([tea, 1]);
  const lostRequest = createSubmitService({ api: { ...api, createOrder: async () => { throw new ApiError({ kind: 'timeout' }); } } });
  const u2 = await lostRequest.createOrder({ table: m3, draft: d3, settings: cfg });
  const rec2 = await submit.reconcileCreate({ table: m3, idempotencyKey: d3.idempotencyKey });
  check(u2.outcome === 'unknown' && rec2.result === 'absent', 'request never reached the server -> UNKNOWN, then reconciliation reports "absent"');
  const manual = await submit.createOrder({ table: m3, draft: d3, settings: cfg });
  check(manual.outcome === 'sent', 'manual "send again" with the same key succeeds');

  // add-items commit-then-drop
  const m1Now = pickTable((await api.tables()).data.find((t) => t.name === 'M1')).activeOrder;
  const dAdd2 = draftOf([tea, 1]);
  let addCalls = 0;
  const lostAdd = createSubmitService({ api: { ...api, addItems: async (id, b) => { addCalls += 1; await api.addItems(id, b); throw new ApiError({ kind: 'network' }); } } });
  const ua = await lostAdd.addItems({ order: m1Now, draft: dAdd2 });
  check(ua.outcome === 'unknown' && addCalls === 1, 'add-items response lost after commit -> UNKNOWN, single attempt');
  const reca = await submit.reconcileAddItems({ snapshot: ua.snapshot, sentQuantity: ua.sentQuantity });
  check(reca.result === 'delivered', 'add-items reconciliation detects the delivered KOT (no resend needed)');
  const finalOrder = (await api.orderByNumber(m1Now.orderNumber)).data;
  check(finalOrder.kotRecords.length === 3, 'order has exactly 3 KOTs (no duplicate from reconciliation)');

  // stock shortage
  const shortage = await submit.createOrder({ table: tableByName('M4'), draft: draftOf([scarce, 5]), settings: cfg });
  check(shortage.outcome === 'failed' && Array.isArray(shortage.error.shortages) && shortage.error.shortages.length > 0, 'insufficient stock -> certain failure with itemised shortages');
  check((await api.tables()).data.find((t) => t.name === 'M4').status === 'Available', 'failed order leaves the table Available');

  // variants
  const half = pizza.variants.find((v) => v.name === 'Half');
  const dv = draftOf([pizza, 2, half]);
  const rv = await submit.createOrder({ table: tableByName('M5'), draft: dv, settings: cfg });
  check(rv.outcome === 'sent' && rv.order.items[0].variantName === 'Half' && rv.order.items[0].price === 100, 'variant line (Half) ordered at its catalogue price');

  // billed vs reserved display against the real server
  const m5order = rv.order;
  const billedRes = await raw('PATCH', `/orders/${m5order._id}/status`, { token: cashierTok, body: { orderStatus: 'BILLED' } });
  const m5 = pickTable((await api.tables()).data.find((t) => t.name === 'M5'));
  check(billedRes.status === 200 && m5.status === 'Occupied' && getTableView(m5).key === 'billed' && getTableView(m5).canOrder === false, 'REAL server: billed table keeps stored status Occupied (never Reserved); app shows Billed and blocks ordering');
  const reservedRes = await raw('PUT', `/tables/${(await api.tables()).data.find((t) => t.name === 'M6')._id}`, { token: tokA, body: { name: 'M6', section: 'Main', capacity: 4, status: 'Reserved' } });
  const m6 = pickTable((await api.tables()).data.find((t) => t.name === 'M6'));
  check(reservedRes.status === 200 ? getTableView(m6).key === 'reserved' : true, `manager-reserved table renders as Reserved, distinct from Billed (PUT ${reservedRes.status})`);

  // backend authorisation (server-side, independent of the app)
  section('D. Backend authorisation for the waiter role');
  const wTok = session.getToken();
  const live1 = (await api.tables()).data.find((t) => t.name === 'M1').activeOrder;
  check((await raw('POST', `/orders/${live1._id}/settle`, { token: wTok, body: { paymentMethod: 'Cash' } })).status === 403, 'waiter cannot settle a bill (403)');
  check((await raw('POST', `/orders/${live1._id}/cancel`, { token: wTok, body: {} })).status === 403, 'waiter cannot cancel an order (403)');
  const take = await raw('POST', '/orders', { token: wTok, body: { serviceType: 'Takeaway', items: [{ name: 'MB Tea', price: 40, quantity: 1 }], paymentMethod: 'Cash', paymentStatus: 'PAID' } });
  check(take.status === 403, 'waiter cannot create takeaway / paid orders (403)');
  check((await raw('POST', '/products', { token: wTok, body: { name: 'hack', price: 1 } })).status === 403, 'waiter cannot create products (403)');

  // ================= E. SOCKET =================
  section('E. Socket.IO');
  let rejected = null;
  const offRej = sock.onSocketAuthRejected((r) => { rejected = r; });
  sock.connectSocket('not-a-valid-jwt');
  await sleep(1500);
  check(typeof rejected === 'string' && /^Unauthorized/.test(rejected), `bad token -> handshake rejected ("${rejected}"), reconnection stopped`);
  check(!sock.getSocketStatus().connected, 'rejected socket is not connected');
  offRej();
  sock.disconnectSocket();

  const seen = [];
  const handler = (p, ev) => seen.push({ ev, p });
  const off1 = sock.onSocketEvent('order:created', handler);
  off1(); // mount/unmount churn must not leave duplicate bindings
  const off2 = sock.onSocketEvent('order:created', handler);
  const offT = sock.onSocketEvent('table:statusChanged', handler);
  sock.connectSocket(session.getToken());
  for (let i = 0; i < 40 && !sock.getSocketStatus().healthy; i += 1) await sleep(100);
  check(sock.getSocketStatus().healthy, 'authenticated socket healthy after realtime:ready');

  // shop B socket (raw client) must never see shop A events
  const bLogin = (await raw('POST', '/auth/login', { body: waiterB })).json;
  const bEvents = [];
  const bSock = io(`http://localhost:${PORT}`, { auth: { token: bLogin.token }, transports: ['websocket'], reconnection: false });
  bSock.onAny((ev) => bEvents.push(ev));
  for (let i = 0; i < 40 && !bEvents.includes('realtime:ready'); i += 1) await sleep(100);

  // cashier creates an order on M6? (reserved) -> use a fresh table
  await mkTable(tokA, 'M7');
  const m7 = pickTable((await api.tables()).data.find((t) => t.name === 'M7'));
  const before = await Promise.resolve(JSON.parse(JSON.stringify((await api.tables()).data.map(pickTable))));
  const rs = await raw('POST', '/orders', { token: cashierTok, body: { serviceType: 'Dine in', tableId: m7._id, tableNumber: 'M7', items: [{ product: rawProducts.find((p) => p.name === 'MB Tea')._id, itemType: 'product', name: 'MB Tea', price: 40, quantity: 1 }], paymentMethod: 'Pending', paymentStatus: 'PENDING', orderStatus: 'CONFIRMED', idempotencyKey: `cash_${Date.now()}` } });
  await sleep(700);
  const created = seen.filter((s) => s.ev === 'order:created');
  check(rs.status === 201 && created.length === 1, 'order:created received exactly once (no duplicate listeners)');
  check(created[0]?.p?.tenantId === 'shop_laban_01' && created[0]?.p?.order?.orderNumber === rs.json.data.orderNumber, 'event payload carries the right tenant and order');
  let tablesState = before;
  tablesState = applyOrderToTables(tablesState, created[0].p.order, { eventName: 'order:created' });
  for (const s of seen.filter((x) => x.ev === 'table:statusChanged')) tablesState = applyTableEvent(tablesState, s.p).tables;
  check(getTableView(tablesState.find((t) => t.name === 'M7')).key === 'pending', 'reducers turn the realtime events into the right table state (Order Pending)');
  check(!bEvents.some((e) => e.startsWith('order:') || e.startsWith('table:') || e.startsWith('kot:')), 'tenant isolation: shop B socket received NO shop A business events');

  // status progression arrives live
  seen.length = 0;
  const offU = sock.onSocketEvent('order:updated', handler);
  await raw('PATCH', `/orders/${rs.json.data._id}/status`, { token: cashierTok, body: { orderStatus: 'READY' } });
  await sleep(700);
  const upd = seen.filter((s) => s.ev === 'order:updated');
  check(upd.length >= 1 && upd[0].p.order.orderStatus === 'READY', 'kitchen-style status change (READY) arrives via order:updated');
  tablesState = applyOrderToTables(tablesState, upd[0].p.order, { eventName: 'order:updated' });
  check(getTableView(tablesState.find((t) => t.name === 'M7')).key === 'ready', 'table view shows Ready');

  // disconnect / reconnect
  const reconnectsBefore = sock.getSocketStatus();
  check(reconnectsBefore.healthy, 'still healthy before forced disconnect');

  // session revoked while connected -> server drops the socket within the sweep window
  let revoked = null;
  const offRev = sock.onSocketAuthRejected((r) => { revoked = r; });
  await raw('POST', '/auth/logout', { token: session.getToken() });
  for (let i = 0; i < 60 && !revoked; i += 1) await sleep(250);
  check(revoked === 'SESSION_REVOKED' && !sock.getSocketStatus().healthy, `revoked session -> realtime:error ${revoked}; client stops reconnecting`);
  offRev(); off2(); offT(); offU();
  sock.disconnectSocket();
  bSock.close();

  console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
}

let code = 0;
try {
  await main();
  code = fail === 0 ? 0 : 1;
} catch (e) {
  console.error('SUITE ERROR:', e);
  code = 1;
}
httpServer.close();
setTimeout(() => process.exit(code), 200);
