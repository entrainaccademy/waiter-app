// Per-table draft carts + the order submission state machine.
//
// Phases per table:  idle -> sending -> sent | failed | unknown
//   unknown -> (user taps "Check order status", READ-ONLY) -> sent | absent | blocked | ambiguous | unknown
//   absent  -> user may press Send again manually (never automatic)
//
// Guard rules:
//  * a synchronous lock (ref) is taken BEFORE the first await, so double taps / re-renders can never start 2 requests;
//  * the draft is frozen while sending / unknown / checking / ambiguous;
//  * there is no retry and no queue; nothing is persisted (drafts live in memory only).

import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { createSubmitService } from '../services/orderSubmit.js';
import { api } from '../services/api.js';
import { useData } from './DataContext.js';
import { addLine, emptyDraft, makeIdempotencyKey, removeLine, setNote, setQuantity, totalQuantity, validateLines } from '../domain/cart.js';
import { getTableView } from '../domain/tableStatus.js';
import { UNKNOWN_ORDER_MESSAGE, formatShortages, userMessage } from '../domain/errors.js';

const CartContext = createContext(null);
export const useCart = () => useContext(CartContext);

const submitService = createSubmitService({ api });
const FROZEN = ['sending', 'unknown', 'checking', 'ambiguous', 'blocked'];
const IDLE = { phase: 'idle' };

export function CartProvider({ children }) {
  const data = useData();
  const [drafts, setDrafts] = useState({});
  const [submits, setSubmits] = useState({});
  const lock = useRef(new Set());
  const draftsRef = useRef({});
  const submitsRef = useRef({});

  const setDraftsSync = (fn) => {
    const next = fn(draftsRef.current);
    draftsRef.current = next;
    setDrafts(next);
  };
  const setSubmit = (tableId, patch) => {
    const next = { ...submitsRef.current, [tableId]: patch ? { ...(submitsRef.current[tableId] || IDLE), ...patch } : IDLE };
    submitsRef.current = next;
    setSubmits(next);
  };

  const getDraft = useCallback((tableId) => drafts[tableId] || null, [drafts]);
  const getSubmit = useCallback((tableId) => submits[tableId] || IDLE, [submits]);
  const isFrozen = useCallback((tableId) => FROZEN.includes((submits[tableId] || IDLE).phase), [submits]);

  const mutate = useCallback((tableId, fn) => {
    const phase = (submitsRef.current[tableId] || IDLE).phase;
    if (FROZEN.includes(phase)) return; // frozen while a send is unresolved
    const rotateKey = phase === 'absent'; // a changed draft after "not received" is a new submission
    if (['failed', 'absent', 'sent'].includes(phase)) setSubmit(tableId, null);
    setDraftsSync((all) => {
      const cur = all[tableId] || emptyDraft();
      const next = fn(cur);
      return { ...all, [tableId]: rotateKey ? { ...next, idempotencyKey: makeIdempotencyKey() } : next };
    });
  }, []);

  const actions = useMemo(
    () => ({
      addItem: (tableId, item, variant) => mutate(tableId, (d) => ({ ...d, lines: addLine(d.lines, item, variant) })),
      setQuantity: (tableId, key, q) => mutate(tableId, (d) => ({ ...d, lines: setQuantity(d.lines, key, q) })),
      setNote: (tableId, key, note) => mutate(tableId, (d) => ({ ...d, lines: setNote(d.lines, key, note) })),
      removeLine: (tableId, key) => mutate(tableId, (d) => ({ ...d, lines: removeLine(d.lines, key) })),
      setKitchenNotes: (tableId, text) => mutate(tableId, (d) => ({ ...d, kitchenNotes: String(text || '').slice(0, 200) })),
      clearDraft: (tableId) => mutate(tableId, () => emptyDraft()),
    }),
    [mutate]
  );

  const finishSent = useCallback(
    (tableId, order, extra = {}) => {
      data.applyServerOrder(order);
      setDraftsSync((all) => ({ ...all, [tableId]: emptyDraft() })); // new draft => rotated idempotency key
      lock.current.delete(tableId);
      setSubmit(tableId, { phase: 'sent', order, message: '', error: '', ...extra });
    },
    [data]
  );

  const submit = useCallback(
    async (table, tableFromServer) => {
      const tableId = table._id;
      // ---- synchronous guards (before any await) ----
      if (lock.current.has(tableId)) return;
      const phase = (submitsRef.current[tableId] || IDLE).phase;
      if (['sending', 'unknown', 'checking', 'ambiguous', 'blocked'].includes(phase)) return;
      const draft = draftsRef.current[tableId];
      const bad = draft ? validateLines(draft.lines) : 'Add at least one item.';
      if (bad) return setSubmit(tableId, { phase: 'failed', message: bad, error: 'validation', shortages: '' });
      if (!data.online) return setSubmit(tableId, { phase: 'failed', message: 'You are offline. Connect to the restaurant Wi-Fi to send orders.', shortages: '' });
      if (!data.settings) return setSubmit(tableId, { phase: 'failed', message: 'Settings are still loading. Please try again in a moment.', shortages: '' });

      const view = getTableView(tableFromServer || table);
      const live = (tableFromServer || table).activeOrder;
      const mode = live ? 'add' : 'create';
      if (mode === 'create' && !(view.key === 'available')) {
        return setSubmit(tableId, { phase: 'failed', message: 'This table is not available for a new order. Refresh the tables.', shortages: '' });
      }
      if (mode === 'add' && !view.canOrder) {
        return setSubmit(tableId, { phase: 'failed', message: 'This table has been billed. No more items can be added.', shortages: '' });
      }

      lock.current.add(tableId);
      setSubmit(tableId, { phase: 'sending', mode, message: '', shortages: '', error: '' });

      let result;
      if (mode === 'create') {
        result = await submitService.createOrder({ table: tableFromServer || table, draft, settings: data.settings });
      } else {
        result = await submitService.addItems({ order: live, draft });
      }

      if (result.outcome === 'sent') {
        return finishSent(tableId, result.order, { mode, newKot: result.newKot || null, duplicate: !!result.duplicate });
      }
      if (result.outcome === 'failed') {
        lock.current.delete(tableId);
        const err = result.error;
        setSubmit(tableId, { phase: 'failed', mode, message: userMessage(err), shortages: formatShortages(err.shortages), error: err.kind });
        if (err.shortages) data.refreshCatalog().catch(() => {});
        if (err.kind === 'conflict' || err.kind === 'notfound' || (err.kind === 'validation' && mode === 'add')) data.refreshTables().catch(() => {});
        return;
      }
      // UNKNOWN: keep the lock semantics through the phase; never resend automatically
      lock.current.delete(tableId);
      setSubmit(tableId, {
        phase: 'unknown',
        mode,
        message: UNKNOWN_ORDER_MESSAGE,
        shortages: '',
        error: result.error?.code || result.error?.kind || 'unknown',
        snapshot: result.snapshot || null,
        sentQuantity: result.sentQuantity || 0,
        idempotencyKey: draft.idempotencyKey,
        tableRef: { _id: table._id, name: (tableFromServer || table).name },
      });
    },
    [data, finishSent]
  );

  // READ-ONLY reconciliation after an unknown outcome.
  const checkOutcome = useCallback(
    async (tableId) => {
      const s = submitsRef.current[tableId];
      if (!s || !['unknown', 'ambiguous', 'blocked'].includes(s.phase) || lock.current.has(tableId)) return;
      lock.current.add(tableId);
      setSubmit(tableId, { phase: 'checking' });
      try {
        if (s.mode === 'create') {
          const r = await submitService.reconcileCreate({ table: s.tableRef, idempotencyKey: s.idempotencyKey });
          if (r.result === 'found') return finishSent(tableId, r.order, { mode: 'create', recovered: true });
          if (r.result === 'absent') return setSubmit(tableId, { phase: 'absent', message: 'The server did not receive this order. You can send it again.' });
          if (r.result === 'table_taken') {
            data.refreshTables().catch(() => {});
            return setSubmit(tableId, { phase: 'blocked', message: `This table is now occupied${r.order ? ` by order ${r.order.orderNumber}` : ''}. Do not send again - open that order and add items instead.` });
          }
          return setSubmit(tableId, { phase: 'unknown', message: `Could not check right now. ${UNKNOWN_ORDER_MESSAGE}` });
        }
        const r = await submitService.reconcileAddItems({ snapshot: s.snapshot, sentQuantity: s.sentQuantity });
        if (r.result === 'delivered') return finishSent(tableId, r.order, { mode: 'add', recovered: true });
        if (r.result === 'absent') {
          data.applyServerOrder(r.order);
          return setSubmit(tableId, { phase: 'absent', message: 'These items were not added. You can send them again.' });
        }
        if (r.result === 'ambiguous') {
          data.applyServerOrder(r.order);
          return setSubmit(tableId, { phase: 'ambiguous', message: 'The order changed, possibly by someone else. Open the order and check whether your items are on it before deciding.' });
        }
        return setSubmit(tableId, { phase: 'unknown', message: `Could not check right now. ${UNKNOWN_ORDER_MESSAGE}` });
      } finally {
        lock.current.delete(tableId);
      }
    },
    [data, finishSent]
  );

  // After the waiter personally verified an ambiguous add-items: either way the draft stops being "unresolved".
  const resolveAmbiguous = useCallback((tableId, { added }) => {
    if (added) setDraftsSync((all) => ({ ...all, [tableId]: emptyDraft() }));
    setSubmit(tableId, null);
  }, []);

  const dismissResult = useCallback((tableId) => {
    const p = (submitsRef.current[tableId] || IDLE).phase;
    if (['sent', 'failed', 'absent'].includes(p)) setSubmit(tableId, null);
  }, []);

  const value = useMemo(
    () => ({ getDraft, getSubmit, isFrozen, ...actions, submit, checkOutcome, resolveAmbiguous, dismissResult, totalQuantity, makeIdempotencyKey }),
    [getDraft, getSubmit, isFrozen, actions, submit, checkOutcome, resolveAmbiguous, dismissResult]
  );
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
