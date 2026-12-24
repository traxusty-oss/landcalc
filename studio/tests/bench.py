"""পরিমাপ (পাস/ফেল নয়): python3 tests/bench.py [studio-র parent ফোল্ডার]
১০০০/৫০০০ বিন্দুতে undo/redo, serialize, যাচাই, save, backup, restore; ৯৮ MiB নকশা + ৫০০০ বিন্দু + ১০ backup-এর বড় প্রকল্প।"""
import subprocess, sys, time, os, json, pathlib, threading, psutil
from PIL import Image
from playwright.sync_api import sync_playwright
root = sys.argv[1] if len(sys.argv) > 1 else str(pathlib.Path(__file__).resolve().parents[2])
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8791', '-d', root], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
URL = 'http://localhost:8791/studio/index.html'
peak = [0]
def watch():
    while True:
        total = 0
        for c in psutil.Process().children(recursive=True):
            try:
                if 'chrom' in c.name() or 'headless' in c.name(): total += c.memory_full_info().pss
            except psutil.Error: pass
        peak[0] = max(peak[0], total); time.sleep(0.2)
threading.Thread(target=watch, daemon=True).start()
JS = """async n => {
  const [m, h, t, s, b] = await Promise.all(['core/model','core/history','core/transfer','core/store','ui/backup8'].map(x => import('/studio/js/' + x + '.js')));
  const r = {}, time = async (k, f) => { const a = performance.now(); const v = await f(); r[k + '_ms'] = Math.round(performance.now() - a); return v; };
  const p = m.createProject('bench ' + n), parcel = m.createParcel('জমি');
  await time('build', () => { h.execute(p, { type: 'parcel.add', index: 0, parcel });
    for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI; h.execute(p, { type: 'point.add', parcelId: parcel.id, index: i, point: m.createPoint(5000 + 4000 * Math.cos(a), 5000 + 4000 * Math.sin(a)) }); }
    h.execute(p, { type: 'parcel.patch', parcelId: parcel.id, from: { closed: false }, to: { closed: true } }); });
  await time('undo_all', () => { while (h.undo(p)); });
  await time('redo_all', () => { while (h.redo(p)); });
  const data = await time('serialize', () => m.serialize(p)); r.project_KiB = Math.round(new Blob([data]).size / 1024);
  r.history_KiB = Math.round(new Blob([JSON.stringify(p.history)]).size / 1024);
  await time('validate', () => t.checkProject(data));
  await time('indexeddb_save', () => s.saveProject(data, null, 0));
  await time('backup_create', () => b.makeBackup(p, null, 'manual'));
  for (let i = 0; i < 19; i++) await b.makeBackup(p, null, 'manual');
  await time('list_20_backups', () => s.listBackups(p.id));
  await time('restore_copy', async () => { const q = t.checkProject(data); await s.importProject(q, null); });
  r.js_heap_MiB = Math.round(performance.memory.usedJSHeapSize / 1048576);
  return r; }"""
try:
  with sync_playwright() as pw:
    br = pw.chromium.launch(args=['--enable-precise-memory-info'])
    def fresh():
        g = br.new_context(accept_downloads=True).new_page(); g.set_default_timeout(120000); g.on('dialog', lambda d: d.accept()); g.goto(URL); g.wait_for_timeout(800); return g
    for n in (1000, 5000):
        g = fresh(); print(n, 'points', json.dumps(g.evaluate(JS, n)), flush=True); g.context.close()
    if '--no-large' not in sys.argv:
        Image.frombytes('RGB', (6000, 5700), os.urandom(6000 * 5700 * 3)).save('/tmp/big.png', compress_level=0)
        g = fresh()
        def step(name, fn):
            time.sleep(0.5); peak[0] = 0; t = time.time(); v = fn(); print(f'large {name}: {time.time() - t:.2f}s peak {peak[0] / 2**20:.0f} MiB {v or ""}', flush=True)
        saved = "document.querySelector('#saveState').textContent.startsWith('সংরক্ষিত')"
        g.set_input_files('#file', '/tmp/big.png'); g.wait_for_function(saved); g.wait_for_timeout(2500)
        g.evaluate("""async()=>{const [m,h,s]=await Promise.all(['core/model','core/history','core/store'].map(x=>import('/studio/js/'+x+'.js')));
          const row=(await s.listProjects())[0], p=JSON.parse(row.data), parcel=m.createParcel('জমি');
          h.execute(p,{type:'parcel.add',index:0,parcel});
          for(let i=0;i<5000;i++){const a=i/5000*2*Math.PI; h.execute(p,{type:'point.add',parcelId:parcel.id,index:i,point:m.createPoint(3000+2500*Math.cos(a),2800+2500*Math.sin(a))});}
          await s.saveProject(m.serialize(p),null,row.rev);}""")
        ready = "document.querySelector('#mapInfo').textContent.includes('.png') && !document.body.inert"
        step('reload', lambda: (g.reload(), g.wait_for_function(ready), None)[2])
        def backups():
            g.click('#backupBtn')
            for i in range(10):
                g.click('#backupNow'); g.wait_for_function("document.querySelector('#backupState').textContent.includes('তৈরি')"); g.evaluate("document.querySelector('#backupState').textContent=''")
            g.locator('#backupDlg').get_by_text('বন্ধ করুন').click()
        step('10 manual backups', backups)
        def listing():
            t = time.time(); g.click('#backupBtn'); g.wait_for_function("document.querySelectorAll('#backupList p').length >= 10"); first = time.time() - t
            g.wait_for_function("(document.querySelector('#backupList').textContent.match(/যাচাই ঠিক/g)||[]).length >= 10"); return f'(rows visible {first:.2f}s, all verified {time.time() - t:.2f}s)'
        step('backup list', listing)
        def restore():
            before = g.input_value('#projects'); g.locator('#backupList p').first.get_by_text('পুনরুদ্ধার').click()
            g.wait_for_function("id => document.querySelector('#projects')?.value && document.querySelector('#projects').value !== id", arg=before); g.wait_for_function(ready); return None
        step('restore + open', restore)
        got = []; g.on('download', lambda d: got.append(d))
        def export():
            g.select_option('#actions', 'complete')
            while not got: g.wait_for_timeout(100)
            got[0].save_as('/tmp/bench.bhumipro')
        step('complete export', export)
        g2 = fresh()
        step('complete import', lambda: (g2.set_input_files('#importFile', '/tmp/bench.bhumipro'), g2.wait_for_function(ready), None)[2])
finally:
    srv.kill()
