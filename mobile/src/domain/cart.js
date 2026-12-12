// Per-table draft cart helpers (pure). Prices come only from the catalogue - there is no price editing.

export const MAX_QTY = 99;
export const MAX_NOTE = 120;

export function makeIdempotencyKey() {
  const rand = () => Math.random().toString(36).slice(2, 10);
  return `wk_${Date.now().toString(36)}_${rand()}${rand()}`;
}

export function emptyDraft() {
  return { lines: [], kitchenNotes: '', idempotencyKey: makeIdempotencyKey() };
}

export function lineKey(item, variant) {
  return variant ? `${item.id}__var__${variant.key}` : item.id;
}

export function addLine(lines, item, variant) {
  const key = lineKey(item, variant);
  const existing = lines.find((l) => l.key === key);
  if (existing) {
    return lines.map((l) => (l.key === key ? { ...l, quantity: Math.min(MAX_QTY, l.quantity + 1) } : l));
  }
  return [
    ...lines,
    {
      key,
      itemId: item.id,
      kind: item.kind,
      productId: item.productId,
      recipeId: item.recipeId,
      name: variant ? `${item.name} - ${variant.name}` : item.name,
      category: item.category,
      price: variant ? variant.price : item.price,
      quantity: 1,
      notes: '',
      variantId: variant ? variant.id : '',
      variantName: variant ? variant.name : '',
      variantSku: variant ? variant.sku : '',
    },
  ];
}

export function setQuantity(lines, key, quantity) {
  const q = Math.floor(Number(quantity));
  if (!Number.isFinite(q) || q <= 0) return lines.filter((l) => l.key !== key);
  return lines.map((l) => (l.key === key ? { ...l, quantity: Math.min(MAX_QTY, q) } : l));
}

export function setNote(lines, key, note) {
  return lines.map((l) => (l.key === key ? { ...l, notes: String(note || '').slice(0, MAX_NOTE) } : l));
}

export function removeLine(lines, key) {
  return lines.filter((l) => l.key !== key);
}

export function quantityByItem(lines) {
  const map = {};
  for (const l of lines) map[l.itemId] = (map[l.itemId] || 0) + l.quantity;
  return map;
}

export function totalQuantity(lines) {
  return lines.reduce((s, l) => s + l.quantity, 0);
}

// Returns an error string or null. Mirrors the server item rules so obvious mistakes never leave the device.
export function validateLines(lines) {
  if (!lines.length) return 'Add at least one item.';
  for (const l of lines) {
    if (!l.name) return 'An item has no name.';
    if (!Number.isInteger(l.quantity) || l.quantity < 1) return `Invalid quantity for ${l.name}.`;
    if (!(Number(l.price) >= 0)) return `Invalid price for ${l.name}.`;
    if (l.kind === 'product' && !l.productId) return `${l.name} is missing a product id.`;
    if (l.kind === 'recipe' && !l.recipeId) return `${l.name} is missing a recipe id.`;
  }
  return null;
}
