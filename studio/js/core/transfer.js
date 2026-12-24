import { deserialize } from './model.js';
import { undo, redo } from './history.js';
/** Schema, geometry and history check of untrusted text. Measurements are never stored; they are recomputed from points. */
export function checkProject(text) {
  const p = deserialize(text);
  // A self-crossing closed boundary is a state the editor allows: it loads, and measureParcel reports it with no area.
  const c = structuredClone(p), shape = () => JSON.stringify([c.parcels, c.calibration, c.scale]), before = shape();
  let n = 0; while (undo(c)) n++; while (n--) redo(c);
  if (shape() !== before) throw new Error('প্রকল্পের ইতিহাস মেলে না।');
  return p;
}
export function parseBundle(text) {
  let b; try { b = JSON.parse(text); } catch { throw new Error('ফাইলটি নষ্ট (JSON পড়া যায় না)।'); }
  if (b?.format !== 'bhumipro' || !['complete', 'light'].includes(b.mode)) throw new Error('এটি ভূমিপ্রো প্রকল্প ফাইল নয়।');
  const project = checkProject(JSON.stringify(b.project));
  if (project.map && (!b.asset || b.asset.sha256 !== project.map.sha256)) throw new Error('নকশার SHA-256 তথ্য মেলে না।');
  return { mode: b.mode, project, asset: b.asset };
}

// The drawing is converted a piece at a time: one string holding the whole base64 text costs far too much memory.
const RAW = 3 * 1024 * 1024, TEXT = 4 * 1024 * 1024;
function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
  return btoa(s);
}
function fromBase64(text) {
  let s; try { s = atob(text); } catch { throw new Error('ফাইলের ভেতরের নকশা নষ্ট।'); }
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** data is the serialized project. The bytes are the same as one JSON.stringify of the whole bundle. */
export async function buildBundle(data, blob, mode) {
  const project = JSON.parse(data), map = project.map;
  // only the current drawing travels with the file, so history that needs an earlier one is left out
  const h = project.history;
  if ([...(h?.undo ?? []), ...(h?.redo ?? [])].some(c => c.type === 'map.set'))
    for (const k of ['undo', 'redo']) h[k] = h[k].filter(c => !['map.set', 'map.view', 'calibration.set'].includes(c.type));
  const asset = map && { sha256: map.sha256, name: map.fileName, mime: map.mime };
  if (!map || mode !== 'complete') return new Blob([JSON.stringify({ format: 'bhumipro', mode, project, asset })]);
  const head = JSON.stringify({ format: 'bhumipro', mode, project, asset: { ...asset, data: '' } });
  const parts = [new Blob([head.slice(0, -3)])];
  for (let o = 0; o < blob.size; o += RAW) parts.push(new Blob([toBase64(new Uint8Array(await blob.slice(o, o + RAW).arrayBuffer()))]));
  parts.push('"}}');
  return new Blob(parts);
}

/** Position of the quote that opens the drawing's base64 text, when the file has the layout buildBundle writes. */
async function dataStart(file) {
  if (await file.slice(-3).text() !== '"}}') return -1;
  for (let end = file.size - 3; end > 0; end -= TEXT) {
    const from = Math.max(0, end - TEXT), i = new Uint8Array(await file.slice(from, end).arrayBuffer()).lastIndexOf(34);
    if (i >= 0) { const q = from + i; return q >= 7 && await file.slice(q - 7, q + 1).text() === '"data":"' ? q : -1; }
  }
  return -1;
}
async function decode(source, from, to) {
  const parts = [];
  for (let o = from; o < to; o += TEXT) parts.push(new Blob([fromBase64(await source.slice(o, Math.min(to, o + TEXT)).text())]));
  return new Blob(parts);
}

/** Reads a .bhumipro file; blob is the embedded drawing, or null. */
export async function readBundle(file) {
  const q = await dataStart(file);
  if (q >= 0) {
    const b = parseBundle(await file.slice(0, q + 1).text() + '"}}');
    return { mode: b.mode, project: b.project, blob: b.project.map ? await decode(file, q + 1, file.size - 3) : null };
  }
  const b = parseBundle(await file.text()), data = b.project.map && b.mode === 'complete' ? b.asset.data : null;
  if (b.project.map && b.mode === 'complete' && typeof data !== 'string') throw new Error('ফাইলের ভেতরে নকশা নেই।');
  return { mode: b.mode, project: b.project, blob: data === null ? null : await decode(new Blob([data]), 0, data.length) };
}
