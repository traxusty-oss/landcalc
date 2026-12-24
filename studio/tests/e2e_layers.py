import subprocess, sys, time, io
from PIL import Image
from playwright.sync_api import sync_playwright
failed = 0
def check(n, ok):
    global failed; failed += not ok; print(('PASS ' if ok else 'FAIL ') + n, flush=True)
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8796'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
b = io.BytesIO(); Image.new('RGB', (800, 600), 'white').save(b, 'PNG')
try:
  with sync_playwright() as p:
    g = p.chromium.launch().new_page(viewport={'width': 1280, 'height': 900}); errors = []; answer = ['দাগ Plot']
    g.on('pageerror', lambda e: errors.append(str(e))); g.on('dialog', lambda d: d.accept(answer[0]))
    g.goto('http://localhost:8796/'); g.wait_for_timeout(700)
    g.set_input_files('#file', files=[{'name': 'a.png', 'mimeType': 'image/png', 'buffer': b.getvalue()}]); g.wait_for_timeout(600)
    r = g.locator('#map').bounding_box(); cx, cy = r['x'] + r['width'] / 2, r['y'] + r['height'] / 2
    def tap(x, y): g.mouse.click(cx + x, cy + y); g.wait_for_timeout(100)
    def drag(a, c): g.mouse.move(cx + a[0], cy + a[1]); g.mouse.down(); g.mouse.move(cx + c[0], cy + c[1], steps=6); g.mouse.up(); g.wait_for_timeout(200)
    def data():
        g.wait_for_timeout(1100)
        return g.evaluate("()=>new Promise(ok=>{const q=indexedDB.open('bhumipro-studio');q.onsuccess=()=>{const a=q.result.transaction('projects').objectStore('projects').getAll();a.onsuccess=()=>ok(JSON.parse(a.result[0].data))}})")
    for x, y in [(-100, -80), (100, -80), (100, 80)]: tap(x, y)
    g.click('#close'); g.click('#rows tr:first-child button'); g.click('#pointName')
    g.fill('#dpi', '200'); g.check('#dpiOk'); g.click('#dpiUse')
    g.click('[data-tool=mline]'); tap(-150, 120); tap(50, 120)
    one = g.text_content('#lineList'); g.select_option('#scale', '32'); check('line length recalculated', 'ফুট' in one and g.text_content('#lineList') != one)
    g.select_option('#lengthUnit', 'meter'); check('line unit', 'মিটার' in g.text_content('#lineList'))
    before = data()['measureLines'][0]; drag((-50, 120), (-50, 150)); moved = data()['measureLines'][0]
    check('move line', moved['a']['y'] > before['a']['y'] and moved['b']['y'] > before['b']['y'])
    answer[0] = 'বাংলা and English'; g.click('[data-tool=text]'); tap(0, 180)
    old = data()['annotations'][0]; drag((0, 180), (60, 200)); check('text add and move', old['text'] == answer[0] and data()['annotations'][0]['x'] > old['x'])
    answer[0] = 'নতুন লেখা'; g.click('#itemEdit')
    g.fill('[data-id=annotation][data-style=size]', '30'); g.press('[data-id=annotation][data-style=size]', 'Tab')
    t = data()['annotations'][0]; check('text edit and per-text size', t['text'] == 'নতুন লেখা' and t['size'] == 30)
    shot = g.locator('#map').screenshot()
    g.select_option('[data-id=points][data-style=shape]', 'square'); g.wait_for_timeout(300)
    check('point style changes drawing and is saved', g.locator('#map').screenshot() != shot and next(l for l in data()['layers'] if l['id'] == 'points')['style'] == {'shape': 'square'})
    g.click('[data-id=annotation][data-key=locked]'); g.click('#itemDel'); check('locked layer: no delete', len(data()['annotations']) == 1)
    keep = data()
    for _ in range(4): g.click('#undo')
    now = data()
    check('undo skips locked layer, keeps lock, undoes others', now['annotations'] == keep['annotations'] and next(l for l in now['layers'] if l['id'] == 'annotation')['locked'] and now != keep)
    for _ in range(4): g.click('#redo')
    again = data(); check('redo restores', all(again[k] == keep[k] for k in ['parcels', 'measureLines', 'annotations']))
    g.click('[data-id=annotation][data-key=locked]'); g.click('[data-tool=text]'); tap(60, 200); g.click('#itemDel'); gone = len(data()['annotations']) == 0; g.click('#undo'); check('delete and undo text', gone and len(data()['annotations']) == 1)
    g.click('[data-tool=mline]'); g.click('#lineList button'); g.click('#itemDel'); gone = not data()['measureLines']; g.click('#undo'); check('delete and undo line', gone and len(data()['measureLines']) == 1)
    for q in ['দাগ', '১']:
        g.fill('#search', q); g.press('#search', 'Enter'); g.locator('#search').blur(); check('search ' + q, 'দাগ Plot' in g.text_content('#results') and g.locator('#rows tr.picked').count() == 1)
    saved = data(); g.reload(); g.wait_for_timeout(1500); after = data()
    check('reload keeps lines, texts, styles', all(after[k] == saved[k] for k in ['parcels', 'measureLines', 'annotations', 'layers', 'history']) and 'রেখা' in g.text_content('#lineList'))
    check('no errors', not errors)
finally:
    srv.kill(); print('FAILED', failed)
