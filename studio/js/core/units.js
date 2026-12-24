export const LENGTH_FT = Object.freeze({ inch: 1 / 12, foot: 1, yard: 3, meter: 1 / 0.3048, kilometer: 1000 / 0.3048, mile: 5280 });
export const UNIT_PROFILES = Object.freeze({
  standard720: Object.freeze({ kathaSqft: 720, bighaSqft: 14400 }),
  shotok33: Object.freeze({ kathaSqft: 33 * 435.6 / 20, bighaSqft: 33 * 435.6 })
});
export function areaFactors(profile = UNIT_PROFILES.standard720) {
  for (const k of ['kathaSqft', 'bighaSqft'])
    if (!(Number.isFinite(profile[k]) && profile[k] > 0)) throw new RangeError('কাঠা ও বিঘার মান শূন্যের বেশি হতে হবে');
  return { sqft: 1, sqm: 1 / (0.3048 * 0.3048), shotok: 435.6, katha: profile.kathaSqft, bigha: profile.bighaSqft, acre: 43560 };
}
function factor(table, unit) {
  if (!Object.hasOwn(table, unit)) throw new RangeError('অচেনা একক: ' + unit);
  return table[unit];
}
export const fromFeet = (ft, unit) => ft / factor(LENGTH_FT, unit);
export const toFeet = (v, unit) => v * factor(LENGTH_FT, unit);
export const fromSqft = (sqft, unit, profile) => sqft / factor(areaFactors(profile), unit);
export const pointLabel = i => 'প' + (i + 1).toLocaleString('bn-BD', { useGrouping: false });
export const formatBn = (v, digits = 2) => v.toLocaleString('bn-BD', { maximumFractionDigits: digits });
/** Accepts Bengali or English digits; anything else is NaN. */
export function toNumber(text) {
  const s = String(text).replace(/[০-৯]/g, c => c.charCodeAt(0) - 0x9e6).trim();
  return /^-?(\d+(\.\d*)?|\.\d+)$/.test(s) ? Number(s) : NaN;
}
export const isProfile = p => Object.values(UNIT_PROFILES).some(u => p?.kathaSqft === u.kathaSqft && p?.bighaSqft === u.bighaSqft);

/** bn-BD date and time; the locale writes AM/PM in Latin letters, so those are put in Bangla. */
export const bnDateTime = (at, timeOnly) => new Date(at)[timeOnly ? 'toLocaleTimeString' : 'toLocaleString']('bn-BD').replace(/AM/i, 'পূর্বাহ্ণ').replace(/PM/i, 'অপরাহ্ণ');
