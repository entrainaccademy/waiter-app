# NexPOS Waiter (mobile) - V1

Android-first React Native (Expo, JavaScript) app for **Waiter** accounts. It talks to the **existing** NexPOS backend
(REST + Socket.IO) and adds nothing to it: no new backend, database, auth system, KOT system or order collection.

## Run it

```bash
cd mobile
npm install
cp .env.example .env          # set EXPO_PUBLIC_API_BASE_URL=https://<your-nexpos-host>/api   (public URL only, no secrets)
npx expo start                # scan with Expo Go (Android)
```

- Release builds must use an **HTTPS** base URL (Android blocks cleartext). The socket URL is derived from it (`/api` removed).
- Sign in with a waiter account created by a manager in the NexPOS web POS. Any other role is refused.

## Tests

```bash
npm test                                   # 55 unit tests (domain, HTTP, auth, submit state machine, reducers) - no backend needed
cd <backend dir> && node "<path-to>/mobile/tools/integration/run.mjs"   # 65 checks against the REAL backend code
```

The integration runner boots the real backend on a **throw-away loopback MongoDB replica set** (mongodb-memory-server from
the backend's own `node_modules`, mongod binary already installed there). It builds the child environment from scratch (no `.env`,
no Atlas URI), uses the backend's own isolation guard (blocks every non-loopback target), and hashes `backend/data` and
`backend/backups` before/after. It must be started with the backend directory as the working directory (that is where the cached
mongod binary is found). The backend is only read, never modified.

## Build an APK (EAS)

1. `npm i -g eas-cli && eas login` (your Expo account), then `eas init` inside `mobile/`.
2. Edit `eas.json`: replace `REPLACE-WITH-STAGING-HOST` with the real **HTTPS** API host.
3. `eas build -p android --profile preview` -> installable **APK** (internal distribution).
4. `eas build -p android --profile production` -> **AAB** for Play Store. Do this only with approval; nothing here has been built or published.

App id: `com.nexpos.waiter` (assumption - change in `app.json` if your Play/organisation id differs). `allowBackup` is disabled.
No native code beyond Expo modules is needed, so Expo Go works for development; use `eas build --profile preview` for a standalone APK.
Icon / splash in `assets/` are generated placeholders - replace with brand artwork before release.

## Scope (V1)

Implemented: waiter login/logout/session restore, dashboard, table grid, menu (categories, search, Full/Half variants, notes),
cart, create order (KOT-1), add items to an existing order (KOT-n), live status via Socket.IO, active orders + paged order list,
order details with KOT history, profile.

Deliberately NOT built (excluded by scope or unsupported by the backend): manager/admin/cashier login, request bill, mark served,
table transfer/merge, payments, discounts, price editing, offline queue, automatic retries, modifiers, per-waiter ownership,
food-ready push notifications, new backend events or schema changes.

## Backend limitations the app works around (not fixed - see ARCHITECTURE.md)

Client-trusted prices/totals/status at create (C-1/C-3), best-effort create idempotency (C-5/F-6), no result-unknown signal on create (C-6),
shop-wide order list with no waiter ownership (C-8), cost data in product payloads (C-11, stripped on arrival), menu events not emitted on sale (C-12),
12 h sessions with no refresh token, no login rate limiting.
