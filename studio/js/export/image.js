import { drawMap, contentBounds, loadFonts, font } from './render.js';
import { toBlob } from './pdf.js';
import { must, checkAbort, pause } from './util.js';
import { formatBn, bnDateTime } from '../core/units.js';

export const BASE = 2000, MAX_PIXELS = 40e6, MAX_SIDE = 16000;
/** The long side is scale × 2000 px, reduced if the browser could not hold the canvas. */
export function imageSize(bounds, scale) {
  const long = BASE * scale, ratio = Math.min(4, Math.max(0.25, bounds.w / bounds.h));
  let width = ratio >= 1 ? long : long * ratio, height = ratio >= 1 ? long / ratio : long;
  const f = Math.min(1, Math.sqrt(MAX_PIXELS / (width * height)), MAX_SIDE / Math.max(width, height));
  return { width: Math.floor(width * f), height: Math.floor(height * f), reduced: f < 1 };
}
export async function exportImage({ project, report, image }, { format = 'png', scale = 2, quality = 0.92, drawing = true, signal, progress = () => {} } = {}) {
  if (!['png', 'png-transparent', 'jpg'].includes(format)) throw new Error('অচেনা ফরম্যাট');
  await loadFonts(); checkAbort(signal);
  progress(0.1, 'ছবি আঁকা হচ্ছে'); await pause();
  const clear = format === 'png-transparent', withImage = drawing && !!image && !!project.map;
  const size = imageSize(contentBounds(project, project.parcels, withImage), scale);
  const canvas = document.createElement('canvas'), type = format === 'jpg' ? 'image/jpeg' : 'image/png';
  canvas.width = size.width; canvas.height = size.height;
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('এত বড় ছবি তৈরি করা যাচ্ছে না। স্কেল কমান।');
    const s = Math.max(size.width, size.height) / BASE * 1.4, head = Math.round(34 * s);
    if (!clear) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, size.width, size.height); }
    drawMap(ctx, { project, report, image, rect: { x: 0, y: head, w: size.width, h: size.height - head }, s, drawing });
    ctx.font = font(15 * s, true); ctx.fillStyle = '#12223a';
    ctx.fillText(`${report.name} | ${bnDateTime(report.exportedAt)} | ${report.calibration}`, 10 * s, head * 0.7, size.width - 20 * s);
    checkAbort(signal); progress(0.6, 'ফাইল তৈরি হচ্ছে'); await pause();
    const blob = await toBlob(canvas, type, format === 'jpg' ? quality : undefined);
    checkAbort(signal); progress(0.9, 'যাচাই হচ্ছে');
    must(blob.type === type, 'ছবির ধরন');
    const back = await createImageBitmap(blob);
    try {
      must(back.width === size.width && back.height === size.height, 'ছবির মাপ');
      const probe = document.createElement('canvas'); probe.width = probe.height = 1;
      const p = probe.getContext('2d'); p.drawImage(back, 0, 0, 1, 1, 0, 0, 1, 1);
      const alpha = p.getImageData(0, 0, 1, 1).data[3];
      // the very corner may hold the drawing itself; with no drawing it has to be empty
      must(clear ? (withImage || alpha === 0) : alpha === 255, 'স্বচ্ছতা');
    } finally { back.close(); }
    return { blob, ...size, note: size.reduced ? `ব্রাউজারের সীমার কারণে আকার ${formatBn(size.width)}×${formatBn(size.height)} করা হয়েছে।` : '' };
  } finally { canvas.width = canvas.height = 0; }
}
