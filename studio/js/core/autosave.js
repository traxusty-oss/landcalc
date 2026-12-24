/** Debounced saver. One write at a time; changes made during a write are written next.
 * Continuous editing cannot postpone a save beyond maxWait. */
export function createSaver({ snapshot, write, onState, onDirty, onSaved, delay = 600, maxWait = 2000 }) {
  // "saved" must never stay on screen while a change is still only in memory
  let failed = false;
  let saved = snapshot(), timer, running = null, since = null;
  const dirty = () => snapshot() !== saved;
  async function drain() {
    try {
      for (let s; (s = snapshot()) !== saved;) { since = null; onState('saving'); await write(s); saved = s; failed = false; onSaved?.(s); onState(snapshot() === saved ? 'saved' : 'pending'); }
      return true;
    } catch (e) { failed = true; onState('error', e); return false; }
  }
  function flush() {
    clearTimeout(timer);
    return running ??= drain().finally(() => { running = null; });
  }
  return {
    dirty, flush,
    touch() {
      clearTimeout(timer);
      const s = snapshot();
      if (s === saved) { since = null; if (!running) { failed = false; onState('clean'); } return; }
      onDirty?.(s);
      if (!failed && !running) onState('pending');
      since ??= Date.now();
      timer = setTimeout(flush, Math.max(0, Math.min(delay, since + maxWait - Date.now())));
    },
    reset() { clearTimeout(timer); since = null; saved = snapshot(); }
  };
}
