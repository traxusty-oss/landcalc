// View-only orientation of the background: flip, then rotate, about the image centre. Lengths are preserved.
export const DEFAULT_VIEW = Object.freeze({ rotation: 0, flipX: false, flipY: false, crop: null, opacity: 1 });
export function matrix(map) {
  if (!map) return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
  const { rotation, flipX, flipY } = map.view, t = rotation * Math.PI / 180;
  const snap = v => Math.abs(v - Math.round(v)) < 1e-12 ? Math.round(v) : v;
  const cos = snap(Math.cos(t)), sin = snap(Math.sin(t)), sx = flipX ? -1 : 1, sy = flipY ? -1 : 1;
  const a = cos * sx, b = sin * sx, c = -sin * sy, d = cos * sy, cx = map.widthPx / 2, cy = map.heightPx / 2;
  return { a, b, c, d, e: cx - a * cx - c * cy, f: cy - b * cx - d * cy };
}
export const orient = (m, p) => ({ x: m.a * p.x + m.c * p.y + m.e, y: m.b * p.x + m.d * p.y + m.f });
export function unorient(m, q) {
  const x = q.x - m.e, y = q.y - m.f, det = m.a * m.d - m.b * m.c;
  return { x: (m.d * x - m.c * y) / det, y: (m.a * y - m.b * x) / det };
}
export function cropFrom(map, corners) {
  const xs = corners.map(p => p.x), ys = corners.map(p => p.y);
  const x = Math.max(0, Math.floor(Math.min(...xs))), y = Math.max(0, Math.floor(Math.min(...ys)));
  const w = Math.min(map.widthPx, Math.ceil(Math.max(...xs))) - x, h = Math.min(map.heightPx, Math.ceil(Math.max(...ys))) - y;
  return w >= 20 && h >= 20 ? { x, y, w, h } : null;
}
export function mapCorners(map) {
  const { x, y, w, h } = map.view.crop ?? { x: 0, y: 0, w: map.widthPx, h: map.heightPx };
  return [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
}
