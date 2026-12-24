"""~98 MiB PNG: reload, both exports and imports, rejection, over-limit file. Prints time and peak browser memory (PSS)."""
import subprocess, sys, time, os, json, threading, psutil
from PIL import Image
from playwright.sync_api import sync_playwright
W, H = 6000, 5700
Image.frombytes('RGB', (W, H), os.urandom(W * H * 3)).save('/tmp/big.png', compress_level=0)
size = os.path.getsize('/tmp/big.png'); print(f'file {size / 2**20:.1f} MiB', flush=True)
peak = [0]; failed = 0
def watch():
    while True:
        total = 0
        for c in psutil.Process().children(recursive=True):
            try:
                if 'chrom' in c.name() or 'headless' in c.name(): total += c.memory_full_info().pss
            except psutil.Error: pass
        peak[0] = max(peak[0], total); time.sleep(0.2)
threading.Thread(target=watch, daemon=True).start()
def step(name, fn):
    global failed
    peak[0] = 0; t = time.time()
    try: ok = fn()
    except Exception as e: ok = False; print(str(e).split('\n')[0])
    failed += not ok; print(f"{'PASS' if ok else 'FAIL'} {name}: {time.time() - t:.1f}s, peak {peak[0] / 2**20:.0f} MiB", flush=True)
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8780'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    def fresh():
        g = b.new_context(accept_downloads=True).new_page(); g.set_default_timeout(90000); g.on('dialog', lambda d: d.accept()); g.goto('http://localhost:8780/'); g.wait_for_timeout(700); return g
    has = lambda g: (g.wait_for_function("document.querySelector('#mapInfo').textContent.includes('.png')"), True)[1]
    g = fresh()
    def load():
        g.set_input_files('#file', '/tmp/big.png'); has(g); g.wait_for_function("document.querySelector('#saveState').textContent.startsWith('সংরক্ষিত')"); return True
    step('import and auto-save', load)
    info = g.text_content('#mapInfo')
    step('reload', lambda: (g.reload(), has(g), g.text_content('#mapInfo') == info)[2])
    out = {}
    def export(mode, n):
        got = []; h = lambda d: got.append(d); g.on('download', h); g.select_option('#actions', mode)
        for _ in range(300):
            if len(got) == n: break
            g.wait_for_timeout(200)
        g.remove_listener('download', h); out[mode] = []
        for d in got:
            path = '/tmp/' + mode + '-' + d.suggested_filename; d.save_as(path); out[mode].append(path)
        return len(got) == n
    step('complete export', lambda: export('complete', 1)); step('light export', lambda: export('light', 2))
    for mode in ['complete', 'light']:
        g2 = fresh()
        step(mode + ' import', lambda: (g2.set_input_files('#importFile', out[mode]), has(g2), g2.text_content('#mapInfo') == info and g2.text_content('#hash') == g.text_content('#hash'))[2])
        g2.context.close()
    with open('/tmp/big.png', 'r+b') as f: f.seek(size // 2); x = f.read(1); f.seek(-1, 1); f.write(bytes([x[0] ^ 1]))
    g2 = fresh()
    def reject():
        g2.set_input_files('#importFile', [out['light'][0], '/tmp/big.png']); g2.wait_for_function("document.querySelector('#message').textContent.includes('ইমপোর্ট হয়নি')")
        return g2.evaluate("async()=>(await indexedDB.databases()).length") >= 1 and '.png' not in g2.text_content('#mapInfo')
    step('one-bit change rejected', reject)
    def over():
        with open('/tmp/over.png', 'wb') as f: f.write(open('/tmp/big.png', 'rb').read()); f.write(bytes(101 * 2**20 - size))
        g2.set_input_files('#file', '/tmp/over.png'); g2.wait_for_function("document.querySelector('#message').textContent.includes('১০০ মেগাবাইটের')"); return True
    step('101 MiB file refused', over)
finally:
    srv.kill(); print('FAILED', failed)
