import test from 'node:test';
import assert from 'node:assert/strict';
import { applyOrderToTables, applyTableEvent, upsertOrderInList, isStaleOrDuplicate } from '../src/domain/realtime.js';
import { getTableView } from '../src/domain/tableStatus.js';

const ro = (extra = {}) => ({
  _id: 'o1', orderNumber: 'LBN-1', serviceType: 'Dine in', tableId: 't1', tableNumber: 'T1',
  orderStatus: 'CONFIRMED', paymentStatus: 'PENDING', total: 100, updatedAt: '2026-12-12T10:00:00.000Z',
  items: [{ name: 'Tea', quantity: 1, price: 100, total: 100 }], kotRecords: [{ kotNumber: 'K1' }], ...extra,
});
const tables = () => [{ _id: 't1', name: 'T1', status: 'Available', currentOrderId: null, currentOrderNumber: '', activeOrder: null }, { _id: 't2', name: 'T2', status: 'Available', activeOrder: null }];

test('order:created occupies the matching table only', () => {
  const next = applyOrderToTables(tables(), ro());
  assert.equal(next[0].status, 'Occupied');
  assert.equal(next[0].activeOrder.orderNumber, 'LBN-1');
  assert.equal(next[1].status, 'Available');
});

test('status updates flow to the table view (READY, BILLED)', () => {
  let t = applyOrderToTables(tables(), ro());
  t = applyOrderToTables(t, ro({ orderStatus: 'READY', updatedAt: '2026-12-12T10:01:00.000Z' }));
  assert.equal(getTableView(t[0]).key, 'ready');
  t = applyOrderToTables(t, ro({ orderStatus: 'BILLED', updatedAt: '2026-12-12T10:02:00.000Z' }));
  assert.equal(getTableView(t[0]).key, 'billed');
});

test('stale and duplicate events are ignored; order of delivery cannot regress state', () => {
  let t = applyOrderToTables(tables(), ro({ orderStatus: 'READY', updatedAt: '2026-12-12T10:05:00.000Z' }));
  const same = applyOrderToTables(t, ro({ orderStatus: 'READY', updatedAt: '2026-12-12T10:05:00.000Z' }));
  assert.equal(same, t); // exact duplicate => same reference, no re-render
  const older = applyOrderToTables(t, ro({ orderStatus: 'PREPARING', updatedAt: '2026-12-12T10:01:00.000Z' }));
  assert.equal(older, t);
  assert.equal(older[0].activeOrder.orderStatus, 'READY');
});

test('KOT history never shrinks and items survive an empty incoming list', () => {
  let t = applyOrderToTables(tables(), ro({ kotRecords: [{ kotNumber: 'K1' }, { kotNumber: 'K2' }], updatedAt: '2026-12-12T10:03:00.000Z' }));
  t = applyOrderToTables(t, ro({ orderStatus: 'PREPARING', items: [], kotRecords: [{ kotNumber: 'K1' }], updatedAt: '2026-12-12T10:04:00.000Z' }));
  assert.equal(t[0].activeOrder.kotRecords.length, 2);
  assert.equal(t[0].activeOrder.items.length, 1);
});

test('completed / cancelled orders release only the table that holds them', () => {
  let t = applyOrderToTables(tables(), ro());
  const other = applyOrderToTables(t, ro({ _id: 'zzz', orderNumber: 'LBN-9', orderStatus: 'CANCELLED', tableId: 't2', tableNumber: 'T2' }));
  assert.equal(other[0].status, 'Occupied');
  const done = applyOrderToTables(t, ro({ orderStatus: 'COMPLETED', paymentStatus: 'PAID', updatedAt: '2026-12-12T10:09:00.000Z' }), { eventName: 'order:completed' });
  assert.equal(done[0].status, 'Available');
  assert.equal(done[0].activeOrder, null);
  const cancelled = applyOrderToTables(t, ro({ orderStatus: 'CANCELLED', updatedAt: '2026-12-12T10:09:00.000Z' }), { eventName: 'order:cancelled' });
  assert.equal(cancelled[0].activeOrder, null);
});

test('takeaway orders are ignored', () => {
  const t = tables();
  assert.equal(applyOrderToTables(t, ro({ serviceType: 'Takeaway' })), t);
});

test('table events: partial patch, billed payload is not a manager reservation, refetch rules', () => {
  const held = applyOrderToTables(tables(), ro());
  const billedEvt = applyTableEvent(held, { tableId: 't1', name: 'T1', status: 'Reserved', displayStatus: 'Billed', currentOrderId: 'o1', currentOrderNumber: 'LBN-1' });
  assert.equal(billedEvt.refetch, false);
  assert.equal(billedEvt.tables[0].status, 'Occupied'); // not turned into Reserved
  const freed = applyTableEvent(held, { tableId: 't1', name: 'T1', status: 'Available', currentOrderId: null, currentOrderNumber: '' });
  assert.equal(freed.tables[0].activeOrder, null);
  assert.equal(applyTableEvent(held, {}).refetch, true);
  assert.equal(applyTableEvent(held, { tableId: 'zz', name: 'New' }).refetch, true);
  assert.equal(applyTableEvent(held, { tableId: 't1', isMergedPrimary: true, mergedTableIds: ['t2'] }).refetch, true);
  assert.equal(applyTableEvent(held, { tableId: 't2', name: 'T2', deleted: true }).tables.length, 1);
});

test('upsertOrderInList prepends new, merges known, drops stale', () => {
  let list = upsertOrderInList([], ro());
  assert.equal(list.length, 1);
  list = upsertOrderInList(list, ro({ orderStatus: 'READY', updatedAt: '2026-12-12T10:02:00.000Z' }));
  assert.equal(list.length, 1);
  assert.equal(list[0].orderStatus, 'READY');
  const same = upsertOrderInList(list, ro({ orderStatus: 'PREPARING', updatedAt: '2026-12-12T09:00:00.000Z' }));
  assert.equal(same, list);
  assert.equal(isStaleOrDuplicate(null, ro()), false);
});
