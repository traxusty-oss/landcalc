// Regression tests for the data safety fixes (audit items C1, H2, M2, M3).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createProject, createPoint, newId, validateProject, serialize, ends } from '../js/core/model.js';
import { execute, undo, redo } from '../js/core/history.js';
import { checkProject, buildBundle, parseBundle } from '../js/core/transfer.js';
import { fromDpi, fromReferences } from '../js/core/calibration.js';
import { repairProject } from '../js/core/repair.js';
import { assetsOf, autoVictims, AUTO_LIMIT } from '../js/core/store.js';
import * as E from '../js/tools/editor.js';

const lock = (p, id, on = true) => execute(p, { type: 'layer.patch', layerId: id, from: { locked: !on }, to: { locked: on } });
const locked = (p, id) => p.layers.find(l => l.id === id).locked;
const addParcel = p => { const c = E.parcelCommand(p); execute(p, c); return p.parcels.at(-1); };
const addPoint = (p, q, x, y) => execute(p, E.addPointCommand(q, { x, y }));
const addLine = (p, a, b, bind) => execute(p, { type: 'item.add', list: 'measureLines', index: p.measureLines.length, item: { id: newId(), a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y }, ...(bind && { bind: { a: a.id, b: b.id } }) } });
/** What the editor does when a point with a bound line is removed. */
function removePoint(p, q, i, choice) {
  const id = q.points[i].id;
  const lines = p.measureLines.filter(l => l.bind && (l.bind.a === id || l.bind.b === id)).reverse().map(l => {
    if (choice === 'delete') return { type: 'item.remove', list: 'measureLines', index: p.measureLines.indexOf(l), item: l };
    const e = ends(p, l);
    return { type: 'item.patch', list: 'measureLines', id: l.id, from: { a: l.a, b: l.b, bind: l.bind }, to: { a: { x: e.a.x, y: e.a.y }, b: { x: e.b.x, y: e.b.y }, bind: null } };
  });
  execute(p, { type: 'batch', items: [...lines, ...E.removeCommands(q, i)] });
}
const reload = p => checkProject(serialize(p));
function square() {
  const p = createProject('t'), q = addParcel(p);
  for (const [x, y] of [[0, 0], [100, 0], [100, 100], [0, 100]]) addPoint(p, q, x, y);
  execute(p, E.closeBoundary(q).command);
  return { p, q };
}
/** The exact steps of audit item C1. */
function c1(choice) {
  const { p, q } = square();
  addLine(p, q.points[0], q.points[2], true);
  removePoint(p, q, 0, choice);
  addLine(p, { x: 10, y: 10 }, { x: 50, y: 50 });
  lock(p, 'measure');
  return p;
}

for (const choice of ['delete', 'free']) test(`C1: bound line, point delete (${choice}), free line, locked measure layer reloads`, () => {
  const p = c1(choice), back = reload(p);
  assert.equal(back.parcels[0].points.length, 3);
  assert.deepEqual(back, p);
});

test('C1: undo behind a locked measure layer never removes points out of order', () => {
  const p = c1('delete'), before = structuredClone(p.parcels);
  assert.equal(undo(p), false, 'everything older depends on the held removal');
  assert.deepEqual(p.parcels, before);
  lock(p, 'measure', false);
  while (undo(p)) reload(p);
  assert.equal(p.parcels.length, 0);
  while (redo(p)) reload(p);
  assert.deepEqual(p.parcels, before);
});

test('a project saved by the old version in the C1 state opens with nothing changed', () => {
  // the stored text is what matters: it was correct, only replaying it was wrong
  const stored = serialize(c1('delete'));
  assert.deepEqual(checkProject(stored), JSON.parse(stored));
});

test('a history that does not match throws and leaves the project as it was', () => {
  const { p, q } = square();
  p.history.undo.push({ type: 'point.add', parcelId: q.id, index: 0, point: createPoint(5, 5) });
  const before = structuredClone(p.parcels);
  assert.throws(() => undo(p), /ইতিহাস মেলে না/);
  assert.deepEqual(p.parcels, before);
});

test('broken line reference: repaired without loss, original text untouched', () => {
  const { p, q } = square();
  addLine(p, q.points[0], q.points[1], true);
  p.history = { undo: [], redo: [] };
  p.measureLines[0].bind.b = 'gone';
  const text = serialize(p);
  assert.throws(() => checkProject(text));
  const r = repairProject(text);
  assert.equal(r.lossy, false);
  assert.equal(r.project.measureLines[0].bind, undefined);
  assert.equal(r.project.parcels[0].points.length, 4);
  assert.equal(serialize(p), text);
});

test('invalid layer state: repaired without loss', () => {
  const { p } = square();
  p.layers = p.layers.filter(l => l.id !== 'measure');
  p.layers[0].locked = 'yes';
  assert.throws(() => checkProject(serialize(p)));
  const r = repairProject(serialize(p));
  assert.equal(r.lossy, false);
  assert.equal(r.project.layers.length, 6);
});

test('broken history: geometry kept, history dropped, and it is reported as lossy', () => {
  const { p } = square();
  p.history.undo.push({ type: 'nonsense' });
  const r = repairProject(serialize(p));
  assert.equal(r.lossy, true);
  assert.deepEqual(r.project.parcels, p.parcels);
  assert.deepEqual(r.project.history, { undo: [], redo: [] });
});

test('invalid point and calibration: dropped only as a lossy repair; unreadable text cannot be repaired', () => {
  const { p } = square();
  p.parcels[0].points[1].x = 'abc';
  p.calibration = { method: 'nonsense' };
  const r = repairProject(serialize(p));
  assert.equal(r.lossy, true);
  assert.equal(r.project.parcels[0].points.length, 3);
  assert.equal(r.project.calibration, null);
  assert.throws(() => repairProject('{"schema":2,'));
  assert.throws(() => repairProject('{"schema":2}'));
  assert.throws(() => repairProject(serialize({ ...p, schema: 99 })));
});

test('calibration that does not fit the drawing: dropped by a lossy repair', () => {
  const { p } = square();
  p.map = drawing('aaa');
  p.calibration = fromReferences([{ a: { x: 0, y: 0 }, b: { x: 5000, y: 0 }, feet: 100 }]);
  p.history = { undo: [], redo: [] };
  assert.throws(() => checkProject(serialize(p)));
  const r = repairProject(serialize(p));
  assert.equal(r.lossy, true);
  assert.equal(r.project.calibration, null);
  assert.equal(r.project.parcels[0].points.length, 4);
});

test('M2: patched line and text values in the history are validated', () => {
  for (const to of [{ text: 5 }, { color: 'red' }, { x: 'a' }]) {
    const p = createProject();
    const item = { id: newId(), x: 1, y: 1, text: 'a' };
    execute(p, { type: 'item.add', list: 'annotations', index: 0, item });
    execute(p, { type: 'item.patch', list: 'annotations', id: item.id, from: { text: 'a' }, to: { text: 'b' } });
    p.history.undo.at(-1).from = to;
    assert.throws(() => validateProject(p), /ইতিহাস/);
  }
});

const drawing = sha => ({ fileName: 'a.png', mime: 'image/png', sizeBytes: 1, sha256: sha, widthPx: 800, heightPx: 600, pdfPage: null, paper: null, render: null, view: { rotation: 0, flipX: false, flipY: false, opacity: 1, crop: null } });
const calibration = () => fromDpi(300, 'manual');

test('drawing removal is undoable, keeps calibration, survives reload, and waits for points', () => {
  const p = createProject();
  p.map = drawing('aaa'); p.calibration = calibration();
  lock(p, 'map', false); // new projects start with it locked; removal is only possible when open
  const map = structuredClone(p.map), cal = structuredClone(p.calibration);
  execute(p, { type: 'map.set', from: { map, calibration: cal }, to: { map: null, calibration: null } });
  assert.equal(reload(p).map, null);
  assert.deepEqual(assetsOf(serialize(p)), ['aaa'], 'the removed drawing is still needed');
  assert.equal(undo(p), true);
  assert.deepEqual([p.map, p.calibration], [map, cal]);
  assert.equal(redo(p), true);
  assert.equal(p.map, null);
  lock(p, 'map');
  assert.equal(undo(p), false);
  lock(p, 'map', false);
  const q = addParcel(p); addPoint(p, q, 1, 1);
  lock(p, 'points');
  assert.equal(undo(p), false, 'a drawing is never swapped under existing points');
  assert.equal(p.map, null);
});

test('export leaves out history that needs a drawing which is not in the file', async () => {
  const p = createProject();
  p.map = drawing('new');
  execute(p, { type: 'map.set', from: { map: drawing('old'), calibration: null }, to: { map: drawing('new'), calibration: null } });
  const bundle = await buildBundle(serialize(p), new Blob(['x']), 'complete');
  const { project } = parseBundle(await bundle.text());
  assert.deepEqual(project.history, { undo: [], redo: [] });
  assert.equal(p.history.undo.length, 1);
});

const autos = (n, extra = () => ({})) => Array.from({ length: n }, (_, i) => ({ id: i + 1, at: 1000 + i, ...extra(i) }));
test('automatic backup limit is fixed at 10: only the oldest unprotected ones make room', () => {
  assert.equal(AUTO_LIMIT, 10);
  assert.deepEqual(autoVictims(autos(9)), []);
  assert.deepEqual(autoVictims(autos(10)), [1]);
  assert.deepEqual(autoVictims(autos(14)), [1, 2, 3, 4, 5]);
  assert.deepEqual(autoVictims(autos(10, i => i === 0 ? { pinned: true } : i === 1 ? { restoredAt: 5 } : {})), [3]);
  assert.equal(autoVictims(autos(10, () => ({ pinned: true }))), null, 'no room: nothing is deleted');
  assert.deepEqual(autoVictims([...autos(10)].reverse()), [1], 'by time, not by list order');
});

/** Random editing that follows the editor's own rules; the project must reload after every step. */
function fuzz(seed, steps) {
  let s = seed;
  const rnd = n => (s = (s * 48271) % 2147483647) % n;
  const p = createProject();
  p.map = rnd(2) ? drawing('d0') : null;
  const frozen = () => locked(p, 'boundary') || locked(p, 'points');
  const log = [];
  for (let step = 0; step < steps; step++) {
    const act = rnd(16), q = p.parcels[rnd(p.parcels.length || 1)];
    log.push(act);
    if (act === 0 && !frozen()) addParcel(p);
    else if (act === 1 && q && !q.closed && !frozen()) { const c = E.addPointCommand(q, { x: rnd(1000), y: rnd(1000) }); if (c) execute(p, c); }
    else if (act === 2 && q && !q.closed && !frozen()) { const c = E.closeBoundary(q).command; if (c) execute(p, c); }
    else if (act === 3 && q?.points.length && !frozen()) {
      const i = rnd(q.points.length), id = q.points[i].id;
      const bound = p.measureLines.some(l => l.bind && (l.bind.a === id || l.bind.b === id));
      if (!bound || !locked(p, 'measure')) removePoint(p, q, i, rnd(2) ? 'delete' : 'free');
    } else if (act === 4 && q?.points.length && !frozen()) execute(p, E.moveCommand(q, rnd(q.points.length), { x: rnd(1000), y: rnd(1000) }));
    else if (act === 5 && !locked(p, 'measure')) {
      const pts = p.parcels.flatMap(x => x.points);
      if (pts.length > 1 && rnd(2)) { const i = rnd(pts.length); addLine(p, pts[i], pts[(i + 1) % pts.length], true); }
      else addLine(p, { x: rnd(100), y: rnd(100) }, { x: rnd(100) + 200, y: rnd(100) });
    } else if (act === 6 && p.measureLines.length && !locked(p, 'measure')) { const i = rnd(p.measureLines.length); execute(p, { type: 'item.remove', list: 'measureLines', index: i, item: p.measureLines[i] }); }
    else if (act === 7 && !locked(p, 'annotation')) execute(p, { type: 'item.add', list: 'annotations', index: p.annotations.length, item: { id: newId(), x: rnd(500), y: rnd(500), text: 'ক' } });
    else if (act === 8 && p.annotations.length && !locked(p, 'annotation')) { const t = p.annotations[rnd(p.annotations.length)]; execute(p, { type: 'item.patch', list: 'annotations', id: t.id, from: { text: t.text }, to: { text: 'খ' + step } }); }
    else if (act === 9) { const id = ['boundary', 'points', 'measure', 'annotation', 'map'][rnd(5)]; lock(p, id, !locked(p, id)); }
    else if (act === 10 || act === 11) undo(p);
    else if (act === 12) redo(p);
    else if (act === 13 && q && !frozen()) {
      const ids = new Set(q.points.map(x => x.id)), uses = p.measureLines.filter(l => l.bind && (ids.has(l.bind.a) || ids.has(l.bind.b)));
      if (!uses.length || !locked(p, 'measure')) execute(p, { type: 'batch', items: [...uses.reverse().map(l => ({ type: 'item.remove', list: 'measureLines', index: p.measureLines.indexOf(l), item: l })), { type: 'parcel.remove', index: p.parcels.indexOf(q), parcel: q }] });
    } else if (act === 14 && !p.parcels.some(x => x.points.length) && !locked(p, 'map')) {
      execute(p, { type: 'map.set', from: { map: p.map, calibration: p.calibration }, to: { map: p.map && rnd(2) ? null : drawing('d' + step), calibration: null } });
    } else if (act === 15 && p.map) execute(p, { type: 'calibration.set', from: p.calibration, to: p.calibration ? null : calibration() });
    try { reload(p); } catch (e) { assert.fail(`seed ${seed}, step ${step}, actions ${log.join(',')}: ${e.message}`); }
  }
  return p;
}
test('random editing with locks, undo and redo always reloads (600 runs of 120 steps)', () => {
  for (let seed = 1; seed <= 600; seed++) {
    const p = fuzz(seed * 7919, 120);
    for (const l of p.layers) l.locked = false;
    const before = JSON.stringify([p.parcels, p.measureLines, p.annotations, p.map]);
    let n = 0; while (undo(p)) n++; while (n--) redo(p);
    assert.equal(JSON.stringify([p.parcels, p.measureLines, p.annotations, p.map]), before, `seed ${seed}: full replay differs`);
  }
});
