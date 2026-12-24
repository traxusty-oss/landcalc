// Measurement lines, text annotations, layer styles and point search.
import { execute } from '../core/history.js';
import { createPoint, newId, DEFAULT_STYLE, ends } from '../core/model.js';
import { feetPerPx } from '../core/calibration.js';
import { distance } from '../core/geometry.js';
import { fromFeet, formatBn, pointLabel, toNumber } from '../core/units.js';
const el = (tag, props) => Object.assign(document.createElement(tag), props);
export function setupLayerTools({ $, project, ui, say, refresh, canvas }) {
  const layer = id => project.layers.find(l => l.id === id), styleOf = id => ({ ...DEFAULT_STYLE[id], ...layer(id).style });
  const layerOf = list => list === 'annotations' ? 'annotation' : 'measure';
  const blocked = id => { const l = layer(id); if (l.locked || !l.visible) say(`"${l.name}" স্তর ${l.locked ? 'লক করা' : 'লুকানো'} আছে।`); return l.locked || !l.visible; };
  const chosen = () => ui.item && project[ui.item.list].find(x => x.id === ui.item.id);
  const run = c => { execute(project, c); say(''); refresh(); };
  const patch = (list, x, to) => run({ type: 'item.patch', list, id: x.id, from: Object.fromEntries(Object.keys(to).map(k => [k, x[k] ?? ''])), to });
  const add = (list, item) => { ui.item = { list, id: item.id }; run({ type: 'item.add', list, index: project[list].length, item }); };
  const xy = p => { const q = createPoint(p.x, p.y, ''); return { x: q.x, y: q.y }; };
  let first = null; // {x,y} for a free line, the point itself for a bound one
  const bound = () => ui.tool === 'mline' && $('lineMode').value === 'bound';
  const pointAt = (at, r) => project.parcels.flatMap(q => q.points).filter(q => distance(q, at) <= r).sort((u, v) => distance(u, at) - distance(v, at))[0];
  const nameOf = id => { for (const q of project.parcels) { const i = q.points.findIndex(x => x.id === id); if (i >= 0) return q.points[i].name || pointLabel(i); } };
  function hit(list, at, r) {
    for (const item of [...project[list]].reverse()) {
      const x = list === 'measureLines' ? { ...item, ...ends(project, item) } : item;
      if (list === 'annotations') { if (distance(x, at) <= r * 2) return { list, x, part: 'text' }; continue; }
      for (const part of ['a', 'b']) if (distance(x[part], at) <= r) return { list, x, part };
      if (distance(x.a, at) + distance(x.b, at) - distance(x.a, x.b) <= r / 2) return { list, x, part: 'mid' };
    }
  }
  const listFor = () => ui.tool === 'mline' ? 'measureLines' : 'annotations';
  const length = l => {
    const e = ends(project, l), k = feetPerPx(project.calibration, project.scale), o = $('lengthUnit').selectedOptions[0];
    return k === null ? 'ক্যালিব্রেশন নেই' : `${formatBn(fromFeet(distance(e.a, e.b) * k, o.value), 4)} ${o.text}`;
  };
  $('itemDel').onclick = () => {
    const x = chosen();
    if (x && !blocked(layerOf(ui.item.list))) run({ type: 'item.remove', list: ui.item.list, index: project[ui.item.list].indexOf(x), item: x });
  };
  $('itemEdit').onclick = () => {
    const x = chosen();
    if (!x || ui.item.list !== 'annotations' || blocked('annotation')) return;
    const text = prompt('লেখা', x.text)?.trim();
    if (text) patch('annotations', x, { text });
  };
  $('layers').addEventListener('change', e => {
    const { id, style } = e.target.dataset;
    if (!style) return;
    const value = e.target.type === 'number' ? Math.min(72, Math.max(1, toNumber(e.target.value) || 1)) : e.target.value;
    const x = chosen();
    // with a text selected, the annotation controls restyle that text only
    if (id === 'annotation' && ui.item?.list === 'annotations' && x) return blocked(id) ? refresh() : patch('annotations', x, { [style]: value });
    run({ type: 'layer.patch', layerId: id, from: { style: layer(id).style ?? {} }, to: { style: { ...layer(id).style, [style]: value } } });
  });
  const matches = () => {
    const q = $('search').value.trim().toLowerCase(), only = $('searchParcel').value;
    const n = /^[প\s]*[0-9০-৯]+$/.test(q) ? toNumber(q.replace(/[প\s]/g, '')) : NaN;
    return !q ? [] : project.parcels.filter(p => !only || p.id === only).flatMap(p => p.points.map((pt, i) => ({ p, pt, i, name: pt.name || pointLabel(i) }))
      .filter(m => m.i + 1 === n || m.pt.name?.toLowerCase().includes(q)));
  };
  function go(m) { ui.activeId = m.p.id; ui.selected = m.i; ui.page = Math.floor(m.i / 50); refresh(); canvas.centre(m.pt); }
  $('search').onchange = $('searchParcel').onchange = () => {
    const found = matches();
    say(!found.length && $('search').value ? 'এই নাম বা নম্বরের বিন্দু নেই।' : '');
    $('results').replaceChildren(...found.slice(0, 20).map(m => el('button', { textContent: `${m.p.name}: ${m.name}`, onclick: () => go(m) })));
    if (found.length) go(found[0]);
  };
  return {
    styleOf,
    tap(at, r) {
      const list = listFor(), end = bound() && pointAt(at, r), found = !end && hit(list, at, r);
      if (found) { ui.item = { list, id: found.x.id }; return refresh(); }
      if (blocked(layerOf(list))) return;
      if (list === 'annotations') { const text = prompt('লেখা')?.trim(); if (text) add(list, { id: newId(), ...xy(at), text }); return; }
      if (bound() && !end) return say('জমির একটি বিন্দুতে চাপ দিন।');
      if (!first) { first = end || xy(at); say('রেখার শেষ প্রান্তে চাপ দিন।'); return canvas.draw(); }
      this.finish(at, r);
    },
    finish(at, r) {
      const end = bound() ? pointAt(at, r) : null, a = first;
      if (bound() && (!end || end.id === a.id)) return say('অন্য একটি বিন্দু বেছে নিন।');
      first = null;
      if (distance(a, end || at) > 0) add('measureLines', { id: newId(), a: xy(a), b: xy(end || at), ...(end && { bind: { a: a.id, b: end.id } }) });
    },
    grab(at, r) {
      if (first) return { list: 'measureLines', part: 'new', r };
      const found = hit(listFor(), at, r);
      if (!found || found.x.bind || blocked(layerOf(found.list))) return null;
      return { list: found.list, id: found.x.id, part: found.part, start: at };
    },
    drop(g, to) {
      if (g.part === 'new') return this.finish(to, g.r);
      const x = project[g.list].find(i => i.id === g.id), shift = p => xy({ x: p.x + to.x - g.start.x, y: p.y + to.y - g.start.y });
      ui.item = { list: g.list, id: g.id };
      patch(g.list, x, g.part === 'text' ? shift(x) : g.part === 'mid' ? { a: shift(x.a), b: shift(x.b) } : { [g.part]: xy(to) });
    },
    /** Lines as they look right now, including an unfinished or dragged one. */
    draft(cursor, gesture) {
      const g = gesture?.grab, to = gesture?.to;
      const moved = typeof g === 'number' ? project.parcels.find(q => q.id === ui.activeId)?.points[g]?.id : null;
      const lines = project.measureLines.map(l => {
        const e = ends(project, l);
        if (moved && l.bind) for (const k of ['a', 'b']) if (l.bind[k] === moved) e[k] = to;
        if (g?.list === 'measureLines' && g.id === l.id) {
          const shift = p => ({ x: p.x + to.x - g.start.x, y: p.y + to.y - g.start.y });
          if (g.part === 'mid') Object.assign(e, { a: shift(e.a), b: shift(e.b) }); else e[g.part] = to;
        }
        return { ...e, text: length(e), sel: l.id === ui.item?.id };
      });
      const end = g?.part === 'new' ? to : cursor;
      if (first && end) lines.push({ a: first, b: end, text: length({ a: first, b: end }), sel: false });
      return lines;
    },
    view: () => ({
      texts: project.annotations.map(t => ({ ...styleOf('annotation'), ...Object.fromEntries(Object.entries(t).filter(([, v]) => v !== '')), sel: t.id === ui.item?.id }))
    }),
    reset() { first = null; },
    /** Before points are removed: asks what happens to lines bound to them. Returns the commands, or null to cancel. */
    async release(ids) {
      const uses = () => project.measureLines.filter(l => l.bind && (ids.includes(l.bind.a) || ids.includes(l.bind.b)));
      if (!uses().length) return [];
      if (layer('measure').locked) { say('সংযুক্ত মাপরেখা আছে কিন্তু পরিমাপ স্তর লক করা। নিরাপদ উপায়: পরিমাপ স্তরের লক খুলে আবার মুছুন।'); return null; }
      $('boundText').textContent = `${formatBn(uses().length)}টি মাপরেখা এই বিন্দুর সঙ্গে যুক্ত।`;
      const dialog = $('boundDlg'); dialog.returnValue = ''; dialog.showModal();
      await new Promise(done => dialog.addEventListener('close', done, { once: true }));
      const choice = dialog.returnValue;
      if (choice !== 'free' && choice !== 'delete') return null;
      // highest index first, so each removal keeps the others' positions valid
      return uses().reverse().map(l => {
        if (choice === 'delete') return { type: 'item.remove', list: 'measureLines', index: project.measureLines.indexOf(l), item: l };
        const e = ends(project, l);
        return { type: 'item.patch', list: 'measureLines', id: l.id, from: { a: l.a, b: l.b, bind: l.bind }, to: { a: xy(e.a), b: xy(e.b), bind: null } };
      });
    },
    update() {
      if (!chosen()) ui.item = null;
      $('itemDel').disabled = !ui.item; $('itemEdit').disabled = ui.item?.list !== 'annotations';
      $('lineList').replaceChildren(...project.measureLines.map((l, i) => el('button', { textContent: `রেখা ${formatBn(i + 1)}${l.bind ? ` (${nameOf(l.bind.a)}–${nameOf(l.bind.b)})` : ' (স্বাধীন)'}: ${length(l)}`, ariaPressed: l.id === ui.item?.id, onclick: () => { ui.item = { list: 'measureLines', id: l.id }; refresh(); } })));
      const keep = $('searchParcel').value;
      $('searchParcel').replaceChildren(new Option('সব জমি', ''), ...project.parcels.map(p => new Option(p.name, p.id, false, p.id === keep)));
    }
  };
}
