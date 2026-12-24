import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { sha256js } from '../js/core/sha256.js';
import { createSaver } from '../js/core/autosave.js';
test('sha256 matches node', () => {
  for (const n of [0, 1, 55, 56, 63, 64, 65, 1000, 100003]) {
    const b = Uint8Array.from({ length: n }, (_, i) => i * 31 + 7);
    assert.equal(sha256js(b), createHash('sha256').update(b).digest('hex'), String(n));
  }
});
test('change during a write is saved, failure stays dirty', async () => {
  let v = 'a', broken = false; const out = [], states = [];
  const s = createSaver({ snapshot: () => v, onState: x => states.push(x), write: async x => { if (broken) throw new Error(); if (x === 'b') v = 'c'; out.push(x); } });
  v = 'b'; await s.flush();
  assert.deepEqual(out, ['b', 'c']);
  broken = true; v = 'd';
  assert.equal(await s.flush(), false);
  assert.ok(s.dirty()); assert.equal(states.at(-1), 'error');
});
