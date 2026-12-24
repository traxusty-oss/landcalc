import { loadFonts } from './render.js';
import { layout, drawPage } from './pages.js';
import { createPdf, verifyPdf } from './pdfwriter.js';
import { checkAbort, pause } from './util.js';

export const toBlob = (canvas, type, quality) => new Promise((ok, no) => canvas.toBlob(b => b ? ok(b) : no(new Error('ছবি তৈরি হয়নি; মেমরি কম হতে পারে।')), type, quality));
async function deflateRgb(ctx, width, height) {
  const rgba = ctx.getImageData(0, 0, width, height).data, rgb = new Uint8Array(width * height * 3);
  for (let i = 0, j = 0; i < rgba.length; i += 4) { rgb[j++] = rgba[i]; rgb[j++] = rgba[i + 1]; rgb[j++] = rgba[i + 2]; }
  return new Response(new Blob([rgb]).stream().pipeThrough(new CompressionStream('deflate'))).blob();
}
/** One canvas is reused and each finished page is stored as a Blob, so memory stays flat. */
export async function exportPdf(input, { orientation = 'portrait', signal, progress = () => {} } = {}) {
  await loadFonts();
  const canvas = document.createElement('canvas');
  try {
    const pages = layout({ ...input, orientation }, canvas.getContext('2d'));
    const pdf = createPdf({ orientation, title: input.report.name });
    for (let i = 0; i < pages.length; i++) {
      checkAbort(signal); progress(i / pages.length, `পৃষ্ঠা ${i + 1} / ${pages.length}`); await pause();
      const ctx = drawPage(canvas, pages, i, input.report, orientation), { width, height } = canvas;
      // text pages are kept sharp and small; pages with a photo compress better as JPEG
      const data = pages[i].photo ? await toBlob(canvas, 'image/jpeg', 0.9) : await deflateRgb(ctx, width, height);
      pdf.addPage({ data, width, height, filter: pages[i].photo ? 'DCTDecode' : 'FlateDecode' });
    }
    checkAbort(signal); progress(1, 'যাচাই হচ্ছে'); await pause();
    const blob = pdf.finish();
    await verifyPdf(blob, pages.length);
    return { blob, pages: pages.length };
  } finally { canvas.width = canvas.height = 0; }
}
