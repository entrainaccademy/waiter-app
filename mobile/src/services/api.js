// Endpoint functions - ONLY endpoints the waiter role is allowed to use in V1.
// Deliberately absent: settle, cancel, refund, order merge, status PATCH, table transfer/merge/unmerge,
// product/recipe/settings writes. They are out of scope for V1 and are not wrapped here.

import { API_BASE_URL, CREATE_ORDER_TIMEOUT_MS } from '../config/env.js';
import { createHttp } from './http.js';
import { getToken } from './session.js';
import { handleUnauthorized } from './authEvents.js';

export const http = createHttp({
  getBaseUrl: () => API_BASE_URL,
  getToken,
  onUnauthorized: handleUnauthorized,
});

const enc = encodeURIComponent;

export const api = {
  health: () => http.request('/health', { auth: false, timeoutMs: 8000 }),
  login: (email, password) => http.request('/auth/login', { method: 'POST', auth: false, body: { email, password } }),
  // Existing public endpoint: emails a single-use 15-minute reset link. Always answers generically (no account enumeration).
  forgotPassword: (email) => http.request('/auth/reset-password', { method: 'POST', auth: false, body: { email }, timeoutMs: 30000 }),
  me: () => http.request('/auth/me'),
  logout: () => http.request('/auth/logout', { method: 'POST', timeoutMs: 8000 }),

  settings: () => http.request('/settings'),
  tables: () => http.request('/tables?activeOnly=true'),
  products: () => http.request('/products'),
  recipes: () => http.request('/recipes?status=Active'),
  master: () => http.request('/master/all'),

  // Read-only order queries. NEVER combine `search` with `status` (search overrides status on the server).
  orders: ({ limit = 30, page = 1 } = {}) => http.request(`/orders?serviceType=${enc('Dine in')}&limit=${limit}&page=${page}`),
  orderByNumber: (orderNumber) => http.request(`/orders/${enc(orderNumber)}`),

  // Writes - single attempt, no retry. Callers own the unknown-outcome handling.
  createOrder: (body) => http.request('/orders', { method: 'POST', body, timeoutMs: CREATE_ORDER_TIMEOUT_MS }),
  addItems: (idOrNumber, body) => http.request(`/orders/${enc(idOrNumber)}/add-items`, { method: 'POST', body, timeoutMs: CREATE_ORDER_TIMEOUT_MS }),
};
