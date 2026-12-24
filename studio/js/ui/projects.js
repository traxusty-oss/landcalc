import { serialize } from '../core/model.js';
import { setupBackups, autoBackup } from './backup8.js';
import { createSaver } from '../core/autosave.js';
import { checkProject, readBundle, buildBundle } from '../core/transfer.js';
import { createRecorder, tabPresence } from '../core/recovery.js';
import { confirmUpgrade, verifyUpgrade, offerRecovery, showReport, download, fileName } from './safety8.js';
import { sha256 } from '../core/sha256.js';
import { saveProject, importProject, deleteProject, listProjects, loadFile, storedVersion, DB_VERSION, addBackup, assetsOf } from '../core/store.js';
import { repairProject } from '../core/repair.js';
import { newId } from '../core/model.js';
import { bnDateTime } from '../core/units.js';

const OPEN = 'bhumipro-studio-open', EXPORTED = 'bhumipro-studio-exported';
const hashOf = async blob => sha256(new Uint8Array(await blob.arrayBuffer()));
// browser errors are in English; show a Bangla reason instead
const bangla = e => /[ঀ-৿]/.test(e.message) ? e.message : 'ব্রাউজার বা স্টোরেজ ত্রুটি।';
const label = (r, p) => {
  try {
    p ??= JSON.parse(r.data);
    return [p.name, p.map?.fileName, `জমি ${p.parcels.length}, বন্ধ ${p.parcels.filter(q => q?.closed).length}`, bnDateTime(p.updatedAt)].filter(Boolean).join(' | ');
  } catch { return `⚠ ${r.name ?? 'নামহীন'} | তথ্য নষ্ট`; }
};

/** Project list, auto-save, delete, export and import. */
export function setupProjects({ $, project, ui, say, refresh, canvas, mapUi }) {
  let saver, rev = 0;
  const tabId = newId(), alive = tabPresence(tabId);
  const recorder = createRecorder({ key: tabId, project, blob: () => ui.original, onError: () => say('রিকভারি স্ন্যাপশট রাখা যায়নি। সম্পূর্ণ এক্সপোর্ট করে রাখুন।') });
  const open = async id => { saver = null; await recorder.idle(); sessionStorage.setItem(OPEN, id); location.reload(); };
  let savedAt = '', alertKind = null;
  /** One banner for the two things that must not be missed: a project that did not open, and work that is not saved. */
  function banner(kind, text, actions = []) {
    alertKind = kind;
    $('alertBar').hidden = !kind;
    $('alertText').textContent = text ?? '';
    $('alertButtons').replaceChildren(...actions.map(([name, run]) => Object.assign(document.createElement('button'), {
      type: 'button', textContent: name, onclick: async () => { try { await run(); } catch (e) { $('alertText').textContent = `${text}\nকাজটি হয়নি: ${bangla(e)}`; } }
    })));
  }
  /** A copy of what is on screen, made even when the project could not be saved or checked. */
  async function rescue() {
    download(await buildBundle(serialize(project), ui.original, 'complete'), fileName(project.name) + '-জরুরি-কপি.bhumipro');
  }
  const status = (state, e) => {
    if (state === 'saved') savedAt = 'সংরক্ষিত ' + bnDateTime(Date.now(), true);
    const why = e?.name === 'ConflictError' ? 'অন্য ট্যাবে প্রকল্প বদলেছে বা মোছা হয়েছে। সংরক্ষণ হয়নি; এক্সপোর্ট করে রিলোড করুন।'
      : e?.name === 'QuotaExceededError' ? 'স্টোরেজ পূর্ণ, সংরক্ষণ হয়নি! এখনই এক্সপোর্ট করুন।'
      : e?.name === 'InvalidState' ? 'সংরক্ষণ হয়নি! এই অবস্থা আবার খোলা যেত না, তাই আগের সংরক্ষিত তথ্য বদলানো হয়নি।' : 'সংরক্ষণ হয়নি! এক্সপোর্ট করে রাখুন।';
    $('saveState').textContent = state === 'saving' ? 'সংরক্ষণ হচ্ছে…' : state === 'pending' ? 'সংরক্ষণ বাকি…' : state === 'error' ? '⚠ ' + why : savedAt;
    if (state === 'error') banner('save', '⚠ আপনার শেষ কাজ সংরক্ষিত হয়নি। ' + why, [['কাজের জরুরি কপি ডাউনলোড', rescue], ['আবার চেষ্টা করুন', () => saver?.flush()]]);
    else if ((state === 'saved' || state === 'clean') && alertKind === 'save') banner(null);
  };
  async function write(data) {
    // taken before any await, so it belongs to the same moment as data
    const original = ui.original;
    const space = await navigator.storage?.estimate?.().catch(() => null);
    if (space?.quota && space.quota - space.usage < data.length * 3 + (original?.size ?? 0)) say('⚠ ব্রাউজারের জায়গা প্রায় শেষ। প্রকল্প এক্সপোর্ট করুন।');
    // never replace a project that opens with one that would not
    try { checkProject(data); } catch (cause) { throw Object.assign(new Error('invalid', { cause }), { name: 'InvalidState' }); }
    rev = await saveProject(data, original, rev);
    sessionStorage.setItem(OPEN, project.id);
    // a failed backup must not mark a successful save as failed
    autoBackup(project, () => ui.original).then(r => { if (r === 'full') say('স্বয়ংক্রিয় ব্যাকআপ হয়নি: ১০টিই সুরক্ষিত। ব্যাকআপ তালিকা থেকে একটি ছেড়ে দিন।'); }).catch(() => say('স্বয়ংক্রিয় ব্যাকআপ হয়নি। স্টোরেজ পরীক্ষা করুন।'));
  }

  async function exportProject(mode) {
    const data = serialize(project), map = project.map, blob = ui.original;
    checkProject(data);
    if (map && (!blob || await hashOf(blob) !== map.sha256)) throw new Error('মূল নকশা পাওয়া যায়নি বা SHA-256 মেলে না।');
    const name = fileName(project.name);
    download(await buildBundle(data, blob, mode), name + (mode === 'light' ? '-light' : '') + '.bhumipro');
    if (map && mode === 'light') download(blob, map.fileName);
    try { localStorage.setItem(EXPORTED, Date.now()); } catch {}
    say('এক্সপোর্ট ফাইল তৈরি হয়েছে।');
  }
  async function importFiles(files) {
    let main;
    for (const f of files) if ((await f.slice(0, 20).text()).startsWith('{"format":"bhumipro"')) { main = f; break; }
    if (!main) throw new Error('.bhumipro ফাইল পাওয়া যায়নি বা সেটি নষ্ট।');
    const { mode, project: p, blob: embedded } = await readBundle(main);
    let blob;
    if (p.map) {
      blob = mode === 'complete' ? embedded : files.find(f => f !== main);
      if (!blob) throw new Error('মূল নকশার ফাইলটিও একসাথে বাছাই করুন।');
      // hash, decode and pixel size are all checked before anything is written
      const test = await mapUi.decode(p.map, blob);
      test.image.close();
      blob = test.file;
    }
    if (saver?.dirty() && !await saver.flush()) throw new Error('বর্তমান কাজ সংরক্ষণ হয়নি, তাই ইমপোর্ট থামানো হলো।');
    open(await importProject(p, blob));
  }
  $('actions').onchange = async e => {
    const action = e.target.value; e.target.value = '';
    try {
      if (action === 'import') $('importFile').click();
      else if (action === 'delete') {
        if (!confirm(`“${project.name}” স্থায়ীভাবে মুছবেন? এর সব ব্যাকআপও মুছে যাবে। আগে এক্সপোর্ট করে রাখা ভালো।`)) return;
        await saver?.flush(); saver = null; await recorder.idle(); await deleteProject(project.id); open('');
      } else await exportProject(action);
    } catch (err) { say(bangla(err)); }
  };
  $('importFile').onchange = async e => {
    const files = [...e.target.files]; e.target.value = '';
    try { say('ইমপোর্ট যাচাই হচ্ছে…'); await importFiles(files); } catch (err) { say('ইমপোর্ট হয়নি: ' + bangla(err)); }
  };
  const backups = setupBackups({ $, project, ui, say, open });
  $('projects').onchange = async e => { if (!saver?.dirty() || await saver.flush()) open(e.target.value); };
  addEventListener('beforeunload', e => { if (saver?.dirty()) { saver.flush(); e.preventDefault(); } });
  addEventListener('visibilitychange', () => { if (document.hidden) saver?.flush(); });

  /** Opens the database; an older one is upgraded only after the warning. Returns the old record counts. */
  async function prepare() {
    let version = await storedVersion(), failed = false;
    while (version > 0 && version < DB_VERSION) {
      document.body.inert = false;
      const before = await confirmUpgrade(failed);
      document.body.inert = true;
      try { await listProjects(); return before; } catch { failed = true; version = await storedVersion(); }
    }
    return null;
  }
  $('checkBtn').onclick = () => showReport();

  /** Nothing may be edited: there is no loaded project to put the work into. */
  function lockEditing() {
    ui.readonly = true;
    for (const part of document.querySelectorAll('nav, main, aside')) part.inert = true;
    $('name').disabled = true;
    for (const o of $('actions').options) if (['complete', 'light', 'delete'].includes(o.value)) o.disabled = true;
    $('saveState').textContent = '⚠ স্বয়ংক্রিয় সংরক্ষণ বন্ধ';
  }
  async function drawingOf(map) {
    if (!map) return { image: null, preview: null, original: null };
    const { image, preview, file } = await mapUi.decode(map, await loadFile(map.sha256), true);
    return { image, preview, original: file };
  }
  async function load(loaded, found) {
    Object.assign(ui, await drawingOf(loaded.map));
    Object.assign(project, loaded); ui.activeId = null; rev = found.rev ?? 0;
    sessionStorage.setItem(OPEN, project.id);
  }
  /** Repairs that lose nothing are applied by themselves, after the original text is put away as a kept backup. */
  async function repairSafely(found) {
    const { project: fixed, fixes, lossy } = repairProject(found.data);
    if (lossy || !fixes.length || fixed.id !== found.id) throw new Error('needs consent');
    const drawing = await drawingOf(fixed.map);
    await addBackup({ projectId: found.id, at: Date.now(), kind: 'original', pinned: true, data: found.data, sha256: await sha256(new TextEncoder().encode(found.data)), asset: assetsOf(found.data)?.[0] ?? null, summary: null }, drawing.original);
    drawing.image?.close(); drawing.preview?.close();
    await load(fixed, found);
    return fixes;
  }
  /** Explains why the project did not open and offers ways out that leave the stored original as it is. */
  function offerRepair(found, reason) {
    lockEditing();
    ui.brokenId = found.id;
    const repaired = async dropMap => {
      const { project: fixed, fixes } = repairProject(found.data, { dropMap });
      const blob = (await drawingOf(fixed.map)).original;
      if (!confirm(`মূল প্রকল্প অপরিবর্তিত রেখে একটি নতুন কপি তৈরি হবে।\n${fixes.join('\n') || 'কোনো তথ্য বাদ যাবে না।'}\nএগোবেন?`)) return;
      open(await importProject({ ...fixed, id: newId(), name: fixed.name + ' (মেরামত)' }, blob));
    };
    banner('blocked', `প্রকল্পটি খোলা যায়নি; সংরক্ষিত তথ্য অপরিবর্তিত। সম্পাদনা বন্ধ আছে। ${reason}`, [
      ['মেরামত করা কপি', () => repaired(false)],
      ['নকশা ছাড়া মেরামত কপি', () => repaired(true)],
      ['ব্যাকআপ থেকে পুনরুদ্ধার', () => backups.show()],
      ['মূল তথ্য ডাউনলোড', async () => {
        download(new Blob([found.data], { type: 'application/json' }), fileName(String(found.name)) + '-মূল-তথ্য.json');
        const sha = assetsOf(found.data)?.[0], blob = sha && await loadFile(sha);
        if (blob) download(blob, 'মূল-নকশা');
      }],
      ['নতুন প্রকল্প', () => open('new')]
    ]);
    say('প্রকল্পটি খোলা যায়নি; সংরক্ষিত তথ্য অপরিবর্তিত। ' + reason);
  }

  async function start() {
    document.body.inert = true;
    let blocked = false, upgraded = null, opened = false;
    try {
      upgraded = await prepare();
      const all = await listProjects(), want = sessionStorage.getItem(OPEN);
      const found = want === 'new' ? null : all.find(r => r.id === want) ?? all[0];
      for (const r of all) $('projects').add(new Option(label(r), r.id, false, r.id === found?.id));
      if (found) try {
        let repaired = null;
        try { await load(checkProject(found.data), found); } catch (err) {
          try { repaired = await repairSafely(found); } catch { throw err; }
        }
        // migration: the store keeps the schema 1 text as a backup in the same transaction
        if (repaired || JSON.parse(found.data).schema !== project.schema) {
          try { await write(serialize(project)); status('saved'); } catch (err) { status('error', err); }
        }
        let last = 0; try { last = Number(localStorage.getItem(EXPORTED)); } catch {}
        if (repaired) say(`প্রকল্প মেরামত করে খোলা হয়েছে: ${repaired.join('; ')}। মূল তথ্য ব্যাকআপে রাখা আছে।`);
        else if (Date.now() - last > 7 * 864e5) say('মনে রাখুন: নিয়মিত সম্পূর্ণ এক্সপোর্ট করে কাজের কপি রাখুন।');
      } catch (err) { blocked = true; offerRepair(found, bangla(err)); }
      opened = true;
      navigator.storage?.persist?.().catch(() => {});
    } catch {
      blocked = true; lockEditing();
      banner('blocked', 'ব্রাউজার স্টোরেজ খোলা যায়নি। কাজ সংরক্ষণ হবে না, তাই সম্পাদনা বন্ধ। অন্য ট্যাব বন্ধ করে আবার চেষ্টা করুন।', [['আবার চেষ্টা করুন', () => location.reload()]]);
      say('ব্রাউজার স্টোরেজ খোলা যায়নি। কাজ সংরক্ষণ হবে না।');
    }
    if (!blocked) saver = createSaver({ snapshot: () => serialize(project), write, onState: status, onDirty: recorder.note, onSaved: recorder.saved });
    document.body.inert = false;
    refresh(); canvas.fit();
    if (!opened) return;
    try {
      if (upgraded) await verifyUpgrade(upgraded);
      await offerRecovery({ alive, decode: mapUi.decode, open });
    } catch { say('রিকভারি তথ্য পড়া যায়নি।'); }
  }
  start();
  return {
    touch() {
      saver?.touch();
      const o = $('projects').selectedOptions[0];
      if (o && o.value === project.id) o.text = label(null, project);
    }
  };
}
