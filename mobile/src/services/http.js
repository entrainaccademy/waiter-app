// Single fetch wrapper. Rules enforced here:
//  - Bearer token only; NEVER sends tenant/shop identifiers.
//  - Every request is bound to the token it was sent with; if the session changes while it is in flight,
//    the request is aborted and its late response is discarded (identity safety).
//  - NO automatic retry of any request. Reads may be retried by the caller; writes never are.
//  - Never logs bodies, tokens or headers.

import { ApiError, kindFromStatus } from '../domain/errors.js';

export function createHttp({ getBaseUrl, getToken, onUnauthorized, fetchImpl, defaultTimeoutMs = 15000 }) {
  const inflight = new Set();
  const doFetch = fetchImpl || ((...a) => globalThis.fetch(...a));

  async function request(path, { method = 'GET', body, auth = true, timeoutMs = defaultTimeoutMs } = {}) {
    const tokenUsed = auth ? getToken() : null;
    if (auth && !tokenUsed) throw new ApiError({ kind: 'auth', status: 401, message: 'Not signed in.' });

    const controller = new AbortController();
    inflight.add(controller);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (tokenUsed) headers.Authorization = `Bearer ${tokenUsed}`;

    let res;
    try {
      res = await doFetch(`${getBaseUrl()}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (e) {
      clearTimeout(timer);
      inflight.delete(controller);
      if (auth && getToken() !== tokenUsed) throw new ApiError({ kind: 'stale', message: 'Session changed.' });
      throw new ApiError({ kind: timedOut ? 'timeout' : 'network', message: timedOut ? 'timeout' : 'network' });
    }

    let json = {};
    let parsed = true;
    try {
      json = await res.json();
    } catch {
      parsed = false;
      json = {};
    }
    clearTimeout(timer);
    inflight.delete(controller);

    if (auth && getToken() !== tokenUsed) throw new ApiError({ kind: 'stale', message: 'Session changed.' });

    const okEnvelope = res.ok && (json.success !== false) && (parsed || res.status === 204);
    if (!okEnvelope) {
      const status = res.status || 0;
      const kind = res.ok ? 'server' : kindFromStatus(status, json?.code);
      const err = new ApiError({
        kind,
        status,
        code: typeof json?.code === 'string' ? json.code : '',
        message: typeof json?.error === 'string' ? json.error : '',
        shortages: Array.isArray(json?.shortages) ? json.shortages : null,
      });
      if (status === 401 && auth && onUnauthorized) onUnauthorized(err);
      throw err;
    }
    return json;
  }

  function abortAll() {
    for (const c of inflight) {
      try { c.abort(); } catch { /* ignore */ }
    }
    inflight.clear();
  }

  return { request, abortAll };
}
