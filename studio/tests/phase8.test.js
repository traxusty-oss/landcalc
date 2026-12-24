import test from 'node:test';
import assert from 'node:assert/strict';
import { createSaver } from '../js/core/autosave.js';
import { buildBundle, readBundle } from '../js/core/transfer.js';
import { createProject, createParcel, createPoint, serialize } from '../js/core/model.js';
import { inspectText, reportText } from '../js/core/integrity.js';
import { sha256 } from '../js/core/sha256.js';

const tick = async (t, ms) => { t.mock.timers.tick(ms); for (let i = 0; i < 5; i++) await Promise.resolve(); };
function saver(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  let state = 'a'; const writes = [], noted = [];
  const s = createSaver({ snapshot: () => state, write: async v => { writes.push(v); }, onState() {}, onDirty: v => noted.push(v) });
  return { s, writes, noted, set: v => { state = v; s.touch(); } };
}
test('auto-save is not starved by continuous editing', async t => {
  const x = saver(t);
  for (let i = 0; i < 60; i++) { x.set('s' + i); await tick(t, 100); }
  assert.ok(x.writes.length >= 2 && x.writes.length <= 4, 'writes ' + x.writes.length);
  assert.equal(x.noted.length, 60);
});
test('a single change is still saved after the short delay', async t => {
  const x = saver(t);
  x.set('b'); await tick(t, 599); assert.equal(x.writes.length, 0);
  await tick(t, 1); assert.deepEqual(x.writes, ['b']);
});
function sample(size) {
  const bytes = Uint8Array.from({ length: size }, (_, i) => (i * 31 + (i >> 8)) & 255);
  const p = createProject('পরীক্ষা "data":" প্রকল্প'), parcel = createParcel('জমি');
  parcel.points.push(createPoint(1, 1), createPoint(2, 1), createPoint(2, 2)); p.parcels.push(parcel);
  return { p, bytes };
}
test('streamed complete export has the same bytes as the old single-string export', async () => {
  for (const size of [1, 2, 3, 3 * 1024 * 1024 + 1, 7 * 1024 * 1024 + 2]) {
    const { p, bytes } = sample(size);
    p.map = { fileName: 'a.png', mime: 'image/png', sha256: await sha256(bytes), widthPx: 9, heightPx: 9, pdfPage: null, view: { rotation: 0, opacity: 1, flipX: false, flipY: false, crop: null } };
    const data = serialize(p), old = JSON.stringify({ format: 'bhumipro', mode: 'complete', project: JSON.parse(data), asset: { sha256: p.map.sha256, name: 'a.png', mime: 'image/png', data: Buffer.from(bytes).toString('base64') } });
    const made = await buildBundle(data, new Blob([bytes]), 'complete');
    assert.equal(await made.text(), old);
    for (const file of [made, new Blob([old + '\n'])]) { // second: not the canonical layout
      const back = await readBundle(file);
      assert.equal(await sha256(new Uint8Array(await back.blob.arrayBuffer())), p.map.sha256);
      assert.equal(serialize(back.project), data);
    }
  }
});
test('broken complete files are refused', async () => {
  await assert.rejects(readBundle(new Blob(['{"format":"bhumipro","mode":"complete","project":{'])));
});
test('integrity check names duplicate ids, broken links and leaves data alone', () => {
  const { p } = sample(1);
  assert.deepEqual(inspectText(serialize(p), p.id), []);
  p.parcels[0].points[1].id = p.parcels[0].points[0].id;
  p.measureLines.push({ id: 'l', a: { x: 0, y: 0 }, b: { x: 1, y: 1 }, bind: { a: 'none', b: 'gone' } });
  const text = serialize(p), found = inspectText(text, 'other');
  assert.equal(text, serialize(p));
  const all = found.map(i => i.problem).join();
  for (const word of ['বিন্দু-এর আইডি দুইবার', 'সংযোগ ভাঙা', 'আইডি মেলে না']) assert.ok(all.includes(word), word);
  assert.ok(found.every(i => i.cause && i.fix));
  assert.ok(reportText({ issues: [{ where: 'x', ...found[0] }], counts: { projects: 1, backups: 0, recovery: 0, files: 0 } }).includes('নিরাপদ সমাধান'));
});
