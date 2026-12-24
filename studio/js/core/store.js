// IndexedDB v3: 'projects' by id, 'files' by SHA-256 (one copy per drawing), 'backups', 'recovery' by tab id.
// Each change is one transaction.
import { newId } from './model.js';
export class ConflictError extends Error { name = 'ConflictError'; }
export const DB_NAME = 'bhumipro-studio', DB_VERSION = 3;
const STORES = [['projects', { keyPath: 'id' }], ['files', { keyPath: 'sha256' }], ['backups', { keyPath: 'id', autoIncrement: true }], ['recovery', { keyPath: 'key' }]];
const ALL = STORES.map(s => s[0]);
let opening;
/** Stored version without creating or upgrading anything; 0 if there is no database. */
export const storedVersion = () => new Promise((ok, no) => {
  const q = indexedDB.open(DB_NAME);
  let absent = false;
  q.onupgradeneeded = () => { absent = true; q.transaction.abort(); };
  q.onsuccess = () => { const v = q.result.version; q.result.close(); ok(v); };
  q.onerror = e => { e.preventDefault(); absent ? ok(0) : no(q.error); };
});
/** Reads an older database as it is, so it can be exported before the upgrade. */
export async function readOld() {
  const d = await new Promise((ok, no) => { const q = indexedDB.open(DB_NAME); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
  try {
    const have = ['projects', 'files', 'backups'].filter(n => d.objectStoreNames.contains(n));
    const tx = d.transaction(have), ask = q => new Promise((ok, no) => { q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
    const [projects, counts] = await Promise.all([
      ask(tx.objectStore('projects').getAll()),
      Promise.all(['projects', 'files', 'backups'].map(n => have.includes(n) ? ask(tx.objectStore(n).count()) : 0))]);
    return { projects, counts: { projects: counts[0], files: counts[1], backups: counts[2] } };
  } finally { d.close(); }
}
export async function counts() {
  const out = {};
  for (const n of ['projects', 'files', 'backups']) out[n] = await get(n, s => s.count());
  return out;
}
const db = () => opening ??= new Promise((ok, no) => {
  const q = indexedDB.open(DB_NAME, DB_VERSION);
  q.onupgradeneeded = () => { // only adds missing stores; if anything fails the whole upgrade is undone
    try {
      for (const [name, options] of STORES) if (!q.result.objectStoreNames.contains(name)) q.result.createObjectStore(name, options);
    } catch { q.transaction.abort(); }
  };
  q.onblocked = () => no(new Error('blocked'));
  q.onsuccess = () => { q.result.onversionchange = () => q.result.close(); ok(q.result); }; q.onerror = () => no(q.error);
}).catch(e => { opening = null; throw e; });
async function write(work) {
  const tx = (await db()).transaction(ALL, 'readwrite');
  let reason;
  const done = new Promise((ok, no) => { tx.oncomplete = ok; tx.onabort = () => no(reason ?? tx.error); });
  const fail = e => { reason ??= e; try { tx.abort(); } catch {} }; // it may have aborted already
  try { work(tx.objectStore('projects'), tx.objectStore('files'), fail, tx.objectStore('backups'), tx.objectStore('recovery')); } catch (e) { fail(e); }
  await done;
}
/** Every drawing a stored project text needs: the current one and any the undo history can bring back.
 * Returns null when the text cannot be read, so that no drawing is deleted on a guess. */
export function assetsOf(data) {
  try {
    const p = JSON.parse(data);
    const swaps = [...(p.history?.undo ?? []), ...(p.history?.redo ?? [])].flatMap(c => c?.type === 'map.set' ? [c.from?.map, c.to?.map] : []);
    return [p.map, ...swaps].map(m => m?.sha256).filter(Boolean);
  } catch { return null; }
}
/** used drawings of these records, or null if any record is unreadable. */
const usedBy = records => {
  const used = new Set();
  for (const r of records) { const a = assetsOf(r.data); if (!a) return null; a.forEach(x => used.add(x)); if (r.asset) used.add(r.asset); }
  return used;
};
/** Keeps a drawing that is about to leave the project, so that undo can bring it back. */
export const keepFile = (sha256, blob) => write((projects, files, fail) => keep(files, { map: { sha256 } }, blob, fail));
const row = (p, data, rev, backup) => ({ id: p.id, name: p.name, updatedAt: p.updatedAt, data, rev, backup });
const keep = (files, p, blob, fail) => {
  const sha = p.map?.sha256;
  if (sha && blob) files.count(sha).onsuccess = e => { if (!e.target.result) { try { files.put({ sha256: sha, blob }); } catch (err) { fail(err); } } };
};
/** rev is what this tab last read or wrote. A different stored rev means another tab changed or deleted it. */
export async function saveProject(data, blob, rev) {
  const p = JSON.parse(data);
  await write((projects, files, fail) => {
    projects.get(p.id).onsuccess = e => {
      const old = e.target.result;
      if ((old?.rev ?? 0) !== rev) return fail(new ConflictError());
      try {
        const backup = old?.backup ?? (old && JSON.parse(old.data).schema === 1 ? old.data : undefined);
        projects.put(row(p, data, rev + 1, backup)); keep(files, p, blob, fail);
      } catch (err) { fail(err); }
    };
  });
  return rev + 1;
}
export async function importProject(p, blob) {
  const copy = structuredClone(p);
  await write((projects, files, fail) => {
    projects.get(copy.id).onsuccess = e => {
      try {
        if (e.target.result) { copy.id = newId(); copy.name += ' (আমদানি)'; }
        projects.add(row(copy, JSON.stringify(copy), 1)); keep(files, copy, blob, fail);
      } catch (err) { fail(err); }
    };
  });
  return copy.id;
}
export const deleteProject = id => write((projects, files, fail, backups, recovery) => {
  projects.delete(id);
  recovery.getAll().onsuccess = v => {
    const snaps = v.target.result;
    snaps.filter(x => x.projectId === id).forEach(x => recovery.delete(x.key));
    backups.getAll().onsuccess = e => {
      const kept = e.target.result.filter(b => b.projectId !== id);
      e.target.result.filter(b => b.projectId === id).forEach(b => backups.delete(b.id));
      projects.getAll().onsuccess = r => {
        const used = usedBy([...r.target.result, ...kept, ...snaps.filter(x => x.projectId !== id)]);
        if (used) files.getAllKeys().onsuccess = k => k.target.result.filter(s => !used.has(s)).forEach(s => files.delete(s));
      };
    };
  };
});
/** Fixed limit of automatic backups per project. Manual and 'original' backups are not counted. */
export const AUTO_LIMIT = 10;
/** Marked as important, or once restored from: never deleted automatically. */
const isProtected = b => !!(b.pinned || b.restoredAt);
/** Which of a project's automatic backups must go so that one more stays within the limit.
 * null when protected ones leave no room: then nothing is deleted and nothing is added. */
export function autoVictims(autos) {
  const excess = autos.length + 1 - AUTO_LIMIT;
  if (excess <= 0) return [];
  const free = autos.filter(b => !isProtected(b)).sort((a, b) => a.at - b.at || a.id - b.id);
  return free.length >= excess ? free.slice(0, excess).map(b => b.id) : null;
}
const addDrawing = (files, record, blob, fail) => keep(files, { map: record.asset && { sha256: record.asset } }, blob, fail);
/** Calls done with every backup of one project (without its text), inside the caller's transaction. */
const eachOf = (backups, projectId, fail, done) => {
  const found = [];
  backups.openCursor().onsuccess = e => {
    try {
      const c = e.target.result;
      if (!c) return done(found);
      const { data, ...meta } = c.value;
      if (meta.projectId === projectId) found.push(meta);
      c.continue();
    } catch (err) { fail(err); }
  };
};
/** Counting, deleting the oldest and adding happen in one transaction: it all happens or none of it, and
 * another tab cannot come in between. Returns 'added', 'recent' (one newer than minGap exists) or 'full'. */
async function addAutoBackup(record, blob, minGap) {
  let result;
  await write((projects, files, fail, backups) => eachOf(backups, record.projectId, fail, found => {
    if (minGap && record.at - Math.max(0, ...found.map(b => b.at)) <= minGap) { result = 'recent'; return; }
    const victims = autoVictims(found.filter(b => b.kind === 'auto'));
    if (!victims) { result = 'full'; return; }
    for (const id of victims) backups.delete(id);
    backups.add(record); addDrawing(files, record, blob, fail);
    result = 'added';
  }));
  return result;
}
export async function addBackup(record, blob, { minGap = 0 } = {}) {
  if (record.kind === 'auto') return addAutoBackup(record, blob, minGap); // no way around the limit
  await write((projects, files, fail, backups) => { backups.add(record); addDrawing(files, record, blob, fail); });
  return 'added';
}
export const deleteBackups = ids => write((projects, files, fail, backups) => { for (const id of ids) backups.delete(id); });
export const deleteBackup = id => deleteBackups([id]);
/** At least one automatic place stays unmarked, or no new automatic backup could be made. Returns false if refused. */
export async function pinBackup(id, pinned) {
  let done = true;
  await write((projects, files, fail, backups) => {
    backups.get(id).onsuccess = e => {
      const b = e.target.result;
      if (!b) return;
      if (!pinned || b.kind !== 'auto') { backups.put({ ...b, pinned }); return; }
      eachOf(backups, b.projectId, fail, found => {
        if (found.filter(x => x.kind === 'auto' && x.id !== id && isProtected(x)).length >= AUTO_LIMIT - 1) done = false;
        else backups.put({ ...b, pinned });
      });
    };
  });
  return done;
}
/** Adds only the time of the restore; text, checksum, time and project of the backup stay as they were. */
export const markRestored = id => write((projects, files, fail, backups) => {
  backups.get(id).onsuccess = e => { if (e.target.result) backups.put({ ...e.target.result, restoredAt: Date.now() }); };
});
/** Walks one store a record at a time, so large records are not all held together. */
const walk = async (store, direction, each) => {
  const q = (await db()).transaction(store).objectStore(store).openCursor(null, direction);
  return new Promise((ok, no) => {
    q.onsuccess = () => { const c = q.result; if (!c || each(c.value) === false) ok(); else c.continue(); };
    q.onerror = () => no(q.error);
  });
};
/** Newest first, without the project text; read one record with getBackup. */
export async function listBackups(projectId) {
  const out = [];
  await walk('backups', 'prev', ({ data, ...meta }) => { if (meta.projectId === projectId) out.push({ ...meta, bytes: new Blob([data]).size }); });
  return out;
}
export async function lastBackupAt(projectId) {
  let at = 0;
  await walk('backups', 'prev', b => { if (b.projectId === projectId) { at = b.at; return false; } });
  return at;
}
export const getBackup = id => get('backups', s => s.get(id));
export const getProject = id => get('projects', s => s.get(id));
export const listRecovery = () => get('recovery', s => s.getAll());
export const putRecovery = (record, blob) => write((projects, files, fail, backups, recovery) => {
  recovery.put(record); keep(files, { map: record.asset && { sha256: record.asset } }, blob, fail);
});
/** Removes a tab's snapshot only if it holds exactly the text that was saved. */
export const clearRecovery = (key, data) => write((projects, files, fail, backups, recovery) => {
  recovery.get(key).onsuccess = e => { if (e.target.result?.data === data) recovery.delete(key); };
});
/** Deletes a snapshot; its drawing is deleted only when nothing else refers to it. */
export const discardRecovery = key => write((projects, files, fail, backups, recovery) => {
  recovery.get(key).onsuccess = e => {
    const gone = e.target.result;
    if (!gone) return;
    recovery.delete(key);
    if (!gone.asset) return;
    recovery.getAll().onsuccess = v => backups.getAll().onsuccess = b => projects.getAll().onsuccess = r => {
      const used = usedBy([...v.target.result, ...b.target.result, ...r.target.result]);
      if (used && !used.has(gone.asset)) files.delete(gone.asset);
    };
  };
});
/** Always a new project; the snapshot is removed in the same transaction. */
export async function restoreRecovery(key, project) {
  const copy = { ...structuredClone(project), id: newId() };
  await write((projects, files, fail, backups, recovery) => { projects.add(row(copy, JSON.stringify(copy), 1)); recovery.delete(key); });
  return copy.id;
}
const get = async (store, run) => {
  const q = run((await db()).transaction(store).objectStore(store));
  return new Promise((ok, no) => { q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
};
// a damaged record must not stop the others from being listed
export const listProjects = async () => (await get('projects', s => s.getAll())).sort((a, b) => String(b.updatedAt ?? '').localeCompare(String(a.updatedAt ?? '')));
export const loadFile = async sha => (await get('files', s => s.get(sha)))?.blob;
