// Catalogue normalisation. The products/recipes/master endpoints expose cost, margin, MRP, supplier-ish data
// to waiters (handover caveat C-11). Everything is reduced to a minimal menu-item shape IMMEDIATELY after
// the fetch; the raw payloads are never stored, persisted or logged. Cost fields are not copied.

const isStr = (v) => typeof v === 'string' && v.trim().length > 0;

// Uploaded food photo URL (same rules as the web portal). Relative paths resolve against the server origin.
import { SOCKET_URL } from '../config/env.js';
export function imageOf(...cands) {
  for (const c of cands) {
    if (!isStr(c)) continue;
    const v = c.trim();
    if (v.includes('images.unsplash.com') || v.startsWith('data:')) continue;
    if (/^https?:\/\//i.test(v)) return v;
    if (v.startsWith('//')) return `https:${v}`;
    if (v.startsWith('/') && SOCKET_URL) return `${SOCKET_URL}${v}`;
  }
  return '';
}

export function normalizeCategories(master) {
  const cats = Array.isArray(master?.categories) ? master.categories : [];
  return cats
    .filter((c) => isStr(c?.name) && String(c.status || 'Active') !== 'Inactive')
    .map((c) => ({ name: String(c.name).trim(), order: Number(c.displayOrder) || 0 }))
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
}

function normalizeVariants(list) {
  return (Array.isArray(list) ? list : [])
    .filter((v) => v && isStr(v.name))
    .map((v, i) => {
      const id = String(v._id || v.id || v.name);
      return {
        key: id.replace(/\s+/g, '_') || String(i),
        id: String(v._id || v.id || ''),
        name: String(v.name).trim(),
        sku: String(v.sku || ''),
        price: Number(v.price) || 0,
        trackStock: v.trackStock !== false,
        stock: Number.isFinite(Number(v.stockQuantity)) ? Number(v.stockQuantity) : null,
        available: v.isAvailable !== false,
      };
    });
}

export function normalizeProducts(rawProducts, categoryNames = [], recipeImages = new Map()) {
  const catSet = new Set(categoryNames.map((c) => String(c).toLowerCase()));
  const out = [];
  for (const p of Array.isArray(rawProducts) ? rawProducts : []) {
    if (!p || !isStr(p.name)) continue;
    if (p.status === 'Inactive' || p.isDeleted === true) continue;
    if (p.itemType === 'category' || p.isCategory === true) continue;
    const nameLc = String(p.name).trim().toLowerCase();
    const price = Number(p.price) || 0;
    // rows that are really category headers: name equals a category (or its own category) and no price
    if (price <= 0 && (catSet.has(nameLc) || nameLc === String(p.category || '').trim().toLowerCase())) continue;

    const hasVariants = p.itemType === 'variants' && Array.isArray(p.variants) && p.variants.length > 0;
    const variants = hasVariants ? normalizeVariants(p.variants) : [];
    const tracked = p.trackStock === true;
    const stock = Number.isFinite(Number(p.stockQuantity)) ? Number(p.stockQuantity) : null;
    const variantsOk = !hasVariants || variants.some((v) => v.available && (!v.trackStock || v.stock == null || v.stock > 0));
    out.push({
      id: String(p._id || p.id),
      kind: 'product',
      productId: String(p._id || p.id),
      recipeId: null,
      name: String(p.name).trim(),
      category: String(p.category || 'Other').trim() || 'Other',
      description: String(p.description || ''),
      price,
      hasVariants: hasVariants && variants.length > 0,
      variants,
      popular: p.popular === true,
      image: imageOf(p.imageUrl, p.image, p.recipeImage, p.photo, p.thumbnail, p.image_url) || recipeImages.get(nameLc) || '',
      available: p.isAvailable !== false && variantsOk && (!tracked || hasVariants || stock == null || stock > 0),
      searchText: `${p.name} ${p.description || ''}`.toLowerCase(),
    });
  }
  return out;
}

export function normalizeRecipes(rawRecipes) {
  const out = [];
  for (const r of Array.isArray(rawRecipes) ? rawRecipes : []) {
    if (!r || !isStr(r.dishName)) continue;
    if (String(r.status || 'Active') !== 'Active') continue;
    const max = r.maxServings;
    out.push({
      id: `recipe_${r._id || r.id}`,
      kind: 'recipe',
      productId: null,
      recipeId: String(r._id || r.id),
      name: String(r.dishName).trim(),
      category: String(r.category || 'Other').trim() || 'Other',
      description: '',
      price: Number(r.sellingPrice) || 0,
      hasVariants: false,
      variants: [],
      popular: false,
      image: imageOf(r.image, r.imageUrl),
      available: r.isAvailable !== false && (max == null || Number(max) > 0),
      searchText: String(r.dishName).toLowerCase(),
    });
  }
  return out;
}

export function buildCatalog({ products, recipes, master }) {
  const categories = normalizeCategories(master);
  const names = categories.map((c) => c.name);
  const recipeImages = new Map();
  for (const r of Array.isArray(recipes) ? recipes : []) {
    const img = imageOf(r?.image, r?.imageUrl);
    if (img && isStr(r?.dishName)) recipeImages.set(r.dishName.trim().toLowerCase(), img);
  }
  const items = [...normalizeProducts(products, names, recipeImages), ...normalizeRecipes(recipes)].filter((i) => i.price > 0 || i.hasVariants);

  // Category tabs: master order first, then any category present on items but missing from master.
  const present = new Set(items.map((i) => i.category));
  const ordered = names.filter((n) => present.has(n));
  for (const c of present) if (!ordered.includes(c)) ordered.push(c);
  items.sort((a, b) => a.name.localeCompare(b.name));
  return { items, categories: ordered };
}

export function filterItems(items, { category, query }) {
  const q = String(query || '').trim().toLowerCase();
  return items.filter((i) => (!category || category === 'All' || i.category === category) && (!q || i.searchText.includes(q)));
}

export function priceRange(item) {
  if (!item.hasVariants) return { min: item.price, max: item.price };
  const prices = item.variants.map((v) => v.price);
  return { min: Math.min(...prices), max: Math.max(...prices) };
}
