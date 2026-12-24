"""আমদানি ও পটভূমির ব্রাউজার পরীক্ষা: python3 tests/e2e_import.py (Playwright, Pillow, reportlab)"""
import subprocess, time, io, hashlib, pathlib, base64
from PIL import Image
from reportlab.pdfgen import canvas as pdfc
from reportlab.lib.pdfencrypt import StandardEncryption
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parents[2]
def img(fmt, size=(800, 500), **kw):
    b = io.BytesIO(); Image.new('RGB', size, (220, 205, 170)).save(b, fmt, **kw); return b.getvalue()
def pdf(**kw):
    b = io.BytesIO(); c = pdfc.Canvas(b, **kw)
    for n, size in enumerate(((595.28, 841.89), (792, 612), (595.28, 841.89)), 1):
        c.setPageSize(size); c.rect(50, 50, 300, 300); c.drawString(60, 60, 'page %d' % n); c.showPage()
    c.save(); return b.getvalue()
failed = []
def check(name, ok):
    print(('পাস ' if ok else 'ব্যর্থ ') + name); ok or failed.append(name)
srv = subprocess.Popen(['python3', '-m', 'http.server', '8768', '-d', str(root)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    for mobile in (False, True):
        print('--- মোবাইল ---' if mobile else '--- ডেস্কটপ ---')
        c = b.new_context(viewport={'width': 360, 'height': 740} if mobile else {'width': 1280, 'height': 800}, has_touch=mobile, is_mobile=mobile)
        g = c.new_page(); errors = []; external = []
        g.on('dialog', lambda d: d.accept())  # replacing a drawing now asks first
        g.on('pageerror', lambda e: errors.append(str(e)))
        g.on('request', lambda r: r.url.startswith('http') and 'localhost' not in r.url and external.append(r.url))
        g.goto('http://localhost:8768/studio/index.html'); g.wait_for_timeout(1000)
        t = lambda i: g.locator('#' + i).text_content()
        frame = lambda: g.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
        if mobile: g.click('#panelBtn')
        def load(name, data, wait='খোলা হয়েছে'):
            g.set_input_files('#file', files=[{'name': name, 'mimeType': 'application/octet-stream', 'buffer': data}])
            try: g.wait_for_function('w=>document.getElementById("message").textContent.includes(w)', arg=wait, timeout=20000); return True
            except Exception: print('   বার্তা:', t('message')); return False
        for name, data in (('a.png', img('PNG', dpi=(300, 300))), ('b.jpg', img('JPEG', dpi=(200, 200))), ('c.jpeg', img('JPEG'))):
            check('আমদানি ' + name, load(name, data) and '৮০০ × ৫০০' in t('mapInfo'))
            check('মূল ফাইলের ছাপ অপরিবর্তিত ' + name, hashlib.sha256(data).hexdigest()[:16] in t('hash'))
        check('ভুল ধরনের ফাইল', load('x.png', b'not an image', 'শুধু JPG'))
        check('নষ্ট PDF', load('x.pdf', b'%PDF-1.7 broken', 'নষ্ট'))
        check('পাসওয়ার্ড PDF', load('p.pdf', pdf(encrypt=StandardEncryption('secret')), 'পাসওয়ার্ড'))
        data = pdf()
        g.set_input_files('#file', files=[{'name': 'm.pdf', 'mimeType': 'application/pdf', 'buffer': data}])
        g.wait_for_selector('#pdfOk:enabled', timeout=20000)
        check('PDF-এ ৩ পৃষ্ঠা', 'মোট ৩ পৃষ্ঠা' in t('pdfInfo'))
        g.click('#pdfNext'); g.wait_for_selector('#pdfOk:enabled'); g.wait_for_function('document.getElementById("pdfInfo").textContent.includes("১১ × ৮.৫")')
        check('ডায়ালগ পর্দার ভেতরে', g.evaluate('(()=>{const r=pdfDlg.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth})()'))
        g.click('#pdfOk'); g.wait_for_function('document.getElementById("message").textContent.includes("খোলা হয়েছে")', timeout=20000)
        check('পৃষ্ঠা ২, ২০০ ডিপিআই', 'পৃষ্ঠা ২' in t('mapInfo') and '২,২০০ × ১,৭০০' in t('mapInfo'))
        check('PDF ছাপ', hashlib.sha256(data).hexdigest()[:16] in t('hash'))
        if mobile: g.click('#panelBtn')
        frame(); box = g.locator('#map').bounding_box(); cx, cy = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
        g.screenshot(path=f"/tmp/{'mob' if mobile else 'desk'}.png")
        for dx, dy in ((-40, -40), (40, -40), (40, 40)): (g.touchscreen.tap if mobile else g.mouse.click)(cx + dx, cy + dy)
        g.click('#close'); rows = t('rows'); check('PDF-এর ওপর আঁকা', 'বন্ধ ও বৈধ' in t('state'))
        if mobile: g.click('#panelBtn')
        for i in ('rotR', 'flipX', 'flipY', 'rotL', 'rotL'): g.click('#' + i)
        g.fill('#angle', '17.5'); g.press('#angle', 'Tab'); frame()
        check('ঘোরানো ও উল্টানোর পর স্থানাঙ্ক ও কোণ অপরিবর্তিত', t('rows') == rows)
        g.click('#undo'); check('ঘূর্ণন Undo', g.input_value('#angle') != '17.5')
        g.click('#lock'); check('লক করলে নিয়ন্ত্রণ বন্ধ', g.is_disabled('#rotR') and g.is_disabled('#crop') and g.is_disabled('#opacity')); g.click('#lock')
        g.click('#visible'); check('দৃশ্যমানতা', t('visible') == 'নকশা দেখান'); g.click('#visible')
        g.fill('#opacity', '40'); check('স্বচ্ছতা', g.input_value('#opacity') == '40')
        check('বিন্দু থাকলে নকশা সরানো বন্ধ', g.is_disabled('#removeMap'))
        check('বিন্দু থাকলে বদলানো বন্ধ', load('a.png', img('PNG'), 'যায় না'))
        g.click('#crop')
        if mobile: g.click('#panelBtn')
        frame(); box = g.locator('#map').bounding_box(); cx, cy = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
        g.mouse.move(cx - 50, cy - 40); g.mouse.down(); g.mouse.move(cx + 50, cy + 40, steps=4); g.mouse.up(); frame()
        check('ছাঁটাই', 'ছাঁটা হয়েছে' in t('message') and t('rows') == rows)
        if mobile: g.click('#panelBtn')
        g.click('#uncrop'); check('ছাঁটাই বাতিল', g.is_disabled('#uncrop'))
        check('বাইরে কোনো অনুরোধ নেই (ফন্ট ছাড়া)', all('fonts.g' in u for u in external))
        check('স্ক্রল ও JS ত্রুটি নেই', not errors and not g.evaluate('document.documentElement.scrollWidth>innerWidth'))
        if not mobile:
            g.select_option('#projects', 'new'); g.wait_for_timeout(1500)
            big = img('JPEG', (8000, 6000)); start = time.time(); ok = load('big.jpg', big)
            check('৮০০০×৬০০০ ছবি', ok); print(f'   খুলতে {time.time() - start:.1f} সেকেন্ড')
            ms = g.evaluate('''async()=>{const s=performance.now();for(let i=0;i<30;i++){document.getElementById("zin").click();await new Promise(r=>requestAnimationFrame(r))}return (performance.now()-s)/30}''')
            print(f'   বড় ছবিতে প্রতি জুম ফ্রেম {ms:.0f} মিলিসেকেন্ড (হেডলেস)')
            g.evaluate('''d=>{const t=new DataTransfer();t.items.add(new File([Uint8Array.from(atob(d),c=>c.charCodeAt(0))],"drop.png"));dispatchEvent(new DragEvent("drop",{dataTransfer:t,cancelable:true}))}''', base64.b64encode(img('PNG', (300, 200))).decode())
            g.wait_for_timeout(1000); check('টেনে ছেড়ে আমদানি', 'drop.png' in t('mapInfo'))
        c.close()
    b.close()
finally: srv.kill()
print('ব্যর্থ:', len(failed))
