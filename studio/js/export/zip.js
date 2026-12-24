// Just enough ZIP for an XLSX workbook.
import { utf8 } from './util.js';
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
export function crc32(bytes) { let c = ~0; for (const b of bytes) c = TABLE[(c ^ b) & 255] ^ (c >>> 8); return ~c >>> 0; }
const through = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
const record = (size, fields) => { const v = new DataView(new ArrayBuffer(size)); for (const [at, value, width] of fields) v[width === 2 ? 'setUint16' : 'setUint32'](at, value, true); return new Uint8Array(v.buffer); };
export async function zip(files, type) {
  const parts = [], central = []; let offset = 0;
  for (const [name, text] of files) {
    const raw = utf8(text), data = await through(raw, new CompressionStream('deflate-raw')), n = utf8(name), crc = crc32(raw);
    const common = [[0, 20, 2], [2, 0x800, 2], [4, 8, 2], [8, 0x21, 2], [10, crc, 4], [14, data.length, 4], [18, raw.length, 4], [22, n.length, 2]];
    parts.push(record(30, [[0, 0x04034b50, 4], ...common.map(([a, v, w]) => [a + 4, v, w])]), n, data);
    central.push(record(46, [[0, 0x02014b50, 4], [4, 20, 2], ...common.map(([a, v, w]) => [a + 6, v, w]), [42, offset, 4]]), n);
    offset += 30 + n.length + data.length;
  }
  const size = central.reduce((s, p) => s + p.length, 0);
  return new Blob([...parts, ...central, record(22, [[0, 0x06054b50, 4], [8, files.length, 2], [10, files.length, 2], [12, size, 4], [16, offset, 4]])], { type });
}
/** Reads back what zip() writes, checking every CRC. */
export async function unzip(blob) {
  const b = new Uint8Array(await blob.arrayBuffer()), v = new DataView(b.buffer), end = b.length - 22, out = new Map();
  if (end < 0 || v.getUint32(end, true) !== 0x06054b50) throw new Error('ZIP নষ্ট');
  for (let i = 0, at = v.getUint32(end + 16, true); i < v.getUint16(end + 10, true); i++) {
    const size = v.getUint32(at + 20, true), n = v.getUint16(at + 28, true), local = v.getUint32(at + 42, true);
    const name = new TextDecoder().decode(b.subarray(at + 46, at + 46 + n)), start = local + 30 + v.getUint16(local + 26, true);
    const raw = await through(b.subarray(start, start + size), new DecompressionStream('deflate-raw'));
    if (crc32(raw) !== v.getUint32(at + 16, true)) throw new Error('ZIP CRC মেলে না');
    out.set(name, new TextDecoder().decode(raw)); at += 46 + n;
  }
  return out;
}
