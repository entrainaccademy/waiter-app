// API / socket URL configuration. Only a public base URL is ever configured here - never secrets.

export function normalizeBaseUrl(raw) {
  let v = String(raw || '').trim();
  if (!v) return '';
  while (v.endsWith('/')) v = v.slice(0, -1);
  if (!/\/api$/i.test(v)) v = `${v}/api`;
  return v;
}

export function socketUrlFromBase(apiBase) {
  return String(apiBase || '').replace(/\/api\/?$/i, '');
}

const rawBase =
  (typeof process !== 'undefined' && process.env && process.env.EXPO_PUBLIC_API_BASE_URL) || '';

export const API_BASE_URL = normalizeBaseUrl(rawBase);
export const SOCKET_URL = socketUrlFromBase(API_BASE_URL);
export const IS_CONFIGURED = API_BASE_URL.length > 0;

export const REQUEST_TIMEOUT_MS = 15000;
export const CREATE_ORDER_TIMEOUT_MS = 30000;
