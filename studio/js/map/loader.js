import { sha256 } from '../core/sha256.js';
import { inspect, renderDpi, MAX_IMAGE_PIXELS } from './fileinfo.js';
export class ImportError extends Error {}
const fail = m => { throw new ImportError(m); };
export async function readFile(file) {
  if (file.size > 100 * 1024 * 1024) fail('ফাইল ১০০ মেগাবাইটের বেশি।');
  const bytes = new Uint8Array(await file.arrayBuffer()), info = inspect(bytes);
  if (!info) fail('শুধু JPG, JPEG, PNG বা PDF ফাইল দিন।');
  return { bytes, info, sha256: await sha256(bytes) };
}
export async function loadImage(file, info) {
  if (info.width * info.height > MAX_IMAGE_PIXELS) fail('ছবিটি ৮ কোটি পিক্সেলের বেশি। ছোট করে স্ক্যান করুন।');
  try { return await createImageBitmap(file); } catch { return fail('ছবিটি খোলা যায়নি। ফাইলটি নষ্ট হতে পারে।'); }
}
export const release = canvas => { canvas.width = canvas.height = 0; };
let pdfjs;
/** One PDF session owns its loading task, worker and render tasks. Always call close(). */
export async function openPdf(bytes) {
  const base = new URL(globalThis.PDFJS_BASE ?? '../../vendor/pdfjs/', import.meta.url).href;
  try {
    pdfjs ??= await import(base + 'pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';
  } catch { fail('PDF পড়ার অংশটি লোড হয়নি। পেজটি ওয়েব সার্ভার থেকে খুলুন।'); }
  // pdf.js takes ownership of the buffer, so it gets a copy
  const task = pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false, cMapUrl: base + 'cmaps/', cMapPacked: true, standardFontDataUrl: base + 'standard_fonts/', wasmUrl: base + 'wasm/' });
  let doc;
  try { doc = await task.promise; } catch (e) {
    await task.destroy();
    return fail(e.name === 'PasswordException' ? 'পাসওয়ার্ড দেওয়া PDF খোলা যায় না। পাসওয়ার্ড সরিয়ে আবার দিন।' : 'PDF খোলা যায়নি। ফাইলটি নষ্ট হতে পারে।');
  }
  const running = new Map(); // render task -> promise that always settles
  let closing = null;
  const cancel = async () => {
    for (const t of running.keys()) t.cancel();
    await Promise.all(running.values());
  };
  async function render(number, wantedDpi, maxSide, maxPixels) {
    if (closing) throw new Error('PDF session closed');
    const page = await doc.getPage(number), size = page.getViewport({ scale: 1 });
    const widthIn = size.width / 72, heightIn = size.height / 72;
    const dpi = maxSide ? maxSide / Math.max(widthIn, heightIn) : renderDpi(widthIn, heightIn, wantedDpi, maxPixels);
    const viewport = page.getViewport({ scale: dpi / 72 }), canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width); canvas.height = Math.floor(viewport.height);
    if (closing) throw new Error('PDF session closed');
    const job = page.render({ canvas, viewport, background: '#fff' });
    running.set(job, job.promise.catch(() => {}));
    try { await job.promise; } catch (e) { release(canvas); throw e; } finally { running.delete(job); page.cleanup(); }
    return { canvas, dpi, widthIn, heightIn };
  }
  /** DPI of the scan inside the page. Information only, never used to measure. null unless the page holds exactly one image. */
  async function scanDpi(number) {
    const page = await doc.getPage(number), ops = await page.getOperatorList(), { OPS, Util } = pdfjs;
    let m = [1, 0, 0, 1, 0, 0]; const stack = [], found = [];
    ops.fnArray.forEach((fn, i) => {
      const a = ops.argsArray[i];
      if (fn === OPS.save) stack.push(m); else if (fn === OPS.restore) m = stack.pop() ?? m;
      else if (fn === OPS.transform) m = Util.transform(m, a);
      else if (fn === OPS.paintImageXObject) found.push(a[1] / (Math.hypot(m[0], m[1]) / 72));
    });
    page.cleanup();
    return found.length === 1 && found[0] > 0 && Number.isFinite(found[0]) ? Math.round(found[0]) : null;
  }
  return {
    numPages: doc.numPages, render, cancel, scanDpi,
    close: () => closing ??= (async () => { await cancel(); await task.destroy(); })()
  };
}
