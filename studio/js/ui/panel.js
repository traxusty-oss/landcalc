import { formatBn, pointLabel, fromSqft, fromFeet } from '../core/units.js';
import { ERRORS } from '../tools/editor.js';
export const PAGE_SIZE = 50;
const LENGTHS = { inch: 'ইঞ্চি', foot: 'ফুট', yard: 'গজ', meter: 'মিটার', kilometer: 'কিলোমিটার', mile: 'মাইল' };
/** Where the fault is, using the point names shown in the table. */
function where(check, names) {
  const n = names.length;
  const at = i => names[i].name || pointLabel(i), side = i => `${at(i)}–${at((i + 1) % n)}`;
  return check.edges ? ` (বাহু ${check.edges.map(side).join(' ও ')})` : check.points ? ` (বিন্দু ${check.points.map(at).join(' ও ')})` : '';
}
export function renderPanel($, parcel, result, page, selected, project) {
  const n = parcel?.points.length ?? 0;
  $('count').textContent = `বিন্দু ${formatBn(n)}টি, বাহু ${formatBn(parcel?.closed ? n : Math.max(n - 1, 0))}টি`;
  $('state').textContent = !parcel ? 'আঁকা শুরু করতে "আঁকুন" বেছে নকশায় চাপ দিন।'
    : !parcel.closed ? 'সীমানা খোলা আছে।' : result.check.valid ? 'সীমানা বন্ধ ও বৈধ।' : 'ত্রুটি: ' + ERRORS[result.check.code] + where(result.check, parcel.points);
  const px = result?.px ?? [];
  const feet = result?.sidesFt, cal = project.calibration;
  // the length unit is a viewing choice, kept per browser and not part of the project
  const unit = Object.hasOwn(LENGTHS, $('lengthUnit').value) ? $('lengthUnit').value : 'foot';
  const length = ft => `${formatBn(fromFeet(ft, unit), unit === 'kilometer' || unit === 'mile' ? 6 : 2)} ${LENGTHS[unit]}`;
  $('perimeter').textContent = parcel?.closed && feet ? length(result.perimeterFt) : '—';
  $('calWarn').textContent = !cal ? 'ক্যালিব্রেশন যুক্ত হয়নি, তাই বাস্তব দৈর্ঘ্য ও ক্ষেত্রফল দেখানো হচ্ছে না।' : cal.verified ? '' : 'মাপ যাচাই হয়নি, আনুমানিক ধরুন।';
  const areas = $('areas'); areas.textContent = '';
  const profile = project.settings.unitProfile, area = result?.areaSqft;
  $('profile').value = profile.bighaSqft === 14400 ? 'standard720' : 'shotok33';
  if (area != null) for (const [unit, name] of [['sqft', 'বর্গফুট'], ['sqm', 'বর্গমিটার'], ['shotok', 'ডেসিমেল (শতক)'], ['katha', 'কাঠা'], ['bigha', 'বিঘা'], ['acre', 'একর']]) {
    const tr = areas.insertRow(); tr.insertCell().textContent = unit === 'bigha' || unit === 'katha' ? `${name} (${profile.bighaSqft === 14400 ? 'A' : 'B'})` : name; tr.insertCell().textContent = formatBn(fromSqft(area, unit, profile), 4);
  }
  const pages = Math.max(1, Math.ceil(n / PAGE_SIZE));
  page = Math.min(page, pages - 1);
  const body = $('rows'); body.textContent = '';
  for (let i = page * PAGE_SIZE; i < Math.min(n, (page + 1) * PAGE_SIZE); i++) {
    const tr = body.insertRow(), p = parcel.points[i];
    tr.dataset.index = i; if (i === selected) tr.className = 'picked';
    const b = document.createElement('button'); b.textContent = p.name || pointLabel(i);
    const end = px[i] === undefined ? '' : ` (${p.name || pointLabel(i)}–${parcel.points[(i + 1) % n].name || pointLabel((i + 1) % n)})`; tr.insertCell().append(b);
    for (const t of [px[i] !== undefined && feet ? length(feet[i]) + end : '—', result.angles ? formatBn(result.angles[i]) + '°' + (result.angles[i] > 180 ? ' (রিফ্লেক্স)' : '') : '—', `${formatBn(p.x, 1)}, ${formatBn(p.y, 1)}`]) tr.insertCell().textContent = t;
  }
  $('pageInfo').textContent = `পাতা ${formatBn(page + 1)} / ${formatBn(pages)}`;
  $('prev').disabled = page === 0; $('next').disabled = page >= pages - 1;
  return page;
}
