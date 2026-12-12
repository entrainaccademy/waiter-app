// Server-state for the signed-in waiter: settings, tables (+ each table's live order), catalogue, order history.
// Everything is held in memory only. Raw catalogue payloads are normalised (cost data stripped) on arrival.
// Realtime events patch this state; REST is the source of truth and is re-read on reconnect/resume.

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { api } from '../services/api.js';
import { getSocketStatus, onSocketEvent, onSocketStatus, resumeSocket } from '../services/socket.js';
import { pickTable } from '../domain/tableStatus.js';
import { pickOrder } from '../domain/orders.js';
import { buildCatalog } from '../domain/catalog.js';
import { ApiError, userMessage } from '../domain/errors.js';
import { SOCKET_EVENTS, applyOrderToTables, applyTableEvent, upsertOrderInList } from '../domain/realtime.js';

const DataContext = createContext(null);
export const useData = () => useContext(DataContext);

const HISTORY_PAGE = 30;
const POLL_UNHEALTHY_MS = 10000;
const RECONCILE_HEALTHY_MS = 120000;
const SLEEP_THRESHOLD_MS = 30000;
const MIN_COOLDOWN_MS = 1500;
const CATALOG_STALE_MS = 3 * 60 * 1000;

async function withReadRetry(fn, attempts = 3) {
  // Reads only: bounded back-off, never on 401/403/404. (Writes are NEVER retried anywhere.)
  let lastErr;
  for (let i = 0; i < attempts; i += 1) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      if (e instanceof ApiError && ['auth', 'forbidden', 'notfound', 'stale', 'validation'].includes(e.kind)) throw e;
      if (i < attempts - 1) await new Promise((r) => setTimeout(r, 800 * 2 ** i));
    }
  }
  throw lastErr;
}

export function DataProvider({ children }) {
  const [tables, setTables] = useState([]);
  const [settings, setSettings] = useState(null);
  const [catalog, setCatalog] = useState({ items: [], categories: [] });
  const [history, setHistory] = useState({ orders: [], page: 0, done: false, loading: false, error: '' });
  const [state, setState] = useState({ loading: true, error: '', lastSync: 0, catalogLoadedAt: 0, catalogError: '' });
  const [live, setLive] = useState(getSocketStatus());
  const [online, setOnline] = useState(true);

  const tablesRef = useRef([]);
  const burst = useRef({ count: 0, at: 0 });
  const mounted = useRef(true);
  const inflight = useRef({});
  const lastSyncRef = useRef(0);
  const lastReconcile = useRef(0);
  const refetchTimer = useRef(null);
  const catalogTimer = useRef(null);
  const liveRef = useRef(live);
  liveRef.current = live;
  const loadHistoryRef = useRef(null);
  const historyLoadedRef = useRef(false);
  historyLoadedRef.current = history.orders.length > 0;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimeout(refetchTimer.current);
      clearTimeout(catalogTimer.current);
    };
  }, []);

  // tables are updated through this so event handlers always read the latest value synchronously
  const updateTables = useCallback((fn) => {
    const next = fn(tablesRef.current);
    if (next !== tablesRef.current) {
      tablesRef.current = next;
      setTables(next);
    }
  }, []);

  // single-flight helper: concurrent callers share one request
  const once = useCallback((key, fn) => {
    if (inflight.current[key]) return inflight.current[key];
    const p = fn().finally(() => {
      delete inflight.current[key];
    });
    inflight.current[key] = p;
    return p;
  }, []);

  const refreshTables = useCallback(
    () =>
      once('tables', async () => {
        const res = await withReadRetry(() => api.tables());
        if (!mounted.current) return;
        const list = (res.data || []).map(pickTable).filter(Boolean);
        tablesRef.current = list;
        setTables(list);
        lastSyncRef.current = Date.now();
        setState((s) => ({ ...s, lastSync: lastSyncRef.current, error: '' }));
      }),
    [once]
  );

  const refreshSettings = useCallback(
    () =>
      once('settings', async () => {
        const res = await withReadRetry(() => api.settings());
        const d = res.data || {};
        if (!mounted.current) return;
        setSettings({
          businessName: String(d.businessName || ''),
          gstEnabled: d.gstEnabled === true,
          gstRate: Number(d.gstRate) || 0,
          taxPricingType: d.taxPricingType === 'inclusive' ? 'inclusive' : 'exclusive',
          enableTableBasedOrdering: d.enableTableBasedOrdering === true,
        });
      }),
    [once]
  );

  const refreshCatalog = useCallback(
    () =>
      once('catalog', async () => {
        try {
          const [p, r, m] = await Promise.all([
            withReadRetry(() => api.products()),
            withReadRetry(() => api.recipes()),
            withReadRetry(() => api.master()),
          ]);
          // Normalise immediately: cost/margin/price-book data is dropped here and the raw payload is not kept.
          const built = buildCatalog({ products: p.data, recipes: r.recipes, master: m.data });
          if (!mounted.current) return;
          setCatalog(built);
          setState((s) => ({ ...s, catalogLoadedAt: Date.now(), catalogError: '' }));
        } catch (e) {
          if (mounted.current) setState((s) => ({ ...s, catalogError: userMessage(e) }));
          throw e;
        }
      }),
    [once]
  );

  const refreshAll = useCallback(async () => {
    setState((s) => ({ ...s, loading: s.lastSync === 0 }));
    try {
      await Promise.all([refreshTables(), refreshSettings(), refreshCatalog().catch(() => {})]);
    } catch (e) {
      if (e instanceof ApiError && e.kind === 'stale') return;
      if (mounted.current) setState((s) => ({ ...s, error: userMessage(e) }));
    } finally {
      if (mounted.current) setState((s) => ({ ...s, loading: false }));
    }
  }, [refreshTables, refreshSettings, refreshCatalog]);

  const ensureFreshCatalog = useCallback(() => {
    if (Date.now() - state.catalogLoadedAt > CATALOG_STALE_MS) refreshCatalog().catch(() => {});
  }, [state.catalogLoadedAt, refreshCatalog]);

  const loadHistory = useCallback(
    async ({ reset = false } = {}) => {
      const cur = reset ? { page: 0, orders: [], done: false } : history;
      if (history.loading || (!reset && cur.done)) return;
      setHistory((h) => ({ ...h, loading: true, error: '' }));
      try {
        const page = cur.page + 1;
        const res = await withReadRetry(() => api.orders({ limit: HISTORY_PAGE, page }));
        const rows = (res.data || []).map(pickOrder).filter(Boolean);
        if (!mounted.current) return;
        setHistory({
          orders: reset ? rows : [...cur.orders, ...rows.filter((r) => !cur.orders.some((o) => o._id === r._id))],
          page,
          done: rows.length < HISTORY_PAGE,
          loading: false,
          error: '',
        });
      } catch (e) {
        if (mounted.current) setHistory((h) => ({ ...h, loading: false, error: userMessage(e) }));
      }
    },
    [history]
  );

  loadHistoryRef.current = loadHistory;

  // Apply an order returned by REST (create / add-items) so the UI reflects server state immediately after confirmation.
  const applyServerOrder = useCallback((order) => {
    updateTables((t) => applyOrderToTables(t, order));
    setHistory((h) => (h.orders.length ? { ...h, orders: upsertOrderInList(h.orders, order) } : h));
  }, [updateTables]);

  // ------- reconcile: cooldown + single-flight -------
  const reconcile = useCallback(
    async ({ force = false } = {}) => {
      const now = Date.now();
      if (!force && now - lastReconcile.current < MIN_COOLDOWN_MS) return;
      lastReconcile.current = now;
      try {
        await refreshTables();
      } catch {
        /* surfaced through lastSync staleness + banner */
      }
    },
    [refreshTables]
  );

  const scheduleTablesRefetch = useCallback(() => {
    clearTimeout(refetchTimer.current);
    refetchTimer.current = setTimeout(() => reconcile({ force: true }), 150);
  }, [reconcile]);

  const scheduleCatalogRefetch = useCallback(() => {
    clearTimeout(catalogTimer.current);
    catalogTimer.current = setTimeout(() => refreshCatalog().catch(() => {}), 400);
  }, [refreshCatalog]);

  // initial load
  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  // socket status
  useEffect(() => onSocketStatus(setLive), []);

  // socket events -> state. Handlers are registered once per provider mount (cleaned on unmount).
  useEffect(() => {
    const offs = [];
    for (const ev of SOCKET_EVENTS.ORDER) {
      offs.push(
        onSocketEvent(ev, (payload) => {
          const order = payload?.order;
          if (!order) return;
          updateTables((t) => applyOrderToTables(t, order, { eventName: ev }));
          setHistory((h) => (h.orders.length ? { ...h, orders: upsertOrderInList(h.orders, pickOrder(order)) } : h));
        })
      );
    }
    for (const ev of SOCKET_EVENTS.TABLE) {
      offs.push(
        onSocketEvent(ev, (payload) => {
          const r = applyTableEvent(tablesRef.current, payload);
          updateTables(() => r.tables);
          // transfer/merge/unmerge payloads are partial and carry no 'action': a burst of 2+ table events => re-read
          const now = Date.now();
          burst.current = now - burst.current.at < 400 ? { count: burst.current.count + 1, at: now } : { count: 1, at: now };
          if (r.refetch || burst.current.count >= 2) scheduleTablesRefetch();
        })
      );
    }
    for (const ev of SOCKET_EVENTS.MENU) offs.push(onSocketEvent(ev, scheduleCatalogRefetch));
    return () => offs.forEach((off) => off());
  }, [updateTables, scheduleTablesRefetch, scheduleCatalogRefetch]);

  // After every (re)connect the server has replayed nothing: re-read state over REST.
  const prevHealthy = useRef(false);
  useEffect(() => {
    if (live.healthy && !prevHealthy.current && lastSyncRef.current) {
      // tables (+ dashboard counts derive from them), the loaded order list and the catalogue
      reconcile({ force: true });
      if (historyLoadedRef.current) loadHistoryRef.current?.({ reset: true });
      scheduleCatalogRefetch();
    }
    prevHealthy.current = live.healthy;
  }, [live.healthy, reconcile, scheduleCatalogRefetch]);

  // Fallback poll: a 10 s timer exists ONLY while the socket is not healthy (and stops the moment it is restored);
  // while healthy there is just a 120 s safety reconcile. Skipped while backgrounded or without internet.
  const onlineRef = useRef(online);
  onlineRef.current = online;
  useEffect(() => {
    const everyMs = live.healthy ? RECONCILE_HEALTHY_MS : POLL_UNHEALTHY_MS;
    const id = setInterval(() => {
      if (AppState.currentState !== 'active' || !onlineRef.current) return;
      reconcile({ force: !live.healthy });
    }, everyMs);
    return () => clearInterval(id);
  }, [live.healthy, reconcile]);

  // background -> foreground
  useEffect(() => {
    let hiddenAt = 0;
    const sub = AppState.addEventListener('change', (next) => {
      if (next !== 'active') {
        hiddenAt = hiddenAt || Date.now();
        return;
      }
      const away = hiddenAt ? Date.now() - hiddenAt : 0;
      hiddenAt = 0;
      resumeSocket(); // reconnect the live connection right away (no-op when already connected)
      if (!liveRef.current.healthy || away >= SLEEP_THRESHOLD_MS) reconcile({ force: true });
    });
    return () => sub.remove();
  }, [reconcile]);

  // connectivity
  useEffect(() => {
    let was = true;
    const unsub = NetInfo.addEventListener((s) => {
      const isOn = s.isConnected !== false && s.isInternetReachable !== false;
      setOnline(isOn);
      if (isOn && !was) {
        resumeSocket();
        // wait briefly for the socket's own reconnect sync, then fall back
        setTimeout(() => {
          if (!liveRef.current.healthy || Date.now() - lastSyncRef.current > 3000) reconcile({ force: true });
        }, 3000);
      }
      was = isOn;
    });
    return () => unsub();
  }, [reconcile]);

  const value = useMemo(
    () => ({
      tables,
      settings,
      catalog,
      history,
      loading: state.loading,
      error: state.error,
      lastSync: state.lastSync,
      catalogError: state.catalogError,
      live,
      online,
      refreshAll,
      refreshTables,
      refreshCatalog,
      ensureFreshCatalog,
      loadHistory,
      applyServerOrder,
    }),
    [tables, settings, catalog, history, state, live, online, refreshAll, refreshTables, refreshCatalog, ensureFreshCatalog, loadHistory, applyServerOrder]
  );
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}
