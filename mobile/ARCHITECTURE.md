# Architecture, decisions, audit notes

## Stack decisions
Expo SDK 58 / React Native 0.88, **JavaScript** (no TypeScript migration), React Navigation (stack + bottom tabs), `socket.io-client` 4.8,
`expo-secure-store`, `@react-native-community/netinfo`, `expo-haptics`. State = React context (Auth, Data, Cart); no state/query library.
Where the handover prompt (doc 5) conflicts with the task brief (it proposes TypeScript, Expo Router, TanStack Query, Zustand, zod), the task brief won.

```
src/config      env.js (base URL normalisation)
src/domain      PURE logic, unit-tested: money, tableStatus, catalog (cost stripping), cart, payload, orders, realtime reducers, errors
src/services    http (token-bound fetch, no retry), api (waiter-allowed endpoints only), authService, orderSubmit, socket, tokenStore
src/context     AuthContext, DataContext (state + realtime + reconcile), CartContext (per-table drafts + submit state machine)
src/screens     Login, Dashboard, Tables, Menu, Cart, Orders(+History), OrderDetail, Profile
src/navigation  RootNavigator (auth gate; data/cart providers keyed by user id)
tools/integration  runner + suite against the real backend (isolated)
```

## Revalidation of handover contracts against current source (2026-12-12)
Confirmed in `backend/src`: waiter create-order guard (`orderRoutes.js:242-253`), add-items role guard + `ADD_ITEMS_*` codes, read-order roles, `/auth/me` shape,
socket handshake + `realtime:*` events. Confirmed by running them: login/me/logout/revocation, tenant isolation (REST + sockets), idempotency lookup, KOT numbering,
server recalculation matching `computeTotals`, billed table stays stored `Occupied`, waiter 403 on settle/cancel/takeaway/product writes, cost fields present in `/products` (C-11).

**Differences / additions found while verifying (documented, not changed):**
1. Re-sending a create with the **same idempotency key to a table that is now occupied returns 409 (table occupied), not `200 duplicate:true`** - the table check runs before the idempotency lookup.
   Consequence: after an unknown outcome the app reconciles by looking the key up in `GET /orders` first; "Send again" is offered only when the key is absent AND the table is still Available.
2. The doc says reconcile uses `limit=50`; an outcome-unknown order older than the 50 newest dine-in orders would not be found - the app then falls back to table state (occupied => no resend).
3. Backend suite output reports pre-existing audit findings (e.g. F-11b refund stock, F-6 concurrent create); they are backend items and unrelated to this app.

## Submission state machine (CartContext + services/orderSubmit.js)
`idle -> sending -> sent | failed | unknown`; `unknown -> (user taps Check) -> sent | absent | blocked | ambiguous | unknown`; `absent -> manual Send again`.
- Synchronous lock before the first `await`; draft frozen while sending/unknown; one network attempt per call; 30 s timeout; never retried; no queue; nothing persisted.
- `sent` only after HTTP 2xx with a parseable order. `failed` only for responses that prove nothing happened (400/401/403/404/409, `ADD_ITEMS_UNAVAILABLE`).
  Everything else (timeout, network drop, 5xx, 503 `ADD_ITEMS_RESULT_UNKNOWN`, unreadable body, session changed mid-flight) is `unknown` and shows the required warning text.
- Reconciliation is READ-ONLY (`GET /orders`, `GET /tables`, `GET /orders/:number`).

## Security notes
JWT only in SecureStore; in-memory copy for requests; requests bound to the token they were sent with (late responses after a user switch are discarded; sign-out aborts in-flight requests);
a 401/socket rejection is confirmed with `GET /auth/me` before signing out; network/5xx/503 never sign out. Role gate is client UX only - the backend re-checks role, session and tenant on every request (proved in the integration suite).
Catalogue payloads are reduced to a minimal shape on arrival (cost/mrp/margin/price-book dropped) and never persisted. Prices come from the catalogue; no price/discount/status controls exist; create sends constant `Pending/PENDING/CONFIRMED`.
No tenant/shop id is ever sent. No analytics/crash SDK. `allowBackup=false`. 5xx messages are generic (server text is shown only for 4xx business errors).

## Known limitations / residual risks
- Create-order totals are client-computed because the backend trusts them (C-1); the formula is verified equal to the backend's recalculation, but a modified client could still send arbitrary prices - a **backend hardening item**.
- If the app is killed mid-send there is no persisted pending marker (drafts are memory-only by design); the waiter must check the order list/cashier (the Orders tab and table grid show the truth).
- Shop-wide orders: order history and active orders are not per-waiter (no `waiterId` in the schema).
- READY is shown as a status badge/count only; there is no alert or push.
- Menu cards are text-only (no images) for speed; availability can be stale because sales emit no menu events - the catalogue refreshes every 3 min on the menu screen, on menu events and after stock errors.
- Not tested on a physical device/emulator in this environment (no Android toolchain was run); Metro bundling for Android succeeds.
- `npm audit` reports 3 moderate advisories in Expo's build tooling (`minimatch` via `@expo/fingerprint`), not in shipped app code.
