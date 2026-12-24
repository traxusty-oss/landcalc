// Draws the drawing and the parcels onto any canvas. Works in original pixels, oriented as on screen.
import { matrix, orient, mapCorners } from '../map/transform.js';
import { feetPerPx } from '../core/calibration.js';
import { distance } from '../core/geometry.js';
import { ends, DEFAULT_STYLE } from '../core/model.js';
import { fromFeet, formatBn } from '../core/units.js';

export const FONT = '"Noto Sans Bengali", "BhumiSans", sans-serif';
export const font = (size, bold) => `${bold ? '600 ' : ''}${size}px ${FONT}`;
let loading;
/** Bangla must be ready before anything is drawn. Uses the web font when online, the bundled one always. */
export const loadFonts = () => loading ??= (async () => {
  const face = new FontFace('BhumiSans', `url(${new URL('../../vendor/fonts/FreeSans.ttf', import.meta.url)})`);
  try { document.fonts.add(await face.load()); } catch { loading = null; throw new Error('বাংলা ফন্ট লোড হয়নি।'); }
  await Promise.race([
    Promise.all(['400', '600'].map(w => document.fonts.load(`${w} 16px "Noto Sans Bengali"`, 'বাংলা'))).catch(() => {}),
    new Promise(ok => setTimeout(ok, 2000))
  ]);
})();

export function contentBounds(project, parcels, withDrawing) {
  const m = matrix(project.map);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = p => { const q = orient(m, p); x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); };
  for (const p of parcels) p.points.forEach(add);
  if (withDrawing && project.map) mapCorners(project.map).forEach(add);
  if (x0 > x1) return { x: 0, y: 0, w: 1, h: 1 };
  return { x: x0, y: y0, w: Math.max(x1 - x0, 1), h: Math.max(y1 - y0, 1) };
}
/** Keeps labels from covering each other: a label is drawn only where its box is still free. */
function occupancy() {
  const cells = new Map(), C = 64;
  return (x, y, w, h) => {
    const keys = [];
    for (let i = Math.floor(x / C); i <= Math.floor((x + w) / C); i++) for (let j = Math.floor(y / C); j <= Math.floor((y + h) / C); j++) keys.push(i + ',' + j);
    if (keys.some(k => cells.get(k)?.some(b => x < b[0] + b[2] && b[0] < x + w && y < b[1] + b[3] && b[1] < y + h))) return false;
    for (const k of keys) (cells.get(k) ?? cells.set(k, []).get(k)).push([x, y, w, h]);
    return true;
  };
}
/**
 * rect: target area in canvas pixels; s: size of text and lines.
 * Returns how many point names and side lengths did not fit (all values are in the tables).
 */
export function drawMap(ctx, { project, report, image, rect, s = 1, drawing = true, labels = true, lengths = true, only = null }) {
  const parcels = only ? project.parcels.filter(p => p.id === only) : project.parcels;
  const layer = id => project.layers.find(l => l.id === id), show = id => layer(id).visible !== false;
  const style = id => ({ ...DEFAULT_STYLE[id], ...layer(id).style });
  const withImage = !!(drawing && image && project.map && show('map'));
  // one parcel's map is zoomed to that parcel, with some of its surroundings
  const b = contentBounds(project, parcels, withImage && !only), pad = (only ? 60 : 24) * s;
  const k = Math.min((rect.w - 2 * pad) / b.w, (rect.h - 2 * pad) / b.h);
  const ox = rect.x + (rect.w - b.w * k) / 2 - b.x * k, oy = rect.y + (rect.h - b.h * k) / 2 - b.y * k;
  const m = matrix(project.map), at = p => { const q = orient(m, p); return { x: q.x * k + ox, y: q.y * k + oy }; };
  const free = occupancy();
  let hidden = 0, hiddenLengths = 0;
  ctx.save();
  ctx.beginPath(); ctx.rect(rect.x, rect.y, rect.w, rect.h); ctx.clip();
  if (withImage) {
    const c = project.map.view.crop ?? { x: 0, y: 0, w: project.map.widthPx, h: project.map.heightPx };
    const r = image.width / project.map.widthPx, ry = image.height / project.map.heightPx;
    ctx.save();
    ctx.transform(m.a * k, m.b * k, m.c * k, m.d * k, m.e * k + ox, m.f * k + oy);
    ctx.globalAlpha = project.map.view.opacity; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, c.x * r, c.y * ry, c.w * r, c.h * ry, c.x, c.y, c.w, c.h);
    ctx.restore();
  }
  const text = (t, x, y, size, color, force) => {
    ctx.font = font(size); const w = ctx.measureText(t).width;
    if (!free(x, y - size, w, size * 1.3) && !force) return false;
    // a light edge keeps the text readable on top of the drawing
    ctx.lineJoin = 'round'; ctx.lineWidth = 3 * s; ctx.strokeStyle = '#ffffff'; ctx.strokeText(t, x, y); ctx.fillStyle = color; ctx.fillText(t, x, y);
    return true;
  };
  const feet = feetPerPx(project.calibration, project.scale), pointStyle = style('points'), line = style('boundary'), labelStyle = style('labels');
  for (const parcel of parcels) {
    const pts = parcel.points.map(at);
    if (!pts.length) continue;
    ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
    if (parcel.closed) ctx.closePath();
    ctx.strokeStyle = ctx.fillStyle = line.color || parcel.color; ctx.lineWidth = line.width * s;
    if (show('boundary')) { if (parcel.closed) { ctx.globalAlpha = 0.12; ctx.fill(); ctx.globalAlpha = 1; } ctx.stroke(); }
    if (show('points')) {
      ctx.fillStyle = pointStyle.color || parcel.color;
      const z = Math.min(pointStyle.size * s, pts.length > 500 ? 2.5 * s : Infinity);
      ctx.beginPath();
      for (const p of pts) {
        if (pointStyle.shape === 'circle') { ctx.moveTo(p.x + z, p.y); ctx.arc(p.x, p.y, z, 0, 2 * Math.PI); }
        else if (pointStyle.shape === 'square') ctx.rect(p.x - z, p.y - z, 2 * z, 2 * z);
        else { ctx.moveTo(p.x, p.y - 1.4 * z); ctx.lineTo(p.x + 1.4 * z, p.y); ctx.lineTo(p.x, p.y + 1.4 * z); ctx.lineTo(p.x - 1.4 * z, p.y); ctx.closePath(); }
      }
      ctx.fill();
    }
  }
  for (const parcel of parcels) {
    const pts = parcel.points.map(at), info = report.parcels.find(p => p.id === parcel.id);
    if (!show('labels')) break;
    if (labels) pts.forEach((p, i) => { if (!text(info.rows[i].name, p.x + 6 * s, p.y - 6 * s, labelStyle.size * s, labelStyle.color || '#12223a')) hidden++; });
    if (lengths) info.rows.forEach((r, i) => {
      if (r.length === null) return;
      const q = pts[(i + 1) % pts.length], t = `${formatBn(r.length)} ${report.unitName}`, size = 11 * s;
      ctx.font = font(size);
      const w = ctx.measureText(t).width;
      if (distance(pts[i], q) < w * 0.8 || !text(t, (pts[i].x + q.x) / 2 - w / 2, (pts[i].y + q.y) / 2 + size / 3, size, '#7a2e0e')) hiddenLengths++;
    });
  }
  // name and area go on two short lines; if the middle is taken, a little above or below is tried
  if (show('labels')) for (const parcel of parcels) {
    const info = report.parcels.find(p => p.id === parcel.id), pts = parcel.points.map(at);
    if (info.areaSqft === null) continue;
    const cx = pts.reduce((a, p) => a + p.x, 0) / pts.length, cy = pts.reduce((a, p) => a + p.y, 0) / pts.length, size = 13 * s;
    const lines = [info.name, `${formatBn(info.areas.shotok, 3)} শতক`];
    ctx.font = font(size, true);
    const widths = lines.map(t => ctx.measureText(t).width), w = Math.max(...widths);
    const dy = [0, 2, -2, 4, -4].map(n => n * size).find(d => free(cx - w / 2, cy + d - size, w, size * 2.6));
    lines.forEach((t, i) => text(t, cx - widths[i] / 2, cy + (dy ?? 0) + i * size * 1.3, size, '#0b3d24', true));
  }
  if (show('measure')) for (const l of project.measureLines) {
    const e = ends(project, l), p = at(e.a), q = at(e.b), { color, dash } = style('measure');
    ctx.strokeStyle = color; ctx.lineWidth = 2 * s; ctx.setLineDash(dash === 'dashed' ? [8 * s, 5 * s] : []);
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke(); ctx.setLineDash([]);
    if (feet !== null) text(`${formatBn(fromFeet(distance(e.a, e.b) * feet, report.unit))} ${report.unitName}`, (p.x + q.x) / 2 + 6 * s, (p.y + q.y) / 2 - 6 * s, 11 * s, color, true);
  }
  if (show('annotation')) for (const t of project.annotations) {
    const p = at(t), a = { ...style('annotation'), ...Object.fromEntries(Object.entries(t).filter(([, v]) => v !== '')) };
    text(t.text, p.x, p.y, a.size * s, a.color, true);
  }
  ctx.restore();
  return { names: hidden, lengths: hiddenLengths };
}
