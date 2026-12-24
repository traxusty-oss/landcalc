// The one set of numbers every export format uses. Read-only: built from a checked copy of the project.
import { measureParcel } from '../core/measure.js';
import { areaFactors, fromFeet, fromSqft, pointLabel } from '../core/units.js';
import { ERRORS } from '../tools/editor.js';

export const UNIT_NAMES = Object.freeze({ inch: 'ইঞ্চি', foot: 'ফুট', yard: 'গজ', meter: 'মিটার', kilometer: 'কিলোমিটার', mile: 'মাইল' });
export const AREA_NAMES = Object.freeze({ sqft: 'বর্গফুট', sqm: 'বর্গমিটার', shotok: 'শতক', katha: 'কাঠা', bigha: 'বিঘা', acre: 'একর' });

export function buildReport(project, { unit = 'foot', now = new Date() } = {}) {
  if (!Object.hasOwn(UNIT_NAMES, unit)) unit = 'foot';
  const cal = project.calibration, profile = project.settings.unitProfile;
  const calibration = !cal ? 'ক্যালিব্রেশন নেই: বাস্তব দৈর্ঘ্য ও ক্ষেত্রফল দেওয়া হয়নি'
    : `${cal.method === 'known-distance' ? 'জানা দূরত্ব' : 'স্কেল ও ডিপিআই'}: ${cal.verified ? 'যাচাইকৃত' : 'যাচাই হয়নি, মাপ আনুমানিক'}`;
  const parcels = project.parcels.map(parcel => {
    const m = measureParcel(parcel, project.scale, cal), n = parcel.points.length;
    const name = i => parcel.points[i].name || pointLabel(i);
    const rows = parcel.points.map((p, i) => {
      const side = parcel.closed ? n > 1 : i < n - 1, ft = side && m.sidesFt ? m.sidesFt[i] : null, angle = m.angles?.[i] ?? null;
      return {
        no: i + 1, name: name(i), x: p.x, y: p.y, next: side ? name((i + 1) % n) : '',
        lengthFt: ft, length: ft === null ? null : fromFeet(ft, unit),
        angle, kind: angle === null ? '' : angle > 180 ? 'রিফ্লেক্স' : 'অভ্যন্তরীণ'
      };
    });
    const areas = m.areaSqft === null ? null : Object.fromEntries(Object.keys(areaFactors(profile)).map(k => [k, fromSqft(m.areaSqft, k, profile)]));
    return {
      id: parcel.id, name: parcel.name, color: parcel.color, closed: parcel.closed, valid: m.check.valid,
      status: !parcel.closed ? 'সীমানা খোলা' : m.check.valid ? 'বন্ধ ও বৈধ' : 'ত্রুটি: ' + ERRORS[m.check.code],
      perimeterFt: parcel.closed ? m.perimeterFt : null,
      perimeter: parcel.closed && m.perimeterFt !== null ? fromFeet(m.perimeterFt, unit) : null,
      areaSqft: m.areaSqft, areas, rows
    };
  });
  return {
    name: project.name, id: project.id, createdAt: project.createdAt, updatedAt: project.updatedAt, exportedAt: now.toISOString(),
    scale: project.scale, mapFile: project.map?.fileName ?? '', sha256: project.map?.sha256 ?? '',
    calibration, unit, unitName: UNIT_NAMES[unit], bighaSqft: profile.bighaSqft,
    pointCount: parcels.reduce((s, p) => s + p.rows.length, 0), parcels
  };
}

/** Problems to show before exporting. Errors stop the export; warnings are written into the report. */
export function preflight(report, { hasMap = false, assetOk = true } = {}) {
  const errors = [], warnings = [];
  if (!report.pointCount) errors.push('কোনো জমির বিন্দু নেই, তাই এক্সপোর্ট করার কিছু নেই।');
  if (report.calibration.startsWith('ক্যালিব্রেশন নেই') || report.calibration.includes('যাচাই হয়নি')) warnings.push(report.calibration);
  for (const p of report.parcels) if (!p.closed || !p.valid) warnings.push(`${p.name}: ${p.status} (ক্ষেত্রফল দেওয়া হবে না)`);
  if (hasMap && !assetOk) warnings.push('মূল নকশার ফাইল পাওয়া যায়নি বা SHA-256 মেলে না। ছবি ছাড়া এক্সপোর্ট হবে।');
  return { errors, warnings };
}
