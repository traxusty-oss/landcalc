import { SCALES, feetPerPaperInch } from './core/scale.js';
import { formatBn, pointLabel, UNIT_PROFILES } from './core/units.js';
import { createProject } from './core/model.js';
import { setupProjects } from './ui/projects.js';
import { execute, undo, redo } from './core/history.js';
import { sideLengths } from './core/geometry.js';
import { measureParcel } from './core/measure.js';
import { createCanvas } from './map/canvas.js';
import { setupMap } from './ui/mapcontrols.js';
import { setupCalibration } from './ui/calibrationpanel.js';
import { setupEditing } from './ui/edit7.js';
import { setupLayerTools } from './ui/layers7.js';
import { setupExport } from './ui/export9.js';
import * as E from './tools/editor.js';
import { renderPanel, PAGE_SIZE } from './ui/panel.js';

const $ = id => document.getElementById(id);
const project = createProject();
let projects, tools;
const ui = { pick: [], edit: -1, refs: [], tool: 'draw', activeId: null, selected: -1, page: 0, image: null, preview: null, original: null, opacity: null, grid: true };
const active = () => project.parcels.find(p => p.id === ui.activeId);
const say = text => { $('message').textContent = text; };
const reach = (k, type) => (type === 'touch' ? 22 : 12) / k;

const canvas = createCanvas($('map'), {
  getState: () => ({ ...ui, parcels: project.parcels, map: project.map, mapVisible: project.layers.find(l => l.id === 'map').visible, show: Object.fromEntries(project.layers.map(l => [l.id, l.visible])), style: Object.fromEntries(['boundary', 'points', 'labels', 'measure'].map(id => [id, tools.styleOf(id)])), ...tools.view(), draft: tools.draft }),
  onCrop: corners => mapUi.onCrop(corners),
  onView: ({ zoom, cursor }) => {
    $('zoom').textContent = 'জুম ' + formatBn(zoom * 100, 0) + '%';
    $('cursor').textContent = cursor ? `অবস্থান ${formatBn(cursor.x, 1)}, ${formatBn(cursor.y, 1)}` : '';
  },
  onGrab: (at, k, type) => {
    if (ui.tool === 'mline' || ui.tool === 'text') return tools.grab(at, reach(k, type));
    if (ui.tool !== 'select' && ui.tool !== 'calib') return null;
    const i = ui.tool === 'select' && active() && !editUi.frozen() ? E.nearestPoint(active().points, at, reach(k, type)) : -1;
    return i >= 0 ? i : calUi.grab(at, reach(k, type));
  },
  onDrop: (i, to) => { if (i.list) return tools.drop(i, to); if (typeof i === 'object') return calUi.drop(i, to); execute(project, E.moveCommand(active(), i, to)); ui.selected = i; refresh(); },
  onTap: (at, k, type) => {
    if (ui.readonly || ui.tool === 'pan' || ui.tool === 'crop') return;
    if (ui.tool === 'calib') return calUi.tap(at);
    if (ui.tool === 'mline' || ui.tool === 'text') return tools.tap(at, reach(k, type));
    if (ui.tool === 'select') {
      // topmost parcel first, so any boundary's point can be picked
      for (const p of [...project.parcels].reverse()) {
        const i = E.nearestPoint(p.points, at, reach(k, type));
        if (i >= 0) { ui.activeId = p.id; ui.selected = i; ui.page = Math.floor(i / PAGE_SIZE); return refresh(); }
      }
      ui.selected = -1; return refresh();
    }
    if (editUi.frozen()) return;
    if (!active()) { const c = E.parcelCommand(project); execute(project, c); ui.activeId = c.parcel.id; }
    const parcel = active();
    if (parcel.closed) return say('এই জমির সীমানা বন্ধ। আরেকটি আঁকতে "নতুন জমি" চাপুন।');
    if (E.closesAt(parcel.points, at, reach(k, type))) return close();
    const command = E.addPointCommand(parcel, at);
    if (!command) return say('এখানে আগে থেকেই একটি বিন্দু আছে।');
    execute(project, command); ui.selected = -1; ui.page = Math.floor(command.index / PAGE_SIZE); say(''); refresh();
  }
});

let cache = { key: '' };
function refresh() {
  if (!active()) ui.activeId = project.parcels.at(-1)?.id ?? null;
  const parcel = active();
  if (!parcel || ui.selected >= parcel.points.length) ui.selected = -1;
  // recompute only when geometry or scale changed, not on selection or paging
  const key = [ui.activeId, project.updatedAt, project.history.undo.length, project.history.redo.length].join();
  if (cache.key !== key) cache = { key, result: parcel && { ...measureParcel(parcel, project.scale, project.calibration), px: parcel.points.length > 1 ? sideLengths(parcel.points, parcel.closed) : [] } };
  ui.page = renderPanel($, parcel, cache.result, ui.page, ui.selected, project);
  const list = $('parcel'); list.textContent = '';
  for (const p of project.parcels) list.add(new Option(p.name, p.id, false, p.id === ui.activeId));
  list.disabled = !project.parcels.length;
  $('name').value = project.name; $('scale').value = project.scale;
  $('scaleInfo').textContent = `নকশার ১ ইঞ্চি = ${formatBn(feetPerPaperInch(project.scale))} ফুট`;
  $('scaleNow').textContent = `স্কেল ${formatBn(project.scale)}″ = ১ মাইল`;
  $('undo').disabled = !project.history.undo.length;
  $('redo').disabled = !project.history.redo.length;
  $('close').disabled = !parcel || parcel.closed || parcel.points.length < 3;
  $('del').disabled = ui.selected < 0;
  $('new').disabled = !!parcel && !parcel.points.length;
  mapUi.update();
  calUi.update();
  editUi.update();
  tools.update();
  canvas.draw();
  projects?.touch();
}
function close() {
  if (editUi.frozen()) return;
  const { command, error } = E.closeBoundary(active());
  if (error) return say(error);
  execute(project, command); say('সীমানা বন্ধ হয়েছে।'); refresh();
}
async function remove() {
  if (ui.selected < 0 || editUi.frozen()) return;
  const label = pointLabel(ui.selected);
  const parcel = active(), index = ui.selected;
  const lines = await tools.release([parcel.points[index].id]);
  if (!lines) return;
  execute(project, { type: 'batch', items: [...lines, ...E.removeCommands(parcel, index)] });
  ui.selected = -1; say(label + ' মুছে ফেলা হয়েছে।'); refresh();
}
let stepping = false;
const drawing = () => project.map && project.map.sha256 + ':' + project.map.pdfPage;
async function step(f) {
  if (stepping || ui.readonly) return;
  const before = drawing();
  try {
    if (!f(project)) {
      const next = project.history[f === undo ? 'undo' : 'redo'].at(-1);
      return say(next?.type === 'map.set' && project.parcels.some(p => p.points.length) ? 'নকশা বদল ফেরাতে গেলে বিন্দুগুলো ভুল জায়গায় পড়বে। আগে বিন্দুগুলো সরান।' : 'লক করা স্তরের পরিবর্তন বাকি আছে; আগে লক খুলুন।');
    }
  } catch { return say('এই ধাপ ফেরানো যায়নি, কারণ ইতিহাস মেলে না। কিছু বদলানো হয়নি।'); }
  calUi.reset(); say('');
  if (drawing() !== before) {
    stepping = true; document.body.inert = true;
    try {
      if (!await mapUi.reload()) { (f === undo ? redo : undo)(project); await mapUi.reload(); say('নকশার ফাইল পাওয়া যায়নি, তাই পরিবর্তনটি করা হয়নি।'); }
    } finally { stepping = false; document.body.inert = false; }
    refresh(); return canvas.fit();
  }
  refresh();
}
function setTool(tool) {
  if (tool !== 'calib' && ui.tool === 'calib') { calUi.reset(); calUi.update(); }
  ui.tool = tool; tools?.reset();
  for (const b of document.querySelectorAll('[data-tool]')) b.setAttribute('aria-pressed', b.dataset.tool === tool);
  $('map').dataset.cursor = tool;
}
for (const b of document.querySelectorAll('[data-tool]')) b.onclick = () => { calUi.reset(); setTool(b.dataset.tool); if (b.dataset.tool === 'calib') $('calAdd').click(); else refresh(); };
$('close').onclick = close;
$('del').onclick = remove;
$('new').onclick = () => { if (editUi.frozen()) return; calUi.reset(); const c = E.parcelCommand(project); execute(project, c); ui.activeId = c.parcel.id; ui.selected = -1; ui.page = 0; setTool('draw'); refresh(); };
$('undo').onclick = () => step(undo);
$('redo').onclick = () => step(redo);
$('zin').onclick = () => canvas.zoom(1.25);
$('zout').onclick = () => canvas.zoom(0.8);
$('fit').onclick = canvas.fit;
$('grid').onclick = () => { ui.grid = !ui.grid; $('grid').setAttribute('aria-pressed', ui.grid); canvas.draw(); };
for (const n of SCALES) $('scale').add(new Option(`${formatBn(n)} ইঞ্চি = ১ মাইল`, n));
$('scale').onchange = e => { execute(project, { type: 'scale.set', from: project.scale, to: Number(e.target.value) }); refresh(); };
$('name').onchange = e => {
  const name = e.target.value.trim();
  if (name && name !== project.name) execute(project, { type: 'project.patch', from: { name: project.name }, to: { name } });
  refresh();
};
$('parcel').onchange = e => { ui.activeId = e.target.value; ui.selected = -1; ui.page = 0; refresh(); };
$('prev').onclick = () => { ui.page--; refresh(); };
$('next').onclick = () => { ui.page++; refresh(); };
$('rows').onclick = e => { const tr = e.target.closest('tr'); if (tr) { ui.selected = Number(tr.dataset.index); refresh(); } };
addEventListener('keydown', e => {
  if (ui.readonly || e.target.matches('input, select')) return;
  const key = e.key.toLowerCase();
  if (key === 'delete' || key === 'backspace') remove();
  else if ((e.ctrlKey || e.metaKey) && (key === 'z' || key === 'y')) step(key === 'y' || e.shiftKey ? redo : undo);
  else return;
  e.preventDefault();
});

const root = document.documentElement, KEY = 'bhumipro-studio-theme';
try { const t = localStorage.getItem(KEY); if (t) root.dataset.theme = t; } catch {}
$('theme').onclick = () => {
  const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  root.dataset.theme = dark ? 'light' : 'dark';
  try { localStorage.setItem(KEY, root.dataset.theme); } catch {}
  canvas.draw();
};
if (!document.fullscreenEnabled) $('full').hidden = true;
$('full').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen()).catch(() => say('পুরো পর্দা চালু করা যায়নি।'));
const panelState = () => $('panelBtn').setAttribute('aria-expanded', !document.body.classList.contains('nopanel'));
if (matchMedia('(max-width:720px)').matches) document.body.classList.add('nopanel');
$('panelBtn').onclick = () => { document.body.classList.toggle('nopanel'); panelState(); };
$('profile').onchange = e => { execute(project, { type: 'profile.set', from: project.settings.unitProfile, to: { ...UNIT_PROFILES[e.target.value] } }); refresh(); };
const calUi = setupCalibration({ $, project, ui, say, refresh, setTool });
const mapUi = setupMap({ $, project, ui, say, refresh, canvas, setTool });
const editUi = setupEditing({ $, project, ui, say, refresh, release: ids => tools.release(ids) });
tools = setupLayerTools({ $, project, ui, say, refresh, canvas });
panelState(); setTool('draw'); refresh();

try { $('lengthUnit').value = localStorage.getItem('bhumipro-length') || 'foot'; } catch {}
$('lengthUnit').onchange = e => { try { localStorage.setItem('bhumipro-length', e.target.value); } catch {} refresh(); };
projects = setupProjects({ $, project, ui, say, refresh, canvas, mapUi });
setupExport({ $, project, ui });
