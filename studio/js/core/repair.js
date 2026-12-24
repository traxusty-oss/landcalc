// Repair of a project that fails to load. Works on a copy of the text; the stored original is never changed here.
import { LAYERS, DEFAULT_STYLE, migrate, newId } from './model.js';
import { checkProject } from './transfer.js';
import { undo, redo } from './history.js';
import { validateCalibration } from './calibration.js';
import { snap } from './geometry.js';

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const list = v => Array.isArray(v) ? v.filter(isObj) : [];
const spot = q => { try { return isObj(q) ? { x: snap(q.x), y: snap(q.y) } : null; } catch { return null; } };

/** Returns { project, fixes, lossy }. lossy means something was dropped, so the person has to agree first.
 * Throws when the text cannot be repaired. */
export function repairProject(text, { dropMap = false } = {}) {
  const p = structuredClone(migrate(JSON.parse(text)));
  if (!isObj(p) || !Array.isArray(p.parcels)) throw new Error('জমির তথ্য পড়া যায় না, তাই মেরামত করা গেল না।');
  const fixes = [];
  let lossy = false;
  const note = (why, lost = false) => { fixes.push(why); lossy ||= lost; };

  if (typeof p.id !== 'string') { p.id = newId(); note('প্রকল্পের আইডি নতুন করা হলো'); }
  if (typeof p.name !== 'string') { p.name = 'উদ্ধার করা প্রকল্প'; note('প্রকল্পের নাম বসানো হলো'); }
  for (const k of ['createdAt', 'updatedAt']) if (typeof p[k] !== 'string') { p[k] = new Date().toISOString(); note('তারিখ বসানো হলো'); }
  if (!isObj(p.settings) || !isObj(p.settings.unitProfile)) { p.settings = { lengthUnit: 'foot', areaUnit: 'shotok', unitProfile: { kathaSqft: 720, bighaSqft: 14400 } }; note('একক সেটিংস স্বাভাবিক মানে ফেরানো হলো', true); }

  // layers: only settings, so defaults lose no drawn work
  const old = list(p.layers);
  const layers = LAYERS.map(([id, label]) => {
    const l = old.find(x => x.id === id), out = { id, name: typeof l?.name === 'string' ? l.name : label, visible: typeof l?.visible === 'boolean' ? l.visible : true, locked: typeof l?.locked === 'boolean' ? l.locked : id === 'map' };
    if (isObj(l?.style) && styleOk(id, l.style)) out.style = l.style;
    return out;
  });
  if (JSON.stringify(layers) !== JSON.stringify(LAYERS.map(([id]) => old.find(x => x.id === id))) || old.length !== layers.length) {
    const changed = layers.some(l => { const o = old.find(x => x.id === l.id); return !o || ['name', 'visible', 'locked'].some(k => o[k] !== l[k]) || !!o.style !== !!l.style; }) || old.length !== layers.length;
    if (changed) note('স্তরের অবস্থা ঠিক করা হলো');
  }
  p.layers = layers;

  const ids = new Set();
  const fresh = x => { if (typeof x.id !== 'string' || ids.has(x.id)) { x.id = newId(); note('দুইবার থাকা বা হারানো আইডি নতুন করা হলো'); } ids.add(x.id); };
  p.parcels = p.parcels.filter(q => isObj(q) || (note('পড়া যায় না এমন জমি বাদ গেল', true), false));
  p.parcels.forEach((q, n) => {
    fresh(q);
    if (typeof q.name !== 'string') { q.name = 'জমি ' + (n + 1).toLocaleString('bn-BD'); note('জমির নাম বসানো হলো'); }
    if (!/^#[0-9a-f]{3,8}$/i.test(q.color)) { q.color = '#0d7a4e'; note('জমির রং বসানো হলো'); }
    const before = Array.isArray(q.points) ? q.points : [];
    q.points = before.filter(pt => spot(pt) || (note(`${q.name}: অবৈধ স্থানাঙ্কের বিন্দু বাদ গেল`, true), false));
    for (const pt of q.points) { Object.assign(pt, spot(pt)); fresh(pt); if (pt.name !== undefined && typeof pt.name !== 'string') delete pt.name; }
    if (typeof q.closed !== 'boolean' || (q.closed && q.points.length < 3)) { q.closed = false; note(`${q.name}: সীমানা খোলা অবস্থায় রাখা হলো`); }
  });

  const points = new Map(p.parcels.flatMap(q => q.points).map(pt => [pt.id, pt]));
  p.measureLines = list(p.measureLines).filter(l => {
    fresh(l);
    const bound = isObj(l.bind) && points.has(l.bind.a) && points.has(l.bind.b) && l.bind.a !== l.bind.b;
    // a bound line draws from its points; its own coordinates are what is left if a point is gone
    let a = spot(l.a), b = spot(l.b);
    if (bound) { a ??= spot(points.get(l.bind.a)); b ??= spot(points.get(l.bind.b)); }
    else if (l.bind) {
      a = spot(points.get(l.bind.a)) ?? a; b = spot(points.get(l.bind.b)) ?? b;
      if (a && b) { delete l.bind; note('যে রেখার বিন্দু নেই সেটি স্বাধীন রেখা করা হলো'); }
    }
    if (!a || !b) { note('অবস্থান নেই এমন মাপরেখা বাদ গেল', true); return false; }
    l.a = a; l.b = b;
    return true;
  });
  p.annotations = list(p.annotations).filter(t => {
    const at = spot(t);
    if (!at || typeof t.text !== 'string') { note('পড়া যায় না এমন টীকা বাদ গেল', true); return false; }
    fresh(t); Object.assign(t, at);
    if (t.color && !/^#[0-9a-f]{6}$/i.test(t.color)) { delete t.color; note('টীকার রং বাদ গেল'); }
    if (t.size !== undefined && t.size !== '' && !(t.size >= 1 && t.size <= 72)) { delete t.size; note('টীকার আকার বাদ গেল'); }
    return true;
  });

  if (dropMap && p.map) { p.map = null; note('নকশার ছবি ছাড়া কপি; বিন্দু ও মাপ রাখা হলো', true); resetHistory(); }
  if (p.calibration != null) try { validateCalibration(p.calibration); } catch { p.calibration = null; note('অবৈধ ক্যালিব্রেশন বাদ গেল; আবার ক্যালিব্রেশন করুন', true); }
  else p.calibration = null;

  function resetHistory() {
    if (p.history?.undo?.length || p.history?.redo?.length) note('পূর্বাবস্থা/পুনরায় ইতিহাস বাদ গেল', true);
    p.history = { undo: [], redo: [] };
  }
  if (!Array.isArray(p.history?.undo) || !Array.isArray(p.history?.redo)) { p.history = { undo: [], redo: [] }; note('ইতিহাস পড়া যায় না, তাই বাদ গেল', true); }
  try { replayAll(p); checkProject(JSON.stringify(p)); } catch {
    resetHistory();
    // a calibration that does not fit the drawing would still stop the load
    if (p.calibration) try { checkProject(JSON.stringify(p)); } catch {
      try { checkProject(JSON.stringify({ ...p, calibration: null })); p.calibration = null; note('নকশার সঙ্গে মেলে না এমন ক্যালিব্রেশন বাদ গেল; আবার ক্যালিব্রেশন করুন', true); } catch {}
    }
  }
  return { project: checkProject(JSON.stringify(p)), fixes: [...new Set(fixes)], lossy };
}

function styleOk(id, style) {
  return Object.entries(style).every(([k, v]) => k in DEFAULT_STYLE[id] && (k === 'color' ? /^(|#[0-9a-f]{6})$/i.test(v) : k === 'width' || k === 'size' ? v >= 1 && v <= 72 : k === 'shape' ? ['circle', 'square', 'diamond'].includes(v) : ['solid', 'dashed'].includes(v)));
}
/** The whole history must replay with every layer open, not only the part the locks allow today. */
function replayAll(p) {
  const c = structuredClone(p);
  for (const l of c.layers) l.locked = false;
  const shape = () => JSON.stringify([c.parcels, c.measureLines, c.annotations]), before = shape();
  let n = 0; while (undo(c)) n++; while (n--) redo(c);
  if (shape() !== before) throw new Error('history');
}
