import test from 'node:test';
import assert from 'node:assert/strict';
import { zoomAt, toWorld, pan, MAX_ZOOM, MIN_ZOOM } from '../js/map/viewport.js';
import { close } from './shapes.js';
test('zoom keeps the point under the pointer fixed, within limits', () => {
  const v = { k: 1, x: 100, y: 50 }, before = toWorld(v, 300, 200), after = toWorld(zoomAt(v, 2.5, 300, 200), 300, 200);
  close(assert, after.x, before.x); close(assert, after.y, before.y);
  assert.equal(zoomAt(v, 1e9, 0, 0).k, MAX_ZOOM);
  assert.equal(zoomAt(v, 1e-9, 0, 0).k, MIN_ZOOM);
  assert.deepEqual(pan(v, 5, -5), { k: 1, x: 105, y: 45 });
});
