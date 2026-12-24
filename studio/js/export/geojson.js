// GeoJSON holds real longitude and latitude only. Drawing pixels become geographic
// coordinates solely through two points whose real position the person supplies.
import { distance, signedArea } from '../core/geometry.js';
import { must, checkAbort } from './util.js';
const R = 6378137, RAD = Math.PI / 180;
export const MIN_METRES = 5, MAX_METRES = 10000;

/** controls: two of {x, y (pixels), lat, lon}. A similarity transform (shift, turn, uniform scale). */
export function georeference(controls) {
  const [p, q] = controls ?? [];
  if (!p || !q) throw new Error('দুটি নিয়ন্ত্রণ বিন্দুর অক্ষাংশ ও দ্রাঘিমাংশ দিন।');
  for (const c of [p, q]) if (!(Math.abs(c.lat) <= 85 && Math.abs(c.lon) <= 180 && Number.isFinite(c.x) && Number.isFinite(c.y))) throw new Error('অক্ষাংশ বা দ্রাঘিমাংশ সঠিক নয়।');
  const k = R * RAD, cos = Math.cos(p.lat * RAD);
  const east = (q.lon - p.lon) * k * cos, north = (q.lat - p.lat) * k;
  // pixel y grows downward, northing grows upward
  const u = q.x - p.x, v = -(q.y - p.y), d = u * u + v * v, ground = Math.hypot(east, north);
  if (!d) throw new Error('দুটি আলাদা বিন্দু বেছে নিন।');
  if (!(ground >= MIN_METRES && ground <= MAX_METRES)) throw new Error('দুই নিয়ন্ত্রণ বিন্দুর বাস্তব দূরত্ব ৫ মিটার থেকে ১০ কিলোমিটারের মধ্যে হতে হবে।');
  const a = (east * u + north * v) / d, b = (north * u - east * v) / d;
  return {
    metresPerPx: Math.hypot(a, b),
    forward({ x, y }) { const s = x - p.x, t = -(y - p.y); return [p.lon + (a * s - b * t) / (k * cos), p.lat + (b * s + a * t) / k]; },
    inverse([lon, lat]) {
      const e = (lon - p.lon) * k * cos, n = (lat - p.lat) * k, m = a * a + b * b;
      return { x: p.x + (a * e + b * n) / m, y: p.y - (a * n - b * e) / m };
    }
  };
}
/** How far the GPS scale is from the calibrated scale, as a fraction; null without calibration. */
export function scaleDifference(report, geo) {
  for (const p of report.parcels) for (let i = 0; i < p.rows.length; i++) {
    const r = p.rows[i], s = p.rows[(i + 1) % p.rows.length];
    if (r.lengthFt) return Math.abs(geo.metresPerPx * distance(r, s) / (r.lengthFt * 0.3048) - 1);
  }
  return null;
}
export async function exportGeoJson(report, controls, { signal } = {}) {
  const geo = georeference(controls), used = report.parcels.filter(p => p.rows.length >= 2);
  const features = used.map(p => {
    checkAbort(signal);
    let pts = p.rows;
    const polygon = p.closed && p.valid;
    // RFC 7946: the outer ring runs counter-clockwise (pixel y points down, so the sign is reversed)
    if (polygon && signedArea(pts) > 0) pts = [pts[0], ...pts.slice(1).reverse()];
    const line = pts.map(r => geo.forward(r));
    if (p.closed) line.push(line[0]);
    return {
      type: 'Feature', id: p.id,
      geometry: polygon ? { type: 'Polygon', coordinates: [line] } : { type: 'LineString', coordinates: line },
      properties: { name: p.name, status: p.status, areaSqft: p.areaSqft, perimeterFt: p.perimeterFt, pointNames: pts.map(r => r.name) }
    };
  });
  const doc = {
    type: 'FeatureCollection',
    name: report.name,
    coordinateReferenceSystem: 'OGC:CRS84 (WGS 84, দ্রাঘিমাংশ ও অক্ষাংশ, ডিগ্রি), RFC 7946',
    georeference: {
      method: 'two-point similarity transform', note: 'ব্যবহারকারীর দেওয়া দুটি নিয়ন্ত্রণ বিন্দু থেকে গণনা করা; জরিপ-মানের নয়।',
      controlPoints: controls.map(c => ({ name: c.name ?? '', longitude: c.lon, latitude: c.lat })),
      differenceFromCalibration: scaleDifference(report, geo)
    },
    calibration: report.calibration, exportedAt: report.exportedAt, features
  };
  const blob = new Blob([JSON.stringify(doc)], { type: 'application/geo+json' });
  const back = JSON.parse(await blob.text());
  must(back.features.length === used.length, 'GeoJSON জমির সংখ্যা');
  back.features.forEach((f, i) => {
    const ring = f.geometry.type === 'Polygon' ? f.geometry.coordinates[0] : f.geometry.coordinates, p = used[i];
    must(ring.length === p.rows.length + (p.closed ? 1 : 0), 'GeoJSON বিন্দুর সংখ্যা');
    const home = new Map(p.rows.map(r => [r.name + '|' + Math.round(r.x) + '|' + Math.round(r.y), r]));
    f.properties.pointNames.forEach((name, j) => { const q = geo.inverse(ring[j]); must(home.has(name + '|' + Math.round(q.x) + '|' + Math.round(q.y)), 'GeoJSON স্থানাঙ্ক'); });
  });
  return blob;
}
