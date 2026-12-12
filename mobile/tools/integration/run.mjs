// Integration runner: executes tools/integration/suite.mjs against the REAL NexPOS backend code, but on a
// throw-away, loopback-only MongoDB replica set (mongodb-memory-server) with synthetic data.
//
// Safety (mirrors the backend's own test runner; the backend is only READ, never modified):
//  - the child environment is built from scratch: no .env is loaded, no MONGODB_URI/Atlas credentials exist in it;
//  - the backend's isolation guard blocks every DB and network target except the temporary mongod and loopback ports;
//  - backend/data and backend/backups are hashed before/after and the run fails if anything changed.
//
// Usage:  node tools/integration/run.mjs            (NEXPOS_BACKEND_DIR overrides the backend location)

import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const BACKEND = path.resolve(process.env.NEXPOS_BACKEND_DIR || 'D:/laban-pos/backend');
const PORT = 5031;
const require = createRequire(path.join(BACKEND, 'package.json'));
process.env.MONGOMS_RUNTIME_DOWNLOAD = 'false'; // never download a mongod binary during a run
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const hashTree = (dirName) => {
  const root = path.join(BACKEND, dirName);
  const out = new Map();
  if (!fs.existsSync(root)) return out;
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else out.set(path.relative(BACKEND, full), crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex'));
    }
  };
  walk(root);
  return out;
};
const snapshot = () => new Map([...hashTree('data'), ...hashTree('backups')]);

const hex = (n) => crypto.randomBytes(n).toString('hex');
const runId = hex(6);
const runDir = fs.mkdtempSync(path.join(os.tmpdir(), `pos-test-${runId}-`));
const dataDir = path.join(runDir, 'data');
const backupDir = path.join(runDir, 'backups');
const dbPath = path.join(runDir, 'mongo');
for (const d of [dataDir, backupDir, dbPath]) fs.mkdirSync(d, { recursive: true });

const before = snapshot();
const keep = ['PATH', 'Path', 'SystemRoot', 'windir', 'ComSpec', 'PATHEXT', 'TEMP', 'TMP', 'TMPDIR', 'LANG'];
const env = {};
for (const k of keep) if (process.env[k] !== undefined) env[k] = process.env[k];

let replSet;
let code = 1;
try {
  replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, dbName: 'platform_master', ip: '127.0.0.1', storageEngine: 'wiredTiger' },
    instanceOpts: [{ ip: '127.0.0.1', dbPath, args: ['--setParameter', 'enableTestCommands=1'] }],
  });
  Object.assign(env, {
    NODE_ENV: 'test',
    POS_TEST_RUN_ID: runId,
    POS_TEST_MONGO_URI: replSet.getUri('platform_master'),
    POS_TEST_DB_PATH: dbPath,
    POS_TEST_APP_PORTS: String(PORT),
    POS_DATA_DIR: dataDir,
    POS_BACKUP_DIR: backupDir,
    JWT_SECRET: hex(32),
    ADMIN_EMAIL: 'e2e.admin@example.test',
    ADMIN_INITIAL_PASSWORD: `Adm!${hex(8)}`,
    POS_TEST_SUPER_ADMIN_EMAIL: 'e2e.superadmin@example.test',
    POS_TEST_SUPER_ADMIN_PASSWORD: `Sup!${hex(8)}`,
    MANAGER_PIN: '4821',
    RESEND_API_KEY: '',
    EMAIL_FROM: '',
    POS_REALTIME_SWEEP_MS: '1000',
    // consumed by the MOBILE code under test (public base URL only)
    EXPO_PUBLIC_API_BASE_URL: `http://localhost:${PORT}/api`,
    NEXPOS_BACKEND_DIR: BACKEND,
  });
  console.log(`isolated MongoDB on loopback, run folder ${path.basename(runDir)}`);
  code = await new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(here, 'suite.mjs')], { cwd: BACKEND, env, stdio: 'inherit' });
    child.on('close', (c) => resolve(c ?? 1));
  });
} catch (e) {
  console.error(`Integration runner could not start: ${e.message}`);
} finally {
  if (replSet) await replSet.stop({ doCleanup: true, force: true }).catch(() => {});
  if (path.basename(runDir).startsWith('pos-test-') && runDir.startsWith(os.tmpdir())) fs.rmSync(runDir, { recursive: true, force: true });
}

const after = snapshot();
const changed = [...after].filter(([f, h]) => before.get(f) !== h).map(([f]) => f);
for (const f of before.keys()) if (!after.has(f)) changed.push(`${f} (deleted)`);
console.log(`${changed.length === 0 ? 'PASS' : 'FAIL'}  real backend data/ and backups/ untouched (${before.size} files hashed, ${changed.length} changed)`);
process.exit(code === 0 && changed.length === 0 ? 0 : 1);
