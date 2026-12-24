import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePolygon, signedArea, internalAngles, perimeter } from '../js/core/geometry.js';
import { fromFeet, fromSqft, UNIT_PROFILES, LENGTH_FT } from '../js/core/units.js';
const P = a => a.map(([x, y]) => ({ x, y })), near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e * Math.max(1, Math.abs(b)), `${a} != ${b}`);
test('concave L: area, perimeter, one reflex angle', () => {
  const p = P([[0, 0], [4, 0], [4, 2], [2, 2], [2, 4], [0, 4]]);
  assert.ok(validatePolygon(p).valid); near(Math.abs(signedArea(p)), 12); near(perimeter(p), 16);
  const a = internalAngles(p); near(a[3], 270); near(a.reduce((s, v) => s + v), 720);
});
test('invalid shapes have distinct reasons', () => {
  const code = a => validatePolygon(P(a)).code;
  assert.equal(code([[0, 0], [2, 2], [2, 0], [0, 2]]), 'SELF_INTERSECTION');
  assert.equal(code([[0, 0], [1, 1], [2, 2]]), 'DEGENERATE');
  assert.equal(code([[0, 0], [0, 0], [2, 0], [0, 2]]), 'ZERO_LENGTH');
  assert.equal(code([[0, 0], [2, 0], [0, 2], [0, 0]]), 'ZERO_LENGTH');
});
test('every unit and both bigha profiles', () => {
  const ft = { inch: 1 / 12, foot: 1, yard: 3, meter: 3.280839895013123, kilometer: 3280.839895013123, mile: 5280 };
  assert.deepEqual(Object.keys(LENGTH_FT), Object.keys(ft));
  for (const [u, k] of Object.entries(ft)) near(fromFeet(k, u), 1);
  const { standard720: A, shotok33: B } = UNIT_PROFILES;
  near(fromSqft(435.6, 'shotok'), 1); near(fromSqft(43560, 'acre'), 1); near(fromSqft(0.09290304, 'sqm', A), 0.009 * 0.9596753, 1);
  near(fromSqft(1, 'sqm'), 0.09290304); near(fromSqft(14400, 'bigha', A), 1); near(fromSqft(14374.8, 'bigha', B), 1);
  near(fromSqft(720, 'katha', A), 1); near(fromSqft(718.74, 'katha', B), 1); assert.notEqual(A.bighaSqft, B.bighaSqft);
});
test('1000 and 5000 points stay accurate and quick', () => {
  for (const n of [1000, 5000]) {
    const r = 100000, p = P(Array.from({ length: n }, (_, i) => [Math.round(r * Math.cos(2 * Math.PI * i / n) * 1000) / 1000, Math.round(r * Math.sin(2 * Math.PI * i / n) * 1000) / 1000]));
    const t = performance.now();
    assert.ok(validatePolygon(p).valid);
    near(Math.abs(signedArea(p)), n / 2 * r * r * Math.sin(2 * Math.PI / n), 1e-7);
    near(perimeter(p), 2 * n * r * Math.sin(Math.PI / n), 1e-7);
    near(internalAngles(p).reduce((s, v) => s + v), (n - 2) * 180, 1e-7);
    assert.ok(performance.now() - t < 2000);
  }
});
