import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../js/core/calibration.js';
import { SCALES } from '../js/core/scale.js';
import { measureParcel } from '../js/core/measure.js';
import { createProject, serialize, deserialize } from '../js/core/model.js';
import { execute, undo } from '../js/core/history.js';
import { DEFAULT_VIEW, matrix, orient, unorient } from '../js/map/transform.js';
import { P, close } from './shapes.js';
const O = { x: 0, y: 0 }, square = { closed: true, points: P([0, 0], [600, 0], [600, 600], [0, 600]) };
const ref = (x, y, feet) => ({ a: O, b: { x, y }, feet });

test('known distance: all six scales give identical lengths and area', () => {
  const cal = C.fromKnownDistance(O, { x: 600, y: 800 }, 500);
  for (const scale of SCALES) {
    close(assert, C.feetPerPx(cal, scale) * 1000, 500);
    const r = measureParcel(square, scale, cal);
    close(assert, r.sidesFt[0], 300); close(assert, r.perimeterFt, 1200); close(assert, r.areaSqft, 90000);
  }
});
test('scale-dpi: each of the six scales gives its own result', () => {
  const expected = { 16: 660, 32: 330, 64: 165, 80: 132, 120: 88, 160: 66 }, cal = C.fromDpi(300);
  for (const scale of SCALES) {
    const r = measureParcel(square, scale, cal);
    close(assert, r.sidesFt[0], expected[scale]); close(assert, r.areaSqft, expected[scale] ** 2);
    assert.equal(r.verified, false);
  }
});
test('several references: least squares, per-reference error, verification', () => {
  const exact = C.fromReferences([ref(100, 0, 50), ref(0, 400, 200), ref(300, 400, 250)]);
  close(assert, exact.feetPerPx, 0.5); assert.ok(exact.verified); assert.ok(exact.maxError < 1e-12);
  const noisy = C.fromReferences([ref(1000, 0, 501), ref(0, 1000, 499)]);
  close(assert, noisy.feetPerPx, 0.5); close(assert, noisy.maxError, 1 / 499); assert.ok(noisy.verified);
  const wrong = C.fromReferences([ref(1000, 0, 500), ref(0, 1000, 530)]);
  assert.equal(wrong.consistent, false); assert.equal(wrong.verified, false);
  assert.equal(C.fromKnownDistance(O, { x: 100, y: 0 }, 50).verified, false);
  assert.ok(C.checkDistortion(C.fromReferences([ref(1000, 0, 500)]), C.fromReferences([ref(0, 1000, 530)])).distorted);
});
test('cross-check of the two methods depends on the selected scale', () => {
  const known = C.fromKnownDistance(O, { x: 300, y: 0 }, 330), dpi = C.fromDpi(300);
  assert.ok(C.crossCheck(known, dpi, 16).consistent);
  assert.ok(!C.crossCheck(known, dpi, 32).consistent);
  assert.throws(() => C.crossCheck(dpi, known, 16));
});
test('invalid input and tampered data are refused', () => {
  for (const bad of [() => C.fromReferences([]), () => C.fromKnownDistance(O, O, 10), () => C.fromKnownDistance(O, { x: 100, y: 0 }, -1), () => C.fromDpi(0),
    () => C.validateCalibration({ method: 'x' }), () => C.validateCalibration({ source: 'distance', inchPerPx: 1 }),
    () => C.validateCalibration({ ...C.fromKnownDistance(O, { x: 100, y: 0 }, 50), feetPerPx: 0.6 })]) assert.throws(bad);
  const p = createProject();
  assert.throws(() => execute(p, { type: 'calibration.set', from: null, to: { method: 'x' } }));
  assert.equal(p.calibration, null);
});
test('rotation, flip and crop leave calibration, pixel points and results unchanged', () => {
  for (const cal of [C.fromKnownDistance(O, { x: 600, y: 0 }, 300), C.fromDpi(300)]) {
    const p = createProject(); p.layers[0].locked = false; // as after installing a map
    p.map = { fileName: 'm.png', widthPx: 800, heightPx: 700, view: { ...DEFAULT_VIEW } };
    p.parcels = [{ id: 'j', name: 'জমি', color: '#000', closed: true, points: square.points.map((q, i) => ({ id: 'p' + i, ...q })) }];
    execute(p, { type: 'calibration.set', from: null, to: cal });
    const snapshot = () => JSON.stringify([p.calibration, p.parcels, measureParcel(p.parcels[0], p.scale, p.calibration)]), before = snapshot();
    for (const patch of [{ rotation: 90 }, { rotation: 17.5 }, { flipX: true }, { flipY: true }, { crop: { x: 5, y: 5, w: 100, h: 100 } }]) {
      execute(p, { type: 'map.view', from: { ...p.map.view }, to: { ...p.map.view, ...patch } });
      assert.equal(snapshot(), before);
    }
    const m = matrix(p.map), back = unorient(m, orient(m, square.points[2]));
    close(assert, back.x, 600); close(assert, back.y, 600);
    assert.deepEqual(deserialize(serialize(p)), p);
    for (let i = 0; i < 5; i++) undo(p);
    assert.equal(snapshot(), before);
  }
});
