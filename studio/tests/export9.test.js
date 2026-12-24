import test from 'node:test';
import assert from 'node:assert/strict';
import { createProject, createParcel, createPoint, serialize } from '../js/core/model.js';
import { fromReferences } from '../js/core/calibration.js';
import { buildReport, preflight } from '../js/export/report.js';
import { toCsv, parseCsv, csvRows, exportCsv } from '../js/export/csv.js';
import { zip, unzip, crc32 } from '../js/export/zip.js';
import { sheets, sheetNames, exportXlsx } from '../js/export/xlsx.js';
import { georeference, exportGeoJson } from '../js/export/geojson.js';
import { exportJson } from '../js/export/json.js';
import { createPdf, verifyPdf } from '../js/export/pdfwriter.js';

const parcel = (name, pts, closed = true) => { const p = createParcel(name); p.closed = closed; p.points = pts.map(([x, y]) => createPoint(x, y)); return p; };
function sample() {
  const p = createProject('বাংলা প্রকল্প');
  p.parcels = [parcel('অবতল', [[0, 0], [400, 0], [400, 400], [200, 200], [0, 400]]), parcel('খোলা', [[0, 0], [10, 0]], false)];
  p.calibration = fromReferences([{ a: { x: 0, y: 0 }, b: { x: 1000, y: 0 }, feet: 500 }, { a: { x: 0, y: 0 }, b: { x: 0, y: 1000 }, feet: 500 }]);
  return p;
}
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);

test('report: concave area, reflex angle, perimeter, open parcel', () => {
  const r = buildReport(sample()), [a, b] = r.parcels;
  near(a.areaSqft, 30000); near(a.perimeterFt, 600 + 200 * Math.SQRT2);
  assert.equal(a.rows[3].kind, 'রিফ্লেক্স'); near(a.rows[3].angle, 270);
  assert.equal(b.areaSqft, null); assert.equal(b.perimeter, null); assert.equal(b.rows[1].length, null);
});
test('report: selected unit; nothing real without calibration', () => {
  near(buildReport(sample(), { unit: 'yard' }).parcels[0].rows[0].length, 200 / 3);
  const p = sample(); p.calibration = null;
  const r = buildReport(p);
  assert.ok(r.parcels[0].rows.every(x => x.length === null)); assert.equal(r.parcels[0].areaSqft, null);
  assert.ok(preflight(r).warnings.some(w => w.includes('ক্যালিব্রেশন')));
});
test('preflight: empty project stops, missing drawing warns', () => {
  assert.equal(preflight(buildReport(createProject())).errors.length, 1);
  assert.ok(preflight(buildReport(sample()), { hasMap: true, assetOk: false }).warnings.some(w => w.includes('SHA-256')));
});
test('csv: Bangla, quotes, newlines, formula guard, negative numbers kept', async () => {
  const back = parseCsv(toCsv([['বাংলা', 'a,"b"\nc', '=1+1', -5, null]]));
  assert.deepEqual(back, [['বাংলা', 'a,"b"\nc', "'=1+1", '-5', '']]);
  const r = buildReport(sample()), blob = await exportCsv(r);
  assert.equal(parseCsv(await blob.text()).length, csvRows(r).length);
});
test('zip: round trip, CRC check, damaged data refused', async () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  const blob = await zip([['ক.xml', 'বাংলা'.repeat(100)]], 'application/zip');
  assert.equal((await unzip(blob)).get('ক.xml'), 'বাংলা'.repeat(100));
  await assert.rejects(unzip(blob.slice(0, blob.size - 4)));
});
test('xlsx: one sheet per parcel, safe unique names, verified', async () => {
  const names = sheetNames(['ক/খ:গ*', 'x'.repeat(60), 'x'.repeat(60)]);
  assert.ok(names.every(n => n.length <= 31 && !/[\\/?*[\]:]/.test(n))); assert.equal(new Set(names).size, 3);
  const r = buildReport(sample());
  assert.equal(sheets(r).length, 3);
  assert.ok((await unzip(await exportXlsx(r))).has('xl/worksheets/sheet3.xml'));
});
test('geojson: needs real control points; transform round trips', async () => {
  const r = buildReport(sample());
  await assert.rejects(exportGeoJson(r, undefined));
  const controls = [{ x: 0, y: 0, lat: 23.8, lon: 90.4 }, { x: 400, y: 0, lat: 23.8, lon: 90.4006 }];
  assert.throws(() => georeference([controls[0], controls[0]]));
  assert.throws(() => georeference([controls[0], { ...controls[1], lat: 99 }]));
  const g = georeference(controls), back = g.inverse(g.forward({ x: 123, y: 456 }));
  near(back.x, 123); near(back.y, 456);
  assert.ok(g.forward({ x: 0, y: 100 })[1] < 23.8, 'নিচের পিক্সেল দক্ষিণে');
  const doc = JSON.parse(await (await exportGeoJson(r, controls)).text());
  assert.deepEqual(doc.features.map(f => f.geometry.type), ['Polygon', 'LineString']);
  assert.ok(doc.features[0].geometry.coordinates[0].every(([lon, lat]) => Math.abs(lon - 90.4) < .01 && Math.abs(lat - 23.8) < .01));
});
test('json: complete project is read back the same; missing drawing refused', async () => {
  const p = sample(), blob = await exportJson(serialize(p), null);
  assert.equal(JSON.parse(await blob.text()).project.parcels.length, 2);
  p.map = { fileName: 'a.png', mime: 'image/png', sha256: 'x', widthPx: 1200, heightPx: 1200, view: { rotation: 0, flipX: false, flipY: false, crop: null, opacity: 1 } };
  await assert.rejects(exportJson(serialize(p), null));
});
test('pdf writer: valid cross references; wrong page count refused', async () => {
  const pdf = createPdf({ title: 'বাংলা' });
  for (let i = 0; i < 3; i++) pdf.addPage({ data: new Uint8Array([1, 2, 3]), width: 1, height: 1, filter: 'DCTDecode' });
  const blob = pdf.finish();
  await verifyPdf(blob, 3);
  await assert.rejects(verifyPdf(blob, 2));
  await assert.rejects(verifyPdf(blob.slice(0, -10), 3));
});
test('abort: a cancelled export produces nothing', async () => {
  const c = new AbortController(); c.abort();
  await assert.rejects(exportXlsx(buildReport(sample()), { signal: c.signal }), { name: 'AbortError' });
});
