import { toWorld, pan, zoomAt } from './viewport.js';
import { matrix, orient, unorient, mapCorners } from './transform.js';
import { pointLabel } from '../core/units.js';
const show_ = (s, id) => s.show[id] !== false;
export function createCanvas(el, { getState, onView, onTap, onGrab, onDrop, onCrop }) {
  const ctx = el.getContext('2d'), pointers = new Map();
  let view = null, cursor = null, gesture = null, frame = 0;
  const draw = () => { frame ||= requestAnimationFrame(paint); };
  const M = () => matrix(getState().map);
  const world = p => unorient(M(), toWorld(view, p.x, p.y));
  const screen = (m, p) => { const q = orient(m, p); return { x: q.x * view.k + view.x, y: q.y * view.k + view.y }; };
  function paint() {
    frame = 0;
    const d = devicePixelRatio || 1, w = el.clientWidth, h = el.clientHeight, s = getState(), m = matrix(s.map);
    if (el.width !== Math.round(w * d) || el.height !== Math.round(h * d)) { el.width = Math.round(w * d); el.height = Math.round(h * d); }
    view ??= { k: 1, x: w / 2, y: h / 2 };
    const css = getComputedStyle(el);
    ctx.setTransform(d, 0, 0, d, 0, 0); ctx.clearRect(0, 0, w, h);
    if (s.image && s.map && s.mapVisible) {
      const k = view.k, c = s.map.view.crop ?? { x: 0, y: 0, w: s.map.widthPx, h: s.map.heightPx };
      // the small preview is used while it still has at least one pixel per screen pixel
      const source = s.preview && k * d <= s.preview.width / s.map.widthPx ? s.preview : s.image;
      const r = source.width / s.map.widthPx, ry = source.height / s.map.heightPx;
      ctx.save();
      ctx.transform(m.a * k, m.b * k, m.c * k, m.d * k, m.e * k + view.x, m.f * k + view.y);
      ctx.globalAlpha = s.opacity ?? s.map.view.opacity;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(source, c.x * r, c.y * ry, c.w * r, c.h * ry, c.x, c.y, c.w, c.h);
      ctx.restore();
    }
    if (s.grid) {
      let step = 50; while (step * view.k < 24) step *= 5; while (step * view.k > 120) step /= 5;
      const gap = step * view.k;
      ctx.beginPath(); ctx.lineWidth = 1; ctx.strokeStyle = css.getPropertyValue('--grid');
      for (let x = ((view.x % gap) + gap) % gap; x < w; x += gap) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
      for (let y = ((view.y % gap) + gap) % gap; y < h; y += gap) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
      ctx.stroke();
    }
    ctx.font = '12px "Noto Sans Bengali", sans-serif';
    for (const parcel of s.parcels) {
      const show = s.show;
      const active = parcel.id === s.activeId;
      const pts = parcel.points.map((p, i) => screen(m, active && gesture?.grab === i ? gesture.to : p));
      if (!pts.length) continue;
      ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
      ctx.strokeStyle = ctx.fillStyle = parcel.color; ctx.lineWidth = s.style.boundary.width + (active ? 0.5 : -0.5);
      if (s.style.boundary.color) ctx.strokeStyle = ctx.fillStyle = s.style.boundary.color;
      if (parcel.closed) { ctx.closePath(); if (show.boundary) { ctx.globalAlpha = 0.12; ctx.fill(); ctx.globalAlpha = 1; } }
      if (show.boundary) ctx.stroke();
      let last = null;
      pts.forEach((p, i) => {
        if (p.x < -20 || p.y < -20 || p.x > w + 20 || p.y > h + 20) return;
        const picked = active && s.selected === i;
        const { color, shape, size } = s.style.points, z = picked ? size + 4 : size;
        ctx.fillStyle = color || parcel.color;
        if (show.points || picked) {
          ctx.beginPath();
          if (shape === 'square') ctx.rect(p.x - z, p.y - z, 2 * z, 2 * z);
          else if (shape === 'diamond') { ctx.moveTo(p.x, p.y - z * 1.4); ctx.lineTo(p.x + z * 1.4, p.y); ctx.lineTo(p.x, p.y + z * 1.4); ctx.lineTo(p.x - z * 1.4, p.y); }
          else ctx.arc(p.x, p.y, z, 0, 2 * Math.PI);
          ctx.fill();
        }
        if (picked) { ctx.beginPath(); ctx.arc(p.x, p.y, z + 6, 0, 2 * Math.PI); ctx.lineWidth = 3; ctx.strokeStyle = '#f59e0b'; ctx.stroke(); }
        if (show.labels && (picked || (active && (!last || Math.hypot(p.x - last.x, p.y - last.y) > 34)))) {
          ctx.fillStyle = s.style.labels.color || css.getPropertyValue('--ink'); ctx.font = s.style.labels.size + 'px "Noto Sans Bengali", sans-serif'; ctx.fillText(parcel.points[i].name || pointLabel(i), p.x + 8, p.y - 8); last = p;
        }
      });
    }
    ctx.font = '12px "Noto Sans Bengali", sans-serif';
    if (show_(s, 'measure')) for (const l of s.draft(cursor, gesture)) {
      const p = screen(m, l.a), q = screen(m, l.b), { color, dash } = s.style.measure;
      ctx.strokeStyle = ctx.fillStyle = color; ctx.lineWidth = l.sel ? 4 : 2; ctx.setLineDash(dash === 'dashed' ? [8, 5] : []);
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillText(l.text, (p.x + q.x) / 2 + 6, (p.y + q.y) / 2 - 6);
    }
    if (show_(s, 'annotation')) for (const t of s.texts) {
      const p = screen(m, t);
      ctx.fillStyle = t.color; ctx.font = t.size + 'px "Noto Sans Bengali", sans-serif'; ctx.fillText(t.text, p.x, p.y);
      if (t.sel) { ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 2; ctx.strokeRect(p.x - 3, p.y - t.size, ctx.measureText(t.text).width + 6, t.size + 6); }
    }
    ctx.font = '12px "Noto Sans Bengali", sans-serif';
    const line = (a, b, color, text) => {
      const p = screen(m, a), q = screen(m, b);
      ctx.strokeStyle = ctx.fillStyle = color; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
      for (const e of [p, q]) { ctx.beginPath(); ctx.arc(e.x, e.y, 5, 0, 2 * Math.PI); ctx.stroke(); }
      if (text) ctx.fillText(text, (p.x + q.x) / 2 + 6, (p.y + q.y) / 2 - 6);
    };
    for (const [i, r] of s.refs.entries()) line(gesture?.grab?.ref === i && gesture.grab.end === 'a' ? gesture.to : r.a, gesture?.grab?.ref === i && gesture.grab.end === 'b' ? gesture.to : r.b, r.bad ? '#dc2626' : '#7c3aed', r.label + (r.bad ? ' ⚠' : ''));
    if (s.pick.length) line(s.pick[0], s.pick.at(-1), '#ea580c');
    if (gesture?.box) {
      const { start, box } = gesture;
      ctx.setLineDash([6, 4]); ctx.strokeStyle = css.getPropertyValue('--accent'); ctx.lineWidth = 2;
      ctx.strokeRect(start.x, start.y, box.x - start.x, box.y - start.y); ctx.setLineDash([]);
    }
    onView({ zoom: view.k, cursor });
  }
  const at = e => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const zoom = (f, x = el.clientWidth / 2, y = el.clientHeight / 2) => { view = zoomAt(view, f, x, y); draw(); };
  /** Runs a change of orientation while keeping the middle of the screen on the same map spot. */
  function keepCentre(change) {
    const c = { x: el.clientWidth / 2, y: el.clientHeight / 2 }, spot = world(c);
    change();
    const now = screen(M(), spot); view = pan(view, c.x - now.x, c.y - now.y); draw();
  }
  function fit() {
    const s = getState(), m = matrix(s.map), pts = s.parcels.flatMap(p => p.points).map(p => orient(m, p));
    if (s.map) pts.push(...mapCorners(s.map).map(p => orient(m, p)));
    if (!pts.length) { view = null; return draw(); }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
    const w = el.clientWidth, h = el.clientHeight;
    view = zoomAt({ k: 1, x: 0, y: 0 }, Math.min((w - 40) / Math.max(x1 - x0, 1), (h - 40) / Math.max(y1 - y0, 1)), 0, 0);
    view.x = w / 2 - (x0 + x1) / 2 * view.k; view.y = h / 2 - (y0 + y1) / 2 * view.k; draw();
  }
  el.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    el.setPointerCapture(e.pointerId); el.focus({ preventScroll: true });
    const p = at(e); pointers.set(e.pointerId, p);
    if (pointers.size > 1) { gesture = { multi: true, moved: true }; return draw(); }
    const grab = onGrab(world(p), view.k, e.pointerType);
    gesture = { start: p, moved: false, grab, to: grab === null ? null : world(p), crop: getState().tool === 'crop' };
    draw();
  });
  el.addEventListener('pointermove', e => {
    const p = at(e), old = pointers.get(e.pointerId);
    if (old && gesture) {
      if (gesture.start && Math.hypot(p.x - gesture.start.x, p.y - gesture.start.y) > 6) gesture.moved = true;
      const other = [...pointers].find(([id]) => id !== e.pointerId)?.[1];
      if (other) {
        const before = Math.hypot(old.x - other.x, old.y - other.y), after = Math.hypot(p.x - other.x, p.y - other.y);
        view = pan(view, (p.x - old.x) / 2, (p.y - old.y) / 2);
        if (before > 0) view = zoomAt(view, after / before, (p.x + other.x) / 2, (p.y + other.y) / 2);
        pointers.set(e.pointerId, p);
      } else if (gesture.moved) {
        if (gesture.crop && !gesture.multi) gesture.box = p;
        else if (gesture.grab !== null && !gesture.multi) gesture.to = world(p);
        else view = pan(view, p.x - old.x, p.y - old.y);
        pointers.set(e.pointerId, p);
      }
    }
    cursor = world(p); draw();
  });
  function end(e, cancelled) {
    if (!pointers.delete(e.pointerId) || !gesture || pointers.size) return;
    const g = gesture; gesture = null;
    if (!cancelled && !g.multi) {
      if (!g.moved) onTap(world(at(e)), view.k, e.pointerType);
      else if (g.box) onCrop([g.start, { x: g.box.x, y: g.start.y }, g.box, { x: g.start.x, y: g.box.y }].map(world));
      else if (g.grab !== null) onDrop(g.grab, g.to);
    }
    draw();
  }
  // The tap may open the panel. Without this the browser's follow-up click lands on whatever button appeared there.
  el.addEventListener('touchend', e => e.preventDefault(), { passive: false });
  el.addEventListener('pointerup', e => end(e, false));
  el.addEventListener('pointercancel', e => end(e, true));
  el.addEventListener('wheel', e => { e.preventDefault(); const p = at(e); zoom(Math.exp(-e.deltaY * 0.0015), p.x, p.y); }, { passive: false });
  el.addEventListener('keydown', e => {
    const move = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] }[e.key];
    if (move) { view = pan(view, ...move); draw(); } else if (e.key === '+' || e.key === '=') zoom(1.25);
    else if (e.key === '-') zoom(0.8); else return;
    e.preventDefault();
  });
  new ResizeObserver(draw).observe(el);
  /** Scrolls so that a map point is in the middle of the screen. */
  function centre(point) {
    if (!view) return;
    const now = screen(M(), point); view = pan(view, el.clientWidth / 2 - now.x, el.clientHeight / 2 - now.y); draw();
  }
  return { draw, zoom, fit, keepCentre, centre };
}
