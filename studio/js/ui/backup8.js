// Versioned backups. Restoring always creates a new project, so nothing existing is overwritten.
import { checkProject } from '../core/transfer.js';
import { serialize } from '../core/model.js';
import { bnDateTime } from '../core/units.js';
import { sha256 } from '../core/sha256.js';
import { download } from './safety8.js';
import { addBackup, listBackups, getBackup, lastBackupAt, deleteBackup, pinBackup, markRestored, loadFile, importProject, AUTO_LIMIT } from '../core/store.js';
const hash = s => sha256(typeof s === 'string' ? new TextEncoder().encode(s) : s);
const AUTO_MS = 10 * 60 * 1000;
const KIND = { auto: 'স্বয়ংক্রিয়', manual: 'হাতে', original: 'মেরামতের আগের মূল তথ্য' };
const bn = n => n.toLocaleString('bn-BD', { maximumFractionDigits: 1 });
const mb = n => bn(n / 1048576) + ' মেগাবাইট';
// a Blob cannot change, so its hash is computed once
const hashes = new WeakMap();
const hashBlob = blob => hashes.get(blob) ?? hashes.set(blob, blob.arrayBuffer().then(a => hash(new Uint8Array(a)))).get(blob);
export async function makeBackup(project, blob, kind, options) {
  const data = serialize(project), p = checkProject(data), map = p.map;
  if (map && (!blob || await hashBlob(blob) !== map.sha256)) throw new Error('মূল নকশা পাওয়া যায়নি, তাই ব্যাকআপ হয়নি।');
  // older backups may be deleted for an automatic one, so its drawing in the store must be sound too
  if (kind === 'auto' && map) { const stored = await loadFile(map.sha256); if (stored && await hashBlob(stored) !== map.sha256) throw new Error('সংরক্ষিত নকশার ফাইল নষ্ট, তাই ব্যাকআপ হয়নি।'); }
  const summary = { parcels: p.parcels.length, points: p.parcels.reduce((n, q) => n + q.points.length, 0) };
  return addBackup({ projectId: project.id, at: Date.now(), kind, data, sha256: await hash(data), asset: map?.sha256 ?? null, summary }, blob, options);
}
/** seen shares each stored drawing's check between the backups of one listing. */
async function verify(id, seen = new Map()) {
  const b = await getBackup(id);
  if (!b || await hash(b.data) !== b.sha256) throw new Error('তথ্য বদলে গেছে');
  const p = checkProject(b.data), sha = p.map?.sha256;
  let blob = null;
  if (sha) {
    if (!seen.has(sha)) seen.set(sha, loadFile(sha).then(async f => f && await hashBlob(f) === sha ? f : null));
    if (!(blob = await seen.get(sha))) throw new Error('নকশার ফাইল নেই বা নষ্ট');
  }
  return { p, blob };
}
/** blob is read only when the backup is made: the drawing may be replaced while we wait. */
export async function autoBackup(project, blob) {
  if (!(project.parcels.length + project.annotations.length + (project.map ? 1 : 0))) return;
  if (Date.now() - await lastBackupAt(project.id) <= AUTO_MS) return;
  const original = blob();
  if (project.map && !original) return; // still loading; the next save makes it
  return makeBackup(project, original, 'auto', { minGap: AUTO_MS }); // checked again inside the transaction
}
export function setupBackups({ $, project, ui, say, open }) {
  const button = (textContent, onclick) => Object.assign(document.createElement('button'), { textContent, onclick, type: 'button' });
  const guard = f => async () => {
    try { await f(); } catch (e) { $('backupState').textContent = e.name === 'QuotaExceededError' ? 'স্টোরেজ পূর্ণ, ব্যাকআপ হয়নি।' : 'ব্যর্থ: ' + (/[ঀ-৿]/.test(e.message) ? e.message : 'স্টোরেজ ত্রুটি।'); }
  };
  let turn = 0;
  // when a project did not open, its backups are still listed (read and restore only)
  const target = () => ui.brokenId ?? project.id;
  async function show() {
    const mine = ++turn;
    if (!$('backupDlg').open) $('backupDlg').showModal();
    const list = await listBackups(target()), space = await navigator.storage?.estimate?.().catch(() => null);
    const autos = list.filter(b => b.kind === 'auto').length;
    $('usage').textContent = (space?.quota ? `ব্যবহৃত ${mb(space.usage)}, বাকি আনুমানিক ${mb(space.quota - space.usage)}` : 'এই ব্রাউজার স্টোরেজের হিসাব দেয় না।')
      + `। এই প্রকল্পের ব্যাকআপ ${bn(list.length)}টি, ${mb(list.reduce((n, b) => n + b.bytes, 0))} (নকশার ছবি বাদে)।`
      + ` স্বয়ংক্রিয় ${bn(autos)}টি, সর্বোচ্চ ${bn(AUTO_LIMIT)}টি; নতুন হলে সবচেয়ে পুরোনোটি নিজে মুছে যায়।`;
    $('backupNow').hidden = !!ui.readonly;
    // the list appears at once; each backup is then checked, one after another
    const rows = list.map(b => {
      const row = document.createElement('p'), info = document.createElement('span');
      info.textContent = 'যাচাই হচ্ছে… ';
      const remove = button('মুছুন', guard(async () => {
        if (confirm(b === list[0] ? 'এটি সবচেয়ে নতুন ব্যাকআপ। তবুও মুছবেন? এটি আর ফেরানো যাবে না।' : 'এই ব্যাকআপ মুছবেন?')) { await deleteBackup(b.id); await show(); }
      }));
      remove.disabled = !!b.pinned;
      const pin = button(b.pinned ? '★ গুরুত্বপূর্ণ' : '☆ গুরুত্বপূর্ণ করুন', guard(async () => {
        const done = await pinBackup(b.id, !b.pinned);
        $('backupState').textContent = done ? '' : `সর্বোচ্চ ${bn(AUTO_LIMIT - 1)}টি স্বয়ংক্রিয় ব্যাকআপ সুরক্ষিত রাখা যায়।`;
        await show();
      }));
      pin.ariaPressed = !!b.pinned;
      row.append(`${bnDateTime(b.at)} (${KIND[b.kind] ?? b.kind}${b.restoredAt ? ', ফিরিয়ে আনা হয়েছে, সুরক্ষিত' : ''}, ${mb(b.bytes)}): `, info);
      if (!ui.readonly) row.append(pin, remove);
      return { b, row, info };
    });
    $('backupList').replaceChildren(...rows.map(r => r.row));
    const seen = new Map();
    for (const { b, row, info } of rows) {
      if (mine !== turn || !$('backupDlg').open) return;
      const before = info.nextSibling;
      if (b.kind === 'original') {
        info.textContent = 'যেমন ছিল তেমন রাখা ';
        row.insertBefore(button('ডাউনলোড', guard(async () => download(new Blob([(await getBackup(b.id)).data], { type: 'application/json' }), 'মূল-তথ্য.json'))), before);
        continue;
      }
      try {
        const { p } = await verify(b.id, seen);
        info.textContent = `জমি ${p.parcels.length}, বিন্দু ${p.parcels.reduce((n, q) => n + q.points.length, 0)}, যাচাই ঠিক `;
        row.insertBefore(button('পুনরুদ্ধার', guard(async () => {
          const fresh = await verify(b.id);
          await markRestored(b.id); // first, so a restored backup is never left unprotected
          open(await importProject({ ...fresh.p, name: fresh.p.name + ' (ব্যাকআপ থেকে)' }, fresh.blob));
        })), before);
      } catch { info.textContent = 'ব্যাকআপ নষ্ট বা অসম্পূর্ণ '; }
    }
  }
  $('backupBtn').onclick = guard(async () => { $('backupState').textContent = ''; await show(); });
  $('backupNow').onclick = guard(async () => { if (ui.readonly) return; await makeBackup(project, ui.original, 'manual'); $('backupState').textContent = 'ব্যাকআপ তৈরি হয়েছে।'; await show(); });
  return { show: guard(show) };
}
