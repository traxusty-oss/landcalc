import { createPoint, createParcel } from '../core/model.js';
import { validatePolygon } from '../core/geometry.js';
export const COLORS = ['#0d7a4e', '#c2410c', '#1d4ed8', '#a21caf', '#b45309', '#be123c'];
export const ERRORS = {
  TOO_FEW: 'সীমানা বন্ধ করতে অন্তত ৩টি বিন্দু লাগবে।',
  DUPLICATE: 'একই জায়গায় দুটি বিন্দু আছে।',
  ZERO_LENGTH: 'একটি বাহুর দৈর্ঘ্য শূন্য।',
  DEGENERATE: 'সব বিন্দু এক সরলরেখায়, তাই কোনো ক্ষেত্র তৈরি হয় না।',
  OVERLAP: 'পাশাপাশি দুটি বাহু একটির ওপর আরেকটি পড়েছে।',
  SELF_INTERSECTION: 'সীমানার রেখা নিজেকে ছেদ করেছে।'
};
export const parcelCommand = p => ({ type: 'parcel.add', index: p.parcels.length, parcel: createParcel('জমি ' + (p.parcels.length + 1).toLocaleString('bn-BD'), COLORS[p.parcels.length % COLORS.length]) });
/** Returns a command, or null when the spot already has a point or the boundary is closed. */
export function addPointCommand(parcel, at) {
  const point = createPoint(at.x, at.y);
  if (parcel.closed || parcel.points.some(q => q.x === point.x && q.y === point.y)) return null;
  return { type: 'point.add', parcelId: parcel.id, index: parcel.points.length, point };
}
export function closeBoundary(parcel) {
  const check = validatePolygon(parcel.points);
  return check.valid ? { command: { type: 'parcel.patch', parcelId: parcel.id, from: { closed: false }, to: { closed: true } } } : { error: ERRORS[check.code] };
}
export function moveCommand(parcel, index, to) {
  const from = parcel.points[index], next = createPoint(to.x, to.y);
  return { type: 'point.move', parcelId: parcel.id, index, from: { x: from.x, y: from.y }, to: { x: next.x, y: next.y } };
}
/** Removing a point from a 3-point closed boundary also reopens it, as two commands. */
export function removeCommands(parcel, index) {
  const list = [{ type: 'point.remove', parcelId: parcel.id, index, point: parcel.points[index] }];
  if (parcel.closed && parcel.points.length <= 3) list.unshift({ type: 'parcel.patch', parcelId: parcel.id, from: { closed: true }, to: { closed: false } });
  return list;
}
export function nearestPoint(points, at, radius) {
  let best = -1, d = radius;
  points.forEach((p, i) => { const n = Math.hypot(p.x - at.x, p.y - at.y); if (n <= d) { d = n; best = i; } });
  return best;
}
/** A tap closes only when it is clearly on the first point, so dense boundaries are not closed early. */
export function closesAt(points, at, radius) {
  if (points.length < 3) return false;
  const gap = p => Math.hypot(p.x - at.x, p.y - at.y), first = gap(points[0]);
  return first <= radius && first < gap(points.at(-1)) / 2;
}
export const parsePointNumber = text => Number(text.replace(/[০-৯]/g, c => c.charCodeAt(0) - 0x9e6).replace(/[^0-9]/g, ''));
