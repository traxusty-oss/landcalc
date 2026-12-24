import { MAX_PDF_PIXELS_HIGH } from '../map/fileinfo.js';
import { readFile, loadImage, openPdf, release, ImportError } from '../map/loader.js';
import { DEFAULT_VIEW, cropFrom } from '../map/transform.js';
import { execute } from '../core/history.js';
import { keepFile, loadFile } from '../core/store.js';
import { formatBn, toNumber } from '../core/units.js';
/** Import, PDF page choice and background controls. */
export function setupMap({ $, project, ui, say, refresh, canvas, setTool }) {
  const layer = () => project.layers.find(l => l.id === 'map');
  const hasPoints = () => project.parcels.some(p => p.points.length);
  const BLOCKED = 'বিন্দু বসানোর পর নকশা বদলানো বা সরানো যায় না, কারণ বিন্দুগুলো সরে যাবে।';
  let busy = false;
  const kept = new Map(); // sha256 -> original file of a drawing taken out in this session

  const release_ = () => { ui.image?.close?.(); ui.preview?.close?.(); ui.image = ui.preview = ui.original = null; };
  /** Removes or replaces the drawing. Once a drawing has existed, this is a history entry that undo can reverse. */
  async function swap(map, images) {
    if (project.map && ui.original) { // the drawing must be in the store before the project lets go of it
      await keepFile(project.map.sha256, ui.original);
      kept.set(project.map.sha256, ui.original);
    }
    const record = project.map || project.history.undo.some(c => c.type === 'map.set');
    if (record) execute(project, { type: 'map.set', from: { map: project.map, calibration: project.calibration }, to: { map, calibration: null } });
    else {
      for (const k of ['undo', 'redo']) project.history[k] = project.history[k].filter(c => c.type !== 'map.view' && c.type !== 'calibration.set');
      project.map = map; project.calibration = null; project.updatedAt = new Date().toISOString();
    }
    release_();
    Object.assign(ui, images);
    layer().locked = false; layer().visible = true;
  }
  async function install(image, file, source, meta) {
    const scale = 2048 / Math.max(image.width, image.height);
    let preview = null;
    try {
      if (scale < 1) preview = await createImageBitmap(image, { resizeWidth: Math.round(image.width * scale), resizeHeight: Math.round(image.height * scale), resizeQuality: 'high' });
      if (hasPoints()) throw new ImportError(BLOCKED); // points may have been placed while the file was loading
      if (project.map && !confirm(`এখনকার নকশা “${project.map.fileName}” বদলে “${file.name}” বসাবেন?` + (project.calibration ? ' এখনকার ক্যালিব্রেশনও সরে যাবে।' : '') + ' পরে "পূর্বাবস্থা" দিয়ে ফেরানো যাবে।')) throw new ImportError('নকশা বদলানো বাতিল করা হয়েছে।');
      const map = { fileName: file.name, mime: source.info.type, sizeBytes: file.size, sha256: source.sha256, widthPx: image.width, heightPx: image.height, pdfPage: null, paper: null, render: null, ...meta, view: { ...DEFAULT_VIEW } };
      try { await swap(map, { image, preview, original: file }); } catch { throw new ImportError('আগের নকশাটি সংরক্ষণ করা যায়নি, তাই বদলানো হয়নি।'); }
    } catch (e) { image.close(); preview?.close(); throw e; }
    say('নকশা খোলা হয়েছে।'); setTool('draw'); refresh(); canvas.fit();
  }
  function choosePage(doc) {
    const dialog = $('pdfDlg');
    return new Promise(resolve => {
      let token = 0;
      const page = () => Math.min(doc.numPages, Math.max(1, Math.round(toNumber($('pdfPage').value)) || 1));
      async function show(n) {
        $('pdfPage').value = n; const mine = ++token;
        $('pdfOk').disabled = true;
        try {
          await doc.cancel();
          if (mine !== token) return;
          const r = await doc.render(n, 200, 360);
          if (mine !== token) return release(r.canvas);
          const c = $('pdfPreview'); c.width = r.canvas.width; c.height = r.canvas.height; c.getContext('2d').drawImage(r.canvas, 0, 0); release(r.canvas);
          $('pdfInfo').textContent = `মোট ${formatBn(doc.numPages)} পৃষ্ঠা। পৃষ্ঠার মাপ ${formatBn(r.widthIn)} × ${formatBn(r.heightIn)} ইঞ্চি।`;
          $('pdfOk').disabled = false;
        } catch { if (mine === token) $('pdfInfo').textContent = 'এই পৃষ্ঠাটি দেখানো যায়নি।'; }
      }
      const done = value => { token++; dialog.onclose = null; dialog.close(); release($('pdfPreview')); resolve(value); };
      $('pdfPage').max = doc.numPages;
      $('pdfPage').onchange = () => show(page());
      $('pdfPrev').onclick = () => show(Math.max(1, page() - 1));
      $('pdfNext').onclick = () => show(Math.min(doc.numPages, page() + 1));
      $('pdfOk').onclick = () => done({ page: page(), dpi: Number($('pdfDpi').value), high: $('pdfDpi').selectedOptions[0].dataset.high === '1' });
      $('pdfCancel').onclick = () => done(null);
      dialog.onclose = () => { token++; release($('pdfPreview')); resolve(null); };
      dialog.showModal(); show(1);
    });
  }
  async function importFile(file) {
    if (!file || busy || ui.readonly) return;
    if (hasPoints()) return say(BLOCKED);
    if (project.map && layer().locked) return say('পটভূমি লক করা আছে। আগে লক খুলুন।');
    busy = true; say('ফাইল পড়া হচ্ছে…');
    let doc;
    try {
      const source = await readFile(file);
      if (source.info.type === 'application/pdf') {
        doc = await openPdf(source.bytes);
        const choice = await choosePage(doc);
        if (!choice) return say('আমদানি বাতিল করা হয়েছে।');
        say('উচ্চ রেজল্যুশনে পৃষ্ঠা তৈরি হচ্ছে…');
        await doc.cancel();
        const r = await doc.render(choice.page, choice.dpi, undefined, choice.high ? MAX_PDF_PIXELS_HIGH : undefined);
        const scanDpi = await doc.scanDpi(choice.page).catch(() => null);
        let image;
        try { image = await createImageBitmap(r.canvas); } finally { release(r.canvas); }
        await install(image, file, source, { pdfPage: choice.page, paper: { dpi: r.dpi, source: 'pdf', widthIn: r.widthIn, heightIn: r.heightIn, ...(scanDpi && { scanDpi }) }, render: { page: choice.page, dpi: r.dpi, background: '#ffffff' } });
        if (r.dpi < choice.dpi - 1) say(`পৃষ্ঠা বড় হওয়ায় ${formatBn(r.dpi, 0)} ডিপিআই-তে খোলা হয়েছে।`);
      } else {
        await install(await loadImage(file, source.info), file, source, { paper: source.info.dpi ? { dpi: source.info.dpi, source: 'file' } : null });
      }
    } catch (e) {
      say(e instanceof ImportError ? e.message : 'ফাইলটি খোলা যায়নি। মেমরি কম থাকতে পারে।');
    } finally {
      await doc?.close().catch(() => {});
      busy = false;
    }
  }
  function change(patch) {
    if (!project.map || layer().locked) return;
    const to = { ...project.map.view, ...patch };
    canvas.keepCentre(() => execute(project, { type: 'map.view', from: { ...project.map.view }, to }));
    refresh();
  }
  const turn = deg => change({ rotation: ((project.map.view.rotation + deg + 540) % 360) - 180 });
  const toggle = key => execute(project, { type: 'layer.patch', layerId: 'map', from: { [key]: layer()[key] }, to: { [key]: !layer()[key] } });

  $('open').onclick = () => $('file').click();
  $('file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; importFile(f); };
  addEventListener('dragover', e => e.preventDefault());
  addEventListener('drop', e => { e.preventDefault(); if (!$('pdfDlg').open) importFile(e.dataTransfer.files[0]); });
  $('rotL').onclick = () => turn(-90);
  $('rotR').onclick = () => turn(90);
  $('angle').onchange = e => { const v = toNumber(e.target.value); if (Number.isFinite(v) && Math.abs(v) <= 180) change({ rotation: v }); else refresh(); };
  $('flipX').onclick = () => change({ flipX: !project.map.view.flipX });
  $('flipY').onclick = () => change({ flipY: !project.map.view.flipY });
  $('crop').onclick = () => { setTool('crop'); say('যে অংশ রাখতে চান তার ওপর টেনে আয়তক্ষেত্র আঁকুন।'); };
  $('uncrop').onclick = () => change({ crop: null });
  $('opacity').oninput = e => { ui.opacity = e.target.value / 100; canvas.draw(); };
  $('opacity').onchange = e => { ui.opacity = null; change({ opacity: e.target.value / 100 }); };
  $('lock').onclick = () => { toggle('locked'); if (ui.tool === 'crop') setTool('draw'); refresh(); };
  $('visible').onclick = () => { toggle('visible'); refresh(); };
  $('removeMap').onclick = async () => {
    if (hasPoints()) return say(BLOCKED);
    if (!project.map || busy) return;
    if (!confirm(`নকশা “${project.map.fileName}” সরাবেন? পটভূমির ছবি` + (project.calibration ? ' ও ক্যালিব্রেশন' : '') + ' প্রকল্প থেকে সরে যাবে। পরে "পূর্বাবস্থা" দিয়ে ফেরানো যাবে।')) return;
    busy = true;
    try { await swap(null, {}); say('নকশা সরানো হয়েছে। "পূর্বাবস্থা" দিয়ে ফেরানো যাবে।'); }
    catch { say('নকশার ফাইল সংরক্ষণ করা যায়নি, তাই সরানো হয়নি।'); }
    finally { busy = false; }
    refresh(); canvas.fit();
  };

  /** Verifies and decodes a stored or imported original. Changes nothing. */
  async function decode(m, blob, withPreview) {
    if (!blob) throw new Error('মূল নকশা পাওয়া যায়নি।');
    const file = new File([blob], m.fileName, { type: m.mime });
    const source = await readFile(file);
    if (source.sha256 !== m.sha256) throw new Error('নকশার SHA-256 মেলে না।');
    let image;
    if (m.pdfPage) {
      const doc = await openPdf(source.bytes);
      try { const r = await doc.render(m.render.page, m.render.dpi, undefined, MAX_PDF_PIXELS_HIGH /* stored DPI is reproduced exactly */); try { image = await createImageBitmap(r.canvas); } finally { release(r.canvas); } }
      finally { await doc.close(); }
    } else image = await loadImage(file, source.info);
    if (image.width !== m.widthPx || image.height !== m.heightPx) { image.close(); throw new Error('নকশার পিক্সেল মাপ মেলে না।'); }
    const k = 2048 / Math.max(image.width, image.height);
    const preview = withPreview && k < 1 ? await createImageBitmap(image, { resizeWidth: Math.round(image.width * k), resizeHeight: Math.round(image.height * k), resizeQuality: 'high' }) : null;
    return { image, preview, file };
  }

  return {
    decode,
    /** After undo or redo changed the drawing. False when its file cannot be loaded. */
    async reload() {
      const m = project.map;
      release_();
      if (!m) return true;
      try {
        ui.original = kept.get(m.sha256) ?? null; // set at once, so a save in between has the right file
        const { image, preview, file } = await decode(m, ui.original ?? await loadFile(m.sha256), true);
        Object.assign(ui, { image, preview, original: file });
        return true;
      } catch { ui.original = null; return false; }
    },
    onCrop(corners) {
      const crop = project.map && cropFrom(project.map, corners);
      if (!crop) return say('ছাঁটাইয়ের অংশটি খুব ছোট বা নকশার বাইরে।');
      setTool('draw'); change({ crop }); canvas.fit(); say('নকশা ছাঁটা হয়েছে।');
    },
    update() {
      const map = project.map, locked = layer().locked;
      for (const id of ['rotL', 'rotR', 'angle', 'flipX', 'flipY', 'crop', 'opacity']) $(id).disabled = !map || locked;
      $('uncrop').disabled = !map || locked || !map.view.crop;
      $('removeMap').disabled = !map || locked || hasPoints();
      $('lock').disabled = $('visible').disabled = !map;
      $('lock').textContent = locked && map ? 'লক খুলুন' : 'লক করুন';
      $('visible').textContent = layer().visible ? 'নকশা লুকান' : 'নকশা দেখান';
      $('angle').value = map?.view.rotation ?? 0;
      $('opacity').value = (map?.view.opacity ?? 1) * 100;
      $('mapInfo').textContent = !map ? 'ফাইল টেনে ক্যানভাসে ছেড়েও দিতে পারেন।'
        : `${map.fileName}: ${formatBn(map.widthPx)} × ${formatBn(map.heightPx)} পিক্সেল` + (map.pdfPage ? `, পৃষ্ঠা ${formatBn(map.pdfPage)}` : '')
        + (map.paper ? `। ফাইল অনুযায়ী ${formatBn(map.paper.dpi, 0)} ডিপিআই (যাচাই হয়নি)।` : '। ডিপিআই পাওয়া যায়নি।');
      $('hash').textContent = map?.sha256 ? 'মূল ফাইলের ছাপ: ' + map.sha256.slice(0, 16) : '';
    }
  };
}
