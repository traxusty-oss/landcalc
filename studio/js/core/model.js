import { assertScale } from './scale.js';
import { validateCalibration } from './calibration.js';
import { isProfile } from './units.js';
import { snap } from './geometry.js';
export const SCHEMA_VERSION = 2;
export const LAYERS = Object.freeze([['map', 'মূল নকশা'], ['boundary', 'জমির সীমানা'], ['measure', 'পরিমাপ রেখা'], ['points', 'বিন্দু চিহ্ন'], ['labels', 'লেখার লেবেল'], ['annotation', 'টীকা']]);
// randomUUID is missing on plain HTTP; getRandomValues is not.
export const newId = () => globalThis.crypto.randomUUID?.() ?? '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
export const DEFAULT_STYLE = { map: {}, boundary: { color: '', width: 2 }, points: { color: '', shape: 'circle', size: 4 }, labels: { color: '', size: 12 }, measure: { color: '#7c3aed', dash: 'solid' }, annotation: { color: '#b91c1c', size: 16 } };
const styleOk = s => s && typeof s === 'object' && Object.entries(s).every(([k, v]) => k === 'color' ? /^(|#[0-9a-f]{6})$/i.test(v) : k === 'width' || k === 'size' ? v >= 1 && v <= 72 : k === 'shape' ? ['circle', 'square', 'diamond'].includes(v) : k === 'dash' && ['solid', 'dashed'].includes(v));
export const findPoint = (p, id) => { for (const q of p.parcels) { const pt = q.points.find(x => x.id === id); if (pt) return pt; } };
/** A bound line follows its two points by id; a free line keeps its own coordinates. */
export const ends = (p, l) => l.bind ? { a: findPoint(p, l.bind.a), b: findPoint(p, l.bind.b) } : { a: l.a, b: l.b };
export const createPoint = (x, y, id = newId()) => ({ id, x: snap(x), y: snap(y) });
export const createParcel = (name, color = '#0d7a4e') => ({ id: newId(), name, color, closed: false, points: [] });
export function createProject(name = 'নতুন প্রকল্প') {
  const now = new Date().toISOString();
  return {
    schema: SCHEMA_VERSION, id: newId(), name, createdAt: now, updatedAt: now,
    map: null, // {fileName,mime,blobKey,pdfPage,widthPx,heightPx,viewRotation}
    scale: 16, calibration: null,
    parcels: [], measureLines: [], annotations: [],
    layers: LAYERS.map(([id, label]) => ({ id, name: label, visible: true, locked: id === 'map' })),
    settings: { lengthUnit: 'foot', areaUnit: 'shotok', unitProfile: { kathaSqft: 720, bighaSqft: 14400 } },
    history: { undo: [], redo: [] }
  };
}
function checkMap(m, fail) {
  if (m.confirmedDpi !== undefined && !(Number.isFinite(m.confirmedDpi) && m.confirmedDpi > 0)) fail('ডিপিআই');
  if (m.pdfPage) { const r = m.render; if (!(r && r.page === m.pdfPage && r.dpi > 0)) fail('PDF রেন্ডার তথ্য'); }
  const v = m.view, size = n => Number.isInteger(n) && n > 0;
  if (!size(m.widthPx) || !size(m.heightPx) || typeof m.fileName !== 'string' || !v) fail('নকশা');
  if (!(Math.abs(v.rotation) <= 180 && v.opacity > 0 && v.opacity <= 1) || typeof v.flipX !== 'boolean' || typeof v.flipY !== 'boolean') fail('নকশার দৃশ্য');
  const c = v.crop;
  if (c && !(c.x >= 0 && c.y >= 0 && c.w > 0 && c.h > 0 && c.x + c.w <= m.widthPx && c.y + c.h <= m.heightPx)) fail('ছাঁটাই');
  const paper = m.paper;
  if (!(paper == null || (Number.isFinite(paper.dpi) && paper.dpi > 0))) fail('ফাইলের ডিপিআই');
}
/** Validates untrusted data (import / restore). Throws; returns the object unchanged. */
export function validateProject(p) {
  const fail = why => { throw new Error('প্রকল্প ফাইল সঠিক নয়: ' + why); };
  if (!p || p.schema !== SCHEMA_VERSION) fail('সংস্করণ মেলে না');
  if (typeof p.id !== 'string' || typeof p.name !== 'string') fail('পরিচয় নেই');
  assertScale(p.scale);
  for (const k of ['parcels', 'layers', 'measureLines', 'annotations']) if (!Array.isArray(p[k])) fail(k);
  if (!p.settings || !Array.isArray(p.history?.undo) || !Array.isArray(p.history?.redo)) fail('সেটিংস বা ইতিহাস');
  // Undo/redo can bring an old calibration back, so those are checked too.
  const changes = [...p.history.undo, ...p.history.redo];
  const swaps = changes.filter(c => c?.type === 'map.set').flatMap(c => [c.from, c.to]);
  const stored = [...changes.flatMap(c => c?.type === 'calibration.set' ? [c.from, c.to] : []), ...swaps.map(s => s?.calibration)];
  // after the drawing was swapped, an old calibration belongs to one of the earlier drawings
  const maps = [p.map, ...swaps.map(s => s?.map)].filter(Boolean);
  for (const cal of [p.calibration, ...stored]) if (cal != null) {
    try { validateCalibration(cal); } catch (e) { fail('ক্যালিব্রেশন। ' + e.message); }
    const fits = m => { const inside = q => q.x >= 0 && q.y >= 0 && q.x <= m.widthPx && q.y <= m.heightPx; return cal.references.every(r => inside(r.a) && inside(r.b)); };
    const owners = cal === p.calibration || !swaps.length ? [p.map].filter(Boolean) : maps;
    if (owners.length && cal.references && !owners.some(fits)) fail('রেফারেন্স নকশার বাইরে');
  }
  if (!isProfile(p.settings.unitProfile)) fail('একক প্রোফাইল');
  for (const c of [...p.history.undo, ...p.history.redo]) {
    const check = { 'scale.set': assertScale, 'profile.set': v => { if (!isProfile(v)) fail('ইতিহাসের একক প্রোফাইল'); } }[c?.type];
    if (check) try { check(c.from); check(c.to); } catch { fail('ইতিহাসের স্কেল বা একক'); }
  }
  if (p.map) checkMap(p.map, fail);
  const need = (ok, why) => { if (!ok) fail(why); };
  const text = v => typeof v === 'string';
  const point = q => { need(q && snap(q.x) === q.x && snap(q.y) === q.y && (q.name === undefined || text(q.name)), 'বিন্দু'); };
  const shape = q => { need(q && text(q.id) && text(q.name) && /^#[0-9a-f]{3,8}$/i.test(q.color) && typeof q.closed === 'boolean' && Array.isArray(q.points), 'জমি'); q.points.forEach(point); };
  const only = (o, keys) => o && Object.keys(o).every(k => keys.includes(k));
  need(LAYERS.every(([id]) => p.layers.some(l => l?.id === id && text(l.name) && typeof l.visible === 'boolean' && typeof l.locked === 'boolean')), 'স্তর');
  p.parcels.forEach(shape);
  need(p.layers.every(l => l.style === undefined || styleOk(l.style)), 'স্তরের স্টাইল');
  const item = (list, x) => {
    need(x && text(x.id) && ['measureLines', 'annotations'].includes(list), 'রেখা বা টীকা');
    if (list === 'measureLines') { [x.a, x.b].forEach(point); need(!x.bind || (text(x.bind.a) && text(x.bind.b) && x.bind.a !== x.bind.b), 'রেখার সংযোগ'); }
    else { point(x); need(text(x.text) && styleOk(Object.fromEntries(['color', 'size'].filter(k => x[k] !== undefined && x[k] !== '').map(k => [k, x[k]]))), 'টীকা'); }
  };
  for (const list of ['measureLines', 'annotations']) p[list].forEach(x => item(list, x));
  for (const l of p.measureLines) need(ends(p, l).a && ends(p, l).b, 'সংযুক্ত রেখার বিন্দু নেই');
  const view = v => v && Math.abs(v.rotation) <= 180 && v.opacity > 0 && v.opacity <= 1 && typeof v.flipX === 'boolean' && typeof v.flipY === 'boolean';
  const num = v => Number.isFinite(v) && Math.abs(v) <= 1e9 && snap(v) === v;
  const spot = v => v && num(v.x) && num(v.y);
  const patchable = {
    measureLines: { a: spot, b: spot, bind: v => v == null || v === '' || (text(v.a) && text(v.b) && v.a !== v.b) },
    annotations: { x: num, y: num, text, color: v => text(v) && styleOk({ color: v }), size: v => v === '' || styleOk({ size: v }) }
  };
  const history = {
    'item.add': c => item(c.list, c.item), 'item.remove': c => item(c.list, c.item),
    'item.patch': c => need(['measureLines', 'annotations'].includes(c.list) && text(c.id) && [c.from, c.to].every(o => o && Object.entries(o).every(([k, v]) => patchable[c.list]?.[k]?.(v))), 'ইতিহাস'),
    'map.set': c => [c.from, c.to].forEach(o => { need(only(o, ['map', 'calibration']), 'ইতিহাস'); if (o.map) checkMap(o.map, fail); }),
    batch: c => c.items.forEach(s => { need(/^(point|parcel|item)\./.test(s?.type) && Object.hasOwn(history, s.type), 'ইতিহাস'); history[s.type](s); }),
    'point.add': c => point(c.point), 'point.remove': c => point(c.point),
    'point.move': c => [c.from, c.to].forEach(q => { need(only(q, ['x', 'y']), 'ইতিহাস'); point(q); }),
    'parcel.add': c => shape(c.parcel), 'parcel.remove': c => shape(c.parcel),
    'parcel.patch': c => need([c.from, c.to].every(o => only(o, ['closed', 'name']) && (typeof o.closed === 'boolean' || text(o.name))), 'ইতিহাস'),
    'point.patch': c => need([c.from, c.to].every(o => only(o, ['name']) && text(o.name)), 'ইতিহাস'),
    'layer.patch': c => need(LAYERS.some(([id]) => id === c.layerId) && [c.from, c.to].every(o => only(o, ['visible', 'locked', 'name', 'style']) && Object.entries(o).every(([k, v]) => k === 'style' ? styleOk(v) : typeof v === (k === 'name' ? 'string' : 'boolean'))), 'ইতিহাস'),
    'project.patch': c => need(text(c.from?.name) && text(c.to?.name), 'ইতিহাস'),
    'map.view': c => need(view(c.from) && view(c.to), 'ইতিহাস'),
    'scale.set': () => {}, 'profile.set': () => {}, 'calibration.set': () => {} // checked above
  };
  for (const c of [...p.history.undo, ...p.history.redo]) { need(c && Object.hasOwn(history, c.type), 'ইতিহাস'); history[c.type](c); }
  if (new Set(p.layers.map(l => l.id)).size !== p.layers.length) fail('স্তরের আইডি');
  const ids = new Set();
  const unique = id => { if (typeof id !== 'string' || ids.has(id)) fail('আইডি'); ids.add(id); };
  for (const parcel of p.parcels) {
    unique(parcel.id);
    if (!Array.isArray(parcel.points) || typeof parcel.closed !== 'boolean') fail('জমি');
    for (const pt of parcel.points) { unique(pt.id); if (snap(pt.x) !== pt.x || snap(pt.y) !== pt.y) fail('বিন্দু'); }
  }
  return p;
}
export const serialize = p => JSON.stringify(p);
/** Returns a schema 2 copy of a schema 1 project; the input is not modified. */
export function migrate(input) {
  if (input?.schema > SCHEMA_VERSION) throw new Error('এটি নতুন সংস্করণের প্রকল্প। সফটওয়্যার হালনাগাদ করুন।');
  if (input?.schema !== 1) return input;
  const p = structuredClone(input); p.schema = 2;
  if (p.map) p.map.render = p.map.pdfPage ? { page: p.map.pdfPage, dpi: p.map.paper?.dpi, background: '#ffffff' } : null;
  return p;
}
export const deserialize = text => validateProject(migrate(JSON.parse(text)));
