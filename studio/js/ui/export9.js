// The export dialog. It only reads the project: nothing here saves, edits or deletes.
import { serialize } from '../core/model.js';
import { checkProject } from '../core/transfer.js';
import { sha256 } from '../core/sha256.js';
import { toNumber, formatBn } from '../core/units.js';
import { download, fileName } from './safety8.js';
import { buildReport, preflight } from '../export/report.js';
import { exportCsv } from '../export/csv.js';
import { exportXlsx } from '../export/xlsx.js';
import { exportJson } from '../export/json.js';
import { exportGeoJson, georeference, scaleDifference } from '../export/geojson.js';
import { exportPdf } from '../export/pdf.js';
import { exportImage } from '../export/image.js';
import { openPrintView } from '../export/print.js';

const PAGED = ['pdf', 'print'], PICTURE = ['png', 'png-transparent', 'jpg'];
const EXT = { pdf: '.pdf', png: '.png', 'png-transparent': '-transparent.png', jpg: '.jpg', xlsx: '.xlsx', csv: '.csv', json: '-সম্পূর্ণ.json', geojson: '.geojson' };
const reason = e => /[ঀ-৿]/.test(e.message) ? e.message : 'ব্রাউজার বা মেমরি ত্রুটি। ছোট স্কেল বা অন্য ফরম্যাট দিয়ে চেষ্টা করুন।';

export function setupExport({ $, project, ui }) {
  const dialog = $('exportDlg'), state = $('exState'), bar = $('exProgress');
  let running = null;
  const format = () => $('exFormat').value;
  const assetOk = async () => !project.map || (!!ui.original && await sha256(new Uint8Array(await ui.original.arrayBuffer())) === project.map.sha256);
  const list = (items, cls) => items.map(t => Object.assign(document.createElement('li'), { textContent: t, className: cls }));
  function fields() {
    const f = format();
    $('exPaged').hidden = !PAGED.includes(f); $('exPicture').hidden = !PICTURE.includes(f);
    $('exQualityRow').hidden = f !== 'jpg'; $('exGeo').hidden = f !== 'geojson';
    $('exDrawingRow').hidden = !PAGED.includes(f) && !PICTURE.includes(f);
    $('exDrawing').checked = f !== 'png-transparent';
    $('exRun').textContent = f === 'print' ? 'প্রিন্ট প্রিভিউ দেখুন' : 'ফাইল তৈরি করুন';
    state.textContent = '';
  }
  async function open() {
    fields(); $('exChecks').replaceChildren(); bar.hidden = true;
    for (const id of ['geoParcel1', 'geoParcel2']) $(id).replaceChildren(...project.parcels.filter(p => p.points.length).map(p => new Option(p.name, p.id)));
    dialog.showModal();
    try {
      const report = buildReport(project, { unit: $('lengthUnit').value });
      const { errors, warnings } = preflight(report, { hasMap: !!project.map, assetOk: await assetOk() });
      $('exChecks').replaceChildren(...list(errors, 'bad'), ...list(warnings, 'warn'), ...(errors.length || warnings.length ? [] : list(['যাচাইয়ে কোনো সমস্যা পাওয়া যায়নি।'], '')));
    } catch (e) { $('exChecks').replaceChildren(...list([reason(e)], 'bad')); }
  }
  const control = n => {
    const parcel = project.parcels.find(p => p.id === $('geoParcel' + n).value), point = parcel?.points[toNumber($('geoPoint' + n).value) - 1];
    if (!point) throw new Error(`নিয়ন্ত্রণ বিন্দু ${formatBn(n)}: জমি ও বিন্দুর ক্রম নম্বর দিন।`);
    const lat = toNumber($('geoLat' + n).value), lon = toNumber($('geoLon' + n).value);
    if (Number.isNaN(lat) || Number.isNaN(lon)) throw new Error(`নিয়ন্ত্রণ বিন্দু ${formatBn(n)}: অক্ষাংশ ও দ্রাঘিমাংশ দিন।`);
    return { x: point.x, y: point.y, lat, lon, name: `${parcel.name}, বিন্দু ${toNumber($('geoPoint' + n).value)}` };
  };
  async function run() {
    if (running) return;
    const f = format(), controller = running = new AbortController(), { signal } = controller;
    const progress = (v, text) => { bar.value = v; state.textContent = text; };
    $('exRun').disabled = true; $('exCancel').hidden = false; bar.hidden = false; progress(0, 'প্রস্তুতি চলছে…');
    try {
      // one checked copy taken now: later edits cannot mix into the file, and the project is never touched
      const data = serialize(project), snapshot = checkProject(data), original = ui.original;
      const report = buildReport(snapshot, { unit: $('lengthUnit').value });
      const ok = await assetOk(), image = ok ? ui.image : null, { errors, warnings } = preflight(report, { hasMap: !!snapshot.map, assetOk: ok });
      if (errors.length) throw new Error(errors.join(' '));
      const input = { project: snapshot, report, image, warnings, drawing: $('exDrawing').checked };
      const options = { orientation: $('exOrientation').value, signal, progress };
      let blob, note = '';
      if (f === 'print') {
        await openPrintView(input, options);
        running = null; dialog.close(); return;
      }
      if (f === 'pdf') { const r = await exportPdf(input, options); blob = r.blob; note = `${formatBn(r.pages)} পৃষ্ঠা।`; }
      else if (PICTURE.includes(f)) { const r = await exportImage(input, { format: f, scale: Number($('exScale').value), quality: Number($('exQuality').value), drawing: input.drawing, signal, progress }); blob = r.blob; note = `${formatBn(r.width)}×${formatBn(r.height)} পিক্সেল। ${r.note}`; }
      else if (f === 'xlsx') blob = await exportXlsx(report, options);
      else if (f === 'csv') blob = await exportCsv(report);
      else if (f === 'json') blob = await exportJson(data, original, options);
      else {
        const controls = [control(1), control(2)];
        blob = await exportGeoJson(report, controls, options);
        const diff = scaleDifference(report, georeference(controls));
        if (diff !== null && diff > 0.02) note = `⚠ দেওয়া স্থানাঙ্কের দূরত্ব ও ক্যালিব্রেশনের মাপে ${formatBn(diff * 100, 1)}% পার্থক্য। স্থানাঙ্ক যাচাই করুন।`;
      }
      if (signal.aborted) throw new DOMException('cancelled', 'AbortError');
      download(blob, fileName(snapshot.name) + EXT[f]);
      progress(1, `যাচাই সফল, ফাইল তৈরি হয়েছে। ${note}`);
    } catch (e) {
      bar.hidden = true;
      state.textContent = e.name === 'AbortError' ? 'বাতিল করা হয়েছে। কোনো ফাইল তৈরি হয়নি।' : 'এক্সপোর্ট হয়নি: ' + reason(e) + ' মূল প্রকল্প অপরিবর্তিত আছে।';
    } finally { running = null; $('exRun').disabled = false; $('exCancel').hidden = true; }
  }
  // Delete or Ctrl+Z pressed here must not edit the drawing behind the dialog
  dialog.addEventListener('keydown', e => e.stopPropagation());
  $('exportBtn').onclick = open;
  $('exFormat').onchange = fields;
  $('exRun').onclick = run;
  $('exCancel').onclick = () => running?.abort();
  dialog.addEventListener('close', () => running?.abort());
}
