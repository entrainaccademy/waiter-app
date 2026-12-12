import { pickOrder } from './orders.js';

// Table display status. Follows the real server lifecycle (Available | Occupied | Reserved stored status)
// and the documented distinction:
//   - Billed   = the live order has orderStatus BILLED (server never persists Reserved for billed tables)
//   - Reserved = a manager-set Reserved table with NO live order
// Order-derived labels (Order Pending / Preparing / Ready / Served) are presentation of activeOrder.orderStatus.

export function getTableView(table) {
  const order = table?.activeOrder || null;
  const stored = table?.status;

  if (order) {
    const os = String(order.orderStatus || '').toUpperCase();
    switch (os) {
      case 'BILLED':
        return view('billed', 'Billed', 'billed', { canOrder: false, canView: true });
      case 'PREPARING':
        return view('preparing', 'Preparing', 'warn', { canOrder: true, canView: true });
      case 'READY':
        return view('ready', 'Ready', 'success', { canOrder: true, canView: true });
      case 'SERVED':
        return view('served', 'Served', 'neutral', { canOrder: true, canView: true });
      case 'PENDING':
      case 'CONFIRMED':
        return view('pending', 'Order Pending', 'info', { canOrder: true, canView: true });
      default:
        return view('occupied', 'Occupied', 'info', { canOrder: true, canView: true });
    }
  }
  if (stored === 'Reserved') return view('reserved', 'Reserved', 'reserved', { canOrder: false, canView: false });
  if (stored === 'Occupied') return view('occupied', 'Occupied', 'info', { canOrder: false, canView: false, unknownOrder: true });
  return view('available', 'Available', 'success', { canOrder: true, canView: false, isNew: true });
}

function view(key, label, tone, extra) {
  return { key, label, tone, canOrder: false, canView: false, isNew: false, unknownOrder: false, ...extra };
}

// A merged secondary table must redirect to its primary (only the primary accepts orders).
export function resolveTable(tables, table) {
  if (!table) return null;
  if (table.mergedWithTableId && !table.isMergedPrimary) {
    const primary = (tables || []).find((t) => String(t._id) === String(table.mergedWithTableId));
    if (primary) return primary;
  }
  return table;
}

export function tableCounts(tables) {
  const c = { total: 0, available: 0, occupied: 0 };
  for (const t of tables || []) {
    if (t.mergedWithTableId && !t.isMergedPrimary) continue; // secondary shows via primary
    c.total += 1;
    const v = getTableView(t);
    if (v.key === 'available') c.available += 1;
    else if (v.key !== 'reserved') c.occupied += 1;
  }
  return c;
}

export function pickTable(t) {
  if (!t || typeof t !== 'object') return null;
  return {
    _id: String(t._id || t.id || t.tableId || ''),
    name: String(t.name || ''),
    section: String(t.section || ''),
    capacity: Number(t.capacity) || 0,
    combinedCapacity: Number(t.combinedCapacity) || Number(t.capacity) || 0,
    isActive: t.isActive !== false,
    status: ['Available', 'Occupied', 'Reserved'].includes(t.status) ? t.status : 'Available',
    currentOrderId: t.currentOrderId ? String(t.currentOrderId) : null,
    currentOrderNumber: String(t.currentOrderNumber || ''),
    isMergedPrimary: !!t.isMergedPrimary,
    mergedWithTableId: t.mergedWithTableId ? String(t.mergedWithTableId) : null,
    mergedTableNames: Array.isArray(t.mergedTableNames) ? t.mergedTableNames : [],
    activeOrder: t.activeOrder ? pickOrder(t.activeOrder) : null,
  };
}
