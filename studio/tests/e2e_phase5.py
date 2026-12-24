import subprocess, time, io, json
from PIL import Image
from playwright.sync_api import sync_playwright
failed = 0
def check(name, ok):
    global failed; failed += not ok; print(('PASS ' if ok else 'FAIL ') + name, flush=True)
def img(fmt, size=(600, 400), **kw):
    b = io.BytesIO(); Image.new('RGB', size, (210, 220, 200)).save(b, fmt, **kw); return b.getvalue()
DB = "new Promise(ok=>{const q=indexedDB.open('bhumipro-studio');q.onsuccess=()=>{const t=q.result.transaction(['projects','files'],'readwrite');%s}})"
ALL = DB % "const a=t.objectStore('projects').getAll(),f=t.objectStore('files').getAllKeys();t.oncomplete=()=>ok([a.result,f.result])"
srv = subprocess.Popen(['python3', '-m', 'http.server', '8766'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
URL = 'http://localhost:8766/'
try:
  with sync_playwright() as p:
    browser = p.chromium.launch()
    def fresh():
        c = browser.new_context(accept_downloads=True, viewport={'width': 1200, 'height': 800}); g = c.new_page(); g.set_default_timeout(15000)
        g.on('dialog', lambda d: d.accept()); g.goto(URL); g.wait_for_timeout(600); return c, g
    saved = lambda g: (g.wait_for_timeout(1500), g.text_content('#saveState').startswith('সংরক্ষিত'))[1]
    state = lambda g: (g.text_content('#mapInfo'), g.text_content('#rows'))
    def imp(g, files):
        g.set_input_files('#importFile', files=files); g.wait_for_timeout(3000)
    cases = [('png', img('PNG'), 'image/png'), ('jpg', img('JPEG'), 'image/jpeg'), ('pdf', img('PDF', resolution=100), 'application/pdf'), ('large.pdf', img('PDF', (3000, 2200), resolution=72), 'application/pdf')]
    for ext, data, mime in cases:
      try:
        c, g = fresh(); name = 'map.' + ext
        g.set_input_files('#file', files=[{'name': name, 'mimeType': mime, 'buffer': data}])
        if ext.endswith('pdf'):
            g.wait_for_selector('#pdfOk:enabled'); g.click('#pdfOk')
        g.wait_for_function(f"document.querySelector('#mapInfo').textContent.includes('{name}')")
        box = g.locator('#map').bounding_box(); x, y = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
        for dx, dy in [(-60, -40), (60, -40), (0, 50)]: g.mouse.click(x + dx, y + dy)
        g.click('#close'); ok = saved(g); before = state(g)
        g.reload(); g.wait_for_timeout(2500); check(ext + ' reload', ok and state(g) == before)
        for mode, count in [('complete', 1), ('light', 2)]:
            got = []; h = lambda d: got.append(d); g.on('download', h); g.select_option('#actions', mode); g.wait_for_timeout(1500); g.remove_listener('download', h)
            files = [{'name': d.suggested_filename, 'mimeType': 'application/octet-stream', 'buffer': open(d.path(), 'rb').read()} for d in got]
            c2, g2 = fresh(); imp(g2, files)
            check(f'{ext} {mode} export/import', len(files) == count and state(g2) == before)
            if ext == 'png':
                n = g2.evaluate(ALL)
                bad = [dict(f) for f in files]
                if mode == 'complete':
                    j = json.loads(bad[0]['buffer']); j['asset']['data'] = 'AAAA' + j['asset']['data'][4:]; bad[0]['buffer'] = json.dumps(j, separators=(',', ':'), ensure_ascii=False).encode()
                else: bad[1]['buffer'] = img('PNG', (10, 10))
                imp(g2, bad); check(mode + ' wrong asset rejected, nothing changed', g2.evaluate(ALL) == n and 'ইমপোর্ট হয়নি' in g2.text_content('#message'))
                if mode == 'light':
                    imp(g2, files[:1]); check('light missing asset rejected', g2.evaluate(ALL) == n)
                imp(g2, files); rows, keys = g2.evaluate(ALL)
                check(mode + ' ID collision: new project, one blob', len(rows) == 2 and len({r['id'] for r in rows}) == 2 and len(keys) == 1)
            c2.close()
        c.close()
      except Exception as e: check(ext + ' ' + str(e).split('\n')[0], False)
    c, g = fresh(); g.fill('#name', 'নাম-এক'); g.press('#name', 'Tab'); saved(g)
    g2 = c.new_page(); g2.goto(URL); g2.wait_for_timeout(1000)
    g.fill('#name', 'নাম-দুই'); g.press('#name', 'Tab'); saved(g)
    g2.fill('#name', 'পুরোনো ট্যাব'); g2.press('#name', 'Tab'); g2.wait_for_timeout(1500)
    check('rename + two-tab conflict', [r['name'] for r in g.evaluate(ALL)[0]] == ['নাম-দুই'] and 'অন্য ট্যাবে' in g2.text_content('#saveState'))
    g2.on('dialog', lambda d: d.accept()); g2.close()
    g.evaluate(DB % "const s=t.objectStore('projects');s.getAll().onsuccess=e=>{const r=e.target.result[0],d=JSON.parse(r.data);d.schema=1;r.data=JSON.stringify(d);s.put(r)};t.oncomplete=ok")
    g.reload(); g.wait_for_timeout(1500); r = g.evaluate(ALL)[0][0]
    # Phase 8: the closed tab's refused (conflicting) change is offered for recovery
    check('conflicting tab\'s unsaved work offered for recovery', g.locator('#recoveryDlg').count() == 1 and 'পুরোনো ট্যাব' in g.text_content('#recoveryDlg'))
    g.locator('#recoveryDlg').get_by_text('পরে দেখব').click()
    check('schema 1 -> 2 with backup', json.loads(r['data'])['schema'] == 2 and json.loads(r['backup'])['schema'] == 1)
    g.evaluate("() => { IDBObjectStore.prototype.put = () => { throw new DOMException('x', 'QuotaExceededError') } }")
    g.fill('#name', 'জায়গা নেই'); g.press('#name', 'Tab'); g.wait_for_timeout(1500)
    check('quota warning, old data kept', 'পূর্ণ' in g.text_content('#saveState') and g.evaluate(ALL)[0][0]['name'] == 'নাম-দুই')
    g.reload(); g.wait_for_timeout(1000)
    while g.locator('#recoveryDlg').count(): g.locator('#recoveryDlg').get_by_text('পরে দেখব').click(); g.wait_for_timeout(200)
    g.select_option('#actions', 'delete'); g.wait_for_timeout(1500)
    check('delete', g.evaluate(ALL) == [[], []])
finally:
  srv.kill(); print('FAILED:', failed)
