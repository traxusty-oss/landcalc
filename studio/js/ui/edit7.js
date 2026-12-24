import { execute } from '../core/history.js';
import { createPoint, newId, DEFAULT_STYLE } from '../core/model.js';
import { pointLabel } from '../core/units.js';
export function setupEditing({ $, project, ui, say, refresh, release }) {
  const parcel = () => project.parcels.find(p => p.id === ui.activeId);
  const layer = id => project.layers.find(l => l.id === id);
  const frozen = () => {
    // a hidden layer is closed to editing too, or changes would be made unseen
    const l = ['boundary', 'points'].map(layer).find(x => x.locked || !x.visible);
    if (l) say(`"${l.name}" স্তর ${l.locked ? 'লক করা' : 'লুকানো'} আছে।`);
    return !!l;
  };
  const run = c => { execute(project, c); say(''); refresh(); };
  const ask = old => prompt('নতুন নাম (খালি রাখলে স্বয়ংক্রিয়)', old)?.trim();
  $('pointName').onclick = () => {
    const q = parcel()?.points[ui.selected];
    if (!q) return say('আগে একটি বিন্দু বেছে নিন।');
    if (frozen()) return;
    const name = ask(q.name ?? '');
    if (name !== undefined) run({ type: 'point.patch', parcelId: ui.activeId, index: ui.selected, from: { name: q.name ?? '' }, to: { name } });
  };
  $('pointInsert').onclick = () => {
    const p = parcel(), i = ui.selected;
    if (!p || i < 0 || p.points.length < 2 || (!p.closed && i === p.points.length - 1)) return say('যে বাহুতে বিন্দু ঢোকাবেন তার শুরুর বিন্দু বেছে নিন।');
    if (frozen()) return;
    const a = p.points[i], b = p.points[(i + 1) % p.points.length];
    ui.selected = i + 1;
    run({ type: 'point.add', parcelId: p.id, index: i + 1, point: createPoint((a.x + b.x) / 2, (a.y + b.y) / 2) });
  };
  $('parcelName').onclick = () => {
    const p = parcel();
    if (!p || frozen()) return;
    const name = ask(p.name);
    if (name) run({ type: 'parcel.patch', parcelId: p.id, from: { name: p.name }, to: { name } });
  };
  $('parcelCopy').onclick = () => {
    const p = parcel();
    if (!p || frozen()) return;
    // fresh ids; bound lines follow the copy, and free lines and texts lying inside a closed parcel are copied with it
    const ids = new Map(p.points.map(q => [q.id, newId()]));
    const move = q => { const m = createPoint(q.x + 20, q.y + 20, ''); return { x: m.x, y: m.y }; };
    const copy = { ...structuredClone(p), id: newId(), name: p.name + ' (কপি)', points: p.points.map(q => ({ ...q, ...move(q), id: ids.get(q.id) })) };
    const inside = q => p.closed && p.points.reduce((odd, a, i) => { const b = p.points.at(i - 1); return (a.y > q.y) !== (b.y > q.y) && q.x < a.x + (q.y - a.y) / (b.y - a.y) * (b.x - a.x) ? !odd : odd; }, false);
    const lines = project.measureLines.filter(l => l.bind ? ids.has(l.bind.a) && ids.has(l.bind.b) : inside(l.a) && inside(l.b))
      .map(l => ({ ...l, id: newId(), a: move(l.a), b: move(l.b), ...(l.bind && { bind: { a: ids.get(l.bind.a), b: ids.get(l.bind.b) } }) }));
    const texts = project.annotations.filter(inside).map(t => ({ ...t, ...move(t), id: newId() }));
    const held = [lines.length && layer('measure'), texts.length && layer('annotation')].find(l => l && l.locked);
    if (held) return say(`"${held.name}" স্তর লক করা, তাই কপি হয়নি। লক খুলে আবার চেষ্টা করুন।`);
    const add = (list, items) => items.map((item, i) => ({ type: 'item.add', list, index: project[list].length + i, item }));
    ui.activeId = copy.id;
    run({ type: 'batch', items: [{ type: 'parcel.add', index: project.parcels.length, parcel: copy }, ...add('measureLines', lines), ...add('annotations', texts)] });
  };
  $('parcelDelete').onclick = async () => {
    const p = parcel();
    if (!p || frozen() || !confirm(`"${p.name}" মুছবেন?`)) return;
    const lines = await release(p.points.map(q => q.id));
    if (!lines) return;
    ui.selected = -1;
    run({ type: 'batch', items: [...lines, { type: 'parcel.remove', index: project.parcels.indexOf(p), parcel: p }] });
  };
  $('layers').onclick = e => {
    const { id, key } = e.target.dataset;
    if (!key) return;
    const l = layer(id), to = key === 'name' ? ask(l.name) : !l[key];
    if (to === undefined || to === '') return;
    run({ type: 'layer.patch', layerId: id, from: { [key]: l[key] }, to: { [key]: to } });
  };
  return {
    frozen,
    update() {
      $('layers').replaceChildren(...['map', 'boundary', 'points', 'labels', 'measure', 'annotation'].map(id => {
        const l = layer(id), row = document.createElement('div');
        row.className = 'row';
        for (const [key, text] of [['name', l.name + ' ✎'], ['visible', l.visible ? 'দেখা যাচ্ছে' : 'লুকানো'], ['locked', l.locked ? 'লক' : 'খোলা']])
          row.append(Object.assign(document.createElement('button'), { textContent: text }));
        ['name', 'visible', 'locked'].forEach((key, i) => Object.assign(row.children[i].dataset, { id, key }));
        const style = { ...DEFAULT_STYLE[id], ...l.style };
        for (const [k, v] of Object.entries(style)) {
          const options = { shape: [['circle', 'বৃত্ত'], ['square', 'চৌকো'], ['diamond', 'রুইতন']], dash: [['solid', 'টানা'], ['dashed', 'ভাঙা']] }[k];
          const input = document.createElement(options ? 'select' : 'input');
          if (options) options.forEach(([value, t]) => input.add(new Option(t, value)));
          else input.type = k === 'color' ? 'color' : 'number';
          input.value = v || '#0d7a4e'; input.ariaLabel = `${l.name} ${{ color: 'রং', width: 'প্রস্থ', size: 'আকার', shape: 'আকৃতি', dash: 'রেখার ধরন' }[k]}`; input.style.width = '4em';
          Object.assign(input.dataset, { id, style: k });
          row.append(input);
        }
        return row;
      }));
    }
  };
}
