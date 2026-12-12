// Order / table lifecycle helpers. Statuses are the real server statuses - nothing is invented.

export const ORDER_STATUS_META = {
  PENDING: { label: 'Pending', tone: 'neutral' },
  CONFIRMED: { label: 'Confirmed', tone: 'info' },
  PREPARING: { label: 'Preparing', tone: 'warn' },
  READY: { label: 'Ready', tone: 'success' },
  SERVED: { label: 'Served', tone: 'neutral' },
  BILLED: { label: 'Billed', tone: 'billed' },
  COMPLETED: { label: 'Completed', tone: 'neutral' },
  CANCELLED: { label: 'Cancelled', tone: 'danger' },
  REFUNDED: { label: 'Refunded', tone: 'danger' },
  PARTIALLY_REFUNDED: { label: 'Part refunded', tone: 'danger' },
};

export function orderStatusMeta(status) {
  return ORDER_STATUS_META[String(status || '').toUpperCase()] || { label: String(status || 'Unknown'), tone: 'neutral' };
}

const FINAL_ORDER = ['COMPLETED', 'CANCELLED', 'REFUNDED'];
const FINAL_PAYMENT = ['CANCELLED', 'REFUNDED'];
const LIVE_ORDER = ['PENDING', 'CONFIRMED', 'PREPARING', 'READY', 'SERVED', 'BILLED'];

// "Live" per the handover: dine-in, not finished, and unpaid or still in a live kitchen state.
export function isLiveOrder(order) {
  if (!order || order.serviceType !== 'Dine in') return false;
  const os = String(order.orderStatus || '').toUpperCase();
  const ps = String(order.paymentStatus || '').toUpperCase();
  if (FINAL_ORDER.includes(os) || FINAL_PAYMENT.includes(ps)) return false;
  return ps === 'PENDING' || LIVE_ORDER.includes(os);
}

export function orderKey(order) {
  return String(order?._id || order?.id || order?.orderId || order?.orderNumber || '');
}

export function kotCount(order) {
  if (Array.isArray(order?.kotRecords)) return order.kotRecords.length;
  return Number(order?.kotCount) || 0;
}

export function itemQuantityTotal(order) {
  return (order?.items || []).reduce((s, i) => s + (Number(i.quantity) || 0), 0);
}

// Keep only the order fields the UI uses (the stored order also holds internals we never need).
export function pickOrder(o) {
  if (!o || typeof o !== 'object') return null;
  return {
    _id: String(o._id || o.id || o.orderId || ''),
    orderNumber: String(o.orderNumber || ''),
    pickupToken: String(o.pickupToken || ''),
    billNumber: String(o.billNumber || ''),
    serviceType: o.serviceType || 'Dine in',
    tableId: o.tableId ? String(o.tableId) : null,
    tableNumber: o.tableNumber ?? null,
    tableNames: Array.isArray(o.tableNames) ? o.tableNames : [],
    orderStatus: String(o.orderStatus || '').toUpperCase(),
    paymentStatus: String(o.paymentStatus || '').toUpperCase(),
    paymentMethod: o.paymentMethod || 'Pending',
    items: (Array.isArray(o.items) ? o.items : []).map((i) => ({
      name: String(i.name || ''),
      variantName: String(i.variantName || ''),
      category: String(i.category || ''),
      price: Number(i.price) || 0,
      quantity: Number(i.quantity) || 0,
      total: Number(i.total) || 0,
      notes: String(i.notes || ''),
    })),
    subtotal: Number(o.subtotal) || 0,
    tax: Number(o.tax) || 0,
    total: Number(o.total) || 0,
    kitchenNotes: String(o.kitchenNotes || ''),
    kotRecords: (Array.isArray(o.kotRecords) ? o.kotRecords : []).map((k) => ({
      kotNumber: String(k.kotNumber || ''),
      printedAt: k.printedAt || null,
      notes: String(k.notes || ''),
      addedBy: String(k.addedBy || ''),
      items: (Array.isArray(k.items) ? k.items : []).map((i) => ({
        name: String(i.name || ''),
        quantity: Number(i.quantity) || 0,
        notes: String(i.notes || ''),
      })),
    })),
    idempotencyKey: o.idempotencyKey ? String(o.idempotencyKey) : undefined,
    createdAt: o.createdAt || null,
    updatedAt: o.updatedAt || null,
  };
}
