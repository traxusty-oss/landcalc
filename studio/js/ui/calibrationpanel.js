import * as C from '../core/calibration.js';
import { execute } from '../core/history.js';
import { distance } from '../core/geometry.js';
import { formatBn, toNumber } from '../core/units.js';
const pct = v => formatBn(v * 100) + '%';
export function setupCalibration({ $, project, ui, say, refresh, setTool }) {
  const known = () => project.calibration?.method === 'known-distance';
  const refs = () => known() ? project.calibration.references : [];
  const reset = () => { ui.pick = []; ui.edit = -1; };
  const commit = to => execute(project, { type: 'calibration.set', from: project.calibration, to });
  const save = list => commit(list.length ? C.fromReferences(list) : null);
  const inside = p => project.map && p.x >= 0 && p.y >= 0 && p.x <= project.map.widthPx && p.y <= project.map.heightPx;
  const start = (edit = -1) => {
    if (!project.map) return say('আগে নকশা খুলুন।');
    reset(); ui.edit = edit; setTool('calib'); say('জানা দূরত্বের দুই প্রান্তে চাপ দিন।'); refresh();
  };
  function attempt(f) { try { f(); say(''); } catch (e) { say(e.message); } refresh(); }
  $('calAdd').onclick = () => start();
  $('calSave').onclick = () => attempt(() => {
    if (ui.pick.length !== 2) return;
    const [a, b] = ui.pick, line = { a, b, feet: toNumber($('calFeet').value) }, list = [...refs()];
    if (ui.edit >= 0) list[ui.edit] = line; else list.push(line);
    save(list); reset(); $('calFeet').value = ''; setTool('draw');
  });
  $('calCancel').onclick = () => { reset(); setTool('draw'); refresh(); };
  $('calReset').onclick = () => { commit(null); reset(); say('ক্যালিব্রেশন মোছা হয়েছে। "পূর্বাবস্থা" দিয়ে ফেরানো যাবে।'); refresh(); };
  $('calRedo').onclick = () => { if (project.calibration) commit(null); start(); };
  $('dpiUse').onclick = () => attempt(() => {
    const dpi = toNumber($('dpi').value), paper = project.map?.paper;
    if (!project.map) throw new Error('আগে নকশা খুলুন।');
    if (known()) throw new Error('জানা দূরত্বের ক্যালিব্রেশন অগ্রাধিকার পায়। স্কেল ব্যবহার করতে আগে সেটি মুছুন।');
    if (!$('dpiOk').checked) throw new Error('আগে ডিপিআই নিশ্চিত করার ঘরে টিক দিন।');
    commit(C.fromDpi(dpi, paper && Math.abs(paper.dpi - dpi) / paper.dpi <= 0.01 ? paper.source : 'manual'));
    project.map.confirmedDpi = dpi; reset(); setTool('draw');
  });
  function dpiWarning() {
    const paper = project.map?.paper, dpi = toNumber($('dpi').value);
    const parts = !project.map ? [] : [!paper ? 'ফাইলে নির্ভরযোগ্য ডিপিআই নেই।' : `ফাইলের প্রস্তাবিত ডিপিআই ${formatBn(paper.dpi)}।`];
    if (paper && dpi > 0 && Math.abs(paper.dpi - dpi) / paper.dpi > 0.01) parts.push(paper.source === 'pdf' ? 'সতর্কতা: এই ঘরে স্ক্যানের ডিপিআই নয়, প্রস্তাবিত ডিপিআই দিতে হবে; নইলে মাপ ভুল হবে।' : 'সতর্কতা: আপনার লেখা ডিপিআই ফাইলের সঙ্গে মেলে না।');
    if (project.map) parts.push('ছবি ছোট-বড় বা টানা হলে, কিংবা ক্যামেরায় তোলা হলে, ডিপিআই থেকে পাওয়া মাপ ভুল হবে।');
    $('dpiWarn').textContent = parts.join(' ');
  }
  $('dpi').oninput = () => { $('dpiOk').checked = false; dpiWarning(); };
  function detail(list) {
    if (list.length < 2) return '';
    const { pairs } = C.analyse(list), k = list.map(r => r.feet / distance(r.a, r.b));
    const lines = pairs.slice(0, 15).map(p => `রেফ ${formatBn(p.i + 1)}–${formatBn(p.j + 1)}: পার্থক্য ${pct(p.diff)}, কোণ ${formatBn(p.angle, 1)}°${p.duplicate ? ', প্রায় একই রেখা' : ''}`);
    const mean = test => { const v = k.filter((_, i) => { const d = C.direction(list[i]); return test(Math.min(d, 180 - d)); }); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
    const h = mean(d => d <= 30), v = mean(d => d >= 60);
    lines.push(h && v ? `অনুভূমিক ${formatBn(h, 5)}, উল্লম্ব ${formatBn(v, 5)} ফুট/পিক্সেল। টানের পার্থক্য ${pct(C.symmetricDiff(h, v))}${C.symmetricDiff(h, v) > C.TOLERANCE ? ' (সতর্কতা: নকশা টানা হতে পারে, অথবা কোনো রেফারেন্স ভুল)' : ''}।`
      : 'টান যাচাই করতে একটি অনুভূমিক ও একটি উল্লম্ব রেখা দিন।');
    if (pairs.some(p => p.diff > C.TOLERANCE)) {
      const median = [...k].sort((x, y) => x - y)[Math.floor(k.length / 2)], off = k.map(x => C.symmetricDiff(x, median)), worst = off.indexOf(Math.max(...off));
      lines.push(k.length > 2 ? `সম্ভবত রেফ ${formatBn(worst + 1)} ভুল। দূরত্ব ও প্রান্ত মিলিয়ে দেখুন।` : 'দুটির কোনটি ভুল তা বোঝা যায় না। তৃতীয় একটি রেখা দিন।');
    }
    return lines.join('\n');
  }
  const el = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
  let shownMap = null;
  return {
    reset,
    grab(at, radius) {
      if (ui.tool !== 'calib' && ui.tool !== 'select') return null;
      if (ui.pick.length) return null;
      for (const [ref, r] of refs().entries()) for (const end of ['a', 'b']) if (distance(r[end], at) <= radius) return { ref, end };
      return null;
    },
    drop({ ref, end }, to) {
      attempt(() => {
        if (!inside(to)) throw new Error('রেখার প্রান্ত নকশার ভেতরে রাখুন।');
        save(refs().map((r, i) => i === ref ? { ...r, [end]: { x: to.x, y: to.y } } : r));
      });
    },
    tap(at) {
      if (!inside(at)) return say('নকশার ভেতরে চাপ দিন।');
      if (ui.pick.length === 2) ui.pick = [];
      ui.pick.push({ x: at.x, y: at.y });
      if (ui.pick.length === 2) {
        if (distance(...ui.pick) < C.MIN_REFERENCE_PX) { ui.pick.pop(); return say('দুই বিন্দু আরও দূরে নিন।'); }
        document.body.classList.remove('nopanel'); say('বাস্তব দূরত্ব ফুটে লিখে যোগ করুন।');
        if (ui.edit >= 0) $('calFeet').value = refs()[ui.edit].feet;
      }
      refresh(); if (ui.pick.length === 2) $('calFeet').focus();
    },
    update() {
      const cal = project.calibration, map = project.map;
      if (map !== shownMap) { shownMap = map; reset(); $('dpi').value = map?.paper?.dpi ?? ''; $('dpiOk').checked = false; }
      if (ui.edit >= refs().length) ui.edit = -1;
      $('calEntry').hidden = ui.pick.length !== 2;
      $('calCancel').hidden = ui.tool !== 'calib';
      $('calAdd').disabled = $('dpiUse').disabled = !map;
      $('calReset').disabled = $('calRedo').disabled = !cal;
      dpiWarning();
      const list = $('calList'); list.textContent = '';
      const { pairs } = C.analyse(refs());
      ui.refs = refs().map((r, i) => {
        const px = distance(r.a, r.b), short = px < C.MIN_VERIFY_PX;
        const bad = short || pairs.some(p => (p.i === i || p.j === i) && (p.diff > C.TOLERANCE || p.duplicate)), li = el('li', '');
        li.className = bad ? 'bad' : '';
        const feet = Object.assign(el('input', ''), { type: 'text', inputMode: 'decimal', value: r.feet });
        feet.setAttribute('aria-label', `রেফ ${formatBn(i + 1)} দূরত্ব (ফুট)`);
        feet.onchange = () => attempt(() => save(refs().map((q, j) => j === i ? { ...q, feet: toNumber(feet.value) } : q)));
        const move = el('button', 'রেখা বদলান'), del = el('button', 'মুছুন');
        move.onclick = () => start(i);
        del.onclick = () => attempt(() => { reset(); save(refs().filter((_, j) => j !== i)); });
        li.append(el('div', `রেফ ${formatBn(i + 1)}: ${formatBn(px, 1)} পিক্সেল${short ? ' (ছোট)' : ''}, ত্রুটি ${pct(cal.errors[i])}`), feet, ' ফুট ', move, del);
        list.append(li);
        return { a: r.a, b: r.b, bad, label: `রেফ ${formatBn(i + 1)}: ${formatBn(r.feet)} ফুট` };
      });
      $('calDetail').textContent = detail(refs());
      let text = 'ক্যালিব্রেশন করা হয়নি', note = '';
      if (known()) {
        const { issues } = C.analyse(refs());
        text = cal.verified ? 'যাচাইকৃত (জানা দূরত্ব)' : (issues.includes('DIFF') ? 'সতর্কতা: ' : 'যাচাই হয়নি: ') + issues.map(c => C.ISSUES[c]).join('; ');
        note = `১ পিক্সেল = ${formatBn(cal.feetPerPx, 5)} ফুট। সর্বোচ্চ ত্রুটি ${pct(cal.maxError)}। স্কেল বদলালে মাপ বদলায় না।`;
        const dpi = map?.confirmedDpi ?? map?.paper?.dpi;
        if (dpi) {
          const x = C.crossCheck(cal, C.fromDpi(dpi), project.scale, C.TOLERANCE);
          note += ` স্কেল ও ${map.confirmedDpi ? 'নিশ্চিত করা' : 'ফাইলের'} ডিপিআই-এর সঙ্গে পার্থক্য ${pct(x.deviation)}।`;
        }
      } else if (cal) {
        text = 'স্কেল ও ডিপিআই: আনুমানিক, যাচাই হয়নি';
        note = `${formatBn(1 / cal.inchPerPx)} ডিপিআই। ১ পিক্সেল = ${formatBn(C.feetPerPx(cal, project.scale), 5)} ফুট। স্কেল বদলালে মাপ বদলাবে।`;
      }
      $('calStatus').textContent = text; $('calNote').textContent = note;
      $('calNow').textContent = !cal ? 'ক্যালিব্রেশন করা হয়নি' : cal.verified ? 'যাচাইকৃত' : 'যাচাই হয়নি';
    }
  };
}
