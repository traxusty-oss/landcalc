import subprocess, time, struct, zlib
from playwright.sync_api import sync_playwright
def chunk(k, d): return struct.pack('>I', len(d)) + k + d + struct.pack('>I', zlib.crc32(k + d))
png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 300, 200, 8, 0, 0, 0, 0)) + chunk(b'IDAT', zlib.compress((b'\0' + b'\xcc' * 300) * 200)) + chunk(b'IEND', b'')
srv = subprocess.Popen(['python3', '-m', 'http.server', '8765'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
try:
    with sync_playwright() as p:
        page = p.chromium.launch().new_page(); errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto('http://localhost:8765/'); page.wait_for_timeout(500)
        page.set_input_files('#file', files=[{'name': 'm.png', 'mimeType': 'image/png', 'buffer': png}])
        page.wait_for_function("document.querySelector('#saveState').textContent.startsWith('সংরক্ষিত')")
        before = page.text_content('#mapInfo'); page.reload(); page.wait_for_timeout(1500)
        assert page.text_content('#mapInfo') == before and 'm.png' in before, page.text_content('#message')
        page.select_option('#projects', 'new'); page.wait_for_timeout(1000)
        assert 'm.png' not in page.text_content('#mapInfo') and not errors, errors
        print('PASS storage reload')
finally: srv.kill()
