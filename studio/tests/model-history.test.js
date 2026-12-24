import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../js/core/model.js';
import * as H from '../js/core/history.js';
import { ngon } from './shapes.js';

function build(n) {
  const p = M.createProject();
  const parcel = M.createParcel('জমি ১');
  H.execute(p, { type: 'parcel.add', index: 0, parcel });
  ngon(n).forEach((q, i) => H.execute(p, { type: 'point.add', parcelId: parcel.id, index: i, point: M.createPoint(q.x, q.y) }));
  return { p, id: parcel.id };
}
const state = p => JSON.stringify({ parcels: p.parcels, layers: p.layers, scale: p.scale, calibration: p.calibration });

test('1000 points: undo all then redo all restores exactly', () => {
  const { p } = build(1000), end = state(p);
  while (H.undo(p));
  assert.equal(p.parcels.length, 0);
  while (H.redo(p));
  assert.equal(state(p), end);
});
test('every command type reverses', () => {
  const { p, id } = build(5), pt = p.parcels[0].points[2];
  const commands = [
    { type: 'point.move', parcelId: id, index: 2, from: { x: pt.x, y: pt.y }, to: { x: 1, y: 2 } },
    { type: 'point.remove', parcelId: id, index: 1, point: p.parcels[0].points[1] },
    { type: 'parcel.patch', parcelId: id, from: { closed: false }, to: { closed: true } },
    { type: 'layer.patch', layerId: 'points', from: { visible: true }, to: { visible: false } },
    { type: 'scale.set', from: 16, to: 80 },
    { type: 'calibration.set', from: null, to: { method: 'scale-dpi', source: 'dpi', inchPerPx: 0.01, verified: false } }
  ];
  for (const c of commands) {
    const before = state(p);
    H.execute(p, c);
    const after = state(p);
    assert.notEqual(after, before);
    H.undo(p); assert.equal(state(p), before);
    H.redo(p); assert.equal(state(p), after);
  }
});
test('editing one parcel leaves others untouched; new action clears redo', () => {
  const { p, id } = build(4);
  H.execute(p, { type: 'parcel.add', index: 1, parcel: M.createParcel('জমি ২') });
  const other = JSON.stringify(p.parcels[1]);
  H.execute(p, { type: 'point.remove', parcelId: id, index: 0, point: p.parcels[0].points[0] });
  assert.equal(JSON.stringify(p.parcels[1]), other);
  H.undo(p);
  H.execute(p, { type: 'scale.set', from: 16, to: 32 });
  assert.equal(H.redo(p), false);
});
test('bad command changes nothing', () => {
  const { p, id } = build(3), before = JSON.stringify(p);
  assert.throws(() => H.execute(p, { type: 'point.remove', parcelId: id, index: 9 }));
  assert.throws(() => H.execute(p, { type: 'nope' }));
  assert.equal(JSON.stringify(p), before);
});
test('JSON round trip and rejection of corrupt data', () => {
  const { p } = build(1000);
  assert.deepEqual(M.deserialize(M.serialize(p)), p);
  const bad = change => { const q = structuredClone(p); change(q); assert.throws(() => M.deserialize(JSON.stringify(q))); };
  bad(q => { q.scale = 100; });
  bad(q => { q.schema = 99; });
  bad(q => { q.parcels[0].points[0].x = 'a'; });
  bad(q => { q.parcels[0].points[1].id = q.parcels[0].points[0].id; });
  bad(q => { delete q.history; });
});
