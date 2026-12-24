export function checkAbort(signal) { if (signal?.aborted) throw new DOMException('cancelled', 'AbortError'); }
/** Gives the browser a turn, so the progress bar paints and the cancel button works. */
export const pause = () => new Promise(ok => setTimeout(ok, 0));
export function must(ok, why) { if (!ok) throw new Error('যাচাই ব্যর্থ: ' + why); }
export const utf8 = text => new TextEncoder().encode(text);
