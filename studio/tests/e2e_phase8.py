import subprocess, sys, time, io
from PIL import Image
from playwright.sync_api import sync_playwright
failed = 0
def check(n, ok):
    global failed; failed += not ok; print(('PASS ' if ok else 'FAIL ') + n, flush=True)
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8798'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
b = io.BytesIO(); Image.new('RGB', (800, 600), 'white').save(b, 'PNG')
DB = "([s,js])=>new Promise(ok=>{const q=indexedDB.open('bhumipro-studio');q.onsuccess=()=>{const t=q.result.transaction(s,'readwrite'),st=t.objectStore(s),a=st.getAll();a.onsuccess=()=>{const out=a.result;if(js)new Function('st','rows',js)(st,out);t.oncomplete=()=>{q.result.close();ok(out.map(r=>({data:r.data,kind:r.kind,id:r.id})))}}}})"
try:
  with sync_playwright() as p:
    g = p.chromium.launch().new_page(viewport={'width': 1280, 'height': 900}); errors = []
    g.on('pageerror', lambda e: errors.append(str(e))); g.on('dialog', lambda d: d.accept())
    g.goto('http://localhost:8798/'); g.wait_for_timeout(700)
    g.set_input_files('#file', files=[{'name': 'a.png', 'mimeType': 'image/png', 'buffer': b.getvalue()}]); g.wait_for_timeout(600)
    r = g.locator('#map').bounding_box(); cx, cy = r['x'] + r['width'] / 2, r['y'] + r['height'] / 2
    def tap(x, y): g.mouse.click(cx + x, cy + y); g.wait_for_timeout(100)
    rows = lambda s='projects', js=None: (g.wait_for_timeout(1100), g.evaluate(DB, [s, js]))[1]
    import json
    cur = lambda: json.loads(rows()[0]['data'])
    for x, y in [(-100, -80), (100, -80), (100, 80), (-100, 80)]: tap(x, y)
    g.click('#close'); g.click('[data-tool=mline]'); tap(-40, 0); tap(40, 0)
    g.select_option('#lineMode', 'bound'); tap(-100, -80); tap(100, 80)
    start = cur()
    g.click('#parcelCopy'); d = cur(); a, c = d['parcels']
    check('duplicate: new ids, rebound line, free line copied, original intact', not {q['id'] for q in a['points']} & {q['id'] for q in c['points']} and len(d['measureLines']) == 4 and {d['measureLines'][3]['bind']['a'], d['measureLines'][3]['bind']['b']} <= {q['id'] for q in c['points']} and a == start['parcels'][0] and d['measureLines'][:2] == start['measureLines'])
    g.click('#undo'); d = cur(); check('one undo removes whole copy', d['parcels'] == start['parcels'] and d['measureLines'] == start['measureLines'])
    g.click('#redo'); check('redo brings it back', len(cur()['measureLines']) == 4); g.click('#undo')
    g.click('[data-tool=select]'); tap(-100, -80); g.click('#del'); g.click('#boundDlg [value=delete]'); g.click('#undo'); d = cur()
    check('delete point + line: one undo restores both', d['parcels'] == start['parcels'] and d['measureLines'] == start['measureLines'])
    g.click('[data-id=measure][data-key=locked]'); tap(-100, -80); g.click('#del')
    check('locked measure layer: refused with reason', 'লক' in g.text_content('#message') and cur()['parcels'] == start['parcels']); g.click('[data-id=measure][data-key=locked]')
    check('automatic backup exists', any(x['kind'] == 'auto' for x in rows('backups')))
    g.click('#backupBtn'); g.click('#backupNow'); g.wait_for_selector('#backupState:has-text("তৈরি")'); kept = cur()
    check('manual backup listed', 'হাতে' in g.text_content('#backupList') and 'যাচাই ঠিক' in g.text_content('#backupList'))
    g.evaluate("()=>{window.o=IDBObjectStore.prototype.add;IDBObjectStore.prototype.add=()=>{throw new DOMException('x','QuotaExceededError')}}")
    n = len(rows('backups')); g.click('#backupNow'); g.wait_for_timeout(500)
    check('quota failure: message, no partial backup', len(rows('backups')) == n and 'হয়নি' in g.text_content('#backupState')); g.evaluate('()=>{IDBObjectStore.prototype.add=window.o}')
    g.locator('#backupList p').first.get_by_text('পুনরুদ্ধার').click(); g.wait_for_timeout(2500)
    all_rows = [json.loads(x['data']) for x in rows()]
    check('restore makes a new copy, original unchanged', len(all_rows) == 2 and kept in all_rows)
    g.select_option('#projects', kept['id']); g.wait_for_timeout(1500)
    rows('backups', "for(const r of rows){r.data=r.data+' ';st.put(r)}")
    g.click('#backupBtn'); g.wait_for_timeout(800)
    t = g.text_content('#backupList'); check('corrupted backup marked, no restore button', 'নষ্ট' in t and 'যাচাই ঠিক' not in t and g.locator('#backupList').get_by_text('পুনরুদ্ধার').count() == 0)
    g.locator('#backupList').get_by_text('মুছুন').first.click(); g.wait_for_timeout(500); check('delete backup', len(rows('backups')) == n - 1)
    g.locator('#backupDlg').get_by_text('বন্ধ করুন').click(); g.click('#backupBtn'); g.click('#backupNow'); g.wait_for_timeout(700)
    rows('files', "st.clear()"); g.locator('#backupDlg').get_by_text('বন্ধ করুন').click(); g.click('#backupBtn'); g.wait_for_timeout(800)
    check('missing asset: backup not restorable', g.locator('#backupList').get_by_text('পুনরুদ্ধার').count() == 0)
    check('no errors', not errors)
finally:
    srv.kill(); print('FAILED', failed)
