import test from 'node:test';
import assert from 'node:assert/strict';
import { createProject, createParcel, createPoint, migrate, deserialize } from '../js/core/model.js';
import { parseBundle } from '../js/core/transfer.js';
import { measureParcel } from '../js/core/measure.js';
const wrap = project => JSON.stringify({ format: 'bhumipro', mode: 'complete', project });
test('schema 1 migrates without touching the original; future schema is refused', () => {
  const old = { ...createProject(), schema: 1 };
  assert.equal(migrate(old).schema, 2); assert.equal(old.schema, 1);
  assert.equal(deserialize(JSON.stringify(old)).schema, 2);
  assert.throws(() => deserialize(JSON.stringify({ ...old, schema: 3 })));
});
test('import rejects corrupted text and bad coordinates; a crossed boundary loads with no area', () => {
  const p = createProject();
  assert.equal(parseBundle(wrap(p)).project.id, p.id);
  assert.throws(() => parseBundle(wrap(p).slice(0, -5)));
  p.parcels.push({ ...createParcel('ক'), closed: true, points: [[0, 0], [9, 9], [9, 0], [0, 9]].map(([x, y]) => createPoint(x, y)) });
  const q = parseBundle(wrap(p)).project.parcels[0], m = measureParcel(q, 16, null);
  assert.equal(m.check.code, 'SELF_INTERSECTION'); assert.equal(m.areaSqft, null);
  p.parcels[0].points[0].x = 0.12345678901;
  assert.throws(() => parseBundle(wrap(p)));
});
