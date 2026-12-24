"""Data safety: C1, নকশা সরানো, ভাঙা প্রকল্প, ব্যাকআপ পরিষ্কার, সংরক্ষণ ব্যর্থতা। চালানো: python3 tests/e2e_datasafety.py"""
import subprocess, sys, time, io, json, pathlib
from PIL import Image
from playwright.sync_api import sync_playwright
failed = 0
def check(n, ok, extra=''):
    global failed; failed += not ok; print(('PASS ' if ok else 'FAIL ') + n + ('' if ok else f' {extra}'), flush=True)
root = pathlib.Path(__file__).resolve().parents[1]
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8797', '-d', str(root)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
def png(color):
    b = io.BytesIO(); Image.new('RGB', (800, 600), color).save(b, 'PNG'); return {'name': color + '.png', 'mimeType': 'image/png', 'buffer': b.getvalue()}
READY = "!document.body.inert && document.querySelector('#projects').options.length>0"
SAVED = "document.querySelector('#saveState').textContent.startsWith('সংরক্ষিত')"
ALL = """s=>new Promise(ok=>{const q=indexedDB.open('bhumipro-studio');q.onsuccess=()=>{const a=q.result.transaction(s).objectStore(s).getAll();a.onsuccess=()=>{q.result.close();ok(a.result)}}})"""
PUT = """([s,r])=>new Promise(ok=>{const q=indexedDB.open('bhumipro-studio');q.onsuccess=()=>{const t=q.result.transaction(s,'readwrite');t.objectStore(s).put(r);t.oncomplete=()=>{q.result.close();ok()}}})"""
try:
  with sync_playwright() as p:
    b = p.chromium.launch(); errors = []
    def fresh(accept=True):
        c = b.new_context(viewport={'width': 1280, 'height': 900}); g = c.new_page(); g.set_default_timeout(20000)
        g.answer = accept; g.asked = []
        def dialog(d):
            g.asked.append(d.message); d.accept() if g.answer else d.dismiss()
        g.on('dialog', dialog); g.on('pageerror', lambda e: errors.append(str(e)))
        g.goto('http://localhost:8797/'); g.wait_for_function(READY); return g
    def tap(g, dx, dy):
        r = g.locator('#map').bounding_box(); g.mouse.click(r['x'] + r['width'] / 2 + dx, r['y'] + r['height'] / 2 + dy); g.wait_for_timeout(80)
    def saved(g): g.wait_for_timeout(900); g.wait_for_function(SAVED)
    def reload(g): g.reload(); g.wait_for_function(READY); g.wait_for_timeout(700)
    stored = lambda g: [json.loads(r['data']) for r in g.evaluate(ALL, 'projects')]
    msg = lambda g: g.text_content('#message')
    bar = lambda g: g.is_visible('#alertBar')
    SQUARE = [(-100, -80), (100, -80), (100, 80), (-100, 80)]
    def square(g):
        for x, y in SQUARE: tap(g, x, y)
        g.click('#close')

    # C1, through the buttons
    for choice in ['রেখা মুছুন', 'স্বাধীন রেখা করুন']:
        g = fresh(); square(g)
        g.click('[data-tool=mline]'); g.select_option('#lineMode', 'bound'); tap(g, -100, -80); tap(g, 100, 80)
        g.click('[data-tool=select]'); tap(g, -100, -80); g.click('#del'); g.locator('#boundDlg').get_by_text(choice).click(); g.wait_for_timeout(200)
        g.click('[data-tool=mline]'); g.select_option('#lineMode', 'free'); tap(g, -40, 120); tap(g, 40, 120)
        g.click('[data-id=measure][data-key=locked]'); saved(g)
        before = stored(g); reload(g)
        check(f'C1 ({choice}): reopens after reload', not bar(g) and 'খোলা যায়নি' not in msg(g) and len(before[0]['parcels'][0]['points']) == 3 and stored(g) == before, msg(g))
        g.click('#undo'); g.wait_for_timeout(1200)
        check(f'C1 ({choice}): Undo behind the lock keeps every point', len(stored(g)[0]['parcels'][0]['points']) == 3)
        g.context.close()

    # removing / replacing the drawing
    g = fresh(); g.set_input_files('#file', files=[png('white')]); saved(g)
    g.fill('#dpi', '300'); g.check('#dpiOk'); g.click('#dpiUse'); saved(g); original = stored(g)[0]
    g.answer = False; g.asked.clear(); g.click('#removeMap'); g.wait_for_timeout(1200)
    check('remove drawing: asks and names the calibration', len(g.asked) == 1 and 'ক্যালিব্রেশন' in g.asked[0], g.asked)
    check('remove drawing: Cancel changes nothing', stored(g)[0] == original)
    g.answer = True; g.click('#removeMap'); saved(g)
    check('remove drawing: OK removes it', stored(g)[0]['map'] is None and stored(g)[0]['calibration'] is None)
    reload(g); g.click('#undo'); saved(g); s = stored(g)[0]
    check('remove drawing: Undo after reload restores drawing and calibration', s['map'] == original['map'] and s['calibration'] == original['calibration'] and 'white.png' in g.text_content('#mapInfo'))
    g.click('#redo'); saved(g); check('remove drawing: Redo removes again', stored(g)[0]['map'] is None)
    g.click('#undo'); saved(g); reload(g)
    check('remove drawing: restored project reopens', not bar(g) and 'white.png' in g.text_content('#mapInfo'))
    g.answer = False; g.set_input_files('#file', files=[png('yellow')]); g.wait_for_timeout(1500)
    check('replace drawing: Cancel keeps the old one', stored(g)[0]['map']['fileName'] == 'white.png' and 'white.png' in g.text_content('#mapInfo'))
    g.answer = True; g.set_input_files('#file', files=[png('yellow')]); g.wait_for_timeout(600); saved(g)
    check('replace drawing: OK replaces', stored(g)[0]['map']['fileName'] == 'yellow.png')
    g.click('#undo'); saved(g); s = stored(g)[0]
    check('replace drawing: Undo brings back drawing and calibration', s['map']['fileName'] == 'white.png' and s['calibration'] == original['calibration'])
    g.context.close()

    # a project that cannot be opened
    g = fresh(); square(g); saved(g)
    row = g.evaluate(ALL, 'projects')[0]; data = json.loads(row['data']); data['history']['undo'].append({'type': 'nonsense'}); row['data'] = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
    g.goto('about:blank'); g.goto('http://localhost:8797/css/studio.css'); g.evaluate(PUT, ['projects', row]); g.goto('http://localhost:8797/'); g.wait_for_function(READY); g.wait_for_timeout(800)
    check('broken project: banner, Bangla reason', bar(g) and 'খোলা যায়নি' in g.text_content('#alertText'))
    check('broken project: editing is off', all(g.eval_on_selector(s, 'e=>e.inert') for s in ['nav', 'main', 'aside']) and g.is_disabled('#name'))
    check('broken project: never says saved', not g.text_content('#saveState').startswith('সংরক্ষিত') and 'বন্ধ' in g.text_content('#saveState'))
    g.keyboard.press('Control+z'); g.keyboard.press('Delete'); g.wait_for_timeout(1200)
    check('broken project: stored data untouched', g.evaluate(ALL, 'projects')[0]['data'] == row['data'])
    g.locator('#alertBar').get_by_text('ব্যাকআপ থেকে পুনরুদ্ধার').click(); g.wait_for_timeout(1000)
    check('broken project: its backups can be reached, read and restore only', g.is_visible('#backupDlg') and g.locator('#backupList p').count() >= 1 and not g.is_visible('#backupNow') and g.locator('#backupList').get_by_text('মুছুন', exact=True).count() == 0)
    g.locator('#backupDlg').get_by_text('বন্ধ করুন').click()
    g.locator('#alertBar').get_by_text('মেরামত করা কপি', exact=True).click(); g.wait_for_timeout(2000); g.wait_for_function(READY)
    rows = g.evaluate(ALL, 'projects')
    check('broken project: repair makes a new copy, original kept as it was', len(rows) == 2 and any(r['data'] == row['data'] for r in rows) and not bar(g))
    g.context.close()

    # broken line reference and layer state open by themselves, original preserved
    g = fresh(); square(g); g.click('[data-tool=mline]'); g.select_option('#lineMode', 'bound'); tap(g, -100, -80); tap(g, 100, 80); saved(g)
    row = g.evaluate(ALL, 'projects')[0]; data = json.loads(row['data']); data['history'] = {'undo': [], 'redo': []}; data['measureLines'][0]['bind']['b'] = 'gone'; data['layers'] = data['layers'][:-1]; row['data'] = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
    g.goto('http://localhost:8797/css/studio.css'); g.evaluate(PUT, ['projects', row]); g.goto('http://localhost:8797/'); g.wait_for_function(READY); g.wait_for_timeout(1200)
    s = stored(g)[0]; keep = [x for x in g.evaluate(ALL, 'backups') if x['kind'] == 'original']
    check('broken reference: opens repaired', not bar(g) and 'মেরামত' in msg(g) and 'bind' not in s['measureLines'][0] and len(s['layers']) == 6, msg(g))
    check('broken reference: original text kept as a marked backup', len(keep) == 1 and keep[0]['data'] == row['data'] and keep[0]['pinned'])
    g.context.close()

    # damaged JSON must not take the other projects down
    g = fresh(); square(g); saved(g)
    g.goto('http://localhost:8797/css/studio.css'); g.evaluate(PUT, ['projects', {'id': 'bad', 'name': 'নষ্ট', 'updatedAt': '2000', 'data': '{"schema":2,', 'rev': 1}]); g.goto('http://localhost:8797/'); g.wait_for_function(READY); g.wait_for_timeout(800)
    check('corrupted record: the good project still opens', not bar(g) and g.locator('#projects option').count() == 3)
    g.select_option('#projects', 'bad'); g.wait_for_timeout(1500); g.wait_for_function(READY)
    check('corrupted record: blocked with a way to download it', bar(g) and g.locator('#alertBar').get_by_text('মূল তথ্য ডাউনলোড').count() == 1)
    g.locator('#alertBar').get_by_text('মেরামত করা কপি', exact=True).click(); g.wait_for_timeout(500)
    check('corrupted record: unrepairable is said so', 'হয়নি' in g.text_content('#alertText') and len(g.evaluate(ALL, 'projects')) == 2)
    g.context.close()

    # save failure
    g = fresh(); square(g); saved(g)
    g.evaluate("()=>{const put=IDBObjectStore.prototype.put;window.unblock=()=>IDBObjectStore.prototype.put=put;IDBObjectStore.prototype.put=function(...a){if(this.name==='projects')throw new DOMException('x','QuotaExceededError');return put.apply(this,a)}}")
    g.click('#new'); tap(g, -150, -150)
    check('unsaved change is not shown as saved', not g.text_content('#saveState').startswith('সংরক্ষিত'), g.text_content('#saveState'))
    g.wait_for_timeout(1200)
    check('save failure: clear Bangla warning', bar(g) and 'সংরক্ষিত হয়নি' in g.text_content('#alertText') and g.text_content('#saveState').startswith('⚠'))
    with g.expect_download() as d: g.locator('#alertBar').get_by_text('কাজের জরুরি কপি ডাউনলোড').click()
    check('save failure: emergency copy downloads', d.value.suggested_filename.endswith('.bhumipro'))
    g.evaluate('void window.unblock()'); g.locator('#alertBar').get_by_text('আবার চেষ্টা করুন').click(); saved(g)
    check('save failure: retry saves and clears the warning', not bar(g) and len(stored(g)[0]['parcels']) == 2)
    g.context.close()

    # backups: the limit is fixed; a marked one cannot be deleted directly; single delete asks
    g = fresh(); square(g); saved(g)
    g.click('#backupBtn'); g.click('#backupNow'); g.wait_for_timeout(800)
    check('no configurable limit or bulk cleanup control', g.locator('#backupKeep').count() == 0 and g.locator('#backupClean').count() == 0)
    g.locator('#backupList p').first.get_by_text('☆ গুরুত্বপূর্ণ করুন').click(); g.wait_for_timeout(800)
    check('marked backup cannot be deleted directly', g.locator('#backupList p').first.get_by_text('মুছুন', exact=True).is_disabled())
    total = len(g.evaluate(ALL, 'backups'))
    g.answer = False; g.locator('#backupList p').nth(1).get_by_text('মুছুন', exact=True).click(); g.wait_for_timeout(500)
    check('single delete asks and Cancel keeps it', len(g.evaluate(ALL, 'backups')) == total)
    g.context.close()

    # M1: a hidden layer takes no edits
    for layer in ['boundary', 'points']:
        g = fresh(); tap(g, -100, -80); tap(g, 100, -80); saved(g); before = stored(g)[0]['parcels']
        g.click(f'[data-id={layer}][data-key=visible]'); saved(g)
        tap(g, 100, 80); g.click('#new'); g.wait_for_timeout(1200)
        check(f'M1 ({layer} hidden): no point or parcel is added, reason shown', stored(g)[0]['parcels'] == before and 'লুকানো' in msg(g), msg(g))
        g.click(f'[data-id={layer}][data-key=visible]'); tap(g, 100, 80); saved(g)
        check(f'M1 ({layer} shown again): adding works', len(stored(g)[0]['parcels'][0]['points']) == 3)
        g.context.close()
    check('no page errors', not errors, errors[:5])
finally:
    srv.kill(); print('FAILED', failed)
