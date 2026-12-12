// Simulates the real server behaviours against the mobile socket service (no real backend/DB touched):
//  1 connect + realtime:ready  2 server-initiated disconnect (authorization sweep)  3 server restart
//  4 transient "Unauthorized" handshake rejection  5 resumeSocket()  6 no duplicate connections / listeners.
// Run:  node tools/socket-reconnect-sim.mjs   (uses the backend's socket.io package for the server side)
import { createRequire } from 'node:module';
import http from 'node:http';
const require = createRequire('D:/laban-pos/backend/package.json');
const { Server } = require('socket.io');

process.env.EXPO_PUBLIC_API_BASE_URL = 'http://127.0.0.1:47891/api';
const sock = await import('../src/services/socket.js');

let io, httpServer, rejectNext = 0, conns = 0, maxLive = 0;
function start() {
  return new Promise((res) => {
    httpServer = http.createServer();
    io = new Server(httpServer, { transports: ['websocket', 'polling'] });
    io.use((s, next) => (rejectNext > 0 ? (rejectNext--, next(new Error('Unauthorized: User session is no longer valid.'))) : next()));
    io.on('connection', (s) => {
      conns++; maxLive = Math.max(maxLive, io.of('/').sockets.size);
      s.emit('realtime:ready', { connected: true });
    });
    httpServer.listen(47891, '127.0.0.1', res);
  });
}
const stop = () => new Promise((res) => { io.close(); httpServer.closeAllConnections?.(); httpServer.close(() => res()); setTimeout(res, 500); });
const until = async (fn, ms, label) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (fn()) return Date.now() - t0; await new Promise((r) => setTimeout(r, 50)); }
  throw new Error(`TIMEOUT waiting for: ${label}`);
};
const results = [];
const ok = (name, extra = '') => { results.push(name); console.log(`PASS  ${name} ${extra}`); };

let rejects = 0;
sock.onSocketAuthRejected(() => { rejects++; });
let events = 0;
sock.onSocketEvent('order:updated', () => { events++; });

await start();
sock.connectSocket('tok'); sock.connectSocket('tok'); sock.connectSocket('tok'); // idempotent: one socket
await until(() => sock.getSocketStatus().healthy, 8000, 'initial healthy');
ok('1 connect + realtime:ready', `(connections=${conns})`);
if (conns !== 1) throw new Error('duplicate connections on repeated connectSocket');
ok('6a repeated connectSocket() opens a single connection');

io.emit('order:updated', { order: {} }); await until(() => events === 1, 2000, 'event delivered once');
ok('6b event delivered exactly once');

// 2: server-initiated disconnect (what the authorization sweep does)
const before = conns;
for (const s of io.of('/').sockets.values()) s.disconnect(true);
await until(() => !sock.getSocketStatus().healthy, 3000, 'goes unhealthy');
const t2 = await until(() => sock.getSocketStatus().healthy && conns === before + 1, 20000, 'reconnect after io server disconnect');
ok('2 reconnects after server-initiated disconnect', `(${t2} ms)`);

// 3: backend restart
await stop();
await until(() => !sock.getSocketStatus().healthy, 5000, 'unhealthy while server is down');
if (sock.getSocketStatus().state !== 'reconnecting') throw new Error('state should be reconnecting, was ' + sock.getSocketStatus().state);
ok('3a status = reconnecting while backend is down');
await new Promise((r) => setTimeout(r, 2500));
await start();
const t3 = await until(() => sock.getSocketStatus().healthy, 30000, 'reconnect after backend restart');
ok('3b reconnects after backend restart', `(${t3} ms)`);

// 4: transient handshake rejection must not stop retrying
rejectNext = 2; rejects = 0;
for (const s of io.of('/').sockets.values()) s.disconnect(true);
const t4 = await until(() => sock.getSocketStatus().healthy && rejectNext === 0, 40000, 'recover after transient Unauthorized');
ok('4 keeps retrying after transient Unauthorized (app notified:', `${rejects}x) (${t4} ms)`);

// 5: resumeSocket() skips the backoff wait
await stop(); await until(() => !sock.getSocketStatus().healthy, 5000, 'down');
await new Promise((r) => setTimeout(r, 4000)); // let backoff grow
await start();
const t5 = Date.now();
sock.resumeSocket();
await until(() => sock.getSocketStatus().healthy, 8000, 'resume reconnect');
ok('5 resumeSocket() reconnects immediately', `(${Date.now() - t5} ms)`);

console.log(`max simultaneous sockets seen by server: ${maxLive}`);
if (maxLive > 1) throw new Error('more than one live socket at once');
ok('6c never more than one live socket');
sock.disconnectSocket(); await stop();
console.log(`\nALL ${results.length} CHECKS PASSED`);
process.exit(0);
