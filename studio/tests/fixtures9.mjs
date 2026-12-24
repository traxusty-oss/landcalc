// Builds .bhumipro fixtures for the Phase 9 browser test: node tests/fixtures9.mjs <dir>
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { createProject, createParcel, createPoint, serialize } from '../js/core/model.js';
import { fromReferences } from '../js/core/calibration.js';
import { sha256 } from '../js/core/sha256.js';
const dir = process.argv[2];
const parcel = (name, color, pts, closed = true) => { const p = createParcel(name, color); p.closed = closed; p.points = pts.map(([x, y]) => createPoint(x, y)); return p; };
const calibrate = p => { p.calibration = fromReferences([{ a: { x: 0, y: 0 }, b: { x: 1000, y: 0 }, feet: 500 }, { a: { x: 0, y: 0 }, b: { x: 0, y: 1000 }, feet: 500 }]); };
const save = async (name, p, image) => {
  let asset;
  if (image) {
    const bytes = readFileSync(image), sha = await sha256(new Uint8Array(bytes));
    p.map = { fileName: 'নকশা.png', mime: 'image/png', blobKey: sha, sha256: sha, pdfPage: null, render: null, widthPx: 1200, heightPx: 1100, paper: null, view: { rotation: 0, flipX: false, flipY: false, crop: null, opacity: 1 } };
    asset = { sha256: sha, name: p.map.fileName, mime: p.map.mime, data: bytes.toString('base64') };
  }
  writeFileSync(`${dir}/${name}.bhumipro`, JSON.stringify({ format: 'bhumipro', mode: 'complete', project: JSON.parse(serialize(p)), asset }));
};
const multi = createProject('বহু জমি পরীক্ষা: রহিমপুর মৌজা');
multi.parcels = [
  parcel('পূর্বের জমি', '#0d7a4e', [[0, 0], [400, 0], [400, 400], [200, 200], [0, 400]]), // concave
  parcel('=HYPERLINK("x"), "ক্ষেত", ২', '#b45309', [[500, 100], [900, 100], [900, 500], [500, 500]]),
  parcel('খোলা সীমানা', '#1d4ed8', [[100, 600], [300, 700], [500, 650]], false)];
multi.parcels[0].points[0].name = 'খুঁটি-ক';
calibrate(multi);
await save('multi', multi, existsSync(`${dir}/map.png`) ? `${dir}/map.png` : null);
for (const n of [1000, 5000]) {
  const p = createProject(`${n} বিন্দুর পরীক্ষা`);
  p.parcels = [parcel('বড় জমি', '#0d7a4e', Array.from({ length: n }, (_, i) => { const t = 2 * Math.PI * i / n, r = 3000 + (i % 2) * 60; return [4000 + r * Math.cos(t), 4000 + r * Math.sin(t)]; }))];
  calibrate(p);
  await save('n' + n, p);
}
const plain = createProject('ক্যালিব্রেশন ছাড়া');
plain.parcels = [parcel('জমি ১', '#0d7a4e', [[0, 0], [300, 0], [300, 300]])];
await save('nocal', plain);
