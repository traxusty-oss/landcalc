import { findPoint } from './model.js';
import { validateCalibration } from './calibration.js';
import { assertScale } from './scale.js';
import { isProfile } from './units.js';
// Undo/redo stores only the change, never a copy of the project.
// Every change to a project goes through execute().
const clone = v => structuredClone(v);
// A removal must remove the very thing that was recorded, never whatever now sits at that position.
function same(found, recorded) { if (recorded?.id !== undefined && found?.id !== recorded.id) throw new Error('ইতিহাস মেলে না, তাই কিছু বদলানো হয়নি।'); }
function parcelOf(p, id) {
  const q = p.parcels.find(x => x.id === id);
  if (!q) throw new Error('জমি পাওয়া যায়নি');
  return q;
}
function index(i, max) {
  if (!Number.isInteger(i) || i < 0 || i > max) throw new RangeError('বিন্দুর ক্রম সঠিক নয়');
  return i;
}
const handlers = {
  'point.add': [(p, c) => { const a = parcelOf(p, c.parcelId).points; a.splice(index(c.index, a.length), 0, clone(c.point)); },
                c => ({ ...c, type: 'point.remove' })],
  'point.remove': [(p, c) => { const a = parcelOf(p, c.parcelId).points; same(a[index(c.index, a.length - 1)], c.point); a.splice(c.index, 1); },
                   c => ({ ...c, type: 'point.add' })],
  'point.move': [(p, c) => { const a = parcelOf(p, c.parcelId).points; Object.assign(a[index(c.index, a.length - 1)], c.to); },
                 c => ({ ...c, from: c.to, to: c.from })],
  'point.patch': [(p, c) => { const a = parcelOf(p, c.parcelId).points; Object.assign(a[index(c.index, a.length - 1)], c.to); }, c => ({ ...c, from: c.to, to: c.from })],
  'item.add': [(p, c) => p[c.list].splice(index(c.index, p[c.list].length), 0, clone(c.item)), c => ({ ...c, type: 'item.remove' })],
  'item.remove': [(p, c) => { same(p[c.list][index(c.index, p[c.list].length - 1)], c.item); p[c.list].splice(c.index, 1); }, c => ({ ...c, type: 'item.add' })],
  'item.patch': [(p, c) => Object.assign(p[c.list].find(x => x.id === c.id), clone(c.to)), c => ({ ...c, from: c.to, to: c.from })],
  // one user action made of several changes: undone and redone together
  batch: [(p, c) => { // all or nothing
    let done = 0;
    try { for (const s of c.items) { handlers[s.type][0](p, s); done++; } } catch (e) {
      for (const s of c.items.slice(0, done).reverse()) { const back = handlers[s.type][1](s); handlers[back.type][0](p, back); }
      throw e;
    }
  }, c => ({ type: 'batch', items: c.items.map(s => handlers[s.type][1](s)).reverse() })],
  'parcel.add': [(p, c) => p.parcels.splice(index(c.index, p.parcels.length), 0, clone(c.parcel)), c => ({ ...c, type: 'parcel.remove' })],
  'parcel.remove': [(p, c) => { same(p.parcels[index(c.index, p.parcels.length - 1)], c.parcel); p.parcels.splice(c.index, 1); }, c => ({ ...c, type: 'parcel.add' })],
  'parcel.patch': [(p, c) => Object.assign(parcelOf(p, c.parcelId), c.to), c => ({ ...c, from: c.to, to: c.from })],
  'layer.patch': [(p, c) => Object.assign(p.layers.find(l => l.id === c.layerId), c.to), c => ({ ...c, from: c.to, to: c.from })],
  'project.patch': [(p, c) => { if ('name' in c.to) p.name = c.to.name; }, c => ({ ...c, from: c.to, to: c.from })],
  'map.view': [(p, c) => { if (!p.map) throw new Error('নকশা নেই'); p.map.view = clone(c.to); }, c => ({ ...c, from: c.to, to: c.from })],
  'scale.set': [(p, c) => { p.scale = assertScale(c.to); }, c => ({ ...c, from: c.to, to: c.from })],
  'profile.set': [(p, c) => { if (!isProfile(c.to)) throw new RangeError('অচেনা একক প্রোফাইল'); p.settings.unitProfile = clone(c.to); }, c => ({ ...c, from: c.to, to: c.from })],
  // drawing removed or replaced; the drawing file itself stays in the store, the history keeps only its description
  'map.set': [(p, c) => { if (c.to.calibration) validateCalibration(c.to.calibration); p.map = clone(c.to.map); p.calibration = clone(c.to.calibration); }, c => ({ ...c, from: c.to, to: c.from })],
  'calibration.set': [(p, c) => { if (c.to) validateCalibration(c.to); p.calibration = clone(c.to); }, c => ({ ...c, from: c.to, to: c.from })]
};
function run(p, c) {
  if (!Object.hasOwn(handlers, c.type)) throw new Error('অচেনা পরিবর্তন: ' + c.type);
  handlers[c.type][0](p, c);
  p.updatedAt = new Date().toISOString();
}
export function execute(p, command) {
  const c = clone(command);
  run(p, c);
  p.history.undo.push(c);
  p.history.redo.length = 0;
}
// Lock rule: undo/redo never changes a lock and never touches data of a locked layer.
// It takes the newest change that is allowed; layer groups do not depend on each other.
const layersOf = c => c.type === 'batch' ? c.items.flatMap(layersOf) : /^(point|parcel)\./.test(c.type) ? ['boundary', 'points'] : c.type.startsWith('item.') ? [c.list === 'annotations' ? 'annotation' : 'measure'] : c.type === 'map.view' ? ['map'] : c.type === 'map.set' ? ['map', 'calibration'] : c.type === 'calibration.set' ? ['calibration'] : [];
const allowed = (p, c) => !(c.type === 'layer.patch' && 'locked' in c.to) && !layersOf(c).some(id => p.layers.find(l => l.id === id)?.locked);
/** True if the change would leave a bound measurement line without one of its points. */
function dangles(p, d) {
  if (d.type === 'batch') {
    const trial = structuredClone({ parcels: p.parcels, measureLines: p.measureLines, annotations: p.annotations });
    return d.items.some(s => { if (dangles(trial, s)) return true; handlers[s.type][0](trial, s); return false; });
  }
  const bound = pt => p.measureLines.some(l => l.bind && (l.bind.a === pt.id || l.bind.b === pt.id));
  if (d.type === 'point.remove') return bound(d.point);
  if (d.type === 'parcel.remove') return d.parcel.points.some(bound);
  const bind = d.type === 'item.add' ? d.item.bind : d.type === 'item.patch' ? d.to.bind : null;
  return !!bind && !(findPoint(p, bind.a) && findPoint(p, bind.b));
}
/** Swapping the drawing under existing points would put them in the wrong places. */
const moved = (p, c) => c.type === 'map.set' && p.parcels.some(q => q.points.length);
function move(p, from, to, change) {
  // once a change is held back, older changes of the same layers stay too: they may depend on each other
  const held = new Set();
  for (let i = from.length - 1; i >= 0; i--) {
    const layers = layersOf(from[i]);
    // a skipped change holds all of its layers, or a later step could run before the one it depends on
    if (layers.some(id => held.has(id)) || !allowed(p, from[i]) || moved(p, from[i]) || dangles(p, change(from[i]))) { layers.forEach(id => held.add(id)); continue; }
    run(p, change(from[i]));
    to.push(...from.splice(i, 1));
    return true;
  }
  return false;
}
export const undo = p => move(p, p.history.undo, p.history.redo, c => handlers[c.type][1](c));
export const redo = p => move(p, p.history.redo, p.history.undo, c => c);
