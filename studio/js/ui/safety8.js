// Screens for the database upgrade, crash recovery and the data check.
import { serialize } from '../core/model.js';
import { checkProject, buildBundle } from '../core/transfer.js';
import { sha256 } from '../core/sha256.js';
import { bnDateTime } from '../core/units.js';
import { inspectDatabase, reportText } from '../core/integrity.js';
import { hashText } from '../core/recovery.js';
import * as store from '../core/store.js';

const el = (tag, textContent = '', props = {}) => Object.assign(document.createElement(tag), { textContent, ...props });
const button = (text, onclick) => el('button', text, { type: 'button', onclick });
export function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
export const fileName = name => name.replace(/[\\/:*?"<>|]/g, '_');

function dialog(id, title) {
  const d = el('dialog', '', { id }), body = el('div');
  d.append(el('h2', title), body); document.body.append(d);
  return { d, body };
}

/** Shown before an older database is upgraded. Resolves when the person chooses to go on. */
export async function confirmUpgrade(error) {
  const old = await store.readOld();
  const { d, body } = dialog('upgradeDlg', 'ডাটাবেস হালনাগাদ');
  const state = el('p', error ? 'হালনাগাদ হয়নি। পুরোনো তথ্য অপরিবর্তিত আছে। অন্য ট্যাব বন্ধ করে আবার চেষ্টা করুন।' : '', { id: 'upgradeState' });
  body.append(el('p', 'হালনাগাদের আগে প্রতিটি প্রকল্পের সম্পূর্ণ এক্সপোর্ট রাখুন। এতে শুধু ক্র্যাশ রিকভারির নতুন ঘর যোগ হবে; পুরোনো কিছু মুছবে না। হালনাগাদের পর অ্যাপের আগের সংস্করণ এই ডাটাবেস খুলতে পারবে না। অন্য ট্যাবে স্টুডিও খোলা থাকলে বন্ধ করুন।', { className: 'warn' }), state);
  for (const row of old.projects) {
    const line = el('p', row.name + ' ');
    line.append(button('সম্পূর্ণ এক্সপোর্ট', async () => {
      try {
        const data = serialize(checkProject(row.data)), sha = JSON.parse(data).map?.sha256;
        const blob = sha ? await oldFile(sha) : null;
        if (sha && (!blob || await sha256(new Uint8Array(await blob.arrayBuffer())) !== sha)) throw new Error('মূল নকশা পাওয়া যায়নি বা SHA-256 মেলে না।');
        download(await buildBundle(data, blob, 'complete'), fileName(row.name) + '.bhumipro');
        state.textContent = 'এক্সপোর্ট ফাইল তৈরি হয়েছে: ' + row.name;
      } catch (e) { state.textContent = 'এক্সপোর্ট হয়নি: ' + e.message; }
    }));
    body.append(line);
  }
  return new Promise(ok => {
    let go = false;
    body.append(button('হালনাগাদ শুরু করুন', () => { go = true; d.close(); }));
    d.oncancel = e => e.preventDefault();
    d.onclose = () => { if (!go) return d.showModal(); d.remove(); ok(old.counts); };
    d.showModal();
  });
}
const oldFile = sha => new Promise((ok, no) => {
  const q = indexedDB.open(store.DB_NAME);
  q.onerror = () => no(q.error);
  q.onsuccess = () => {
    const r = q.result.transaction('files').objectStore('files').get(sha);
    r.onsuccess = () => { q.result.close(); ok(r.result?.blob); }; r.onerror = () => no(r.error);
  };
});

async function check() {
  const [projects, recovery] = await Promise.all([store.listProjects(), store.listRecovery()]);
  const backups = [];
  for (const p of projects) for (const b of await store.listBackups(p.id)) backups.push(await store.getBackup(b.id));
  return inspectDatabase({ projects, backups, recovery, file: store.loadFile }, sha256);
}

export async function showReport(heading = '') {
  const { d, body } = dialog('checkDlg', 'তথ্য যাচাই');
  const out = el('pre', 'যাচাই হচ্ছে…', { id: 'checkText' });
  const close = button('বন্ধ করুন', () => d.close());
  body.append(out, close);
  d.onclose = () => d.remove();
  d.showModal();
  try {
    const text = (heading ? heading + '\n\n' : '') + reportText(await check());
    out.textContent = text;
    body.insertBefore(button('প্রতিবেদন ডাউনলোড', () => download(new Blob([text], { type: 'text/plain;charset=utf-8' }), 'তথ্য-যাচাই.txt')), close);
  } catch { out.textContent = 'যাচাই করা যায়নি। স্টোরেজ পড়া যাচ্ছে না।'; }
}

/** After the upgrade: nothing may be missing, then every record is checked. */
export async function verifyUpgrade(before) {
  const after = await store.counts();
  const same = ['projects', 'files', 'backups'].every(k => after[k] >= before[k]);
  await showReport(same ? 'ডাটাবেস হালনাগাদ হয়েছে; আগের সব প্রকল্প, ফাইল ও ব্যাকআপ আছে।' : '⚠ হালনাগাদের পর রেকর্ডের সংখ্যা কম। কিছু মুছবেন না; এক্সপোর্ট ফাইল রেখে দিন।');
}

/** Offers the snapshots left behind by tabs that are gone. */
export async function offerRecovery({ alive, decode, open }) {
  const [all, running] = await Promise.all([store.listRecovery(), alive()]);
  const lost = [];
  for (const r of all) {
    if (running.has(r.key)) continue;
    if ((await store.getProject(r.projectId))?.data === r.data) await store.discardRecovery(r.key); // it was saved after all
    else lost.push(r);
  }
  if (!lost.length) return;
  const { d, body } = dialog('recoveryDlg', 'অসংরক্ষিত কাজ পাওয়া গেছে');
  const state = el('p', '', { id: 'recoveryState' });
  body.append(el('p', 'ট্যাব বা ব্রাউজার হঠাৎ বন্ধ হওয়ায় নিচের কাজ সংরক্ষণ হয়নি। পুনরুদ্ধার করলে নতুন কপি হবে; আগের প্রকল্প অপরিবর্তিত থাকবে।'), state);
  for (const r of lost.sort((a, b) => b.at - a.at)) {
    const line = el('p');
    let project = null;
    try { if (await hashText(r.data) === r.sha256) project = checkProject(r.data); } catch {}
    line.append(`${r.name} (${bnDateTime(r.at)})` + (project ? ' ' : ': স্ন্যাপশট নষ্ট, পুনরুদ্ধার করা যাবে না। '));
    if (project) line.append(button('পুনরুদ্ধার', async () => {
      try {
        if (project.map) (await decode(project.map, await store.loadFile(project.map.sha256))).image.close();
        open(await store.restoreRecovery(r.key, { ...project, name: project.name + ' (পুনরুদ্ধার)' }));
      } catch (e) { state.textContent = 'পুনরুদ্ধার হয়নি: ' + e.message; }
    }));
    if (!project) line.append(button('তথ্য ডাউনলোড', () => download(new Blob([r.data], { type: 'application/json' }), fileName(String(r.name)) + '-স্ন্যাপশট.json')));
    line.append(button('বাতিল করে মুছুন', async () => {
      if (!confirm('এই অসংরক্ষিত কাজ স্থায়ীভাবে মুছবেন?')) return;
      await store.discardRecovery(r.key); line.remove();
      if (!body.querySelector('p button')) d.close();
    }));
    body.append(line);
  }
  body.append(button('পরে দেখব', () => d.close()));
  d.onclose = () => d.remove();
  d.showModal();
}
