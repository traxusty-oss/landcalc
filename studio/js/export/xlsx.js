import { zip, unzip } from './zip.js';
import { must, checkAbort, pause } from './util.js';
import { AREA_NAMES } from './report.js';
export const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const esc = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff\ufffe\uffff]/gu, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export function sheetNames(names) {
  const used = new Set(['সারাংশ']);
  return names.map((name, i) => {
    const base = `${i + 1} ${name.replace(/[\\/?*[\]:]/g, ' ')}`.trim();
    let s = [...base].slice(0, 31).join('').slice(0, 31).replace(/'+$/, '');
    while (used.has(s.toLowerCase())) s = s.slice(0, 27) + ' ' + (i + 1);
    used.add(s.toLowerCase()); return s;
  });
}
const col = i => i < 26 ? String.fromCharCode(65 + i) : col(Math.floor(i / 26) - 1) + col(i % 26);
// style 1 = bold, style 2 = four decimals
const cell = (v, r, c, bold) => {
  const ref = col(c) + (r + 1);
  if (v === null || v === undefined || v === '') return '';
  if (typeof v === 'number') return `<c r="${ref}"${Number.isInteger(v) ? '' : ' s="2"'}><v>${v}</v></c>`;
  return `<c r="${ref}" t="inlineStr"${bold ? ' s="1"' : ''}><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
};
const sheetXml = ({ rows, widths, head }) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`
  + `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${head + 1}" topLeftCell="A${head + 2}" state="frozen"/></sheetView></sheetViews>`
  + `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`
  + `<sheetData>${rows.map((row, r) => `<row r="${r + 1}">${row.map((v, c) => cell(v, r, c, r === head)).join('')}</row>`).join('')}</sheetData></worksheet>`;

export function sheets(report) {
  const summary = {
    name: 'সারাংশ', head: 8, widths: [24, 22, 14, 18, 18, 14, 14, 14, 14, 14, 14],
    rows: [
      ['প্রকল্প', report.name], ['প্রকল্প আইডি', report.id], ['রিপোর্টের সময়', report.exportedAt], ['সর্বশেষ পরিবর্তন', report.updatedAt],
      ['নকশার ফাইল', report.mapFile], ['স্কেল (ইঞ্চি = ১ মাইল)', report.scale], ['ক্যালিব্রেশন', report.calibration], ['বিঘা (বর্গফুট)', report.bighaSqft],
      ['জমি', 'অবস্থা', 'বিন্দু', 'পরিসীমা (ফুট)', `পরিসীমা (${report.unitName})`, ...Object.values(AREA_NAMES)],
      ...report.parcels.map(p => [p.name, p.status, p.rows.length, p.perimeterFt, p.perimeter, ...Object.keys(AREA_NAMES).map(k => p.areas?.[k] ?? null)])
    ]
  };
  const names = sheetNames(report.parcels.map(p => p.name));
  return [summary, ...report.parcels.map((p, i) => ({
    name: names[i], head: 0, widths: [8, 18, 18, 18, 18, 14, 18, 14, 14],
    rows: [['ক্রম', 'বিন্দু', 'X (পিক্সেল)', 'Y (পিক্সেল)', 'পরের বিন্দু', 'বাহু (ফুট)', `বাহু (${report.unitName})`, 'কোণ (ডিগ্রি)', 'কোণের ধরন'],
      ...p.rows.map(r => [r.no, r.name, r.x, r.y, r.next, r.lengthFt, r.length, r.angle, r.kind])]
  }))];
}
const NS = 'http://schemas.openxmlformats.org', XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
export async function exportXlsx(report, { signal, progress = () => {} } = {}) {
  const list = sheets(report), files = [];
  for (const [i, s] of list.entries()) {
    checkAbort(signal); progress(i / (list.length + 1), 'ওয়ার্কশিট তৈরি হচ্ছে'); await pause();
    files.push([`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)]);
  }
  const rel = (id, type, target) => `<Relationship Id="rId${id}" Type="${NS}/officeDocument/2006/relationships/${type}" Target="${target}"/>`;
  const part = (name, type) => `<Override PartName="/${name}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.${type}+xml"/>`;
  files.push(
    ['[Content_Types].xml', `${XML}<Types xmlns="${NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${part('xl/workbook.xml', 'sheet.main')}${part('xl/styles.xml', 'styles')}${list.map((_, i) => part(`xl/worksheets/sheet${i + 1}.xml`, 'worksheet')).join('')}</Types>`],
    ['_rels/.rels', `${XML}<Relationships xmlns="${NS}/package/2006/relationships">${rel(1, 'officeDocument', 'xl/workbook.xml')}</Relationships>`],
    ['xl/workbook.xml', `${XML}<workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${NS}/officeDocument/2006/relationships"><sheets>${list.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${XML}<Relationships xmlns="${NS}/package/2006/relationships">${list.map((_, i) => rel(i + 1, 'worksheet', `worksheets/sheet${i + 1}.xml`)).join('')}${rel(list.length + 1, 'styles', 'styles.xml')}</Relationships>`],
    ['xl/styles.xml', `${XML}<styleSheet xmlns="${NS}/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="0.0000"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf xfId="0"/><xf xfId="0" fontId="1" applyFont="1"/><xf xfId="0" numFmtId="164" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`]
  );
  const blob = await zip(files, XLSX_TYPE);
  checkAbort(signal); progress(0.9, 'যাচাই হচ্ছে'); await pause();
  const back = await unzip(blob);
  list.forEach((s, i) => {
    const xml = back.get(`xl/worksheets/sheet${i + 1}.xml`) ?? '';
    const cells = s.rows.flat().filter(v => v !== null && v !== undefined && v !== '');
    must((xml.match(/<c r=/g)?.length ?? 0) === cells.length, 'XLSX ঘরের সংখ্যা');
    const numbers = [...xml.matchAll(/<v>([^<]*)<\/v>/g)].map(m => Number(m[1]));
    must(cells.filter(v => typeof v === 'number').every((v, k) => v === numbers[k]), 'XLSX সংখ্যা');
  });
  return blob;
}
