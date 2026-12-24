import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../js/core/geometry.js';
import { P, ngon, close } from './shapes.js';
const sum = a => a.reduce((s, v) => s + v, 0);

test('3-4-5 triangle: sides, perimeter, area, angles', () => {
  const t = P([0, 0], [4, 0], [4, 3]);
  assert.deepEqual(G.sideLengths(t), [4, 3, 5]);
  assert.equal(G.perimeter(t), 12);
  assert.equal(Math.abs(G.signedArea(t)), 6);
  const a = G.internalAngles(t);
  close(assert, a[1], 90); close(assert, sum(a), 180);
});
test('concave L shape, both directions', () => {
  const L = P([0, 0], [4, 0], [4, 2], [2, 2], [2, 4], [0, 4]);
  for (const s of [L, [...L].reverse()]) {
    assert.ok(G.validatePolygon(s).valid);
    assert.equal(Math.abs(G.signedArea(s)), 12);
    const a = G.internalAngles(s);
    close(assert, sum(a), 720);
    assert.equal(a.filter(v => v > 180).length, 1);
    close(assert, Math.max(...a), 270);
  }
});
for (const n of [3, 4, 10, 100, 500, 1000, 1001, 5000]) test(`regular ${n}-gon matches formulas`, () => {
  const s = ngon(n), r = 1000;
  assert.ok(G.validatePolygon(s).valid);
  close(assert, Math.abs(G.signedArea(s)), n / 2 * r * r * Math.sin(2 * Math.PI / n), 1e-12);
  close(assert, G.perimeter(s), 2 * n * r * Math.sin(Math.PI / n), 1e-12);
  close(assert, sum(G.internalAngles(s)), (n - 2) * 180);
});
test('irregular 1200-point star', () => {
  const s = ngon(1200).map((p, i) => i % 2 ? { x: 2000 + (p.x - 2000) / 2, y: 2000 + (p.y - 2000) / 2 } : p);
  assert.ok(G.validatePolygon(s).valid);
  close(assert, sum(G.internalAngles(s)), 1198 * 180);
});
test('invalid polygons are rejected with a reason', () => {
  const code = s => G.validatePolygon(s).code;
  assert.equal(code(P([0, 0], [1, 1])), 'TOO_FEW');
  assert.equal(code(P([0, 0], [2, 2], [2, 0], [0, 2])), 'SELF_INTERSECTION');
  assert.equal(code(P([0, 0], [4, 0], [4, 4], [2, 0], [0, 4])), 'SELF_INTERSECTION'); // vertex touches side
  assert.equal(code(P([0, 0], [4, 0], [4, 4], [0, 0])), 'ZERO_LENGTH');
  assert.equal(code(P([0, 0], [4, 0], [2, 0])), 'DEGENERATE'); // zero area
  assert.equal(code(P([0, 0], [4, 0], [2, 0], [2, 3])), 'OVERLAP'); // fold back
});
test('one crossing hidden among 1000 points is found', () => {
  const s = ngon(1000);
  [s[500], s[501]] = [s[501], s[500]];
  assert.equal(G.validatePolygon(s).code, 'SELF_INTERSECTION');
});
test('straight-line vertex is allowed (180°)', () => {
  const s = P([0, 0], [2, 0], [4, 0], [4, 4], [0, 4]);
  assert.ok(G.validatePolygon(s).valid);
  close(assert, G.internalAngles(s)[1], 180);
});
test('near-degenerate at large coordinates stays exact', () => {
  const s = P([0, 0], [900000, 900000], [900000, 900000.001]);
  assert.ok(G.validatePolygon(s).valid);
  close(assert, Math.abs(G.signedArea(s)), 450, 1e-6);
});
test('non-finite coordinates throw', () => assert.throws(() => G.validatePolygon(P([0, 0], [NaN, 1], [1, 0]))));
