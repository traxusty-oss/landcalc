"""PDF রিসোর্স পরীক্ষা: python3 tests/e2e_pdf.py"""
import subprocess, time, io, pathlib
from reportlab.pdfgen import canvas as pdfc
from reportlab.lib.pdfencrypt import StandardEncryption
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parents[2]
def pdf(**kw):
    b = io.BytesIO(); c = pdfc.Canvas(b, **kw)
    for n in range(6):
        for i in range(3000): c.line(i % 500, 50, 500 - i % 500, 700)
        c.showPage()
    c.save(); return b.getvalue()
failed = []
def check(name, ok):
    print(('পাস ' if ok else 'ব্যর্থ ') + name); ok or failed.append(name)
srv = subprocess.Popen(['python3', '-m', 'http.server', '8769', '-d', str(root)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
try:
  with sync_playwright() as p:
    b = p.chromium.launch(); g = b.new_page(viewport={'width': 1280, 'height': 800}); errors = []
    g.on('pageerror', lambda e: errors.append(str(e)))
    g.on('dialog', lambda d: d.accept())  # replacing a drawing now asks first; answer yes, as a person doing this would
    g.on('console', lambda m: m.type == 'error' and 'favicon' not in str(m.location) and 'fonts.googleapis.com' not in str(m.location) and errors.append(m.text + ' ' + str(m.location)))
    g.add_init_script('addEventListener("unhandledrejection",e=>console.error("unhandled "+e.reason))')
    g.goto('http://localhost:8769/studio/index.html'); g.wait_for_timeout(1000)
    data = pdf()
    said = lambda w: g.wait_for_function('w=>document.getElementById("message").textContent.includes(w)', arg=w, timeout=30000)
    def pick(d): g.set_input_files('#file', files=[{'name': 'm.pdf', 'mimeType': 'application/pdf', 'buffer': d}])
    def idle():
        for _ in range(50):
            if not g.workers: return True
            g.wait_for_timeout(100)
        return False
    pick(data); g.wait_for_selector('#pdfOk:enabled'); check('ডায়ালগ খোলা থাকতে worker চলছে', len(g.workers) == 1)
    g.click('#pdfCancel'); said('বাতিল'); check('বাতিলে worker বন্ধ', idle())
    pick(data); g.wait_for_selector('#pdfDlg[open]'); g.keyboard.press('Escape'); said('বাতিল'); check('রেন্ডার চলাকালে Escape, worker বন্ধ', idle())
    pick(data); g.wait_for_selector('#pdfOk:enabled')
    for _ in range(5): g.click('#pdfNext')
    g.wait_for_selector('#pdfOk:enabled'); check('দ্রুত পৃষ্ঠা বদল', g.input_value('#pdfPage') == '6')
    g.click('#pdfOk'); said('খোলা হয়েছে'); check('আমদানি শেষে worker বন্ধ', idle())
    for n in range(4):
        g.evaluate('document.getElementById("message").textContent=""'); pick(data); g.wait_for_selector('#pdfOk:enabled'); g.click('#pdfOk'); said('খোলা হয়েছে')
    check('বারবার আমদানিতে worker জমে না', idle())
    pick(b'%PDF-1.7 broken'); said('নষ্ট'); check('নষ্ট PDF, worker বন্ধ', idle())
    pick(pdf(encrypt=StandardEncryption('s'))); said('পাসওয়ার্ড'); check('পাসওয়ার্ড PDF, worker বন্ধ', idle())
    pick(data); g.wait_for_selector('#pdfOk:enabled')
    # hold back the last step of the import, so the click surely lands while it is still loading
    g.evaluate('(()=>{const real=createImageBitmap;window.createImageBitmap=async(...a)=>{await new Promise(r=>setTimeout(r,2000));return real(...a)}})()')
    g.click('#pdfOk')
    box = g.locator('#map').bounding_box(); g.mouse.click(box['x'] + 100, box['y'] + 100); said('যায় না')
    check('লোডের সময় বিন্দু বসালে নকশা বদলায় না', 'বিন্দু ১টি' in g.text_content('#count') and idle())
    g.wait_for_timeout(1000)
    check('কোনো JavaScript ত্রুটি নেই', not errors); errors and print(errors[:5])
    b.close()
finally: srv.kill()
print('ব্যর্থ:', len(failed))
