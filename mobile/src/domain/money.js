// Presentation totals. Mirrors the documented server arithmetic (recalculateOrderTotals).
// The backend remains authoritative on add-items; for create-order it trusts the values we send,
// so we send values computed with exactly this formula from catalogue prices.

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

export function computeTotals(lines, settings = {}) {
  const subtotal = round2(
    (lines || []).reduce((sum, l) => sum + Number(l.price || 0) * Number(l.quantity || 0), 0)
  );
  const gstEnabled = settings.gstEnabled === true;
  const gstRate = Number(settings.gstRate) || 0;
  const pricing = settings.taxPricingType === 'inclusive' ? 'inclusive' : 'exclusive';
  const taxable = Math.max(0, subtotal);

  let tax = 0;
  let total;
  if (gstEnabled && gstRate > 0) {
    if (pricing === 'exclusive') {
      tax = round2((taxable * gstRate) / 100);
      total = Math.round(taxable + tax);
    } else {
      tax = round2(taxable - taxable / (1 + gstRate / 100));
      total = Math.round(taxable);
    }
  } else {
    total = Math.round(taxable);
  }
  return {
    subtotal,
    tax,
    taxRate: gstEnabled ? gstRate : 0,
    taxPricingType: pricing,
    gstEnabled: gstEnabled && gstRate > 0,
    total,
  };
}

export function formatMoney(value, { decimals = 0 } = {}) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '-';
  return `₹${n.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}
