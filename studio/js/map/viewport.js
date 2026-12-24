// screen = world * k + (x, y). World units are original-image pixels.
export const MIN_ZOOM = 0.02, MAX_ZOOM = 40;
export const toWorld = (v, sx, sy) => ({ x: (sx - v.x) / v.k, y: (sy - v.y) / v.k });
export const pan = (v, dx, dy) => ({ k: v.k, x: v.x + dx, y: v.y + dy });
export function zoomAt(v, factor, sx, sy) {
  const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.k * factor)), w = toWorld(v, sx, sy);
  return { k, x: sx - w.x * k, y: sy - w.y * k };
}
