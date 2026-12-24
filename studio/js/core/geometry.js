// Points are {x,y} in original-image pixels. Coordinates are snapped to 1/1000 px
// so that orientation tests (and therefore crossing detection) are exact.
const GRID = 1000, LIMIT = 1e9;
export function snap(v) {
  if (!Number.isFinite(v) || Math.abs(v) > LIMIT) throw new RangeError('অবৈধ স্থানাঙ্ক');
  return Math.round(v * GRID) / GRID;
}
const toGrid = p => ({ x: Math.round(snap(p.x) * GRID), y: Math.round(snap(p.y) * GRID) });

function orient(a, b, c) { // exact sign on integer grid points
  const l = (b.x - a.x) * (c.y - a.y), r = (b.y - a.y) * (c.x - a.x);
  if (Math.abs(l - r) > (Math.abs(l) + Math.abs(r)) * 1e-15) return Math.sign(l - r);
  const B = BigInt, e = B(b.x - a.x) * B(c.y - a.y) - B(b.y - a.y) * B(c.x - a.x);
  return e > 0n ? 1 : e < 0n ? -1 : 0;
}
const within = (a, b, p) => p.x >= Math.min(a.x, b.x) && p.x <= Math.max(a.x, b.x) && p.y >= Math.min(a.y, b.y) && p.y <= Math.max(a.y, b.y);
function touches(a, b, c, d) {
  const o1 = orient(a, b, c), o2 = orient(a, b, d), o3 = orient(c, d, a), o4 = orient(c, d, b);
  if (o1 * o2 < 0 && o3 * o4 < 0) return true;
  return (!o1 && within(a, b, c)) || (!o2 && within(a, b, d)) || (!o3 && within(c, d, a)) || (!o4 && within(c, d, b));
}

export function signedArea(pts) { // shoelace about first vertex, compensated sum
  let sum = 0, comp = 0;
  const o = pts[0];
  for (let i = 1; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1];
    const t = (a.x - o.x) * (b.y - o.y) - (b.x - o.x) * (a.y - o.y), s = sum + t;
    comp += Math.abs(sum) >= Math.abs(t) ? (sum - s) + t : (t - s) + sum;
    sum = s;
  }
  return (sum + comp) / 2;
}
export const distance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
export const sideLengths = (pts, closed = true) =>
  pts.slice(0, closed ? pts.length : -1).map((p, i) => distance(p, pts[(i + 1) % pts.length]));
export const perimeter = (pts, closed = true) => sideLengths(pts, closed).reduce((s, v) => s + v, 0);

/** Returns {valid:true} or {valid:false, code, edges|points} */
export function validatePolygon(points) {
  const n = points.length;
  if (n < 3) return { valid: false, code: 'TOO_FEW' };
  const p = points.map(toGrid), seen = new Map();
  for (let i = 0; i < n; i++) {
    const k = p[i].x + ',' + p[i].y;
    if (seen.has(k)) {
      const j = seen.get(k);
      return { valid: false, code: i - j === 1 || (j === 0 && i === n - 1) ? 'ZERO_LENGTH' : 'DUPLICATE', points: [j, i] };
    }
    seen.set(k, i);
  }
  if (p.every(q => !orient(p[0], p[1], q))) return { valid: false, code: 'DEGENERATE' };
  const edges = p.map((a, i) => {
    const b = p[(i + 1) % n];
    return { i, a, b, min: Math.min(a.x, b.x), max: Math.max(a.x, b.x) };
  });
  for (let i = 0; i < n; i++) { // neighbouring sides must not fold back on each other
    const a = p[(i + n - 1) % n], v = p[i], b = p[(i + 1) % n];
    if (!orient(a, v, b) && (within(a, v, b) || within(v, b, a)))
      return { valid: false, code: 'OVERLAP', edges: [(i + n - 1) % n, i] };
  }
  edges.sort((u, v) => u.min - v.min); // sweep in x: skip pairs that cannot meet
  for (let s = 0; s < n; s++) for (let t = s + 1; t < n && edges[t].min <= edges[s].max; t++) {
    const e = edges[s], f = edges[t], gap = Math.abs(e.i - f.i);
    if (gap === 1 || gap === n - 1) continue;
    if (touches(e.a, e.b, f.a, f.b)) return { valid: false, code: 'SELF_INTERSECTION', edges: [e.i, f.i].sort((x, y) => x - y) };
  }
  return { valid: true };
}

/** Internal angles in degrees, for a valid simple polygon (reflex angles > 180). */
export function internalAngles(pts) {
  const n = pts.length, s = Math.sign(signedArea(pts));
  return pts.map((v, i) => {
    const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n];
    const ux = v.x - a.x, uy = v.y - a.y, wx = b.x - v.x, wy = b.y - v.y;
    return (Math.PI - s * Math.atan2(ux * wy - uy * wx, ux * wx + uy * wy)) * 180 / Math.PI;
  });
}
