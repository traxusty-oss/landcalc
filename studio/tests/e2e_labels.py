"""পর্দায় ইংরেজি শব্দ বাকি আছে কি না (ফরম্যাট ও মানের নাম JPG, PNG, PDF, SHA, XLSX, CSV, JSON, GeoJSON, WGS ছাড়া)।"""
import subprocess, sys, time, io, re
from PIL import Image
from playwright.sync_api import sync_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8793'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
TEXT = """()=>[document.title,...[...document.querySelectorAll('body *:not(script):not(style)')].flatMap(e=>[...[...e.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent),e.getAttribute('title'),e.getAttribute('aria-label'),e.getAttribute('placeholder')])].filter(Boolean).join('\\n')"""
b = io.BytesIO(); Image.new('RGB', (200, 150), 'white').save(b, 'PNG'); failed = 0
try:
  with sync_playwright() as p:
    g = p.chromium.launch().new_page(); g.on('dialog', lambda d: d.accept()); g.goto('http://localhost:8793/'); g.wait_for_timeout(700)
    seen = []
    def scan(where):
        global failed
        words = sorted(set(re.findall(r'[A-Za-z]{2,}', g.evaluate(TEXT))) - {'JPG', 'JPEG', 'PNG', 'PDF', 'SHA', 'XLSX', 'CSV', 'JSON', 'GeoJSON', 'WGS'})
        failed += bool(words); print(('FAIL ' if words else 'PASS ') + where, words or '', flush=True)
    scan('main screen')
    g.set_input_files('#file', files=[{'name': '1.png', 'mimeType': 'image/png', 'buffer': b.getvalue()}]); g.wait_for_timeout(1200)
    g.evaluate("document.querySelector('#mapInfo').textContent=''")  # holds the person's own file name
    scan('with a drawing')
    with g.expect_download(): g.select_option('#actions', 'complete')
    scan('after export')
    g.click('#backupBtn'); g.click('#backupNow'); g.wait_for_timeout(900); scan('backup dialog')
    g.locator('#backupDlg').get_by_text('বন্ধ করুন').click(); g.click('#checkBtn'); g.wait_for_timeout(900); scan('integrity report')
finally:
    srv.kill(); print('FAILED', failed)
