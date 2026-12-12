import test from 'node:test';
import assert from 'node:assert/strict';
import { computeTotals } from '../src/domain/money.js';
import { getTableView, resolveTable, tableCounts } from '../src/domain/tableStatus.js';
import { buildCatalog, filterItems } from '../src/domain/catalog.js';
import { addLine, setQuantity, validateLines, emptyDraft, quantityByItem } from '../src/domain/cart.js';
import { buildCreateOrderBody, buildAddItemsBody } from '../src/domain/payload.js';
import { isLiveOrder, pickOrder } from '../src/domain/orders.js';
import { normalizeBaseUrl, socketUrlFromBase } from '../src/config/env.js';

test('totals: GST exclusive / inclusive / off', () => {
  const lines = [{ price: 120, quantity: 2 }];
  assert.deepEqual(
    (({ subtotal, tax, total }) => ({ subtotal, tax, total }))(computeTotals(lines, { gstEnabled: true, gstRate: 5, taxPricingType: 'exclusive' })),
    { subtotal: 240, tax: 12, total: 252 }
  );
  const inc = computeTotals(lines, { gstEnabled: true, gstRate: 5, taxPricingType: 'inclusive' });
  assert.equal(inc.total, 240);
  assert.equal(inc.tax, 11.43);
  const off = computeTotals(lines, { gstEnabled: false, gstRate: 5 });
  assert.equal(off.tax, 0);
  assert.equal(off.total, 240);
});

test('base url normalisation', () => {
  assert.equal(normalizeBaseUrl(' https://h.example.com/ '), 'https://h.example.com/api');
  assert.equal(normalizeBaseUrl('https://h.example.com/api/'), 'https://h.example.com/api');
  assert.equal(socketUrlFromBase('https://h.example.com/api'), 'https://h.example.com');
  assert.equal(normalizeBaseUrl(''), '');
});

const order = (os, extra = {}) => ({ _id: 'o1', orderNumber: 'LBN-1', serviceType: 'Dine in', orderStatus: os, paymentStatus: 'PENDING', items: [], kotRecords: [], ...extra });

test('table display status follows server lifecycle; Billed and Reserved are distinct', () => {
  assert.equal(getTableView({ status: 'Available', activeOrder: null }).key, 'available');
  assert.equal(getTableView({ status: 'Occupied', activeOrder: order('CONFIRMED') }).label, 'Order Pending');
  assert.equal(getTableView({ status: 'Occupied', activeOrder: order('PREPARING') }).key, 'preparing');
  assert.equal(getTableView({ status: 'Occupied', activeOrder: order('READY') }).key, 'ready');
  assert.equal(getTableView({ status: 'Occupied', activeOrder: order('SERVED') }).key, 'served');
  const billed = getTableView({ status: 'Occupied', activeOrder: order('BILLED') });
  assert.equal(billed.key, 'billed');
  assert.equal(billed.canOrder, false);
  const reserved = getTableView({ status: 'Reserved', activeOrder: null });
  assert.equal(reserved.key, 'reserved');
  assert.equal(reserved.canOrder, false);
  assert.notEqual(billed.key, reserved.key);
});

test('merged secondary resolves to primary; counts skip secondaries', () => {
  const tables = [
    { _id: 'a', name: 'T1', isMergedPrimary: true, status: 'Available' },
    { _id: 'b', name: 'T2', mergedWithTableId: 'a', isMergedPrimary: false, status: 'Available' },
    { _id: 'c', name: 'T3', status: 'Occupied', activeOrder: order('READY') },
  ];
  assert.equal(resolveTable(tables, tables[1])._id, 'a');
  assert.deepEqual(tableCounts(tables), { total: 2, available: 1, occupied: 1 });
});

test('catalogue strips cost data and category-header rows', () => {
  const products = [
    { _id: 'p1', name: 'Tea', category: 'Drinks', price: 20, cost: 5, mrp: 25, foodCostPercent: 20, isAvailable: true, itemType: 'standard', reorderPoint: 3, brand: 'x' },
    { _id: 'p2', name: 'Drinks', category: 'Drinks', price: 0, itemType: 'standard' },
    { _id: 'p3', name: 'Cat', itemType: 'category', price: 0 },
    { _id: 'p4', name: 'Pizza', category: 'Mains', price: 0, itemType: 'variants', variants: [
      { _id: 'v1', name: 'Half', sku: 'PH', price: 100, cost: 40, isAvailable: true },
      { _id: 'v2', name: 'Full', sku: 'PF', price: 180, cost: 70, isAvailable: false },
    ] },
    { _id: 'p5', name: 'Old', category: 'Mains', price: 10, status: 'Inactive' },
    { _id: 'p6', name: 'Soup', category: 'Mains', price: 50, isAvailable: false },
  ];
  const recipes = [{ _id: 'r1', dishName: 'Curry', category: 'Mains', sellingPrice: 150, calculatedCost: 60, profitMargin: 50, status: 'Active', maxServings: null }];
  const master = { categories: [{ name: 'Mains', displayOrder: 1 }, { name: 'Drinks', displayOrder: 2 }], priceBook: [{ secret: 1 }] };
  const { items, categories } = buildCatalog({ products, recipes, master });
  assert.deepEqual(categories, ['Mains', 'Drinks']);
  assert.deepEqual(items.map((i) => i.name).sort(), ['Curry', 'Pizza', 'Soup', 'Tea']);
  const json = JSON.stringify(items);
  for (const banned of ['cost', 'mrp', 'foodCost', 'profitMargin', 'reorderPoint', 'brand', 'priceBook', 'calculatedCost']) {
    assert.ok(!json.includes(`"${banned}`), `catalogue leaks ${banned}`);
  }
  const soup = items.find((i) => i.name === 'Soup');
  assert.equal(soup.available, false);
  const curry = items.find((i) => i.name === 'Curry');
  assert.equal(curry.id, 'recipe_r1');
  assert.equal(curry.available, true);
  assert.equal(filterItems(items, { category: 'Drinks', query: '' }).length, 1);
  assert.equal(filterItems(items, { category: 'All', query: 'cur' })[0].name, 'Curry');
});

test('cart: variants become their own lines, quantities, validation', () => {
  const pizza = { id: 'p4', kind: 'product', productId: 'p4', recipeId: null, name: 'Pizza', category: 'Mains', price: 0, hasVariants: true };
  const half = { key: 'v1', id: 'v1', name: 'Half', sku: 'PH', price: 100 };
  const full = { key: 'v2', id: 'v2', name: 'Full', sku: 'PF', price: 180 };
  let lines = addLine([], pizza, half);
  lines = addLine(lines, pizza, full);
  lines = addLine(lines, pizza, half);
  assert.equal(lines.length, 2);
  assert.equal(lines[0].quantity, 2);
  assert.equal(lines[0].name, 'Pizza - Half');
  assert.equal(quantityByItem(lines).p4, 3);
  lines = setQuantity(lines, lines[1].key, 0);
  assert.equal(lines.length, 1);
  assert.equal(validateLines([]), 'Add at least one item.');
  assert.equal(validateLines(lines), null);
});

test('create payload: constants fixed, catalogue prices, no tenant ids, product xor recipe', () => {
  const draft = emptyDraft();
  draft.lines = [
    { key: 'p1', itemId: 'p1', kind: 'product', productId: 'p1', recipeId: null, name: 'Tea', category: 'Drinks', price: 20, quantity: 2, notes: ' less sugar ', variantId: '', variantName: '', variantSku: '' },
    { key: 'recipe_r1', itemId: 'recipe_r1', kind: 'recipe', productId: null, recipeId: 'r1', name: 'Curry', category: 'Mains', price: 150, quantity: 1, notes: '', variantId: '', variantName: '', variantSku: '' },
  ];
  const body = buildCreateOrderBody({ table: { _id: 't1', name: 'T1' }, draft, settings: { gstEnabled: true, gstRate: 5, taxPricingType: 'exclusive' } });
  assert.equal(body.serviceType, 'Dine in');
  assert.equal(body.paymentMethod, 'Pending');
  assert.equal(body.paymentStatus, 'PENDING');
  assert.equal(body.orderStatus, 'CONFIRMED');
  assert.equal(body.discount, 0);
  assert.equal(body.tableId, 't1');
  assert.equal(body.tableNumber, 'T1');
  assert.equal(body.idempotencyKey, draft.idempotencyKey);
  assert.equal(body.subtotal, 190);
  assert.equal(body.tax, 9.5);
  assert.equal(body.total, 200);
  assert.equal(body.items[0].product, 'p1');
  assert.equal(body.items[0].recipeId, undefined);
  assert.equal(body.items[0].notes, 'less sugar');
  assert.equal(body.items[1].recipeId, 'r1');
  assert.equal(body.items[1].product, undefined);
  assert.equal(body.items[1].itemType, 'recipe');
  assert.ok(!('tenantId' in body) && !('shopId' in body));
  const add = buildAddItemsBody({ draft });
  assert.deepEqual(Object.keys(add).sort(), ['items', 'kitchenNotes']);
});

test('live order rule and pickOrder trimming', () => {
  assert.equal(isLiveOrder(order('PREPARING')), true);
  assert.equal(isLiveOrder(order('COMPLETED', { paymentStatus: 'PAID' })), false);
  assert.equal(isLiveOrder(order('CANCELLED')), false);
  assert.equal(isLiveOrder({ ...order('CONFIRMED'), serviceType: 'Takeaway' }), false);
  const picked = pickOrder({ ...order('CONFIRMED'), deductedMovements: [1], billingDetails: { gstin: 'x' }, items: [{ name: 'A', price: 1, quantity: 1, total: 1, cost: 9 }] });
  assert.ok(!('deductedMovements' in picked) && !('billingDetails' in picked));
  assert.ok(!('cost' in picked.items[0]));
});
