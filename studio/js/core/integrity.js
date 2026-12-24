// Read-only data check. Nothing here changes or deletes stored data.
import { LAYERS, SCHEMA_VERSION } from './model.js';
import { checkProject } from './transfer.js';
import { bnDateTime } from './units.js';

const SAFE = 'কিছু মুছবেন না। সর্বশেষ সুস্থ ব্যাকআপ বা সম্পূর্ণ এক্সপোর্ট থেকে নতুন কপি পুনরুদ্ধার করুন।';
/** Problems of one project's text. Each is { problem, cause, fix }. */
export function inspectText(text, rowId) {
  const out = [], add = (problem, cause, fix = SAFE) => out.push({ problem, cause, fix });
  let p; try { p = JSON.parse(text); } catch { add('প্রকল্পের তথ্য পড়া যায় না', 'সংরক্ষিত লেখা অসম্পূর্ণ বা বদলে গেছে'); return out; }
  if (p.schema > SCHEMA_VERSION) { add('তথ্যের সংস্করণ নতুন', 'নতুন সংস্করণের সফটওয়্যারে সংরক্ষিত', 'সফটওয়্যার হালনাগাদ করুন।'); return out; }
  if (p.schema !== 1 && p.schema !== SCHEMA_VERSION) add('তথ্যের সংস্করণ অচেনা', 'schema মান ' + p.schema);
  if (rowId !== undefined && p.id !== rowId) add('প্রকল্পের আইডি মেলে না', 'তালিকার আইডি ও ভেতরের আইডি আলাদা');
  const list = v => Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : [];
  const parcels = list(p.parcels), points = parcels.flatMap(q => list(q.points));
  const twice = (items, what) => {
    const seen = new Set();
    for (const x of items) {
      if (typeof x.id !== 'string') add(what + "-এর আইডি নেই", 'তথ্য অসম্পূর্ণ');
      else if (seen.has(x.id)) add(what + "-এর আইডি দুইবার আছে", 'আইডি ' + x.id.slice(0, 8));
      seen.add(x.id);
    }
  };
  twice(parcels, 'জমি'); twice(points, 'বিন্দু'); twice(list(p.layers), 'স্তর'); twice(list(p.measureLines), 'রেখা'); twice(list(p.annotations), 'টীকা');
  for (const [id, label] of LAYERS) if (!list(p.layers).some(l => l.id === id)) add(label + ' স্তর নেই', 'স্তরের তালিকা অসম্পূর্ণ');
  const have = new Set(points.map(x => x.id));
  list(p.measureLines).forEach((l, i) => {
    if (l.bind && !(have.has(l.bind.a) && have.has(l.bind.b))) add(`মাপরেখা ${i + 1}: সংযোগ ভাঙা`, 'যে বিন্দুতে যুক্ত ছিল সেটি নেই');
  });
  for (const q of parcels) if (q.closed && list(q.points).length < 3) add(`জমি “${q.name}”: বন্ধ সীমানায় তিনটির কম বিন্দু`, 'রেখার সংযোগ অসম্পূর্ণ');
  if (!out.length) try { checkProject(text); } catch (e) { add('প্রকল্প যাচাইয়ে আটকেছে', e.message); }
  return out;
}

/** db: { projects, backups, recovery, file(sha) -> Blob }, hash(bytes) -> hex. */
export async function inspectDatabase(db, hash) {
  const issues = [], files = new Map();
  const asset = async sha => {
    if (!files.has(sha)) {
      const blob = await db.file(sha);
      files.set(sha, !blob ? 'নকশার ফাইল নেই' : await hash(new Uint8Array(await blob.arrayBuffer())) !== sha ? 'নকশার ফাইলের SHA-256 মেলে না' : '');
    }
    return files.get(sha);
  };
  const report = (where, found) => found.forEach(i => issues.push({ where, ...i }));
  const map = async (where, text) => {
    let sha; try { sha = JSON.parse(text).map?.sha256; } catch { return; }
    const bad = sha && await asset(sha);
    if (bad) report(where, [{ problem: bad, cause: 'ব্রাউজার স্টোরেজের ফাইল হারিয়েছে বা বদলেছে', fix: 'মূল নকশা বা সম্পূর্ণ এক্সপোর্ট ফাইল থেকে আবার ইমপোর্ট করুন। প্রকল্প মুছবেন না।' }]);
  };
  for (const r of db.projects) { const where = `প্রকল্প “${r.name}”`; report(where, inspectText(r.data, r.id)); await map(where, r.data); }
  const text = s => hash(new TextEncoder().encode(s));
  for (const [kind, rows] of [['ব্যাকআপ', db.backups], ['রিকভারি', db.recovery]]) for (const r of rows) {
    const where = `${kind} (${bnDateTime(r.at)})`;
    if (await text(r.data) !== r.sha256) report(where, [{ problem: kind + "-এর SHA-256 মেলে না", cause: 'তৈরির পরে তথ্য বদলেছে', fix: 'এটি ব্যবহার করবেন না। অন্য সুস্থ কপি রাখুন বা নতুন ব্যাকআপ নিন।' }]);
    else report(where, inspectText(r.data));
    await map(where, r.data);
  }
  return { issues, counts: { projects: db.projects.length, backups: db.backups.length, recovery: db.recovery.length, files: files.size } };
}

export function reportText({ issues, counts }, at = new Date()) {
  const n = v => v.toLocaleString('bn-BD');
  return [`ভূমিপ্রো তথ্য যাচাই প্রতিবেদন: ${bnDateTime(at)}`,
    `দেখা হয়েছে: প্রকল্প ${n(counts.projects)}, ব্যাকআপ ${n(counts.backups)}, রিকভারি ${n(counts.recovery)}, নকশার ফাইল ${n(counts.files)}`,
    'যা যাচাই হয়: প্রকল্প, জমি, বিন্দু ও স্তরের আইডি; রেখার সংযোগ; হারানো ফাইল; ভুল রেফারেন্স; তথ্যের সংস্করণ; ব্যাকআপের অখণ্ডতা।',
    issues.length ? `সমস্যা ${n(issues.length)}টি:` : 'কোনো সমস্যা পাওয়া যায়নি।',
    ...issues.map((i, k) => `${n(k + 1)}. ${i.where}: ${i.problem}\n   কারণ: ${i.cause}\n   নিরাপদ সমাধান: ${i.fix}`)].join('\n');
}
