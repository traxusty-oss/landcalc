import { must } from './util.js';
const HEAD = report => ['জমি', 'অবস্থা', 'ক্রম', 'বিন্দু', 'X (নকশার পিক্সেল)', 'Y (নকশার পিক্সেল)', 'পরের বিন্দু', 'বাহু (ফুট)', `বাহু (${report.unitName})`, 'কোণ (ডিগ্রি)', 'কোণের ধরন', 'পরিসীমা (ফুট)', 'ক্ষেত্রফল (বর্গফুট)', 'ক্যালিব্রেশন'];
export const csvRows = report => [HEAD(report), ...report.parcels.flatMap(p => p.rows.map(r =>
  [p.name, p.status, r.no, r.name, r.x, r.y, r.next, r.lengthFt, r.length, r.angle, r.kind, p.perimeterFt, p.areaSqft, report.calibration]))];
// A spreadsheet must not run a name as a formula.
const cell = v => {
  if (v === null || v === undefined) return '';
  let s = String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s;
};
/** UTF-8 with a byte-order mark, so that Excel reads Bangla correctly. */
export const toCsv = rows => '\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
export function parseCsv(text) {
  const rows = []; let row = [], s = '', quoted = false;
  for (let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c !== '"') s += c; else if (text[i + 1] === '"') { s += '"'; i++; } else quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === ',') { row.push(s); s = ''; }
    else if (c === '\n') { row.push(s); rows.push(row); row = []; s = ''; }
    else if (c !== '\r') s += c;
  }
  return rows;
}
export async function exportCsv(report) {
  const rows = csvRows(report), blob = new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  must(bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf, 'CSV BOM');
  const back = parseCsv(await blob.text());
  must(back.length === rows.length, 'CSV সারির সংখ্যা');
  rows.forEach((r, i) => r.forEach((v, j) => must(back[i][j] === cell(v).replace(/^"|"$/g, '').replaceAll('""', '"'), `CSV সারি ${i + 1}`)));
  return blob;
}
