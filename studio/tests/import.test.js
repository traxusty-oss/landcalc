import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../js/map/transform.js';
import { inspect, renderDpi, MAX_PDF_PIXELS } from '../js/map/fileinfo.js';
import { createProject, serialize, deserialize } from '../js/core/model.js';
import { execute, undo } from '../js/core/history.js';
import { close } from './shapes.js';
const map = view => ({ fileName: 'ক.png', widthPx: 400, heightPx: 200, view: { ...T.DEFAULT_VIEW, ...view } });

test('every rotation and flip is reversible and keeps lengths (aspect ratio)', () => {
  const a = { x: 10, y: 20 }, b = { x: 310, y: 180 };
  for (const rotation of [-180, -90, -12.5, 0, 33, 90, 180]) for (const flipX of [false, true]) for (const flipY of [false, true]) {
    const m = T.matrix(map({ rotation, flipX, flipY })), A = T.orient(m, a), B = T.orient(m, b);
    close(assert, Math.hypot(B.x - A.x, B.y - A.y), Math.hypot(300, 160));
    const back = T.unorient(m, A); close(assert, back.x, a.x); close(assert, back.y, a.y);
  }
});
test('crop is clamped to the image and rejects tiny areas', () => {
  assert.deepEqual(T.cropFrom(map(), [{ x: -5, y: 10.4 }, { x: 500, y: 99.6 }]), { x: 0, y: 10, w: 400, h: 90 });
  assert.equal(T.cropFrom(map(), [{ x: 1, y: 1 }, { x: 5, y: 5 }]), null);
});
test('header parsing: PNG and JPEG size and DPI', () => {
  const u32 = n => [n >>> 24, n >>> 16 & 255, n >>> 8 & 255, n & 255], s = t => [...t].map(c => c.charCodeAt(0));
  const png = new Uint8Array([137, ...s('PNG'), 13, 10, 26, 10, ...u32(13), ...s('IHDR'), ...u32(640), ...u32(480), 8, 2, 0, 0, 0, 0, 0, 0, 0, ...u32(9), ...s('pHYs'), ...u32(11811), ...u32(11811), 1, 0, 0, 0, 0]);
  assert.deepEqual(inspect(png), { type: 'image/png', width: 640, height: 480, dpi: 300 });
  const jpg = new Uint8Array([255, 216, 255, 224, 0, 16, ...s('JFIF'), 0, 1, 1, 1, 0, 200, 0, 200, 0, 0, 255, 192, 0, 17, 8, 1, 0, 2, 0, 3, 0, 0]);
  assert.deepEqual(inspect(jpg), { type: 'image/jpeg', width: 512, height: 256, dpi: 200 });
  assert.equal(inspect(new Uint8Array(s('hello world'))), null);
});
test('PDF render resolution stays inside the pixel budget', () => {
  assert.equal(renderDpi(8.27, 11.69, 300), 300);
  const d = renderDpi(33, 47, 300);
  assert.ok(d < 300 && 33 * d * 47 * d <= MAX_PDF_PIXELS);
});
test('map view survives JSON round trip, undo works, bad data is refused', () => {
  const p = createProject(); p.map = map(); p.layers[0].locked = false;
  const before = JSON.stringify(p.map);
  execute(p, { type: 'map.view', from: { ...p.map.view }, to: { ...p.map.view, rotation: 90, crop: { x: 0, y: 0, w: 50, h: 50 } } });
  assert.deepEqual(deserialize(serialize(p)), p);
  undo(p); assert.equal(JSON.stringify(p.map), before);
  p.map.view.crop = { x: 0, y: 0, w: 9999, h: 5 };
  assert.throws(() => deserialize(serialize(p)));
});
