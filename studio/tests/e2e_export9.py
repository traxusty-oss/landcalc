"""Phase 9 এক্সপোর্ট পরীক্ষা: python3 tests/e2e_export9.py [আউটপুট ফোল্ডার]
ফাইলগুলো বাইরের লাইব্রেরি (pypdf, openpyxl, Pillow) দিয়ে আবার পড়ে যাচাই করা হয়।"""
import subprocess, time, sys, os, pathlib, tempfile, json, csv, io, math
from PIL import Image, ImageDraw
import openpyxl, pypdf
from playwright.sync_api import sync_playwright
studio = pathlib.Path(__file__).resolve().parents[1]
out = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp()); out.mkdir(parents=True, exist_ok=True)
img = Image.new('RGB', (1200, 1100), '#f3ead2'); d = ImageDraw.Draw(img)
for i in range(0, 1200, 100): d.line([i, 0, i, 1100], fill='#c9bd9c'); d.line([0, i, 1200, i], fill='#c9bd9c')
img.save(out / 'map.png')
subprocess.run(['node', 'tests/fixtures9.mjs', str(out)], cwd=studio, check=True)
PART = os.environ.get('PART', 'all')  # small, large or all
failed, total = [], 0
def check(name, ok, info=''):
    global total; total += 1
    print(('পাস ' if ok else 'ব্যর্থ ') + name + (f'  [{info}]' if info else ''), flush=True); ok or failed.append(name)
srv = subprocess.Popen(['python3', '-m', 'http.server', '8791', '-d', str(studio.parent)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
try:
  with sync_playwright() as p:
    b = p.chromium.launch(); c = b.new_context(viewport={'width': 1280, 'height': 900}, accept_downloads=True); g = c.new_page(); errors = []
    c.route('**/fonts.googleapis.com/**', lambda r: r.abort())
    g.on('pageerror', lambda e: errors.append(str(e))); g.on('dialog', lambda d: d.accept())
    g.goto('http://localhost:8791/studio/index.html'); g.wait_for_timeout(800)
    def load(name, points):
        g.set_input_files('#importFile', str(out / f'{name}.bhumipro'))
        g.wait_for_function('n=>!document.body.inert && document.getElementById("name").value.includes(n)', arg=points, timeout=120000); g.wait_for_timeout(1500)
    stored = lambda: g.evaluate('new Promise(ok=>{const q=indexedDB.open("bhumipro-studio");q.onsuccess=()=>{const r=q.result.transaction("projects").objectStore("projects").getAll();r.onsuccess=()=>{q.result.close();ok(JSON.stringify(r.result.map(x=>[x.id,x.data,x.rev])))}}})')
    def dialog(fmt, **opts):
        if not g.locator('#exportDlg[open]').count(): g.click('#exportBtn')
        g.wait_for_selector('#exChecks li'); g.select_option('#exFormat', fmt)
        for k, v in opts.items(): g.select_option('#' + k, v)
    def export(fmt, save, drawing=None, **opts):
        dialog(fmt, **opts)
        if drawing is not None: g.set_checked('#exDrawing', drawing)
        t = time.time()
        with g.expect_download(timeout=600000) as dl: g.click('#exRun')
        dl.value.save_as(out / save)
        return out / save, time.time() - t
    close = lambda: g.evaluate('document.getElementById("exportDlg").close()')

    if PART != 'large':
        load('multi', 'রহিমপুর'); before = stored()
        # PDF
        f, _ = export('pdf', 'multi-portrait.pdf'); r = pypdf.PdfReader(f); box = r.pages[0].mediabox
        check('PDF portrait: A4 ও একাধিক পৃষ্ঠা', abs(float(box.width) - 595.28) < 1 and len(r.pages) >= 7, f'{len(r.pages)} পৃষ্ঠা')
        check('PDF metadata-তে বাংলা শিরোনাম', 'রহিমপুর' in r.metadata.title)
        f, _ = export('pdf', 'multi-landscape.pdf', exOrientation='landscape'); r = pypdf.PdfReader(f)
        check('PDF landscape', float(r.pages[0].mediabox.width) > float(r.pages[0].mediabox.height))
        check('বাংলা fallback ফন্ট লোড', g.evaluate('[...document.fonts].some(f=>f.family.includes("BhumiSans")&&f.status==="loaded")'))
        # images
        f, _ = export('png', 'multi.png', exScale='1'); im = Image.open(f)
        check('PNG: ২০০০px ও সাদা পটভূমি', im.format == 'PNG' and max(im.size) == 2000 and im.convert('RGBA').getpixel((1, 1))[3] == 255, str(im.size))
        f, _ = export('png-transparent', 'multi-transparent.png', exScale='1'); im = Image.open(f).convert('RGBA'); a = im.getchannel('A')
        check('স্বচ্ছ PNG: কোণা স্বচ্ছ, রেখা অস্বচ্ছ', im.getpixel((1, im.size[1] - 2))[3] == 0 and a.getextrema() == (0, 255) and a.histogram()[0] > im.size[0] * im.size[1] * .5)
        f, _ = export('jpg', 'multi.jpg', exScale='2', exQuality='0.8'); im = Image.open(f); small = f.stat().st_size
        check('JPG ২×', im.format == 'JPEG' and max(im.size) == 4000, str(im.size))
        f, _ = export('jpg', 'multi-q.jpg', exScale='2', exQuality='1'); check('JPG মান বাড়ালে ফাইল বড়', f.stat().st_size > small)
        # XLSX
        f, _ = export('xlsx', 'multi.xlsx'); wb = openpyxl.load_workbook(f)
        check('XLSX: সারাংশ + প্রতি জমির শিট', len(wb.sheetnames) == 4 and wb.sheetnames[0] == 'সারাংশ', str(wb.sheetnames))
        s1 = wb.worksheets[1]; rows = list(s1.iter_rows(min_row=2, values_only=True))
        check('XLSX বিন্দু, দৈর্ঘ্য ও রিফ্লেক্স কোণ', len(rows) == 5 and rows[0][1] == 'খুঁটি-ক' and abs(rows[0][5] - 200) < 1e-9 and abs(rows[3][7] - 270) < 1e-9 and rows[3][8] == 'রিফ্লেক্স', str(rows[3]))
        summary = list(wb.worksheets[0].iter_rows(min_row=10, values_only=True))
        check('XLSX ক্ষেত্রফল: concave ৩০,০০০ ও বর্গ ৪০,০০০ বর্গফুট', abs(summary[0][5] - 30000) < 1e-6 and abs(summary[1][5] - 40000) < 1e-6 and summary[2][5] is None)
        check('XLSX-এ নাম ফর্মুলা নয়', all(c.data_type != 'f' for ws in wb for row in ws.iter_rows() for c in row))
        # CSV
        f, _ = export('csv', 'multi.csv'); raw = f.read_bytes(); rows = list(csv.reader(io.StringIO(raw.decode('utf-8-sig'))))
        check('CSV: UTF-8 BOM ও বাংলা', raw.startswith(b'\xef\xbb\xbf') and rows[1][0] == 'পূর্বের জমি' and len(rows) == 13, str(len(rows)))
        check('CSV: ফর্মুলা নিরপেক্ষ, কমা-উদ্ধৃতি অক্ষত', rows[6][0] == '\'=HYPERLINK("x"), "ক্ষেত", ২', rows[6][0])
        # JSON and re-import
        f, _ = export('json', 'multi.json'); j = json.loads(f.read_text())
        check('JSON: জ্যামিতি, calibration ও নকশা', j['format'] == 'bhumipro' and [len(x['points']) for x in j['project']['parcels']] == [5, 4, 3] and j['project']['calibration']['verified'] and len(j['asset']['data']) > 100)
        # GeoJSON
        dialog('geojson'); g.click('#exRun'); g.wait_for_function('document.getElementById("exState").textContent.includes("হয়নি")')
        check('GeoJSON: নিয়ন্ত্রণ বিন্দু ছাড়া ফাইল নয়', 'নিয়ন্ত্রণ বিন্দু' in g.text_content('#exState'))
        lat, lon = 23.8, 90.4; dlon = 400 * .5 * .3048 / (6378137 * math.radians(1) * math.cos(math.radians(lat)))
        for k, v in {'geoPoint1': '1', 'geoLat1': str(lat), 'geoLon1': str(lon), 'geoPoint2': '২', 'geoLat2': str(lat), 'geoLon2': str(lon + dlon)}.items(): g.fill('#' + k, v)
        f, _ = export('geojson', 'multi.geojson'); j = json.loads(f.read_text()); fs = j['features']
        ring = fs[0]['geometry']['coordinates'][0]
        area2 = sum(a[0] * b_[1] - b_[0] * a[1] for a, b_ in zip(ring, ring[1:]))
        check('GeoJSON: CRS, বন্ধ CCW ring, lon-lat', 'CRS84' in j['coordinateReferenceSystem'] and ring[0] == ring[-1] and area2 > 0 and all(90 < x < 91 and 23 < y < 24 for x, y in ring))
        check('GeoJSON: খোলা সীমানা LineString', [x['geometry']['type'] for x in fs] == ['Polygon', 'Polygon', 'LineString'] and j['georeference']['differenceFromCalibration'] < .001)
        close()
        # print
        dialog('print', exOrientation='landscape'); g.click('#exRun'); g.wait_for_selector('#printView img', timeout=60000)
        n = g.locator('#printView img').count(); check('প্রিন্ট প্রিভিউ: সব পৃষ্ঠা', n >= 7, str(n))
        g.screenshot(path=str(out / 'print-preview.png'))
        g.keyboard.press('Delete'); g.emulate_media(media='print')
        g.pdf(path=str(out / 'printed.pdf'), prefer_css_page_size=True, print_background=True); r = pypdf.PdfReader(out / 'printed.pdf'); box = r.pages[0].mediabox
        check('প্রিন্ট: A4 landscape, প্রতি ছবিতে এক পৃষ্ঠা', len(r.pages) == n and float(box.width) > float(box.height) and abs(float(box.width) - 842) < 2, f'{len(r.pages)} পৃষ্ঠা')
        g.emulate_media(media='screen'); g.click('.printBar button:nth-child(2)'); check('প্রিভিউ বন্ধ', g.locator('#printView').count() == 0)
        check('সব এক্সপোর্টের পর সংরক্ষিত প্রকল্প অপরিবর্তিত', stored() == before)
        # re-import the exported JSON
        g.set_input_files('#importFile', str(out / 'multi.json')); g.wait_for_timeout(3000); g.wait_for_function('!document.body.inert')
        check('JSON পুনরায় ইমপোর্ট', g.locator('#parcel option').count() == 3 and 'আমদানি' in g.input_value('#name'), g.input_value('#name'))
        # failure leaves the project alone
        before = stored(); g.evaluate('()=>{HTMLCanvasElement.prototype._tb=HTMLCanvasElement.prototype.toBlob;HTMLCanvasElement.prototype.toBlob=function(cb){cb(null)}}')
        dialog('png'); g.click('#exRun'); g.wait_for_function('document.getElementById("exState").textContent.includes("অপরিবর্তিত")')
        g.evaluate('()=>{HTMLCanvasElement.prototype.toBlob=HTMLCanvasElement.prototype._tb}')
        check('এক্সপোর্ট ব্যর্থ হলে প্রকল্প অপরিবর্তিত', stored() == before); close()

        load('nocal', 'ছাড়া'); g.click('#exportBtn'); g.wait_for_selector('#exChecks li.warn')
        check('ক্যালিব্রেশন সতর্কতা', 'ক্যালিব্রেশন নেই' in g.text_content('#exChecks'))
        f, _ = export('csv', 'nocal.csv'); rows = list(csv.reader(io.StringIO(f.read_text('utf-8-sig'))))
        check('ক্যালিব্রেশন ছাড়া বাস্তব মাপ ফাঁকা', all(x[7] == '' and x[12] == '' for x in rows[1:])); close()

    if PART != 'small':
        for n, bn in ((1000, '1000 '), (5000, '5000 ')):
            load(f'n{n}', bn); before = stored()
            g.evaluate('window.gaps=0;let t=performance.now();window.tick=setInterval(()=>{const n=performance.now();gaps=Math.max(gaps,n-t);t=n},20)')
            f, sec = export('pdf', f'n{n}.pdf'); pages = len(pypdf.PdfReader(f).pages); gap = g.evaluate('gaps')
            check(f'{n} বিন্দু PDF multi-page', pages > n / 60, f'{pages} পৃষ্ঠা, {sec:.1f}s, {f.stat().st_size/1e6:.1f} MB, দীর্ঘতম আটকে থাকা {gap:.0f}ms')
            f, sec = export('xlsx', f'n{n}.xlsx'); ws = openpyxl.load_workbook(f, read_only=True).worksheets[1]
            check(f'{n} বিন্দু XLSX', sum(1 for _ in ws.iter_rows()) == n + 1, f'{sec:.1f}s')
            f, sec = export('csv', f'n{n}.csv'); check(f'{n} বিন্দু CSV', len(list(csv.reader(io.StringIO(f.read_text('utf-8-sig'))))) == n + 1, f'{sec:.1f}s')
            f, sec = export('json', f'n{n}.json'); check(f'{n} বিন্দু JSON', len(json.loads(f.read_text())['project']['parcels'][0]['points']) == n, f'{sec:.1f}s')
            f, sec = export('png', f'n{n}.png', exScale='4'); Image.MAX_IMAGE_PIXELS = None; im = Image.open(f); check(f'{n} বিন্দু PNG ৪×', im.size[0] * im.size[1] <= 40e6, f'{im.size}, {sec:.1f}s')
            dialog('geojson')
            for k, v in {'geoPoint1': '1', 'geoLat1': '23.8', 'geoLon1': '90.4', 'geoPoint2': str(n // 2), 'geoLat2': '23.8', 'geoLon2': '90.41'}.items(): g.fill('#' + k, v)
            f, sec = export('geojson', f'n{n}.geojson'); check(f'{n} বিন্দু GeoJSON', len(json.loads(f.read_text())['features'][0]['geometry']['coordinates'][0]) == n + 1, f'{sec:.1f}s')
            check(f'{n}: প্রকল্প অপরিবর্তিত', stored() == before)
            if n == 5000:
                got = []; g.on('download', lambda d: got.append(d))
                dialog('pdf'); g.click('#exRun'); g.wait_for_function('document.getElementById("exState").textContent.includes("পৃষ্ঠা")')
                check('progress দেখায়', g.is_visible('#exProgress') and g.is_visible('#exCancel'))
                g.click('#exCancel'); g.wait_for_function('document.getElementById("exState").textContent.includes("বাতিল করা হয়েছে")', timeout=60000); g.wait_for_timeout(1000)
                check('বাতিল করলে কোনো ফাইল নয়, প্রকল্প অপরিবর্তিত', not got and stored() == before)
            close()
    g.set_viewport_size({'width': 390, 'height': 760}); g.evaluate('document.body.classList.remove("nopanel")'); g.click('#exportBtn'); g.wait_for_selector('#exChecks li'); g.screenshot(path=str(out / 'mobile-dialog.png'))
    check('মোবাইল প্রস্থে ডায়ালগ পর্দার ভেতরে', g.evaluate('document.getElementById("exportDlg").getBoundingClientRect().right<=390'))
    check('কোনো JavaScript ত্রুটি নেই', not errors, '; '.join(errors))
    b.close()
finally: srv.kill()
print(f'\nমোট {total}, ব্যর্থ {len(failed)}: {failed}'); sys.exit(bool(failed))
