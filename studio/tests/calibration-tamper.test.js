import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../js/core/calibration.js';
import { createProject, serialize, deserialize } from '../js/core/model.js';
import { execute } from '../js/core/history.js';
const O = { x: 0, y: 0 }, ref = (x, y, feet) => ({ a: O, b: { x, y }, feet });
const good = () => C.fromReferences([ref(1000, 0, 500), ref(0, 1000, 500)]);
const bad = () => C.fromReferences([ref(1000, 0, 500), ref(0, 1000, 530)]);
const single = () => C.fromKnownDistance(O, { x: 100, y: 0 }, 50);
const refused = cal => {
  assert.throws(() => C.validateCalibration(cal));
  const p = createProject(); p.calibration = cal;
  assert.throws(() => deserialize(serialize(p)));
};
test('honest results survive validation and JSON round trip', () => {
  for (const cal of [good(), bad(), single(), C.fromDpi(300)]) {
    const p = createProject(); p.calibration = cal;
    assert.deepEqual(deserialize(serialize(p)).calibration, cal);
  }
});
test('forged verified flag: inconsistent, single reference, scale-dpi', () => {
  for (const cal of [bad(), single(), C.fromDpi(300)]) refused({ ...cal, verified: true });
  refused({ ...bad(), consistent: true, verified: true });
  refused({ ...bad(), errors: [0, 0], maxError: 0, consistent: true, verified: true });
  refused({ ...good(), verified: 'true' });
});
test('wrong or missing errors, maxError and consistent', () => {
  for (const patch of [{ errors: [0] }, { errors: [0, 0.5] }, { errors: undefined }, { errors: [null, null] },
    { maxError: 0.2 }, { maxError: undefined }, { consistent: false }, { verified: false }]) refused({ ...good(), ...patch });
});
test('wrong references', () => {
  const [r1, r2] = good().references;
  for (const references of [[], null, [null], [r1, { ...r2, feet: 530 }], [r1, { ...r2, feet: -1 }],
    [r1, { ...r2, b: O }], [r1, { ...r2, b: { x: '0', y: 1000 } }], [r1]]) refused({ ...good(), references });
});
test('a duplicated or reversed reference does not verify', () => {
  const r = ref(1000, 0, 500);
  for (const copy of [r, { a: r.b, b: r.a, feet: 500 }]) {
    const cal = C.fromReferences([r, copy]);
    assert.equal(cal.verified, false);
    refused({ ...cal, verified: true });
  }
});
test('tolerance cannot be loosened by the caller', () => {
  assert.equal(C.fromReferences([ref(1000, 0, 500), ref(0, 1000, 530)], 1).verified, false);
});
test('forged calibration inside undo/redo history is refused on import and apply', () => {
  const forged = { ...bad(), verified: true };
  for (const stack of ['undo', 'redo']) for (const side of ['from', 'to']) {
    const p = createProject();
    p.history[stack].push({ type: 'calibration.set', from: null, to: null, [side]: forged });
    assert.throws(() => deserialize(serialize(p)));
  }
  const p = createProject();
  assert.throws(() => execute(p, { type: 'calibration.set', from: null, to: forged }));
  assert.equal(p.calibration, null);
});
