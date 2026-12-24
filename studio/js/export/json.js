// The complete project as JSON: the same layout the existing importer reads.
import { buildBundle, readBundle } from '../core/transfer.js';
import { sha256 } from '../core/sha256.js';
import { must, checkAbort } from './util.js';
const hash = async blob => sha256(new Uint8Array(await blob.arrayBuffer()));
export async function exportJson(data, original, { signal } = {}) {
  const source = JSON.parse(data);
  if (source.map && (!original || await hash(original) !== source.map.sha256)) throw new Error('মূল নকশা পাওয়া যায়নি বা SHA-256 মেলে না, তাই সম্পূর্ণ JSON তৈরি হয়নি।');
  checkAbort(signal);
  const blob = await buildBundle(data, original, 'complete');
  checkAbort(signal);
  const back = await readBundle(blob);
  const shape = p => JSON.stringify([p.id, p.name, p.createdAt, p.updatedAt, p.scale, p.calibration, p.parcels, p.measureLines, p.annotations, p.layers, p.settings, p.map]);
  must(shape(back.project) === shape(source), 'JSON-এর তথ্য');
  must(!source.map || await hash(back.blob) === source.map.sha256, 'JSON-এর ভেতরের নকশা');
  return blob;
}
