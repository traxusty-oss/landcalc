import test from 'node:test';
import assert from 'node:assert/strict';
import { createProject, createParcel } from '../js/core/model.js';
import { execute, undo, redo } from '../js/core/history.js';
test('undo skips a locked layer and lock commands', () => {
  const p = createProject(), note = { id: 'n', x: 1, y: 1, text: 'ক' };
  execute(p, { type: 'parcel.add', index: 0, parcel: createParcel('ক') });
  execute(p, { type: 'item.add', list: 'annotations', index: 0, item: note });
  execute(p, { type: 'layer.patch', layerId: 'annotation', from: { locked: false }, to: { locked: true } });
  assert.ok(undo(p)); assert.equal(p.parcels.length, 0); assert.equal(p.annotations.length, 1);
  assert.equal(undo(p), false); assert.ok(redo(p)); assert.equal(p.parcels.length, 1);
  assert.ok(p.layers.find(l => l.id === 'annotation').locked);
});
test('undo never leaves a bound line without its point', async () => {
  const { createPoint } = await import('../js/core/model.js');
  const p = createProject(), q = createParcel('ক');
  execute(p, { type: 'parcel.add', index: 0, parcel: q });
  const [a, b] = [createPoint(0, 0), createPoint(9, 0)];
  [a, b].forEach((point, index) => execute(p, { type: 'point.add', parcelId: q.id, index, point }));
  execute(p, { type: 'item.add', list: 'measureLines', index: 0, item: { id: 'l', a: { x: 0, y: 0 }, b: { x: 9, y: 0 }, bind: { a: a.id, b: b.id } } });
  p.layers.find(l => l.id === 'measure').locked = true;
  assert.equal(undo(p), false); assert.equal(p.parcels[0].points.length, 2);
});
