import io, subprocess, sys, time
from PIL import Image
from playwright.sync_api import sync_playwright
failed = []
def check(name, ok):
    print(('পাস ' if ok else 'ব্যর্থ ') + name); ok or failed.append(name)
server = subprocess.Popen([sys.executable, '-m', 'http.server', '8793', '-d', '..'], stdout=-3, stderr=-3); time.sleep(1)
buf = io.BytesIO(); Image.new('RGB', (800, 600), 'white').save(buf, 'JPEG')
try:
    with sync_playwright() as p:
        b = p.chromium.launch(); g = b.new_page(viewport={'width': 1280, 'height': 800}); errors = []
        g.on('pageerror', lambda e: errors.append(str(e)))
        g.goto('http://localhost:8793/studio/index.html'); g.wait_for_timeout(600)
        g.set_input_files('#file', files=[{'name': 'a.jpg', 'mimeType': 'image/jpeg', 'buffer': buf.getvalue()}]); g.wait_for_timeout(500)
        r = g.locator('#map').bounding_box()
        def add(x1, y1, x2, y2, feet):
            g.click('[data-tool=calib]')
            for x, y in [(x1, y1), (x2, y2)]: g.mouse.click(r['x'] + x, r['y'] + y)
            g.fill('#calFeet', feet); g.click('#calSave')
        add(300, 200, 600, 200, '৩০০'); add(300, 250, 300, 550, '৩৩০')
        detail = lambda: g.text_content('#calDetail')
        check('টানের সতর্কতা', 'নকশা টানা হতে পারে' in detail())
        check('দুটিতে কোনটি ভুল বলা হয় না', 'বোঝা যায় না' in detail())
        add(350, 250, 650, 550, f'{300 * 2 ** .5:.4f}')
        check('তৃতীয় রেখায় সন্দেহজনক রেফারেন্স', 'সম্ভবত রেফ ২' in detail())
        before = g.text_content('#calList')
        for i in ['#rotR', '#flipX', '#flipY']: g.click(i)
        g.click('#crop'); g.mouse.move(r['x'] + 300, r['y'] + 200); g.mouse.down(); g.mouse.move(r['x'] + 600, r['y'] + 500, steps=4); g.mouse.up(); g.wait_for_timeout(200)
        check('ঘোরানো, উল্টানো ও ছাঁটার পর রেফারেন্স অপরিবর্তিত', g.is_enabled('#uncrop') and g.text_content('#calList') == before)
        for size in [(1280, 800), (780, 360), (360, 740)]:
            g.set_viewport_size({'width': size[0], 'height': size[1]}); g.wait_for_timeout(200)
            check(f'{size}: পাশাপাশি স্ক্রল নেই', g.evaluate('document.documentElement.scrollWidth <= innerWidth'))
        check('জাভাস্ক্রিপ্ট ত্রুটি নেই', not errors)
        b.close()
finally:
    server.terminate()
print('ব্যর্থ:', len(failed))
