// Error model + mutation outcome classification.

export class ApiError extends Error {
  constructor({ kind, status = 0, code = '', message = '', shortages = null }) {
    super(message || kind);
    this.name = 'ApiError';
    this.kind = kind; // network | timeout | auth | forbidden | notfound | conflict | validation | unavailable | server | stale | unknown
    this.status = status;
    this.code = code;
    this.shortages = shortages;
  }
}

export const UNKNOWN_ORDER_MESSAGE =
  'Order status could not be confirmed. Please check the existing order list or ask the cashier before submitting again.';

export function kindFromStatus(status, code) {
  if (status === 401) return 'auth';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'notfound';
  if (status === 409) return 'conflict';
  if (status === 400) return 'validation';
  if (status === 503) return 'unavailable';
  if (status >= 500) return 'server';
  return 'unknown';
}

// Only these prove that the request changed nothing. Everything else on a write is an UNKNOWN outcome.
export function isCertainFailure(err) {
  if (!(err instanceof ApiError)) return false;
  if (err.code === 'ADD_ITEMS_RESULT_UNKNOWN') return false;
  if (err.code === 'ADD_ITEMS_UNAVAILABLE') return true; // server states "No changes were made"
  return ['validation', 'forbidden', 'notfound', 'conflict', 'auth'].includes(err.kind);
}

export function isUnknownOutcome(err) {
  return !isCertainFailure(err) && !(err instanceof ApiError && err.kind === 'stale');
}

// Message shown to the waiter. Business-rule errors (4xx) pass the server text; faults never leak internals.
export function userMessage(err) {
  if (!(err instanceof ApiError)) return 'Something went wrong. Please try again.';
  switch (err.kind) {
    case 'network':
      return 'Cannot reach the server. Check your Wi-Fi connection.';
    case 'timeout':
      return 'The server took too long to respond.';
    case 'auth':
      return 'Your session has ended. Please sign in again.';
    case 'forbidden':
      return err.message && !/^forbidden\.?$/i.test(err.message) ? err.message : 'This action is not allowed for your account.';
    case 'unavailable':
      return err.code === 'ADD_ITEMS_UNAVAILABLE'
        ? 'Adding items is temporarily unavailable. No changes were made.'
        : 'The service is temporarily unavailable. Please try again shortly.';
    case 'server':
      return 'The server had a problem. Please try again shortly.';
    case 'validation':
    case 'conflict':
    case 'notfound':
      return err.message || 'The request could not be completed.';
    default:
      return 'Something went wrong. Please try again.';
  }
}

export function formatShortages(shortages) {
  if (!Array.isArray(shortages) || !shortages.length) return '';
  return shortages
    .slice(0, 6)
    .map((s) => `${s.variantName ? `${s.ingredientName} (${s.variantName})` : s.ingredientName || 'Item'}: need ${s.required}, have ${s.available}${s.unit ? ` ${s.unit}` : ''}`)
    .join('\n');
}
