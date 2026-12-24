import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../js/core/calibration.js';
import { measureParcel } from '../js/core/measure.js';
import { fromSqft, UNIT_PROFILES } from '../js/core/units.js';
import { P, close } from './shapes.js';
const cal = C.fromKnownDistance({ x: 0, y: 0 }, { x: 100, y: 0 }, 100);
const measure = points => measureParcel({ closed: true, points }, 16, cal);
test('concave L-shape: area, perimeter, one reflex angle', () => {
  const r = measure(P([0, 0], [200, 0], [200, 100], [100, 100], [100, 200], [0, 200]));
  close(assert, r.areaSqft, 30000); close(assert, r.perimeterFt, 800);
  assert.equal(r.angles.filter(a => a > 180).length, 1);
  close(assert, r.angles.reduce((a, b) => a + b, 0), 720);
});
test('self-intersection gives no area', () => {
  const r = measure(P([0, 0], [100, 100], [100, 0], [0, 100]));
  assert.equal(r.check.valid, false); assert.equal(r.areaSqft, null);
});
test('area units and both bigha profiles', () => {
  close(assert, fromSqft(435.6, 'shotok'), 1); close(assert, fromSqft(43560, 'acre'), 1);
  close(assert, fromSqft(14400, 'bigha', UNIT_PROFILES.standard720), 1);
  close(assert, fromSqft(33 * 435.6, 'bigha', UNIT_PROFILES.shotok33), 1);
  close(assert, fromSqft(10.763910416709722, 'sqm'), 1);
});
test('5000-point polygon', () => {
  const points = P(...Array.from({ length: 5000 }, (_, i) => { const t = i / 5000 * 2 * Math.PI; return [50000 + 40000 * Math.cos(t), 50000 + 40000 * Math.sin(t)]; }));
  const r = measure(points);
  assert.ok(r.check.valid); assert.equal(r.sidesFt.length, 5000);
  assert.ok(Math.abs(r.areaSqft / (Math.PI * 40000 ** 2) - 1) < 1e-5);
});
