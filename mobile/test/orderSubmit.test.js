import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, isCertainFailure, userMessage, UNKNOWN_ORDER_MESSAGE } from '../src/domain/errors.js';
import { createSubmitService } from '../src/services/orderSubmit.js';
import { emptyDraft } from '../src/domain/cart.js';

const table = { _id: 't1', name: 'T1' };
const settings = { gstEnabled: false, gstRate: 0 };
function draftWith(qty = 2) {
  const d = emptyDraft();
  d.lines = [{ key: 'p1', itemId: 'p1', kind: 'product', productId: 'p1', recipeId: null, name: 'Tea', category: 'Drinks', price: 20, quantity: qty, notes: '', variantId: '', variantName: '', variantSku: '' }];
  return d;
}
const serverOrder = (extra = {}) => ({ _id: 'o1', orderNumber: 'LBN-1001', serviceType: 'Dine in', orderStatus: 'CONFIRMED', paymentStatus: 'PENDING', items: [{ name: 'Tea', price: 20, quantity: 2, total: 40 }], kotRecords: [{ kotNumber: 'KOT-LBN-1001-1', items: [] }], ...extra });

function counting(fn) {
  const f = async (...a) => { f.calls += 1; return fn(...a); };
  f.calls = 0;
  return f;
}

test('create: success is only reported from a confirmed server response', async () => {
  const createOrder = counting(async () => ({ success: true, data: serverOrder() }));
  const svc = createSubmitService({ api: { createOrder } });
  const r = await svc.createOrder({ table, draft: draftWith(), settings });
  assert.equal(r.outcome, 'sent');
  assert.equal(r.order.orderNumber, 'LBN-1001');
  assert.equal(createOrder.calls, 1);
});

test('create: duplicate:true (200) counts as sent', async () => {
  const svc = createSubmitService({ api: { createOrder: async () => ({ success: true, duplicate: true, data: serverOrder() }) } });
  const r = await svc.createOrder({ table, draft: draftWith(), settings });
  assert.equal(r.outcome, 'sent');
  assert.equal(r.duplicate, true);
});

for (const [name, err] of [
  ['timeout', new ApiError({ kind: 'timeout' })],
  ['network drop', new ApiError({ kind: 'network' })],
  ['500', new ApiError({ kind: 'server', status: 500 })],
  ['503 generic', new ApiError({ kind: 'unavailable', status: 503, code: 'DATABASE_UNAVAILABLE' })],
  ['session changed mid-flight', new ApiError({ kind: 'stale' })],
]) {
  test(`create: ${name} => UNKNOWN outcome, exactly one attempt, no retry`, async () => {
    const createOrder = counting(async () => { throw err; });
    const svc = createSubmitService({ api: { createOrder } });
    const r = await svc.createOrder({ table, draft: draftWith(), settings });
    assert.equal(r.outcome, 'unknown');
    assert.equal(createOrder.calls, 1);
  });
}

test('create: unparsable 2xx body => unknown (never claims success)', async () => {
  const svc = createSubmitService({ api: { createOrder: async () => ({ success: true, data: null }) } });
  assert.equal((await svc.createOrder({ table, draft: draftWith(), settings })).outcome, 'unknown');
});

for (const [name, err] of [
  ['400 stock', new ApiError({ kind: 'validation', status: 400, message: 'Insufficient inventory stock: Tea', shortages: [{ ingredientName: 'Tea', required: 3, available: 1 }] })],
  ['409 table taken', new ApiError({ kind: 'conflict', status: 409, message: 'Table "T1" was just occupied' })],
  ['403', new ApiError({ kind: 'forbidden', status: 403, message: 'Forbidden' })],
]) {
  test(`create: ${name} => FAILED (certain), single attempt`, async () => {
    const createOrder = counting(async () => { throw err; });
    const r = await createSubmitService({ api: { createOrder } }).createOrder({ table, draft: draftWith(), settings });
    assert.equal(r.outcome, 'failed');
    assert.equal(createOrder.calls, 1);
  });
}

test('reconcile create: found by idempotency key', async () => {
  const d = draftWith();
  const svc = createSubmitService({ api: { orders: async () => ({ data: [serverOrder({ idempotencyKey: 'other' }), serverOrder({ _id: 'o2', idempotencyKey: d.idempotencyKey })] }), tables: async () => ({ data: [] }) } });
  const r = await svc.reconcileCreate({ table, idempotencyKey: d.idempotencyKey });
  assert.equal(r.result, 'found');
  assert.equal(r.order._id, 'o2');
});

test('reconcile create: absent + table free => resend may be offered; table taken => no resend', async () => {
  const free = createSubmitService({ api: { orders: async () => ({ data: [] }), tables: async () => ({ data: [{ _id: 't1', status: 'Available', activeOrder: null }] }) } });
  assert.equal((await free.reconcileCreate({ table, idempotencyKey: 'k' })).result, 'absent');
  const taken = createSubmitService({ api: { orders: async () => ({ data: [] }), tables: async () => ({ data: [{ _id: 't1', status: 'Occupied', activeOrder: serverOrder() }] }) } });
  const r = await taken.reconcileCreate({ table, idempotencyKey: 'k' });
  assert.equal(r.result, 'table_taken');
  assert.equal(r.order.orderNumber, 'LBN-1001');
});

test('reconcile create: check failure is reported, not guessed', async () => {
  const svc = createSubmitService({ api: { orders: async () => { throw new ApiError({ kind: 'network' }); } } });
  assert.equal((await svc.reconcileCreate({ table, idempotencyKey: 'k' })).result, 'check_failed');
});

test('add-items: ADD_ITEMS_RESULT_UNKNOWN is UNKNOWN, ADD_ITEMS_UNAVAILABLE is a certain failure; one attempt each', async () => {
  const live = pickable();
  const unknown = counting(async () => { throw new ApiError({ kind: 'unavailable', status: 503, code: 'ADD_ITEMS_RESULT_UNKNOWN', message: 'x' }); });
  const r1 = await createSubmitService({ api: { addItems: unknown } }).addItems({ order: live, draft: draftWith(1) });
  assert.equal(r1.outcome, 'unknown');
  assert.equal(unknown.calls, 1);
  assert.equal(r1.snapshot.kotCount, 1);

  const unavailable = counting(async () => { throw new ApiError({ kind: 'unavailable', status: 503, code: 'ADD_ITEMS_UNAVAILABLE', message: 'x' }); });
  const r2 = await createSubmitService({ api: { addItems: unavailable } }).addItems({ order: live, draft: draftWith(1) });
  assert.equal(r2.outcome, 'failed');
  assert.equal(unavailable.calls, 1);
});

test('add-items: success returns updated order + KOT', async () => {
  const updated = serverOrder({ items: [{ name: 'Tea', price: 20, quantity: 3, total: 60 }], kotRecords: [{ kotNumber: 'KOT-LBN-1001-1', items: [] }, { kotNumber: 'KOT-LBN-1001-2', items: [] }] });
  const svc = createSubmitService({ api: { addItems: async () => ({ success: true, data: updated, newKot: { kotNumber: 'KOT-LBN-1001-2' } }) } });
  const r = await svc.addItems({ order: pickable(), draft: draftWith(1) });
  assert.equal(r.outcome, 'sent');
  assert.equal(r.newKot.kotNumber, 'KOT-LBN-1001-2');
});

function pickable() {
  return { _id: 'o1', orderNumber: 'LBN-1001', items: [{ name: 'Tea', quantity: 2 }], kotRecords: [{}] };
}

test('reconcile add-items: delivered / absent / ambiguous', async () => {
  const snapshot = { orderNumber: 'LBN-1001', kotCount: 1, quantity: 2 };
  const mk = (order) => createSubmitService({ api: { orderByNumber: async () => ({ data: order }) } });
  const two = [{ kotNumber: 'a', items: [] }, { kotNumber: 'b', items: [] }];
  assert.equal((await mk(serverOrder()).reconcileAddItems({ snapshot, sentQuantity: 1 })).result, 'absent');
  assert.equal((await mk(serverOrder({ kotRecords: two, items: [{ name: 'Tea', quantity: 3, price: 1, total: 3 }] })).reconcileAddItems({ snapshot, sentQuantity: 1 })).result, 'delivered');
  // someone else also added: quantity delta does not match what we sent
  assert.equal((await mk(serverOrder({ kotRecords: two, items: [{ name: 'Tea', quantity: 6, price: 1, total: 6 }] })).reconcileAddItems({ snapshot, sentQuantity: 1 })).result, 'ambiguous');
});

test('error classification and user-facing messages never leak server internals', () => {
  assert.equal(isCertainFailure(new ApiError({ kind: 'validation', status: 400 })), true);
  assert.equal(isCertainFailure(new ApiError({ kind: 'timeout' })), false);
  assert.equal(isCertainFailure(new ApiError({ kind: 'server', status: 500, message: 'MongoServerError: secret stack' })), false);
  assert.ok(!userMessage(new ApiError({ kind: 'server', status: 500, message: 'MongoServerError: secret stack' })).includes('Mongo'));
  assert.ok(UNKNOWN_ORDER_MESSAGE.startsWith('Order status could not be confirmed.'));
});
