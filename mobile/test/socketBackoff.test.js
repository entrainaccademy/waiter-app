import test from 'node:test';
import assert from 'node:assert/strict';
import { backoffDelay, BACKOFF } from '../src/services/socket.js';

test('backoff grows exponentially and is capped', () => {
  const mid = () => 0.5; // no jitter offset
  const d = [0, 1, 2, 3, 4, 5, 6, 10].map((n) => backoffDelay(n, mid));
  assert.deepEqual(d.slice(0, 5), [1000, 2000, 4000, 8000, 16000]);
  assert.equal(d[5], BACKOFF.max);
  assert.equal(d[7], BACKOFF.max);
});

test('backoff jitter stays within +/-30% and never negative', () => {
  assert.equal(backoffDelay(2, () => 0), 2800);
  assert.equal(backoffDelay(2, () => 1), 5200);
  assert.ok(backoffDelay(-5, () => 0) >= 0);
});
