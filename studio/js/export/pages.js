// Page layout shared by the PDF report and the print view. A page is 150 dpi A4.
import { drawMap, font } from './render.js';
import { formatBn, bnDateTime } from '../core/units.js';
import { AREA_NAMES } from './report.js';

export const PAGE_PX = Object.freeze({ portrait: [1240, 1754], landscape: [1754, 1240] });
const MARGIN = 80, FOOT = 60, ROW = 30, INK = '#12223a';
const num = (v, d = 2) => v === null || v === undefined ? '—' : formatBn(v, d);

/** measure: any 2D context, used to wrap long text. */
export function layout({ project, report, image, warnings, orientation, drawing = true }, measure) {
  const [W, H] = PAGE_PX[orientation], width = W - 2 * MARGIN, bottom = H - MARGIN - FOOT;
  const pages = [];
  let page = null, y = 0;
  const fresh = () => { page = { kind: 'text', ops: [] }; pages.push(page); y = MARGIN; };
  const room = h => { if (!page || page.kind !== 'text' || y + h > bottom) fresh(); };
  const text = (value, size = 20, { bold = false, color = INK, gap = 8 } = {}) => {
    measure.font = font(size, bold);
    const lines = [''];
    // break between words, and inside a word only when the word alone is too wide
    for (const word of String(value).split(' ')) {
      const joined = lines.at(-1) ? lines.at(-1) + ' ' + word : word;
      if (measure.measureText(joined).width <= width) { lines[lines.length - 1] = joined; continue; }
      if (lines.at(-1)) lines.push('');
      for (const { segment } of new Intl.Segmenter('bn').segment(word)) {
        if (measure.measureText(lines.at(-1) + segment).width > width) lines.push('');
        lines[lines.length - 1] += segment;
      }
    }
    for (const t of lines) {
      const h = size * 1.55; room(h);
      const at = y; page.ops.push(ctx => { ctx.font = font(size, bold); ctx.fillStyle = color; ctx.fillText(t, MARGIN, at + size * 1.15); });
      y += h;
    }
    y += gap;
  };
  const table = (heads, weights, rows) => {
    const total = weights.reduce((a, b) => a + b, 0), widths = weights.map(w => width * w / total);
    const line = (cells, head) => {
      const at = y, target = page;
      target.ops.push(ctx => {
        if (head) { ctx.fillStyle = '#e4ece8'; ctx.fillRect(MARGIN, at, width, ROW); }
        ctx.font = font(17, head); ctx.fillStyle = INK; ctx.strokeStyle = '#b9c4d4'; ctx.lineWidth = 1;
        let x = MARGIN;
        cells.forEach((c, i) => { ctx.fillText(c, x + 6, at + 21, widths[i] - 10); x += widths[i]; });
        ctx.beginPath(); ctx.moveTo(MARGIN, at + ROW); ctx.lineTo(MARGIN + width, at + ROW); ctx.stroke();
      });
      y += ROW;
    };
    room(ROW * 2); line(heads, true);
    for (const row of rows) {
      if (y + ROW > bottom) { fresh(); line(heads, true); }
      line(row, false);
    }
    y += 16;
  };
  const map = (title, only) => {
    pages.push({ kind: 'map', photo: drawing && !!image, ops: [ctx => {
      ctx.font = font(26, true); ctx.fillStyle = INK; ctx.fillText(title, MARGIN, MARGIN + 26, width);
      const rect = { x: MARGIN, y: MARGIN + 50, w: width, h: bottom - MARGIN - 90 };
      ctx.strokeStyle = '#b9c4d4'; ctx.lineWidth = 1; ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);
      const hidden = drawMap(ctx, { project, report, image, rect, s: 1.5, drawing, only });
      if (hidden.names || hidden.lengths) { ctx.font = font(17); ctx.fillStyle = '#8a5300'; ctx.fillText(`জায়গার অভাবে মানচিত্রে ${formatBn(hidden.names)}টি বিন্দুর নাম ও ${formatBn(hidden.lengths)}টি বাহুর মাপ লেখা হয়নি; সব মান টেবিলে আছে।`, MARGIN, bottom - 12, width); }
    }] });
    page = null;
  };

  text('ভূমিপ্রো জমি পরিমাপ প্রতিবেদন', 36, { bold: true });
  text(report.name, 26, { bold: true });
  for (const [k, v] of [['প্রকল্প আইডি', report.id], ['তৈরি', bnDateTime(report.createdAt)], ['সর্বশেষ পরিবর্তন', bnDateTime(report.updatedAt)], ['রিপোর্টের তারিখ', bnDateTime(report.exportedAt)],
    ['নকশার ফাইল', report.mapFile || 'নেই'], ['স্কেল', `${formatBn(report.scale)} ইঞ্চি = ১ মাইল`], ['ক্যালিব্রেশন', report.calibration],
    ['বিঘার হিসাব', `${formatBn(report.bighaSqft)} বর্গফুট`], ['মোট', `জমি ${formatBn(report.parcels.length)}টি, বিন্দু ${formatBn(report.pointCount)}টি`]]) text(`${k}: ${v}`, 20, { gap: 0 });
  y += 16;
  if (warnings.length) { text('সতর্কতা', 22, { bold: true, color: '#8a5300' }); for (const w of warnings) text('• ' + w, 18, { color: '#8a5300', gap: 0 }); y += 16; }
  text('জমির সারসংক্ষেপ', 24, { bold: true });
  table(['জমি', 'অবস্থা', 'বিন্দু', 'পরিসীমা (' + report.unitName + ')', 'বর্গফুট', 'শতক'], [3, 3, 1, 2, 2, 1.6],
    report.parcels.map(p => [p.name, p.status, formatBn(p.rows.length), num(p.perimeter, 4), num(p.areaSqft), num(p.areas?.shotok, 4)]));

  map('সম্পূর্ণ মানচিত্র', null);
  if (report.parcels.length > 1) for (const p of report.parcels) if (p.rows.length > 1) map('মানচিত্র: ' + p.name, p.id);

  for (const p of report.parcels) {
    page = null;
    text(p.name, 28, { bold: true });
    text(`${p.status}। পরিসীমা: ${num(p.perimeter, 4)} ${report.unitName}`, 20);
    text('ক্ষেত্রফল: ' + (p.areas ? Object.entries(AREA_NAMES).map(([k, n]) => `${formatBn(p.areas[k], 4)} ${n}`).join(', ') : '—'), 20);
    table(['ক্রম', 'বিন্দু', 'পরের বিন্দু', `বাহু (${report.unitName})`, 'কোণ', 'কোণের ধরন', 'স্থানাঙ্ক (পিক্সেল)'], [0.9, 1.6, 1.6, 2, 1.5, 1.7, 2.6],
      p.rows.map(r => [formatBn(r.no), r.name, r.next || '—', num(r.length), r.angle === null ? '—' : num(r.angle) + '°', r.kind || '—', `${formatBn(r.x, 1)}, ${formatBn(r.y, 1)}`]));
  }
  return pages;
}

export function drawPage(canvas, pages, index, report, orientation) {
  const [W, H] = PAGE_PX[orientation];
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'alphabetic';
  for (const op of pages[index].ops) op(ctx);
  ctx.font = font(17); ctx.fillStyle = '#4a5a73';
  ctx.fillText(`${report.name} | ${bnDateTime(report.exportedAt)}`, MARGIN, H - MARGIN + 20, W - 2 * MARGIN - 200);
  const n = `পৃষ্ঠা ${formatBn(index + 1)} / ${formatBn(pages.length)}`;
  ctx.fillText(n, W - MARGIN - ctx.measureText(n).width, H - MARGIN + 20);
  return ctx;
}
