import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../js/core/calibration.js';
import { createProject, serialize, deserialize } from '../js/core/model.js';
import { execute, undo, redo } from '../js/core/history.js';
import { toNumber, UNIT_PROFILES } from '../js/core/units.js';
const O = { x: 0, y: 0 }, ref = (x, y, feet, a = O) => ({ a, b: { x, y }, feet });
const pair = (f, g) => C.fromReferences([ref(1000, 0, f), ref(0, 1000, g)]);
const at = deg => ref(1000 * Math.cos(deg * Math.PI / 180), 1000 * Math.sin(deg * Math.PI / 180), 500);
test('pairwise symmetric difference: below, equal, above 1%', () => {
  assert.ok(pair(1004.9, 995).verified); assert.ok(pair(1005, 995).verified); assert.ok(!pair(1005.1, 995).verified);
  assert.ok(!pair(500, 509.9).verified);
});
test('100 pixel minimum', () => {
  for (const [n, ok] of [[99.9, false], [100, true], [101, true]]) assert.equal(C.fromReferences([ref(n, 0, n), ref(0, 500, 500)]).verified, ok);
});
test('same, reversed, near-same line and 30 degree rule', () => {
  const r = at(0);
  for (const other of [r, { a: r.b, b: r.a, feet: 500 }, ref(1000, 0.5, 500)]) assert.ok(!C.fromReferences([r, other]).verified);
  assert.ok(!C.fromReferences([r, at(29.9)]).verified);
  assert.ok(C.fromReferences([r, at(30)]).verified); assert.ok(C.fromReferences([r, at(31)]).verified);
});
test('Bengali and English digits', () => {
  assert.deepEqual(['১০০', '100', '১.৫', '1.5'].map(toNumber), [100, 100, 1.5, 1.5]);
  for (const bad of ['', '১,০০০', 'abc', '1e3']) assert.ok(Number.isNaN(toNumber(bad)));
});
const project = () => { const p = createProject(); p.map = { fileName: 'm', widthPx: 2000, heightPx: 2000, view: { rotation: 0, flipX: false, flipY: false, opacity: 1, crop: null } }; return p; };
test('old verified record that fails the new rules is refused with a reason; input is untouched', () => {
  const old = { ...C.fromReferences([ref(1000, 0, 500), ref(1000, 200, 500, { x: 0, y: 200 })]), verified: true };
  delete old.rule;
  const p = project(); p.calibration = old; const text = serialize(p);
  assert.throws(() => deserialize(text), /৩০°/); assert.equal(text, serialize(p));
});
test('import tampering: profile, bounds, scale and profile history', () => {
  const bad = [p => { p.settings.unitProfile = { kathaSqft: -1, bighaSqft: 1 }; }, p => { p.calibration = C.fromReferences([ref(3000, 0, 5)]); },
p => { p.map.confirmedDpi = -1; },
    p => { p.scale = 48; }, p => p.history.undo.push({ type: 'scale.set', from: 50, to: 16 }), p => p.history.redo.push({ type: 'scale.set', from: 16, to: 50 }),
    p => p.history.undo.push({ type: 'profile.set', from: {}, to: UNIT_PROFILES.shotok33 })];
  for (const change of bad) { const p = project(); change(p); assert.throws(() => deserialize(serialize(p))); }
  assert.ok(deserialize(serialize(project())));
});
test('profile undo and redo', () => {
  const p = createProject();
  execute(p, { type: 'profile.set', from: p.settings.unitProfile, to: { ...UNIT_PROFILES.shotok33 } });
  undo(p); assert.equal(p.settings.unitProfile.bighaSqft, 14400); redo(p); assert.equal(p.settings.unitProfile.bighaSqft, 33 * 435.6);
});
