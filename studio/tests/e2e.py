"""ব্রাউজার পরীক্ষা: python3 tests/e2e.py (Playwright লাগবে)"""
import subprocess, time, math, pathlib, struct, zlib
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parents[2]
def chunk(t, d): return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 400, 300, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress((b'\0' + b'\xdd\xcc\xaa' * 400) * 300)) + chunk(b'IEND', b'')
def check(name, ok):
    print(('পাস ' if ok else 'ব্যর্থ ') + name)
srv = subprocess.Popen(['python3', '-m', 'http.server', '8767', '-d', str(root)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    for mobile in (False, True):
        c = b.new_context(viewport={'width': 360, 'height': 740} if mobile else {'width': 1280, 'height': 800}, has_touch=mobile, is_mobile=mobile)
        g = c.new_page(); errors = []; g.on('pageerror', lambda e: errors.append(str(e)))
        g.goto('http://localhost:8767/studio/index.html'); g.wait_for_timeout(1000)
        print('--- মোবাইল ---' if mobile else '--- ডেস্কটপ ---')
        box = g.locator('#map').bounding_box(); cx, cy = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
        frame = lambda: g.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
        tap = lambda x, y: (g.touchscreen.tap(x, y) if mobile else g.mouse.click(x, y))
        t = lambda i: g.locator('#' + i).text_content()
        g.set_input_files('#file', files=[{'name': 'a.png', 'mimeType': 'image/png', 'buffer': png}]); g.wait_for_timeout(300)
        check('নকশার ছবি খোলা', 'খোলা হয়েছে' in t('message'))
        for dx, dy in ((-60, -60), (60, -60), (60, 60), (-60, 60)): tap(cx + dx, cy + dy)
        check('৪টি বিন্দু বসানো', 'বিন্দু ৪টি' in t('count'))
        tap(cx - 60, cy - 60)
        check('প্রথম বিন্দুতে চাপলে সীমানা বন্ধ', 'বন্ধ ও বৈধ' in t('state'))
        check('কোণ ৯০°', '৯০°' in t('rows'))
        g.click('#tSel'); tap(cx + 60, cy + 60); check('বিন্দু নির্বাচন', g.is_enabled('#del'))
        before = t('rows'); g.mouse.move(cx + 60, cy + 60); g.mouse.down(); g.mouse.move(cx - 100, cy - 20, steps=5); g.mouse.up(); frame()
        check('টেনে সরালে ছেদ ধরা পড়ে', t('rows') != before and 'ত্রুটি' in t('state'))
        g.click('#undo'); check('Undo', 'বন্ধ ও বৈধ' in t('state'))
        g.click('#redo'); check('Redo', 'ত্রুটি' in t('state')); g.click('#undo')
        tap(cx + 60, cy + 60); g.click('#del'); check('বিন্দু মোছা', 'বিন্দু ৩টি' in t('count'))
        g.click('#new'); check('নতুন জমি', 'বিন্দু ০টি' in t('count') and g.locator('#parcel option').count() == 2)
        z = t('zoom'); g.click('#zin'); frame(); check('জুম', t('zoom') != z)
        g.click('#fit'); g.click('#grid'); check('গ্রিড বন্ধ', g.get_attribute('#grid', 'aria-pressed') == 'false')
        if mobile:
            cdp = c.new_cdp_session(g); frame(); z = t('zoom'); count = t('count')
            touch = lambda kind, d: cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [] if kind == 'touchEnd' else [{'x': cx - d, 'y': cy, 'id': 1}, {'x': cx + d, 'y': cy, 'id': 2}]})
            touch('touchStart', 30); touch('touchMove', 60); touch('touchMove', 100); touch('touchEnd', 0); frame()
            check('দুই আঙুলে জুম, বিন্দু যোগ ছাড়া', t('zoom') != z and t('count') == count)
            g.click('#panelBtn'); check('তথ্য প্যানেল', g.locator('#panel').is_visible())
        else:
            start = time.time(); r = min(box['width'], box['height']) / 2 - 20
            for i in range(1000):
                a = 2 * math.pi * i / 1000; g.mouse.click(cx + r * math.cos(a), cy + r * math.sin(a))
            g.click('#close')
            check('১০০০ বিন্দুর সীমানা', 'বিন্দু ১,০০০টি' in t('count') and 'বন্ধ ও বৈধ' in t('state'))
            print(f'১০০০ ক্লিকে সময় {time.time() - start:.1f} সেকেন্ড')
            g.fill('#search', '১০০০'); g.press('#search', 'Tab'); check('বিন্দু খোঁজা', 'প১০০০' in t('rows') and '২০ / ২০' in t('pageInfo'))
        check('পাশাপাশি স্ক্রল নেই, ত্রুটি নেই', not g.evaluate('document.documentElement.scrollWidth>innerWidth') and not errors)
        g.screenshot(path=f"/tmp/{'mob' if mobile else 'desk'}.png"); c.close()
    b.close()
finally: srv.kill()
