import io, subprocess, sys, time
from PIL import Image
from playwright.sync_api import sync_playwright
failed = []
def check(name, ok):
    print(('পাস ' if ok else 'ব্যর্থ ') + name); ok or failed.append(name)
server = subprocess.Popen([sys.executable, '-m', 'http.server', '8769', '-d', '..'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
buf = io.BytesIO(); Image.new('RGB', (800, 600), 'white').save(buf, 'PNG', dpi=(200, 200))
try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        for label, size in [('ডেস্কটপ', (1280, 800)), ('মোবাইল', (390, 780))]:
            g = b.new_page(viewport={'width': size[0], 'height': size[1]}); errors = []
            g.on('pageerror', lambda e: errors.append(str(e)))
            g.goto('http://localhost:8769/studio/index.html'); g.wait_for_timeout(800)
            g.set_input_files('#file', files=[{'name': 'a.png', 'mimeType': 'image/png', 'buffer': buf.getvalue()}]); g.wait_for_timeout(500)
            def tap(x, y):
                r = g.locator('#map').bounding_box(); g.mouse.click(r['x'] + r['width'] * x, r['y'] + r['height'] * y); g.wait_for_timeout(100)
            def panel(show):
                if g.locator('#panel').is_visible() != show: g.click('#panelBtn')
            def text(i): return g.locator(i).text_content()
            def add(x1, y1, x2, y2, feet):
                g.click('[data-tool=calib]'); panel(False); tap(x1, y1); tap(x2, y2)
                g.fill('#calFeet', feet); g.click('#calSave')
            add(.3, .45, .6, .45, '100')
            check(label + ': একটি Reference-এ যাচাই হয় না', 'আরেকটি' in text('#calStatus'))
            g.click('[data-tool=calib]'); panel(False); r = g.locator('#map').bounding_box()
            tap(.45, .35); tap(.45, .65); g.fill('#calFeet', f"{100 * r['height'] / r['width']:.6f}"); g.click('#calSave')
            check(label + ': দুটিতে যাচাইকৃত', text('#calStatus').startswith('যাচাইকৃত'))
            g.locator('#calList input').nth(1).fill('120'); g.locator('#calList input').nth(1).press('Tab')
            check(label + ': অসামঞ্জস্যে সতর্কতা', 'সতর্কতা' in text('#calStatus') and g.locator('#calList li.bad').count() == 2)
            g.locator('#calList button', has_text='মুছুন').nth(1).click()
            check(label + ': Reference মোছা', g.locator('#calList li').count() == 1)
            g.click('[data-tool=draw]'); panel(False)
            for x, y in [(.3, .4), (.6, .4), (.6, .6)]: tap(x, y)
            g.click('#close'); panel(True)
            check(label + ': ফুট ও ছয় একক', 'ফুট' in text('#perimeter') and g.locator('#areas tr').count() == 6)
            before = text('#areas'); g.select_option('#scale', '32')
            check(label + ': Known Distance স্কেলে অপরিবর্তিত', text('#areas') == before)
            g.click('#calReset'); panel(True); g.fill('#dpi', '২০০'); g.check('#dpiOk'); g.click('#dpiUse'); first = text('#areas'); g.select_option('#scale', '64')
            check(label + ': DPI মাপ স্কেলে বদলায়, যাচাই নয়', text('#areas') != first and 'যাচাই হয়নি' in text('#calStatus'))
            g.click('#calReset')
            check(label + ': মোছার পর কোনো মাপ নেই', text('#perimeter') == '—' and 'পিক্সেল' not in text('#rows') and g.locator('#areas tr').count() == 0)
            check(label + ': ত্রুটি ও পাশাপাশি স্ক্রল নেই', not errors and g.evaluate('document.documentElement.scrollWidth <= innerWidth'))
            g.close()
        b.close()
finally:
    server.terminate()
print('ব্যর্থ:', len(failed))
