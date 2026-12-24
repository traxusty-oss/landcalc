import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/tools/editor.js';
import { createProject } from '../js/core/model.js';
import { execute, undo } from '../js/core/history.js';
function start(pts) {
  const p = createProject(); execute(p, E.parcelCommand(p));
  for (const [x, y] of pts) execute(p, E.addPointCommand(p.parcels[0], { x, y }));
  return { p, parcel: p.parcels[0] };
}
test('add, close, move, remove and undo', () => {
  const { p, parcel } = start([[0, 0], [10, 0], [10, 10]]);
  assert.equal(E.addPointCommand(parcel, { x: 0, y: 0 }), null);
  execute(p, E.closeBoundary(parcel).command);
  assert.equal(E.addPointCommand(parcel, { x: 5, y: 5 }), null);
  execute(p, E.moveCommand(parcel, 2, { x: 10, y: 20 })); assert.equal(parcel.points[2].y, 20);
  for (const c of E.removeCommands(parcel, 1)) execute(p, c);
  assert.equal(parcel.closed, false); assert.equal(parcel.points.length, 2);
  undo(p); undo(p); assert.equal(parcel.closed, true); assert.equal(parcel.points.length, 3);
});
test('crossing boundary cannot be closed', () => assert.match(E.closeBoundary(start([[0, 0], [2, 2], [2, 0], [0, 2]]).parcel).error, /ছেদ/));
test('tap closes only when clearly on the first point', () => {
  const dense = [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 4, y: 0 }];
  assert.equal(E.closesAt(dense, { x: 6, y: 0 }, 12), false);
  assert.equal(E.closesAt(dense, { x: 0.5, y: 0 }, 12), true);
});
test('hit testing and Bengali point search', () => {
  assert.equal(E.nearestPoint([{ x: 0, y: 0 }, { x: 5, y: 0 }], { x: 4, y: 0 }, 3), 1);
  assert.equal(E.nearestPoint([{ x: 0, y: 0 }], { x: 9, y: 9 }, 3), -1);
  assert.equal(E.parsePointNumber('প১০০০'), 1000);
});
