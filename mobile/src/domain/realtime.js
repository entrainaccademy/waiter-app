// Pure reducers for socket events. Events are HINTS: they patch the local view; REST remains the truth.
// Rules follow WAITER_SOCKET_EVENTS.md section 5.

import { isLiveOrder, kotCount, orderKey, pickOrder } from './orders.js';

export const SOCKET_EVENTS = {
  ORDER: ['order:created', 'order:updated', 'order:cancelled', 'order:completed', 'kot:created', 'kot:updated', 'kot:cancelled'],
  TABLE: ['table:created', 'table:updated', 'table:statusChanged'],
  MENU: ['menu:itemCreated', 'menu:itemUpdated', 'menu:availabilityChanged'],
};

const ts = (v) => (v ? new Date(v).getTime() || 0 : 0);

// Returns true when the incoming order must be ignored (older, or an exact duplicate of what we hold).
export function isStaleOrDuplicate(existing, incoming) {
  if (!existing) return false;
  const eu = ts(existing.updatedAt);
  const iu = ts(incoming.updatedAt);
  if (iu && eu && iu < eu) return true;
  if (iu && eu && iu === eu && kotCount(incoming) < kotCount(existing)) return true;
  const sameShape =
    iu === eu &&
    existing.orderStatus === incoming.orderStatus &&
    existing.paymentStatus === incoming.paymentStatus &&
    existing.total === incoming.total &&
    (existing.items || []).length === (incoming.items || []).length &&
    kotCount(existing) === kotCount(incoming);
  return sameShape;
}

// Merge an incoming realtime order into an existing one without ever shrinking KOT history or losing items.
export function mergeOrder(existing, incoming) {
  if (!existing) return incoming;
  const merged = { ...existing, ...incoming };
  if (!incoming.items || incoming.items.length === 0) merged.items = existing.items;
  if (kotCount(incoming) < kotCount(existing)) merged.kotRecords = existing.kotRecords;
  return merged;
}

export function upsertOrderInList(list, incoming) {
  const key = orderKey(incoming);
  const idx = list.findIndex((o) => orderKey(o) === key || (o.orderNumber && o.orderNumber === incoming.orderNumber));
  if (idx === -1) return [incoming, ...list];
  if (isStaleOrDuplicate(list[idx], incoming)) return list;
  const next = list.slice();
  next[idx] = mergeOrder(list[idx], incoming);
  return next;
}

const sameName = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

function tableMatchesOrder(t, o) {
  return (
    (o.tableId && String(t._id) === String(o.tableId)) ||
    (t.currentOrderId && String(t.currentOrderId) === orderKey(o)) ||
    (o.tableNumber && sameName(t.name, o.tableNumber))
  );
}

// Apply an order event to the table list (the table grid carries each live order as activeOrder).
// Returns the same array reference if nothing changed.
export function applyOrderToTables(tables, rawOrder, { eventName = '' } = {}) {
  const order = pickOrder(rawOrder);
  if (!order || order.serviceType !== 'Dine in') return tables;
  const live = isLiveOrder(order) && !['order:cancelled', 'order:completed', 'kot:cancelled'].includes(eventName);
  let changed = false;
  const next = tables.map((t) => {
    if (!tableMatchesOrder(t, order)) return t;
    if (live) {
      const existing = t.activeOrder && orderKey(t.activeOrder) === orderKey(order) ? t.activeOrder : null;
      if (existing && isStaleOrDuplicate(existing, order)) return t;
      changed = true;
      return {
        ...t,
        status: 'Occupied',
        currentOrderId: orderKey(order),
        currentOrderNumber: order.orderNumber,
        activeOrder: mergeOrder(existing, order),
      };
    }
    // order is finished: release the table only if it was holding this order
    const holding = (t.activeOrder && orderKey(t.activeOrder) === orderKey(order)) || (t.currentOrderId && String(t.currentOrderId) === orderKey(order));
    if (!holding) return t;
    changed = true;
    return { ...t, status: 'Available', currentOrderId: null, currentOrderNumber: '', activeOrder: null };
  });
  return changed ? next : tables;
}

// Table events carry full, partial, or deleted payloads and never an `action`. Returns { tables, refetch }.
export function applyTableEvent(tables, payload) {
  if (!payload || !payload.tableId) return { tables, refetch: true };
  // merged groups: payloads describe only the primary, so the whole list must be re-read
  if (payload.isMergedPrimary || (Array.isArray(payload.mergedTableIds) && payload.mergedTableIds.length)) {
    return { tables, refetch: true };
  }
  if (payload.deleted) return { tables: tables.filter((t) => String(t._id) !== String(payload.tableId)), refetch: false };
  const idx = tables.findIndex((t) => String(t._id) === String(payload.tableId));
  if (idx === -1) return { tables, refetch: true };
  const t = tables[idx];
  const patch = {};
  if (payload.name !== undefined) patch.name = payload.name;
  if (payload.section !== undefined) patch.section = payload.section;
  if (payload.capacity !== undefined) patch.capacity = payload.capacity;
  if (payload.isActive !== undefined) patch.isActive = payload.isActive;
  if (payload.currentOrderId !== undefined) patch.currentOrderId = payload.currentOrderId ? String(payload.currentOrderId) : null;
  if (payload.currentOrderNumber !== undefined) patch.currentOrderNumber = payload.currentOrderNumber || '';
  // The server emits status 'Reserved' with displayStatus 'Billed' for billed tables; it is NOT a manager reservation.
  if (payload.status !== undefined && payload.displayStatus !== 'Billed') patch.status = payload.status;
  const merged = { ...t, ...patch };
  if (merged.status === 'Available' || merged.currentOrderId === null) merged.activeOrder = null;
  const next = tables.slice();
  next[idx] = merged;
  return { tables: next, refetch: false };
}

// Menu events: returns { refetch } only. Availability is re-read from REST (selling does not emit menu events).
export function menuEventNeedsRefetch(payload) {
  return !!payload;
}
