import test from 'node:test';
import assert from 'node:assert/strict';
import { SCALES, feetPerPaperInch } from '../js/core/scale.js';
import * as U from '../js/core/units.js';
import * as C from '../js/core/calibration.js';
import { measureParcel } from '../js/core/measure.js';
import { P, close } from './shapes.js';

test('exactly six scales; each 1 inch square converts correctly', () => {
  assert.deepEqual([...SCALES], [16, 32, 64, 80, 120, 160]);
  const expected = { 16: [330, 250], 32: [165, 62.5], 64: [82.5, 15.625], 80: [66, 10], 120: [44, 40 / 9], 160: [33, 2.5] };
  const square = { closed: true, points: P([0, 0], [300, 0], [300, 300], [0, 300]) };
  for (const n of SCALES) {
    const [ft, shotok] = expected[n], r = measureParcel(square, n, C.fromDpi(300));
    close(assert, feetPerPaperInch(n), ft);
    close(assert, r.sidesFt[0], ft); close(assert, r.perimeterFt, 4 * ft);
    close(assert, U.fromSqft(r.areaSqft, 'shotok'), shotok);
  }
  assert.throws(() => feetPerPaperInch(100));
});
test('unit conversions', () => {
  close(assert, U.fromFeet(5280, 'mile'), 1);
  close(assert, U.fromFeet(1, 'inch'), 12);
  close(assert, U.fromFeet(3, 'yard'), 1);
  close(assert, U.fromFeet(1000, 'meter'), 304.8);
  close(assert, U.toFeet(1, 'kilometer'), 1000 / 0.3048);
  close(assert, U.fromSqft(43560, 'shotok'), 100);
  close(assert, U.fromSqft(43560, 'acre'), 1);
  close(assert, U.fromSqft(1000, 'sqm'), 92.90304);
  close(assert, U.fromSqft(14400, 'katha'), 20);
  close(assert, U.fromSqft(14374.8, 'bigha', U.UNIT_PROFILES.shotok33), 1);
  assert.throws(() => U.fromSqft(1, 'toString'));
});
test('Bengali labels', () => {
  assert.equal(U.pointLabel(0), 'প১');
  assert.equal(U.pointLabel(999), 'প১০০০');
});
test('no real values without calibration; no area while open', () => {
  const pts = P([0, 0], [100, 0], [100, 100]);
  const none = measureParcel({ closed: true, points: pts }, 16, null);
  assert.equal(none.areaSqft, null); assert.equal(none.perimeterFt, null);
  const open = measureParcel({ closed: false, points: pts }, 16, C.fromDpi(300));
  assert.equal(open.areaSqft, null); assert.equal(open.sidesFt.length, 2); assert.equal(open.verified, false);
});
