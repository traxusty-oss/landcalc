import subprocess, sys, time, io, json
from PIL import Image
from playwright.sync_api import sync_playwright
failed = 0
def check(name, ok, x=''):
    global failed; failed += not ok; print(('PASS ' if ok else 'FAIL ') + name, '' if ok else x, flush=True)
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8790'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
b = io.BytesIO(); Image.new('RGB', (800, 600), 'white').save(b, 'PNG')
try:
  with sync_playwright() as p:
    g = p.chromium.launch().new_page(viewport={'width': 1280, 'height': 900}); errors = []; g.on('pageerror', lambda e: errors.append(str(e)))
    g.on('dialog', lambda d: d.accept()); g.goto('http://localhost:8790/'); g.wait_for_timeout(700)
    t = lambda i: g.text_content('#' + i)
    g.set_input_files('#file', files=[{'name': 'a.png', 'mimeType': 'image/png', 'buffer': b.getvalue()}]); g.wait_for_timeout(600)
    r = g.locator('#map').bounding_box()
    for x, y in [(-100, -80), (100, -80), (100, 80), (-100, 80)]: g.mouse.click(r['x'] + r['width'] / 2 + x, r['y'] + r['height'] / 2 + y)
    g.click('#close')
    check('uncalibrated: no length or area, no pixel lengths', t('perimeter') == '—' and t('areas') == '' and 'পিক্সেল' not in t('rows'), t('rows'))
    g.fill('#dpi', '200'); g.check('#dpiOk'); g.click('#dpiUse')
    feet = t('perimeter'); seen = {feet}
    for u in ['inch', 'yard', 'meter', 'kilometer', 'mile']:
        g.select_option('#lengthUnit', u); seen.add(t('perimeter'))
        unit = g.text_content(f'#lengthUnit option[value={u}]')
        check(u + ': perimeter and sides follow', t('perimeter').endswith(unit) and unit in t('rows'), t('perimeter'))
    check('all six units differ', len(seen) == 6); g.select_option('#lengthUnit', 'foot')
    a = t('areas'); g.select_option('#profile', 'shotok33'); bb = t('areas'); g.select_option('#profile', 'standard720')
    check('bigha profile changes rows and restores', a != bb and '(B)' in bb and t('areas') == a)
    g.select_option('#scale', '32'); changed = (t('perimeter'), t('areas')); check('calibration scale change recalculates', changed != (feet, a))
    full = (t('perimeter'), t('areas'), t('rows'))
    n = 0
    while g.is_enabled('#undo'): g.click('#undo'); n += 1
    for _ in range(n): g.click('#redo')
    check('undo all, redo all: same measurements', (t('perimeter'), t('areas'), t('rows')) == full)
    g.wait_for_timeout(1200)
    for count in [1000, 5000]:
        g.evaluate("""n=>new Promise(ok=>{const q=indexedDB.open('bhumipro-studio');q.onsuccess=()=>{const tx=q.result.transaction('projects','readwrite'),s=tx.objectStore('projects');
          s.getAll().onsuccess=e=>{const r=e.target.result[0],d=JSON.parse(r.data);d.history={undo:[],redo:[]};
          d.parcels[0].points=Array.from({length:n},(_,i)=>({id:'p'+i,x:Math.round((400+250*Math.cos(2*Math.PI*i/n))*1000)/1000,y:Math.round((300+250*Math.sin(2*Math.PI*i/n))*1000)/1000}));
          r.data=JSON.stringify(d);s.put(r)};tx.oncomplete=()=>{q.result.close();ok()}}})""", count)
        start = time.time(); g.reload(); g.wait_for_function("document.querySelector('#areas').rows.length === 6", timeout=30000)
        load = time.time() - start; start = time.time(); g.select_option('#lengthUnit', 'meter'); g.select_option('#lengthUnit', 'foot')
        check(f'{count} points (reload {load:.1f}s, two unit changes {time.time() - start:.1f}s)', 'বৈধ' in t('state') and g.locator('#rows tr').count() == 50, t('state'))
    check('no JavaScript errors', not errors, errors)
finally:
    srv.kill(); print('FAILED', failed)
