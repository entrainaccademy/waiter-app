// Request bodies for the two write endpoints a waiter may use. Only fields the real API contract accepts.
// Status/payment fields are fixed constants - they are never user-controllable (handover caveat C-3).

import { computeTotals } from './money.js';

export function lineToApiItem(line) {
  const isRecipe = line.kind === 'recipe';
  const item = {
    itemType: isRecipe ? 'recipe' : 'product',
    name: line.name,
    variantId: line.variantId || '',
    variantName: line.variantName || '',
    variantSku: line.variantSku || '',
    variant: line.variantName || '',
    category: line.category || '',
    price: line.price,
    quantity: line.quantity,
    total: Math.round(line.price * line.quantity * 100) / 100,
    notes: (line.notes || '').trim(),
  };
  if (isRecipe) item.recipeId = line.recipeId;
  else item.product = line.productId;
  return item;
}

export function buildCreateOrderBody({ table, draft, settings }) {
  const totals = computeTotals(draft.lines, settings);
  return {
    idempotencyKey: draft.idempotencyKey,
    serviceType: 'Dine in',
    tableId: table._id,
    tableNumber: table.name,
    items: draft.lines.map(lineToApiItem),
    subtotal: totals.subtotal,
    discount: 0,
    discountPercent: 0,
    tax: totals.tax,
    taxRate: totals.taxRate,
    taxPricingType: totals.taxPricingType,
    gstEnabled: totals.gstEnabled,
    total: totals.total,
    paymentMethod: 'Pending',
    paymentStatus: 'PENDING',
    orderStatus: 'CONFIRMED',
    kitchenNotes: (draft.kitchenNotes || '').trim(),
    cashTendered: null,
    changeDue: null,
  };
}

// Add-items sends only {items, kitchenNotes}; the server recalculates totals.
export function buildAddItemsBody({ draft }) {
  return { items: draft.lines.map(lineToApiItem), kitchenNotes: (draft.kitchenNotes || '').trim() };
}
