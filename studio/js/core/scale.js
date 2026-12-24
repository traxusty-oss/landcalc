// The only six scales: paper inches per mile.
export const SCALES = Object.freeze([16, 32, 64, 80, 120, 160]);
export function assertScale(n) {
  if (!SCALES.includes(n)) throw new RangeError('অনুমোদিত ছয়টি স্কেলের একটি বেছে নিন');
  return n;
}
export const feetPerPaperInch = n => 5280 / assertScale(n);
