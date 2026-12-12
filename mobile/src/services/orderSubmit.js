// Order submission flows. THE CRITICAL WORKFLOW.
//
// Guarantees (covered by tests):
//  * exactly ONE network attempt per call - there is no retry loop anywhere in this file;
//  * the outcome is only 'sent' when the backend confirmed it (HTTP 201/200 with the order);
//  * a timeout / dropped connection / unparsable body / 5xx / ADD_ITEMS_RESULT_UNKNOWN is 'unknown', never 'failed';
//  * reconciliation uses READ-ONLY calls (GET). Re-sending is always a separate, user-initiated call.

import { ApiError, isCertainFailure } from '../domain/errors.js';
import { buildAddItemsBody, buildCreateOrderBody } from '../domain/payload.js';
import { kotCount, pickOrder } from '../domain/orders.js';

export function createSubmitService({ api }) {
  async function createOrder({ table, draft, settings }) {
    const body = buildCreateOrderBody({ table, draft, settings });
    try {
      const res = await api.createOrder(body);
      const order = pickOrder(res.data);
      if (!order || !order._id) return { outcome: 'unknown', error: new ApiError({ kind: 'server', message: 'Unreadable response.' }) };
      return { outcome: 'sent', order, duplicate: res.duplicate === true };
    } catch (error) {
      if (error instanceof ApiError && error.kind === 'stale') return { outcome: 'unknown', error };
      return { outcome: isCertainFailure(error) ? 'failed' : 'unknown', error };
    }
  }

  // Read-only: did the server store our create request?
  async function reconcileCreate({ table, idempotencyKey }) {
    try {
      const list = await api.orders({ limit: 50, page: 1 });
      const found = (list.data || []).map(pickOrder).find((o) => o && o.idempotencyKey === idempotencyKey);
      if (found) return { result: 'found', order: found };
      const t = await api.tables();
      const current = (t.data || []).find((x) => String(x._id) === String(table._id));
      if (current && current.status === 'Available' && !current.activeOrder) return { result: 'absent' };
      return { result: 'table_taken', order: current?.activeOrder ? pickOrder(current.activeOrder) : null };
    } catch (error) {
      return { result: 'check_failed', error };
    }
  }

  function snapshotFor(order) {
    return {
      orderId: order._id,
      orderNumber: order.orderNumber,
      kotCount: kotCount(order),
      quantity: (order.items || []).reduce((s, i) => s + i.quantity, 0),
    };
  }

  async function addItems({ order, draft }) {
    const snapshot = snapshotFor(order);
    const sentQuantity = draft.lines.reduce((s, l) => s + l.quantity, 0);
    try {
      const res = await api.addItems(order._id || order.orderNumber, buildAddItemsBody({ draft }));
      const updated = pickOrder(res.data);
      if (!updated || !updated._id) return { outcome: 'unknown', snapshot, sentQuantity, error: new ApiError({ kind: 'server', message: 'Unreadable response.' }) };
      return { outcome: 'sent', order: updated, newKot: res.newKot || null, snapshot, sentQuantity };
    } catch (error) {
      return { outcome: isCertainFailure(error) ? 'failed' : 'unknown', error, snapshot, sentQuantity };
    }
  }

  // Read-only: compare the order against the pre-send snapshot.
  async function reconcileAddItems({ snapshot, sentQuantity }) {
    try {
      const res = await api.orderByNumber(snapshot.orderNumber);
      const order = pickOrder(res.data);
      const newKots = kotCount(order) - snapshot.kotCount;
      if (newKots <= 0) return { result: 'absent', order };
      const addedQty = order.items.reduce((s, i) => s + i.quantity, 0) - snapshot.quantity;
      // exactly one new KOT and the quantity delta equals what we sent -> delivered; anything else is ambiguous
      if (newKots === 1 && addedQty === sentQuantity) return { result: 'delivered', order };
      return { result: 'ambiguous', order };
    } catch (error) {
      return { result: 'check_failed', error };
    }
  }

  return { createOrder, reconcileCreate, addItems, reconcileAddItems };
}
