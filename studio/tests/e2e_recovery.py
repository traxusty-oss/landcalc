"""Crash recovery: সত্যিকারের tab crash, browser process kill ও reload। চালানো: python3 tests/e2e_recovery.py"""
import subprocess, sys, time, io, json, tempfile, shutil, psutil
from PIL import Image
from playwright.sync_api import sync_playwright
failed = 0
def check(n, ok, extra=''):
    global failed; failed += not ok; print(('PASS ' if ok else 'FAIL ') + n + ('' if ok else f' {extra}'), flush=True)
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8795'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
png = io.BytesIO(); Image.new('RGB', (800, 600), 'white').save(png, 'PNG')
ALL = """s=>new Promise(ok=>{const q=indexedDB.open('bhumipro-studio');q.onsuccess=()=>{const a=q.result.transaction(s).objectStore(s).getAll();a.onsuccess=()=>{q.result.close();ok(a.result.map(r=>({data:r.data,key:r.key,id:r.id})))}}})"""
BLOCK = "()=>{const put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(...a){if(this.name==='projects')throw new DOMException('x','QuotaExceededError');return put.apply(this,a)}}"
SAVED = "document.querySelector('#saveState').textContent.startsWith('সংরক্ষিত')"
READY = "!document.body.inert && document.querySelector('#projects').options.length>0"
def run(base, args=()):
  tag = f'[{base.split("//")[1].split(":")[0]}]'
  profile = tempfile.mkdtemp()
  with sync_playwright() as p:
    errors = []
    def launch():
        return p.chromium.launch_persistent_context(profile, args=list(args), viewport={'width': 1280, 'height': 900})
    def page(c):
        g = c.new_page(); g.set_default_timeout(20000); g.on('dialog', lambda d: d.accept('টীকা') if d.type == 'prompt' else d.accept()); g.on('pageerror', lambda e: errors.append(str(e)))
        g.goto(base); g.wait_for_function(READY); g.wait_for_timeout(800); return g
    rows = lambda g, s: [json.loads(r['data']) if s != 'recovery' else r for r in g.evaluate(ALL, s)]
    prompt = lambda g: g.locator('#recoveryDlg').count() == 1
    def tap(g, dx, dy):
        r = g.locator('#map').bounding_box(); g.mouse.click(r['x'] + r['width'] / 2 + dx, r['y'] + r['height'] / 2 + dy); g.wait_for_timeout(80)
    def crash(g):
        try: g.goto('chrome://crash')
        except Exception: pass
        g.close()
    saved = lambda g: (g.wait_for_timeout(900), g.wait_for_function(SAVED))
    c = launch(); g = page(c)
    g.set_input_files('#file', files=[{'name': 'a.png', 'mimeType': 'image/png', 'buffer': png.getvalue()}]); saved(g)
    for x, y in [(-100, -80), (100, -80), (100, 80), (-100, 80)]: tap(g, x, y)
    g.click('#close'); g.click('[data-tool=mline]'); tap(g, -40, 0); tap(g, 40, 0)
    g.click('[data-tool=text]'); tap(g, 0, 40); saved(g)
    g.click('[data-id=measure][data-key=locked]'); saved(g)
    original = rows(g, 'projects')[0]
    check(tag + ' saved work leaves no snapshot', rows(g, 'recovery') == [])
    check(tag + ' test data has a line, an annotation and a locked layer', len(original['measureLines']) == 1 and len(original['annotations']) == 1 and any(l['id'] == 'measure' and l['locked'] for l in original['layers']))
    crash(g); g = page(c)
    check(tag + ' tab crash after save: no prompt, work intact', not prompt(g) and rows(g, 'projects') == [original])
    def unsaved_change(g):
        g.evaluate(BLOCK); g.click('[data-tool=draw]'); g.click('#new'); tap(g, -150, -150); tap(g, -120, -150); g.wait_for_timeout(700)
    unsaved_change(g)
    snap = rows(g, 'recovery'); check(tag + ' unsaved change has a snapshot', len(snap) == 1)
    other = page(c)
    check(tag + ' a live tab\'s snapshot is not offered to another tab', not prompt(other)); other.close()
    crash(g); g = page(c)
    check(tag + ' tab crash: prompt shown', prompt(g))
    g.locator('#recoveryDlg').get_by_text('পরে দেখব').click(); g.reload(); g.wait_for_function(READY); g.wait_for_timeout(1000)
    check(tag + ' "later" keeps the snapshot', prompt(g) and len(rows(g, 'recovery')) == 1)
    g.locator('#recoveryDlg').get_by_text('পুনরুদ্ধার', exact=True).click(); g.wait_for_timeout(2500); g.wait_for_function(READY)
    all_p = rows(g, 'projects'); copy = [q for q in all_p if q['id'] != original['id']]
    check(tag + ' restore: new copy, original unchanged, snapshot gone', len(all_p) == 2 and original in all_p and rows(g, 'recovery') == [] and not prompt(g))
    k = copy[0] if copy else {}
    check(tag + ' restored copy has unsaved parcel, line, annotation and lock', len(k.get('parcels', [])) == 2 and len(k['parcels'][1]['points']) == 2 and k['measureLines'] == original['measureLines'] and k['annotations'] == original['annotations'] and k['layers'] == original['layers'])
    g.click('#undo'); saved(g); u = [q for q in rows(g, 'projects') if q['id'] == k['id']][0]
    g.click('#redo'); saved(g); r = [q for q in rows(g, 'projects') if q['id'] == k['id']][0]
    check(tag + ' undo/redo work on the restored copy', len(u['parcels'][1]['points']) == 1 and len(r['parcels'][1]['points']) == 2)
    before = rows(g, 'projects')
    unsaved_change(g); crash(g); g = page(c)
    g.locator('#recoveryDlg').get_by_text('বাতিল করে মুছুন').click(); g.wait_for_timeout(600)
    check(tag + ' discard removes only the snapshot', rows(g, 'recovery') == [] and rows(g, 'projects') == before and not prompt(g))
    unsaved_change(g); g.reload(); g.wait_for_function(READY); g.wait_for_timeout(1200)
    check(tag + ' reload while save is failing: prompt', prompt(g))
    g.evaluate("""()=>new Promise(ok=>{const q=indexedDB.open('bhumipro-studio');q.onsuccess=()=>{const t=q.result.transaction('recovery','readwrite'),s=t.objectStore('recovery'),a=s.getAll();a.onsuccess=()=>a.result.forEach(r=>{r.data+=' ';s.put(r)});t.oncomplete=()=>{q.result.close();ok()}}})""")
    g.reload(); g.wait_for_function(READY); g.wait_for_timeout(1200)
    d = g.locator('#recoveryDlg')
    check(tag + ' corrupted snapshot: marked, cannot be restored', 'নষ্ট' in d.text_content() and d.get_by_text('পুনরুদ্ধার', exact=True).count() == 0)
    d.get_by_text('বাতিল করে মুছুন').click(); g.wait_for_timeout(600)
    # real timing, nothing stubbed: crash before the 600 ms auto-save delay has passed
    n = len(rows(g, 'projects')); g.click('[data-tool=draw]'); g.click('#new'); tap(g, 150, 150); crash(g); g = page(c)
    check(tag + ' crash 80 ms after a change (before auto-save): prompt', prompt(g))
    if prompt(g): g.locator('#recoveryDlg').get_by_text('বাতিল করে মুছুন').click(); g.wait_for_timeout(500)
    # brand new project with a drawing that was never saved, then the whole browser is killed
    g.select_option('#projects', 'new'); g.wait_for_timeout(1500); g.wait_for_function(READY)
    g.evaluate(BLOCK)
    big = io.BytesIO(); Image.new('RGB', (640, 480), 'red').save(big, 'PNG')
    g.set_input_files('#file', files=[{'name': 'new.png', 'mimeType': 'image/png', 'buffer': big.getvalue()}]); g.wait_for_timeout(1500)
    n = len(rows(g, 'projects'))
    for proc in psutil.Process().children(recursive=True):
        try:
            if 'chrom' in proc.name() or 'headless' in proc.name(): proc.kill()
        except psutil.Error: pass
    time.sleep(2)
    try: c.close()
    except Exception: pass
    c = launch(); g = page(c)
    check(tag + ' browser killed (SIGKILL): prompt', prompt(g))
    g.locator('#recoveryDlg').get_by_text('পুনরুদ্ধার', exact=True).click(); g.wait_for_timeout(2500); g.wait_for_function(READY)
    check(tag + ' never-saved drawing restored with the project', len(rows(g, 'projects')) == n + 1 and 'new.png' in g.text_content('#mapInfo'))
    check(tag + ' no JavaScript errors', not errors, errors)
    c.close()
  shutil.rmtree(profile, ignore_errors=True)
try:
    run('http://localhost:8795/')
    run('http://studio.test:8795/', ['--host-resolver-rules=MAP studio.test 127.0.0.1'])  # plain HTTP: no Web Locks
finally:
    srv.kill(); print('FAILED', failed)
