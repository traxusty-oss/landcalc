// A small PDF writer: each page is one full-page image, so Bangla is shaped by the browser.
import { utf8, must } from './util.js';
export const A4 = Object.freeze({ portrait: [595.28, 841.89], landscape: [841.89, 595.28] });
const hex16 = s => '<feff' + Array.from({ length: s.length }, (_, i) => s.charCodeAt(i).toString(16).padStart(4, '0')).join('') + '>';
export function createPdf({ orientation = 'portrait', title = '' } = {}) {
  const [w, h] = A4[orientation], parts = [], offsets = [], pages = [];
  let size = 0, next = 4; // 1 catalog, 2 page tree, 3 info
  const push = x => { const b = typeof x === 'string' ? utf8(x) : x; parts.push(b); size += b.size ?? b.length; };
  const object = (id, dict, stream) => {
    offsets[id] = size; push(`${id} 0 obj\n${dict}\n`);
    if (stream) { push('stream\n'); push(stream); push('\nendstream\n'); }
    push('endobj\n');
  };
  push('%PDF-1.5\n'); push(new Uint8Array([37, 226, 227, 207, 211, 10]));
  return {
    /** data: a Blob of JPEG (DCTDecode) or zlib-compressed RGB (FlateDecode). */
    addPage({ data, width, height, filter }) {
      const page = next++, content = next++, image = next++, draw = utf8(`q ${w} 0 0 ${h} 0 0 cm /P Do Q`);
      pages.push(page);
      object(page, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${w} ${h}]/Resources<</XObject<</P ${image} 0 R>>>>/Contents ${content} 0 R>>`);
      object(content, `<</Length ${draw.length}>>`, draw);
      object(image, `<</Type/XObject/Subtype/Image/Width ${width}/Height ${height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/${filter}/Length ${data.size ?? data.length}>>`, data);
    },
    finish() {
      object(1, '<</Type/Catalog/Pages 2 0 R>>');
      object(2, `<</Type/Pages/Count ${pages.length}/Kids[${pages.map(p => p + ' 0 R').join(' ')}]>>`);
      object(3, `<</Title ${hex16(title)}/Producer(BhumiPro Studio)>>`);
      const at = size;
      push(`xref\n0 ${next}\n0000000000 65535 f \n${Array.from({ length: next - 1 }, (_, i) => String(offsets[i + 1]).padStart(10, '0') + ' 00000 n \n').join('')}`);
      push(`trailer\n<</Size ${next}/Root 1 0 R/Info 3 0 R>>\nstartxref\n${at}\n%%EOF\n`);
      return new Blob(parts, { type: 'application/pdf' });
    }
  };
}
/** Every cross-reference entry must point at its object and the page count must match. */
export async function verifyPdf(blob, count) {
  const read = async (a, b) => new TextDecoder('latin1').decode(await blob.slice(a, b).arrayBuffer());
  must((await read(0, 5)) === '%PDF-', 'PDF শিরোনাম');
  const tail = await read(Math.max(0, blob.size - 64), blob.size), at = Number(tail.match(/startxref\n(\d+)\n%%EOF\n$/)?.[1]);
  must(at > 0, 'PDF সমাপ্তি');
  const table = await read(at, blob.size), entries = [...table.matchAll(/(\d{10}) 00000 n /g)].map(m => Number(m[1]));
  must(entries.length === 3 + count * 3, 'PDF বস্তুর সংখ্যা');
  for (const [i, o] of entries.entries()) must((await read(o, o + 16)).startsWith(`${i + 1} 0 obj`), 'PDF অবস্থান সূচি');
  must((await read(entries[1], entries[1] + 80)).includes(`/Count ${count}/`), 'PDF পৃষ্ঠার সংখ্যা');
}
