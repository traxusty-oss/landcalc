"""Final verification. usage: e2e_verify.py png|jpg|pdf [http]   (http = non-secure origin)"""
import subprocess, sys, time, io, json, base64, hashlib, math, re
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
ext, insecure = sys.argv[1], 'http' in sys.argv[2:]
failed = 0; total = 0
def check(name, ok, extra=''):
    global failed, total; total += 1; failed += not ok; print(('PASS ' if ok else 'FAIL ') + f'[{ext}{" http" if insecure else ""}] {name}' + ('' if ok else f' {extra}'), flush=True)
def drawing(fmt, shade, **kw):
    im = Image.new('RGB', (800, 600), (shade, 230, 210)); ImageDraw.Draw(im).rectangle([100, 100, 700, 500], outline=(0, 0, 0), width=3)
    b = io.BytesIO(); im.save(b, fmt, **kw); return b.getvalue()
import functools
@functools.lru_cache(None)
def make(shade):
    return drawing('PDF', shade, resolution=100) if ext == 'pdf' else drawing('PNG', shade, dpi=(200, 200)) if ext == 'png' else drawing('JPEG', shade, dpi=(200, 200))
mime = {'png': 'image/png', 'jpg': 'image/jpeg', 'pdf': 'application/pdf'}[ext]
DUMP = """async()=>{const q=await new Promise(o=>{const r=indexedDB.open('bhumipro-studio');r.onsuccess=()=>o(r.result)});
const all=s=>new Promise(o=>{const r=q.transaction(s).objectStore(s).getAll();r.onsuccess=()=>o(r.result)});
const p=await all('projects'),f=await all('files');q.close();
return {p,f:await Promise.all(f.map(async x=>[x.sha256,x.blob.size,Array.from(new Uint8Array(await x.blob.arrayBuffer())).reduce((h,b)=>(Math.imul(h,31)+b)|0,0)]))}}"""
port = 8771 + ['png', 'jpg', 'pdf'].index(ext) + 3 * insecure
srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(port)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
URL = f'http://{"bhumi.test" if insecure else "localhost"}:{port}/'
IDS = ['mapInfo', 'hash', 'perimeter', 'areas', 'rows', 'count', 'state', 'calStatus', 'calNote', 'calDetail', 'calNow', 'calList']
try:
  with sync_playwright() as p:
    browser = p.chromium.launch(args=['--no-proxy-server', '--host-resolver-rules=MAP bhumi.test 127.0.0.1'])
    errors = []
    def fresh():
        c = browser.new_context(accept_downloads=True, viewport={'width': 1280, 'height': 900}); g = c.new_page(); g.set_default_timeout(20000)
        g.on('dialog', lambda d: d.accept()); g.on('pageerror', lambda e: errors.append(str(e))); g.goto(URL); g.wait_for_timeout(700); return c, g
    def texts(g):
        s = {i: g.text_content('#' + i) for i in IDS}
        s['refs'] = g.eval_on_selector_all('#calList input', 'a=>a.map(x=>x.value)')
        s['btn'] = [g.is_disabled('#undo'), g.is_disabled('#redo')]; s['dpi'] = g.input_value('#dpi'); s['scale'] = g.input_value('#scale')
        return s
    def data(g):
        g.wait_for_timeout(1200)
        cur = g.evaluate("sessionStorage.getItem('bhumipro-studio-open')")
        d = json.loads([r for r in g.evaluate(DUMP)['p'] if r['id'] == cur][0]['data'])
        return {k: d[k] for k in ['map', 'calibration', 'parcels', 'scale', 'settings', 'layers', 'history']}
    def picture(g):
        g.click('#fit'); g.mouse.move(0, 0); g.wait_for_timeout(300); return g.locator('#map').screenshot()
    def snap(g): return texts(g), data(g), picture(g)
    def same(name, a, b):
        check(name + ': panel text (area, perimeter, calibration, refs, DPI)', a[0] == b[0], [k for k in a[0] if a[0][k] != b[0][k]])
        check(name + ': saved geometry, calibration, history', a[1] == b[1], [k for k in a[1] if a[1][k] != b[1][k]])
        check(name + ': canvas pixels incl. reference lines', a[2] == b[2])
    def walk(g, back):
        out = []
        for btn in ['#undo', '#redo']:
            while g.is_enabled(btn): g.click(btn); out.append(texts(g))
        for _ in range(back): g.click('#undo')
        return out
    def build(g, kind, shade=240):
        g.set_input_files('#file', files=[{'name': 'map.' + ext, 'mimeType': mime, 'buffer': make(shade)}])
        if ext == 'pdf': g.wait_for_selector('#pdfOk:enabled'); g.click('#pdfOk')
        g.wait_for_function("document.querySelector('#mapInfo').textContent.includes('map.')"); g.wait_for_timeout(300)
        r = g.locator('#map').bounding_box()
        def tap(x, y): g.mouse.click(r['x'] + r['width'] / 2 + x, r['y'] + r['height'] / 2 + y); g.wait_for_timeout(80)
        g.fill('#dpi', '200'); g.check('#dpiOk'); g.click('#dpiUse')
        if kind == 'known':
            for a, b, ft in [((-150, -100), (150, -100), '100'), ((-150, -100), (-150, 100), '66.67')]:
                g.click('#calAdd'); tap(*a); tap(*b); g.fill('#calFeet', ft); g.click('#calSave')
        g.click('[data-tool=draw]')
        for x, y in [(-100, -60), (110, -50), (90, 80), (-80, 70)]: tap(x, y)
        g.click('#close'); g.select_option('#scale', '32')
        g.click('#undo'); g.click('#undo')  # leaves a redo stack to persist
        g.click('#redo'); g.click('#undo')
        return tap
    def numbers(text): return [float(x.replace(',', '')) for x in re.findall(r'[\d,]+(?:\.\d+)?', text.translate(str.maketrans('০১২৩৪৫৬৭৮৯', '0123456789')))]
    def oracle(name, g):
        d = data(g); cal, q = d['calibration'], d['parcels'][0]; pts = q['points']
        k = cal['feetPerPx'] if cal['method'] == 'known-distance' else cal['inchPerPx'] * 5280 / d['scale']
        per = sum(math.dist((a['x'], a['y']), (b['x'], b['y'])) for a, b in zip(pts, pts[1:] + pts[:1])) * k
        area = abs(sum(a['x'] * b['y'] - b['x'] * a['y'] for a, b in zip(pts, pts[1:] + pts[:1]))) / 2 * k * k
        check(name + ': independent recompute of perimeter and area', q['closed'] and abs(numbers(g.text_content('#perimeter'))[0] - per) < 0.02 and any(abs(n - area) < 0.02 for n in numbers(g.text_content('#areas'))), (per, area, g.text_content('#perimeter'), g.text_content('#areas')))
    def export(g, mode):
        got = []; h = lambda d: got.append(d); g.on('download', h); g.select_option('#actions', mode); g.wait_for_timeout(1500); g.remove_listener('download', h)
        return [{'name': d.suggested_filename, 'mimeType': 'application/octet-stream', 'buffer': open(d.path(), 'rb').read()} for d in got]
    def imp(g, files): g.set_input_files('#importFile', files=files); g.wait_for_timeout(3000)
    for kind in ['known', 'dpi']:
        c, g = fresh()
        if insecure and kind == 'known': check('origin is non-secure, no crypto.subtle', g.evaluate('!isSecureContext && !crypto.subtle'))
        build(g, kind); g.click('#redo'); g.click('#redo'); oracle(kind, g); g.click('#undo'); g.click('#undo')
        before = snap(g); hist = walk(g, 2); before = snap(g)
        check(kind + ': stored SHA-256 equals hashlib', before[1]['map']['sha256'] == hashlib.sha256(make(240)).hexdigest())
        g.reload(); g.wait_for_timeout(2500); same(kind + ' reload', before, snap(g))
        check(kind + ' reload: every undo/redo step', walk(g, 2) == hist)
        files = {}
        for mode in ['complete', 'light']:
            files[mode] = export(g, mode)
            c2, g2 = fresh(); imp(g2, files[mode]); g2.wait_for_timeout(500)
            same(f'{kind} {mode} import', before, snap(g2))
            check(f'{kind} {mode} import: every undo/redo step', walk(g2, 2) == hist)
            g2.click('#redo'); g2.click('#redo'); oracle(f'{kind} {mode} import', g2); c2.close()
        c.close()
    # rejected imports must leave an existing, different project untouched
    c, g = fresh(); build(g, 'known', 120); g.wait_for_timeout(1500); keep = snap(g); dump = g.evaluate(DUMP)
    comp, (meta, asset) = files['complete'][0], files['light']
    def edit(f, fn):
        j = json.loads(f['buffer']); fn(j); return {**f, 'buffer': json.dumps(j, separators=(',', ':'), ensure_ascii=False).encode()}
    raw = make(240); flipped = raw[:len(raw) // 2] + bytes([raw[len(raw) // 2] ^ 1]) + raw[len(raw) // 2 + 1:]
    b64 = lambda b: base64.b64encode(b).decode()
    bad = {
      'complete: changed by one bit': [edit(comp, lambda j: j['asset'].update(data=b64(flipped)))],
      'complete: wrong asset': [edit(comp, lambda j: j['asset'].update(data=b64(make(60))))],
      'complete: asset missing': [edit(comp, lambda j: j['asset'].pop('data'))],
      'complete: declared hash altered': [edit(comp, lambda j: j['asset'].update(sha256='0' * 64))],
      'light: changed by one bit': [meta, {**asset, 'buffer': flipped}],
      'light: wrong asset': [meta, {**asset, 'buffer': make(60)}],
      'light: asset missing': [meta],
      'truncated JSON': [{**comp, 'buffer': comp['buffer'][:-40]}]}
    for name, fs in bad.items():
        g.evaluate("document.querySelector('#message').textContent=''"); imp(g, fs)
        check('reject ' + name, 'ইমপোর্ট হয়নি' in g.text_content('#message') and g.evaluate(DUMP) == dump, g.text_content('#message'))
    for method in ['put', 'add']:
        g.evaluate(f"()=>{{window.o=IDBObjectStore.prototype.{method};IDBObjectStore.prototype.{method}=()=>{{throw new DOMException('x','QuotaExceededError')}}}}")
        imp(g, [comp]); check(f'storage failure in {method} during import: nothing partial', g.evaluate(DUMP) == dump)
        g.evaluate(f"()=>{{IDBObjectStore.prototype.{method}=window.o}}")
    g.reload(); g.wait_for_timeout(2500); same('existing project after all rejected imports', keep, snap(g)); c.close()
    # editor allows dragging a closed boundary across itself; such a project must still open
    c, g = fresh(); tap = build(g, 'known'); g.click('#redo'); g.click('#redo'); g.click('[data-tool=select]')
    r = g.locator('#map').bounding_box(); cx, cy = r['x'] + r['width'] / 2, r['y'] + r['height'] / 2
    g.mouse.move(cx - 100, cy - 60); g.mouse.down(); g.mouse.move(cx + 40, cy + 140, steps=8); g.mouse.up(); g.wait_for_timeout(1500)
    crossed = g.text_content('#state'); n = g.text_content('#count'); g.reload(); g.wait_for_timeout(2500)
    check('self-crossing boundary was created', 'ত্রুটি' in crossed, crossed)
    check('self-crossing project opens after reload', g.text_content('#count') == n and g.text_content('#state') == crossed, g.text_content('#message'))
    for mode in ['complete', 'light']:
        fs = export(g, mode); c2, g2 = fresh(); imp(g2, fs)
        check(f'self-crossing {mode} export/import', g2.text_content('#count') == n and g2.text_content('#state') == crossed, g2.text_content('#message')); c2.close()
    check('no JavaScript errors', not errors, errors[:2])
finally:
    srv.kill(); print(f'TOTAL {total} FAILED {failed}')
