// Crash recovery: the newest unsaved state of this tab is written at once, ahead of the delayed auto-save,
// and removed when that state has been saved. A snapshot left by a tab that is gone means work was not saved.
import { sha256 } from './sha256.js';
import { putRecovery, clearRecovery } from './store.js';

const LOCK = 'bhumipro-tab-';
export const hashText = s => sha256(new TextEncoder().encode(s));

/** One queue, so a late write can never come after the removal that should follow it. */
export function createRecorder({ key, project, blob, onError }) {
  let chain = Promise.resolve(), pending = null;
  const queue = f => (chain = chain.then(f).catch(e => onError?.(e)));
  return {
    note(data) {
      const queued = pending !== null;
      pending = { data, projectId: project.id, name: project.name, asset: project.map?.sha256 ?? null, blob: blob() };
      if (!queued) queue(async () => {
        const { blob: file, ...record } = pending; pending = null;
        await putRecovery({ key, at: Date.now(), ...record, sha256: await hashText(record.data) }, file);
      });
    },
    saved: data => queue(() => clearRecovery(key, data)),
    idle: () => chain
  };
}

/** Marks this tab alive and tells which other tabs are. */
export function tabPresence(id) {
  if (navigator.locks) {
    navigator.locks.request(LOCK + id, () => new Promise(() => {}));
    return async () => new Set((await navigator.locks.query()).held.map(l => l.name.slice(LOCK.length)));
  }
  // plain HTTP has no Web Locks
  const channel = new BroadcastChannel('bhumipro-tabs'), alive = new Set();
  channel.onmessage = e => { if (e.data.ask) channel.postMessage({ here: id }); else alive.add(e.data.here); };
  return () => new Promise(ok => { alive.clear(); channel.postMessage({ ask: true }); setTimeout(() => ok(new Set(alive)), 600); });
}
