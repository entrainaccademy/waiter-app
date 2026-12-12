// Tiny pub/sub so the HTTP layer and socket layer can report "auth rejected" without importing React.
// The AuthContext confirms with GET /auth/me before signing out (a single 401 is never trusted blindly).

const listeners = new Set();
let lastEmit = 0;

export function onAuthRejected(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function handleUnauthorized(reason) {
  const now = Date.now();
  if (now - lastEmit < 10000) return; // at most one signal per 10 s
  lastEmit = now;
  for (const fn of listeners) {
    try { fn(reason); } catch { /* ignore */ }
  }
}

export function resetAuthEvents() {
  lastEmit = 0;
}
