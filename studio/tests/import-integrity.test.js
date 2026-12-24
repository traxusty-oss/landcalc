import test from 'node:test';
import assert from 'node:assert/strict';
import { createProject, createParcel, createPoint, serialize, deserialize } from '../js/core/model.js';
import { execute, undo } from '../js/core/history.js';
const view = { rotation: 0, flipX: false, flipY: false, opacity: 1, crop: null };
const base = () => { const p = createProject(); p.map = { fileName: 'a', widthPx: 900, heightPx: 900, paper: null, view: { ...view } }; return p; };
test('a history made by real commands still imports', () => {
  const p = base(), parcel = createParcel('জমি'), pt = createPoint(1, 2);
  for (const c of [{ type: 'parcel.add', index: 0, parcel }, { type: 'point.add', parcelId: parcel.id, index: 0, point: pt },
    { type: 'point.move', parcelId: parcel.id, index: 0, from: { x: 1, y: 2 }, to: { x: 3, y: 4 } },
    { type: 'layer.patch', layerId: 'map', from: { locked: true }, to: { locked: false } },
    { type: 'map.view', from: view, to: { ...view, rotation: 90 } }, { type: 'project.patch', from: { name: p.name }, to: { name: 'ক' } },
    { type: 'scale.set', from: 16, to: 32 }]) execute(p, c);
  undo(p);
  assert.ok(deserialize(serialize(p)));
});
test('broken paper DPI, layers, parcels and history are refused', () => {
  const bad = [p => { p.map.paper = { dpi: 'x' }; }, p => { p.layers = []; }, p => { p.parcels = [{ id: 'a', points: [], closed: false }]; },
    p => p.history.undo.push({ type: 'point.move', from: { x: 'a', y: 1 }, to: { x: 1, y: 1 } }),
    p => p.history.undo.push({ type: 'parcel.patch', from: { closed: false }, to: { points: null } }),
    p => p.history.redo.push({ type: 'unknown' }), p => p.history.undo.push(null)];
  for (const change of bad) { const p = base(); change(p); assert.throws(() => deserialize(serialize(p))); }
});
