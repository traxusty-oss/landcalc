import subprocess, sys, time
from playwright.sync_api import sync_playwright
failed = 0
def check(n, ok):
    global failed; failed += not ok; print(('PASS ' if ok else 'FAIL ') + n, flush=True)
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8795'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    for device, opts in [('desktop', {'viewport': {'width': 1280, 'height': 900}}), ('mobile', p.devices['Pixel 7'])]:
        g = b.new_context(**opts).new_page(); errors = []; answer = ['কোণ A']
        g.on('pageerror', lambda e: errors.append(str(e))); g.on('dialog', lambda d: d.accept(answer[0]) if d.type == 'prompt' else d.accept())
        g.goto('http://localhost:8795/'); g.wait_for_timeout(700)
        def panel(show):
            if g.locator('#panel').is_visible() != show: g.click('#panelBtn')
        def press(s): panel(True); g.click(s)
        panel(False); r = g.locator('#map').bounding_box()
        for x, y in [(-80, -60), (80, -60), (80, 60)]: g.mouse.click(r['x'] + r['width'] / 2 + x, r['y'] + r['height'] / 2 + y)
        g.click('#close'); rows = lambda: g.text_content('#rows')
        press('#rows tr:first-child button'); press('#pointName'); check(device + ' rename point', 'কোণ A' in rows())
        g.click('#undo'); undone = 'কোণ A' not in rows(); g.click('#redo'); check(device + ' rename undo/redo', undone and 'কোণ A' in rows())
        first = rows()
        press('#parcelCopy'); press('#rows tr:first-child button'); press('#pointInsert')
        check(device + ' duplicate and insert', g.locator('#rows tr').count() == 4 and g.locator('#parcel option').count() == 2)
        ids = g.eval_on_selector_all('#parcel option', 'a=>a.map(o=>o.value)')
        g.select_option('#parcel', ids[0]); check(device + ' original parcel unchanged', rows() == first)
        g.select_option('#parcel', ids[1]); press('#parcelDelete'); check(device + ' delete only that parcel', g.locator('#parcel option').count() == 1 and rows() == first)
        press('[data-id=points][data-key=locked]'); press('#parcelCopy'); press('#parcelDelete')
        check(device + ' locked layer blocks edits', g.locator('#parcel option').count() == 1 and 'লক' in g.text_content('#message'))
        press('[data-id=points][data-key=locked]')
        panel(False); g.wait_for_timeout(300); shot = g.locator('#map').screenshot()
        press('[data-id=boundary][data-key=visible]'); panel(False); g.wait_for_timeout(300)
        check(device + ' hide boundary changes drawing only', g.locator('#map').screenshot() != shot and rows() == first)
        answer[0] = 'আমার সীমানা'; press('[data-id=boundary][data-key=name]'); g.wait_for_timeout(1500); g.reload(); g.wait_for_timeout(1500)
        check(device + ' names persist after reload', 'কোণ A' in rows() and 'আমার সীমানা' in g.text_content('#layers') and 'খোলা যায়নি' not in g.text_content('#message'))
        check(device + ' no errors, no sideways scroll', not errors and g.evaluate('document.documentElement.scrollWidth<=innerWidth'))
        g.context.close()
finally:
    srv.kill(); print('FAILED', failed)
