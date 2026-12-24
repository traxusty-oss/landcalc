import { feetPerPaperInch } from './scale.js';
import { distance } from './geometry.js';
// Two independent methods, both measured in original-image pixels (so view rotation, flip and crop never matter):
//  known-distance: ground feet per pixel, fixed by real measurements. The map scale does not enter.
//  scale-dpi:      paper inches per pixel; the selected map scale turns it into ground feet.
export const TOLERANCE = 0.01, MIN_REFERENCE_PX = 10;
const positive = v => { if (!(Number.isFinite(v) && v > 0)) throw new RangeError('মান শূন্যের বেশি হতে হবে'); return v; };

export function fromDpi(dpi, source = 'dpi') {
  return { method: 'scale-dpi', source, inchPerPx: 1 / positive(dpi), verified: false };
}
function solve(references) {
  if (!Array.isArray(references) || !references.length) throw new RangeError('অন্তত একটি পরিচিত দূরত্ব দিন');
  const rows = references.map(({ a, b, feet }) => {
    const px = distance(a, b);
    if (!(px >= MIN_REFERENCE_PX)) throw new RangeError('দুই বিন্দু আরও দূরে নিন');
    if (![a.x, a.y, b.x, b.y].every(Number.isFinite)) throw new RangeError('বিন্দুর স্থানাঙ্ক সঠিক নয়');
    return { a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y }, feet: positive(feet), px };
  });
  // least squares for feet = k * px
  const k = rows.reduce((s, r) => s + r.px * r.feet, 0) / rows.reduce((s, r) => s + r.px * r.px, 0);
  return { k, rows };
}
export const MIN_VERIFY_PX = 100, MIN_ANGLE = 30, NEAR = 0.1;
export const ISSUES = Object.freeze({
  COUNT: 'অন্তত দুটি রেফারেন্স লাগবে (আরেকটি দিন)', SHORT: 'প্রতিটি রেখা অন্তত ১০০ পিক্সেল হতে হবে',
  DUPLICATE: 'একই বা প্রায় একই রেখা দুবার আছে', ANGLE: 'দুটি রেখার দিকে অন্তত ৩০° পার্থক্য লাগবে',
  DIFF: 'রেফারেন্সের মধ্যে পার্থক্য ১%-এর বেশি'
});
export const symmetricDiff = (x, y) => Math.abs(x - y) / ((x + y) / 2);
/** Direction of an undirected line in the source image, 0 to 180 degrees. */
export const direction = ({ a, b }) => (Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI + 360) % 180;
const between = (r, s) => { const d = Math.abs(direction(r) - direction(s)); return Math.min(d, 180 - d); };
// Near-duplicate: both ends within 10% of the shorter length, in either order.
const nearSame = (r, s) => {
  const lim = NEAR * Math.min(distance(r.a, r.b), distance(s.a, s.b));
  return [[s.a, s.b], [s.b, s.a]].some(([a, b]) => distance(r.a, a) <= lim && distance(r.b, b) <= lim);
};
export function analyse(references) {
  const pairs = [];
  references.forEach((r, i) => references.slice(i + 1).forEach((s, n) => pairs.push({
    i, j: i + 1 + n, diff: symmetricDiff(r.feet / distance(r.a, r.b), s.feet / distance(s.a, s.b)), angle: between(r, s), duplicate: nearSame(r, s)
  })));
  const issues = [];
  if (references.length < 2) issues.push('COUNT');
  if (references.some(r => distance(r.a, r.b) < MIN_VERIFY_PX - 1e-9)) issues.push('SHORT');
  if (pairs.some(p => p.duplicate)) issues.push('DUPLICATE');
  if (pairs.length && !pairs.some(p => p.angle >= MIN_ANGLE - 1e-9)) issues.push('ANGLE');
  if (pairs.some(p => p.diff > TOLERANCE + 1e-12)) issues.push('DIFF');
  return { pairs, issues };
}
export function fromReferences(references) {
  const { k, rows } = solve(references);
  const errors = rows.map(r => (r.px * k - r.feet) / r.feet);
  const maxError = Math.max(...errors.map(Math.abs)), { issues } = analyse(rows), consistent = !issues.includes('DIFF');
  return {
    method: 'known-distance', rule: 2, feetPerPx: k,
    references: rows.map(({ a, b, feet }) => ({ a, b, feet })),
    errors, maxError, consistent,
    verified: !issues.length
  };
}
export const fromKnownDistance = (a, b, feet) => fromReferences([{ a, b, feet }]);

const same = (x, y) => Number.isFinite(x) && Math.abs(x - y) <= 1e-9 * Math.max(1, Math.abs(y));
/** For stored or imported data. Everything derived is recomputed from the references; any disagreement is refused. */
export function validateCalibration(cal) {
  const mismatch = () => { throw new RangeError('ক্যালিব্রেশনের তথ্য মেলে না'); };
  if (cal?.method === 'scale-dpi') {
    positive(cal.inchPerPx);
    if (cal.verified !== false) mismatch(); // DPI is never a ground measurement
  } else if (cal?.method === 'known-distance') {
    const real = fromReferences(cal.references);
    if (!(Math.abs(positive(cal.feetPerPx) - real.feetPerPx) <= real.feetPerPx * 1e-9)) mismatch();
    if (!Array.isArray(cal.errors) || cal.errors.length !== real.errors.length || !real.errors.every((e, i) => same(cal.errors[i], e))) mismatch();
    if (cal.verified === true && !real.verified) throw new RangeError('যাচাইকৃত দাবিটি বর্তমান নিয়মে টেকে না: ' + analyse(real.references).issues.map(c => ISSUES[c]).join('; '));
    // Records from before rule 2 defined "consistent" differently; an unverified one is still readable.
    if (!same(cal.maxError, real.maxError) || cal.verified !== real.verified || (cal.rule === 2 && cal.consistent !== real.consistent)) mismatch();
  } else throw new RangeError('অচেনা ক্যালিব্রেশন পদ্ধতি');
  return cal;
}
export function feetPerPx(cal, scale) {
  if (!cal) return null;
  if (cal.method === 'known-distance') return positive(cal.feetPerPx);
  if (cal.method === 'scale-dpi') return positive(cal.inchPerPx) * feetPerPaperInch(scale);
  throw new RangeError('অচেনা ক্যালিব্রেশন পদ্ধতি');
}
/** Does the selected scale plus DPI agree with what was measured on the ground? */
export function crossCheck(known, dpiCal, scale, tolerance = 0.02) {
  if (known?.method !== 'known-distance' || dpiCal?.method !== 'scale-dpi') throw new RangeError('দুই পদ্ধতির ফল দিন');
  const deviation = Math.abs(feetPerPx(dpiCal, scale) - known.feetPerPx) / known.feetPerPx;
  return { deviation, consistent: deviation <= tolerance };
}
/** Horizontal against vertical references: flags uneven stretch. */
export function checkDistortion(calX, calY, tolerance = TOLERANCE) {
  const deviation = Math.abs(calX.feetPerPx - calY.feetPerPx) / calY.feetPerPx;
  return { deviation, distorted: deviation > tolerance };
}
