"""IndexedDB v2 -> v3: সতর্কতা, আগে export, ব্যর্থ migration, সফল migration। চালানো: python3 tests/e2e_migration.py"""
import subprocess, sys, time, io, json, base64, hashlib
from PIL import Image
from playwright.sync_api import sync_playwright
failed = 0
def check(n, ok, extra=''):
    global failed; failed += not ok; print(('PASS ' if ok else 'FAIL ') + n + ('' if ok else f' {extra}'), flush=True)
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8796'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
BASE = 'http://localhost:8796/'
b = io.BytesIO(); Image.new('RGB', (400, 300), 'white').save(b, 'PNG'); png = b.getvalue(); sha = hashlib.sha256(png).hexdigest()
# a version 2 database exactly as the previous release lays it out
SEED = """async([png,sha])=>{
  const [m,h]=await Promise.all(['core/model','core/history'].map(x=>import('/js/'+x+'.js')));
  const make=(name,withMap)=>{const p=m.createProject(name),q=m.createParcel('জমি ক');h.execute(p,{type:'parcel.add',index:0,parcel:q});
    [[10,10],[200,10],[200,150]].forEach(([x,y],i)=>h.execute(p,{type:'point.add',parcelId:q.id,index:i,point:m.createPoint(x,y)}));
    h.execute(p,{type:'item.add',list:'annotations',index:0,item:{id:m.newId(),x:5,y:5,text:'টীকা'}});
    if(withMap)p.map={fileName:'a.png',mime:'image/png',sizeBytes:1,sha256:sha,widthPx:400,heightPx:300,pdfPage:null,paper:null,render:null,view:{rotation:0,opacity:1,flipX:false,flipY:false,crop:null}};
    return p;};
  const list=[make('প্রথম',true),make('দ্বিতীয়',false)];
  const db=await new Promise(ok=>{const r=indexedDB.open('bhumipro-studio',2);r.onupgradeneeded=()=>{r.result.createObjectStore('projects',{keyPath:'id'});r.result.createObjectStore('files',{keyPath:'sha256'});r.result.createObjectStore('backups',{keyPath:'id',autoIncrement:true});};r.onsuccess=()=>ok(r.result);});
  const data=JSON.stringify(list[0]),dg=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data))),x=>x.toString(16).padStart(2,'0')).join('');
  const tx=db.transaction(['projects','files','backups'],'readwrite');
  list.forEach(p=>tx.objectStore('projects').put({id:p.id,name:p.name,updatedAt:p.updatedAt,data:JSON.stringify(p),rev:3}));
  tx.objectStore('files').put({sha256:sha,blob:new Blob([Uint8Array.from(atob(png),c=>c.charCodeAt(0))],{type:'image/png'})});
  tx.objectStore('backups').add({projectId:list[0].id,at:Date.now(),kind:'manual',data,sha256:dg,asset:sha});
  await new Promise(ok=>tx.oncomplete=ok);db.close();}"""
DUMP = """async()=>{const db=await new Promise(ok=>{const r=indexedDB.open('bhumipro-studio');r.onsuccess=()=>ok(r.result)});
  const out={version:db.version,stores:[...db.objectStoreNames].sort()};
  for(const s of ['projects','files','backups']){const rows=await new Promise(ok=>{const q=db.transaction(s).objectStore(s).getAll();q.onsuccess=()=>ok(q.result)});
    out[s]=[];for(const r of rows){const {blob,...rest}=r;if(blob)rest.bytes=Array.from(new Uint8Array(await blob.arrayBuffer())).join();out[s].push(rest);}}
  db.close();return out;}"""
try:
  with sync_playwright() as p:
    br = p.chromium.launch(); errors = []
    def context(script=None):
        c = br.new_context(accept_downloads=True, viewport={'width': 1280, 'height': 900})
        g = c.new_page(); g.set_default_timeout(20000); g.on('pageerror', lambda e: errors.append(str(e)))
        g.goto(BASE + 'css/studio.css'); g.evaluate(SEED, [base64.b64encode(png).decode(), sha]); before = g.evaluate(DUMP)
        if script: c.add_init_script(script)
        g.goto(BASE); g.wait_for_selector('#upgradeDlg'); g.wait_for_timeout(300); return c, g, before
    same = lambda a, x: all(a[s] == x[s] for s in ['projects', 'files', 'backups'])
    c, g, before = context()
    d = g.evaluate(DUMP); check('warning appears before the upgrade, database still v2', d['version'] == 2 and same(d, before) and 'এক্সপোর্ট' in g.text_content('#upgradeDlg'))
    g.keyboard.press('Escape'); g.keyboard.press('Escape'); g.wait_for_timeout(400)
    check('Escape does not start the upgrade', g.locator('#upgradeDlg[open]').count() == 1 and g.evaluate(DUMP)['version'] == 2)
    with g.expect_download() as got:
        g.locator('#upgradeDlg p', has_text='প্রথম').get_by_text('সম্পূর্ণ এক্সপোর্ট').click()
    path = got.value.path(); bundle = json.load(open(path, encoding='utf-8'))
    check('complete export from v2 before upgrade', bundle['mode'] == 'complete' and base64.b64decode(bundle['asset']['data']) == png and g.evaluate(DUMP)['version'] == 2)
    g.get_by_text('হালনাগাদ শুরু করুন').click(); g.wait_for_selector('#checkText:has-text("যাচাই হয়")')
    d = g.evaluate(DUMP); t = g.text_content('#checkText')
    check('upgraded to v3 with only the recovery store added', d['version'] == 3 and d['stores'] == sorted(before['stores'] + ['recovery']))
    check('every project, file and backup is identical', same(d, before))
    check('integrity report after upgrade: nothing wrong', 'আগের সব' in t and 'কোনো সমস্যা পাওয়া যায়নি' in t, t)
    g.locator('#checkDlg').get_by_text('বন্ধ করুন').click()
    g.click('#backupBtn'); g.wait_for_timeout(1500)
    g.reload(); g.wait_for_timeout(1500); check('no second warning', g.locator('#upgradeDlg').count() == 0)
    g2 = br.new_context().new_page(); g2.goto(BASE); g2.wait_for_timeout(1000)
    check('new user: no warning', g2.locator('#upgradeDlg').count() == 0)
    g2.set_input_files('#importFile', str(path)); g2.wait_for_timeout(2500)
    check('the pre-upgrade export imports', 'a.png' in g2.text_content('#mapInfo'))
    c.close()
    BREAK = """if(!sessionStorage.getItem('fixed')){const f=IDBDatabase.prototype.createObjectStore;window.fix=()=>{IDBDatabase.prototype.createObjectStore=f;sessionStorage.setItem('fixed',1)};
      IDBDatabase.prototype.createObjectStore=function(n,o){if(n==='recovery')throw new DOMException('x','UnknownError');return f.call(this,n,o)};}"""
    c, g, before = context(BREAK)
    errors.clear()
    g.get_by_text('হালনাগাদ শুরু করুন').click(); g.wait_for_selector('#upgradeState:has-text("হয়নি")')
    d = g.evaluate(DUMP); check('failed upgrade: still v2, all data identical, export still offered', d['version'] == 2 and same(d, before) and d['stores'] == before['stores'] and g.locator('#upgradeDlg').get_by_role('button', name='সম্পূর্ণ এক্সপোর্ট').count() == 2)
    g.evaluate('window.fix()'); g.get_by_text('হালনাগাদ শুরু করুন').click(); g.wait_for_selector('#checkText:has-text("যাচাই হয়")')
    d = g.evaluate(DUMP); check('retry succeeds, data identical', d['version'] == 3 and same(d, before))
    c.close()
    # damaged data is reported and left as it is
    c, g, before = context()
    g.get_by_text('হালনাগাদ শুরু করুন').click(); g.wait_for_selector('#checkText:has-text("যাচাই হয়")'); g.locator('#checkDlg').get_by_text('বন্ধ করুন').click()
    g.evaluate("""()=>new Promise(ok=>{const r=indexedDB.open('bhumipro-studio');r.onsuccess=()=>{const t=r.result.transaction(['files','backups'],'readwrite');t.objectStore('files').clear();
      const s=t.objectStore('backups'),a=s.getAll();a.onsuccess=()=>a.result.forEach(x=>{x.data+=' ';s.put(x)});t.oncomplete=()=>{r.result.close();ok()}}})""")
    damaged = g.evaluate(DUMP); g.click('#checkBtn'); g.wait_for_selector('#checkText:has-text("যাচাই হয়")'); t = g.text_content('#checkText')
    check('report: missing file and changed backup, with cause and fix', all(w in t for w in ['নকশার ফাইল নেই', 'ব্যাকআপ-এর SHA-256', 'কারণ:', 'নিরাপদ সমাধান:']), t)
    check('checking changes nothing', same(g.evaluate(DUMP), damaged))
    with g.expect_download() as got: g.locator('#checkDlg').get_by_text('প্রতিবেদন ডাউনলোড').click()
    check('report downloads', 'প্রতিবেদন' in open(got.value.path(), encoding='utf-8').read())
    check('no errors', not errors, errors)
finally:
    srv.kill(); print('FAILED', failed)
