import subprocess, sys, time, io
from PIL import Image
from playwright.sync_api import sync_playwright
failed = 0
def check(n, ok):
    global failed; failed += not ok; print(('PASS ' if ok else 'FAIL ') + n, flush=True)
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8797'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
b = io.BytesIO(); Image.new('RGB', (800, 600), 'white').save(b, 'PNG')
try:
  with sync_playwright() as p:
    g = p.chromium.launch().new_page(viewport={'width': 1280, 'height': 900}); errors = []
    g.on('pageerror', lambda e: errors.append(str(e))); g.on('dialog', lambda d: d.accept('নাম X'))
    g.goto('http://localhost:8797/'); g.wait_for_timeout(700)
    g.set_input_files('#file', files=[{'name': 'a.png', 'mimeType': 'image/png', 'buffer': b.getvalue()}]); g.wait_for_timeout(600)
    r = g.locator('#map').bounding_box(); cx, cy = r['x'] + r['width'] / 2, r['y'] + r['height'] / 2
    def tap(x, y): g.mouse.click(cx + x, cy + y); g.wait_for_timeout(100)
    def data():
        g.wait_for_timeout(1100)
        return g.evaluate("()=>new Promise(ok=>{const q=indexedDB.open('bhumipro-studio');q.onsuccess=()=>{const a=q.result.transaction('projects').objectStore('projects').getAll();a.onsuccess=()=>ok(JSON.parse(a.result[0].data))}})")
    lines = lambda: g.text_content('#lineList')
    for x, y in [(-100, -80), (100, -80), (100, 80), (-100, 80)]: tap(x, y)
    g.click('#close'); g.fill('#dpi', '200'); g.check('#dpiOk'); g.click('#dpiUse')
    g.click('[data-tool=mline]'); tap(-150, 130); shot = g.locator('#map').screenshot(); g.mouse.move(cx + 80, cy + 150); g.wait_for_timeout(300)
    check('live preview before second tap', g.locator('#map').screenshot() != shot); tap(80, 130)
    g.select_option('#lineMode', 'bound'); tap(-100, -80); tap(100, 80)
    d = data(); free, bnd = d['measureLines']; pts = d['parcels'][0]['points']
    check('free and bound lines made', 'bind' not in free and bnd['bind'] == {'a': pts[0]['id'], 'b': pts[2]['id']})
    before = lines(); g.click('[data-tool=select]')
    g.mouse.move(cx - 100, cy - 80); g.mouse.down(); g.mouse.move(cx - 160, cy - 120, steps=6); g.mouse.up(); moved = lines()
    check('bound line follows moved point, free line does not', moved != before and moved.split('রেখা')[1] == before.split('রেখা')[1])
    g.click('#undo'); u = lines(); g.click('#redo'); check('move undo/redo', u == before and lines() == moved)
    g.click('#rows tr:first-child button'); g.click('#pointName'); check('rename keeps link', 'নাম X–' in lines() and data()['measureLines'][1]['bind'] == bnd['bind'])
    def delete(choice):
        g.click('#rows tr:first-child button'); g.click('#del'); shown = g.locator('#boundDlg').is_visible(); g.click(f'#boundDlg [value={choice}]'); g.wait_for_timeout(200); return shown
    keep = data()
    check('warning, cancel changes nothing', delete('cancel') and data()['parcels'] == keep['parcels'] and data()['measureLines'] == keep['measureLines'])
    delete('free'); d = data(); check('convert to free', len(d['parcels'][0]['points']) == 3 and d['measureLines'][1]['bind'] is None and len(d['measureLines']) == 2)
    g.click('#undo'); d = data(); check('undo restores point and link', d['parcels'][0]['points'] == keep['parcels'][0]['points'] and d['measureLines'][1]['bind'] == bnd['bind'])
    delete('delete'); d = data(); check('delete with line', len(d['measureLines']) == 1 and len(d['parcels'][0]['points']) == 3)
    g.click('#undo'); check('undo delete', data()['measureLines'] == keep['measureLines'])
    g.click('#parcelDelete'); check('parcel delete warns too', g.locator('#boundDlg').is_visible()); g.click('#boundDlg [value=cancel]')
    saved = data(); text = lines(); g.reload(); g.wait_for_timeout(1500)
    check('reload keeps both kinds', data()['measureLines'] == saved['measureLines'] and lines() == text)
    check('no errors', not errors)
finally:
    srv.kill(); print('FAILED', failed)
