import io, subprocess, sys, time
from PIL import Image
from playwright.sync_api import sync_playwright
failed = []
def check(name, ok):
    print(('পাস ' if ok else 'ব্যর্থ ') + name); ok or failed.append(name)
server = subprocess.Popen([sys.executable, '-m', 'http.server', '8792', '-d', '..'], stdout=-3, stderr=-3); time.sleep(1)
buf = io.BytesIO(); Image.new('RGB', (800, 600), 'white').save(buf, 'PNG', dpi=(72, 72))
try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        def page(size):
            g = b.new_context(viewport={'width': size[0], 'height': size[1]}, has_touch=True, is_mobile=True).new_page()
            g.goto('http://localhost:8792/studio/index.html'); g.wait_for_timeout(500)
            g.set_input_files('#file', files=[{'name': 'a.png', 'mimeType': 'image/png', 'buffer': buf.getvalue()}]); g.wait_for_timeout(400)
            return g
        def tap(g, r, x, y): g.touchscreen.tap(r['x'] + r['width'] * x, r['y'] + r['height'] * y); g.wait_for_timeout(200)
        def begin(g):
            if g.locator('#panel').is_visible(): g.tap('#panelBtn')
            g.tap('[data-tool=calib]'); g.wait_for_timeout(150); return g.locator('#map').bounding_box()
        for size in [(360, 740), (390, 844), (780, 360)]:
            for y in [.3, .45, .6, .75, .9]:
                g = page(size); r = begin(g)
                g.evaluate("window.log=[];addEventListener('click',e=>log.push(e.target.id),true)")
                # inside the fitted image: it is centred, so clamp to its middle band
                yy = .5 + (y - .5) * min(1, .7 * r['width'] / r['height'])
                x1, x2 = (.15, .42) if size[0] == 780 else (.3, .65)
                tap(g, r, x1, yy); tap(g, r, x2, yy)
                check(f'{size} {y}: টাচের পর কোনো বোতামে চাপ নেই', g.evaluate('log.length') == 0 and g.locator('#calEntry').is_visible())
                g.context.close()
        g = page((390, 844)); r = begin(g); tap(g, r, .2, .5); tap(g, r, .8, .5)
        g.fill('#calFeet', '১০০'); g.tap('#calSave')
        check('বাংলা অঙ্কে সংরক্ষণ', g.locator('#calList li').count() == 1)
        g.tap('#calList button:has-text("রেখা বদলান")'); r = begin_r = g.locator('#map').bounding_box()
        if g.locator('#panel').is_visible(): g.tap('#panelBtn'); r = g.locator('#map').bounding_box()
        tap(g, r, .2, .55); tap(g, r, .8, .55)
        check('রেখা বদলে নিজে থেকে সংরক্ষণ হয় না', g.locator('#calEntry').is_visible())
        g.tap('#crop'); check('অন্য টুলে গেলে অসমাপ্ত রেখা বাতিল', not g.locator('#calEntry').is_visible())
        g.fill('#dpi', '৩০০'); check('ডিপিআই অমিলের সতর্কতা', 'মেলে না' in g.text_content('#dpiWarn'))
        g.tap('#calReset'); g.tap('#dpiUse'); check('টিক ছাড়া ডিপিআই নয়', 'টিক' in g.text_content('#message'))
        g.check('#dpiOk'); g.tap('#dpiUse'); check('নিশ্চিত করা ডিপিআই', '৩০০' in g.text_content('#calNote'))
        # endpoint drag with real touch events, then with the mouse
        g = page((1100, 800)); g.click('[data-tool=calib]'); r = g.locator('#map').bounding_box()
        def click(x, y): g.mouse.click(r['x'] + r['width'] * x, r['y'] + r['height'] * y)
        click(.3, .5); click(.6, .5); g.fill('#calFeet', '100'); g.click('#calSave'); g.click('[data-tool=calib]')
        label = lambda: g.text_content('#calList li div')
        cdp = g.context.new_cdp_session(g)
        def touch(kind, x): cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [] if kind == 'touchEnd' else [{'x': r['x'] + r['width'] * x, 'y': r['y'] + r['height'] * .5}]})
        before = label(); touch('touchStart', .6); touch('touchMove', .65); touch('touchMove', .7); touch('touchEnd', .7); g.wait_for_timeout(200)
        check('টাচে প্রান্ত টেনে সরানো', label() != before)
        before = label(); g.mouse.move(r['x'] + r['width'] * .7, r['y'] + r['height'] * .5); g.mouse.down()
        g.mouse.move(r['x'] + r['width'] * .55, r['y'] + r['height'] * .5, steps=4); g.mouse.up(); g.wait_for_timeout(200)
        check('মাউসে প্রান্ত টেনে সরানো', label() != before)
        g.click('#undo'); check('টানার Undo', label() == before)
        g.select_option('#profile', 'shotok33'); g.click('#undo'); check('বিঘা প্রোফাইলের Undo', g.input_value('#profile') == 'standard720')
        g.click('#redo'); check('বিঘা প্রোফাইলের Redo', g.input_value('#profile') == 'shotok33')
        b.close()
finally:
    server.terminate()
print('ব্যর্থ:', len(failed))
