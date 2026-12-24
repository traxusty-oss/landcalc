"""স্বয়ংক্রিয় ব্যাকআপের কঠোর সীমা ১০: বাধ্যতামূলক ১৪টি পরীক্ষা। চালানো: python3 tests/e2e_backup_limit.py"""
import subprocess, sys, time, ast, base64, hashlib, io, pathlib, json
from PIL import Image
from playwright.sync_api import sync_playwright
failed = 0
def check(n, ok, extra=''):
    global failed; failed += not ok; print(('PASS ' if ok else 'FAIL ') + n + ('' if ok else f' {extra}'), flush=True)
root = pathlib.Path(__file__).resolve().parents[1]
# the version 2 database of the migration test, reused as it is
consts = {t.targets[0].id: t.value.value for t in ast.parse((root / 'tests/e2e_migration.py').read_text()).body
          if isinstance(t, ast.Assign) and isinstance(t.value, ast.Constant) and isinstance(t.targets[0], ast.Name)}
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8798', '-d', str(root)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
BASE = 'http://localhost:8798/'
READY = "!document.body.inert && document.querySelector('#projects').options.length>0"
# helpers that call the application's own modules
LIB = """window.lib=async()=>{const [m,h,s,b]=await Promise.all(['core/model','core/history','core/store','ui/backup8'].map(x=>import('/js/'+x+'.js')));return {m,h,s,b}};
window.make=async(name='প')=>{const {m,h}=await lib();const p=m.createProject(name),q=m.createParcel('জমি');h.execute(p,{type:'parcel.add',index:0,parcel:q});
  [[0,0],[100,0],[100,80],[0,80]].forEach(([x,y],i)=>h.execute(p,{type:'point.add',parcelId:q.id,index:i,point:m.createPoint(x,y)}));return p};
window.rows=(store='backups')=>new Promise(ok=>{const q=indexedDB.open('bhumipro-studio');q.onsuccess=()=>{const a=q.result.transaction(store).objectStore(store).getAll();a.onsuccess=()=>{q.result.close();ok(a.result)}}});
window.autos=async(id)=>(await rows()).filter(r=>r.kind==='auto'&&(!id||r.projectId===id));
window.fill=async(p,n)=>{const {b}=await lib();const out=[];for(let i=0;i<n;i++){p.name='প '+(p.seq=(p.seq||0)+1);out.push(await b.makeBackup(p,null,'auto'));await new Promise(r=>setTimeout(r,3))}return out};"""
try:
  with sync_playwright() as pw:
    br = pw.chromium.launch(); errors = []
    def fresh(c=None):
        c = c or br.new_context(viewport={'width': 1280, 'height': 900}); g = c.new_page(); g.set_default_timeout(30000)
        g.on('pageerror', lambda e: errors.append(str(e))); g.on('dialog', lambda d: d.accept())
        c.add_init_script(LIB); g.goto(BASE); g.wait_for_function(READY); return g
    ids = lambda g: g.evaluate("async()=>(await autos()).map(r=>r.id)")

    g = fresh()
    g.evaluate("async()=>{window.p=await make()}")
    g.evaluate("async()=>fill(p,1)")
    check('1. first automatic backup is created', len(ids(g)) == 1)
    g.evaluate("""async()=>{const {b,s,m,h}=await lib();await b.makeBackup(p,null,'manual');await b.makeBackup(p,null,'manual');
      await s.putRecovery({key:'other-tab',projectId:p.id,name:p.name,at:1,data:m.serialize(p),asset:null});}""")
    manual = g.evaluate("async()=>(await rows()).filter(r=>r.kind==='manual')"); snaps = g.evaluate("async()=>rows('recovery')")
    g.evaluate("async()=>fill(p,9)")
    ten = g.evaluate("async()=>autos()")
    check('2. ten automatic backups are kept', len(ten) == 10)
    g.evaluate("async()=>fill(p,1)")
    eleven = g.evaluate("async()=>autos()")
    check('3. after the 11th there are still 10', len(eleven) == 10, len(eleven))
    check('4. exactly the oldest automatic backup was removed', [r['id'] for r in eleven][:9] == [r['id'] for r in ten][1:] and ten[0]['id'] not in [r['id'] for r in eleven])
    check('4b. survivors keep time, project, text and checksum', eleven[:9] == ten[1:])
    g.evaluate("async()=>fill(p,25)")
    check('3b. after 36 in total there are still 10', len(ids(g)) == 10)
    check('5. manual backups are identical after all cleanup', g.evaluate("async()=>(await rows()).filter(r=>r.kind==='manual')") == manual)
    check('6. crash recovery snapshot is identical after all cleanup', g.evaluate("async()=>rows('recovery')") == snaps)
    now = g.evaluate("async()=>rows()")
    check('8. every checksum matches its text', all(hashlib.sha256(r['data'].encode()).hexdigest() == r['sha256'] for r in now))

    # 9 and 13: failures in the middle of the cleanup transaction
    for name, patch in [('add fails after the delete was queued', "IDBObjectStore.prototype.add=function(...a){if(this.name==='backups')throw new DOMException('x','QuotaExceededError');return add.apply(this,a)}"),
                        ('transaction aborted right after the delete', "IDBObjectStore.prototype.delete=function(...a){const r=del.apply(this,a);this.transaction.abort();return r}"),
                        ('delete itself fails', "IDBObjectStore.prototype.delete=function(){throw new DOMException('x','UnknownError')}")]:
        before = g.evaluate("async()=>rows()")
        got = g.evaluate("""async(patch)=>{const add=IDBObjectStore.prototype.add,del=IDBObjectStore.prototype.delete;eval(patch);
          try{await fill(p,1);return 'saved'}catch(e){return 'failed'}finally{IDBObjectStore.prototype.add=add;IDBObjectStore.prototype.delete=del}}""", patch)
        check(f'9/13. {name}: reported, every old backup intact, nothing half done', got == 'failed' and g.evaluate("async()=>rows()") == before, got)
    before = g.evaluate("async()=>rows()")
    got = g.evaluate("""async()=>{const {s}=await lib();const taken=(await rows())[0].id,last=(await autos()).at(-1);
      try{await s.addBackup({...last,id:taken,at:Date.now()},null);return 'saved'}catch(e){return e.name}}""")
    check('9. a real IndexedDB error (duplicate key) rolls the deletion back', got == 'ConstraintError' and g.evaluate("async()=>rows()") == before, got)
    g.evaluate("async()=>fill(p,1)")
    check('13. the next backup works normally afterwards', len(ids(g)) == 10)

    # 11
    before = g.evaluate("async()=>rows()"); g.reload(); g.wait_for_function(READY)
    check('11. after a reload the count and every record are the same', g.evaluate("async()=>rows()") == before and len(ids(g)) == 10)
    g.context.close()

    # 10: many requests at once, one tab and two tabs
    c = br.new_context(); g = fresh(c); g.evaluate("async()=>{window.p=await make();await fill(p,8)}")
    p = g.evaluate("p"); g2 = fresh(c)
    MANY = """(p)=>{window.burst=Promise.all(Array.from({length:12},async()=>{const {b}=await lib();return b.makeBackup(p,null,'auto')}))}"""
    g.evaluate(MANY, p); g2.evaluate(MANY, p); got = g.evaluate("burst") + g2.evaluate("burst")
    check('10. 24 simultaneous requests from two tabs: all succeed, 10 remain', got == ['added'] * 24 and len(ids(g)) == 10, (got, len(ids(g))))
    g.evaluate("async()=>{const {s}=await lib();for(const r of await rows())await s.deleteBackup(r.id);window.q=await make('q')}")
    q = g.evaluate("q")
    TIMED = """(p)=>{window.burst=Promise.all(Array.from({length:6},async()=>{const {b}=await lib();return (await b.autoBackup(p,()=>null))??'skipped'}))}"""
    g.evaluate(TIMED, q); g2.evaluate(TIMED, q); got = g.evaluate("burst") + g2.evaluate("burst")
    check('10b. simultaneous timed requests from two tabs make only one backup', got.count('added') == 1 and len(ids(g)) == 1, got)
    c.close()

    # through the application itself: a save makes the 11th
    g = fresh()
    def tap(x, y):
        r = g.locator('#map').bounding_box(); g.mouse.click(r['x'] + r['width'] / 2 + x, r['y'] + r['height'] / 2 + y); g.wait_for_timeout(80)
    tap(-100, -80); g.wait_for_timeout(1800)
    pid = g.evaluate("async()=>(await rows('projects'))[0].id")
    g.evaluate("""async(id)=>{const {s,b}=await lib();const [first]=await autos(id);await s.deleteBackup(first.id);
      for(let i=0;i<10;i++){const {id:_,...r}=first;await s.addBackup({...r,at:1000+i},null)}}""", pid)
    old = ids(g); tap(100, -80); g.wait_for_timeout(2500)
    new = ids(g)
    check('app save: a new automatic backup appears, the oldest goes, 10 remain', len(new) == 10 and old[0] not in new and len(set(new) - set(old)) == 1, (old, new))

    # 7: restore through the button, then many new ones
    g.click('#backupBtn'); g.wait_for_timeout(1500)
    target = g.evaluate("async()=>(await autos()).sort((a,b)=>a.at-b.at)[0]")
    g.locator('#backupList p').last.get_by_role('button', name='পুনরুদ্ধার').click(); g.wait_for_timeout(2500); g.wait_for_function(READY)
    g.evaluate("""async(id)=>{const {m,s}=await lib();const row=(await rows('projects')).find(r=>r.id===id);window.p=JSON.parse(row.data);await fill(p,15)}""", pid)
    kept = g.evaluate("async()=>autos()"); mine = [r for r in kept if r['id'] == target['id']]
    check('7. the restored backup survives 15 newer ones', len([r for r in kept if r['projectId'] == pid]) == 10 and len(mine) == 1)
    check('7b. only the restore time was added to it', bool(mine) and mine[0].get('restoredAt') and {k: v for k, v in mine[0].items() if k != 'restoredAt'} == target)
    g.select_option('#projects', pid); g.wait_for_timeout(1500); g.wait_for_function(READY)
    g.click('#backupBtn'); g.wait_for_timeout(2500)
    text = g.text_content('#backupList')
    check('8b. the app verifies every listed backup', text.count('যাচাই ঠিক') == 10 and 'নষ্ট' not in text, text[:200])
    check('UI: states the fixed limit, has no limit option', 'সর্বোচ্চ ১০টি' in g.text_content('#usage') and g.locator('#backupDlg select').count() == 0)
    g.context.close()

    # marked ones are protected; at most 9 can be marked; no room means nothing is deleted
    g = fresh(); g.evaluate("async()=>{window.p=await make();await fill(p,10)}")
    got = g.evaluate("""async()=>{const {s}=await lib();const out=[];for(const r of await autos())out.push(await s.pinBackup(r.id,true));return out}""")
    check('at most 9 automatic backups can be marked', got == [True] * 9 + [False], got)
    marked = g.evaluate("async()=>(await autos()).filter(r=>r.pinned)"); g.evaluate("async()=>fill(p,5)")
    check('marked ones survive, one place keeps rotating', g.evaluate("async()=>(await autos()).filter(r=>r.pinned)") == marked and len(ids(g)) == 10)
    g.evaluate("async()=>{const {s}=await lib();await s.markRestored((await autos()).find(r=>!r.pinned).id)}")
    before = g.evaluate("async()=>rows()")
    check('all 10 protected: nothing deleted, nothing added, limit holds', g.evaluate("async()=>fill(p,1)") == ['full'] and g.evaluate("async()=>rows()") == before)
    g.context.close()

    # an unverifiable new backup deletes nothing
    g = fresh()
    got = g.evaluate("""async()=>{const {b}=await lib();const p=await make();await fill(p,10);const before=JSON.stringify(await rows());p.parcels[0].points[0].x='bad';
      let r='saved';try{await b.makeBackup(p,null,'auto')}catch{r='failed'}return [r,JSON.stringify(await rows())===before]}""")
    check('13b. a new backup that fails verification removes no old one', got == ['failed', True], got)
    g.context.close()

    # 14: restore keeps geometry and measurements
    g = fresh()
    def tap(x, y):
        r = g.locator('#map').bounding_box(); g.mouse.click(r['x'] + r['width'] / 2 + x, r['y'] + r['height'] / 2 + y); g.wait_for_timeout(80)
    for x, y in [(-100, -80), (100, -80), (100, 80), (-100, 80)]: tap(x, y)
    g.click('#close'); g.click('[data-tool=mline]'); g.select_option('#lineMode', 'bound'); tap(-100, -80); tap(100, 80); g.wait_for_timeout(1500)
    PANEL = "()=>[document.querySelector('#panel').innerText.replace(/সংরক্ষিত.*/g,''), document.querySelector('#count').textContent]"
    g.click('#backupBtn'); g.click('#backupNow'); g.wait_for_timeout(1500); g.locator('#backupDlg').get_by_text('বন্ধ করুন').click()
    shown = g.evaluate(PANEL)
    orig = g.evaluate("async()=>JSON.parse((await rows('projects'))[0].data)")
    g.click('#backupBtn'); g.wait_for_timeout(1500); g.locator('#backupList p').first.get_by_role('button', name='পুনরুদ্ধার').click(); g.wait_for_timeout(2500); g.wait_for_function(READY)
    all_ = g.evaluate("async()=>(await rows('projects')).map(r=>JSON.parse(r.data))")
    copy = [x for x in all_ if x['id'] != orig['id']]
    same = len(copy) == 1 and all(copy[0][k] == orig[k] for k in ['parcels', 'measureLines', 'annotations', 'calibration', 'scale'])
    check('14. restored copy has identical geometry, lines and calibration', same)
    check('14b. shown measurements are identical, original project still there', g.evaluate(PANEL) == shown and any(x == orig for x in all_), (shown, g.evaluate(PANEL)))
    g.context.close()

    # 12: old database with more than ten automatic backups
    c = br.new_context(); g = c.new_page(); g.set_default_timeout(30000); g.on('pageerror', lambda e: errors.append(str(e)))
    b = io.BytesIO(); Image.new('RGB', (400, 300), 'white').save(b, 'PNG'); png = b.getvalue()
    g.goto(BASE + 'css/studio.css'); g.evaluate(consts['SEED'], [base64.b64encode(png).decode(), hashlib.sha256(png).hexdigest()])
    g.add_init_script(LIB); g.goto(BASE + 'css/studio.css')
    g.evaluate("""()=>new Promise(ok=>{const q=indexedDB.open('bhumipro-studio');q.onsuccess=()=>{const t=q.result.transaction('backups','readwrite'),st=t.objectStore('backups'),a=st.getAll();
      a.onsuccess=()=>{const {id,...r}=a.result[0];for(let i=0;i<14;i++)st.add({...r,kind:'auto',at:2000+i,summary:{parcels:1,points:3}})};t.oncomplete=()=>{q.result.close();ok()}}})""")
    before = g.evaluate("async()=>rows()")
    g.goto(BASE); g.wait_for_selector('#upgradeDlg'); g.get_by_text('হালনাগাদ শুরু করুন').click(); g.wait_for_selector('#checkText:has-text("যাচাই হয়")')
    g.wait_for_timeout(1000)
    check('12. migration changes and deletes no backup (15 old records)', g.evaluate("async()=>rows()") == before)
    g.evaluate("""async()=>{const row=(await rows('projects')).find(r=>r.name==='প্রথম');window.p=JSON.parse(row.data);const {s,b}=await lib();window.blob=await s.loadFile(p.map.sha256);await b.makeBackup(p,blob,'auto')}""")
    after = g.evaluate("async()=>rows()"); old = [r for r in after if r['at'] >= 2000 and r['at'] < 3000]
    check('12b. first new automatic backup brings the old excess down to 10, newest old ones unchanged', len([r for r in after if r['kind'] == 'auto']) == 10 and [r['at'] for r in old] == list(range(2005, 2014)) and all(r in before for r in old), [r['at'] for r in old])
    check('12c. old manual backup untouched, checksums still match', [r for r in after if r['kind'] == 'manual'] == [r for r in before if r['kind'] == 'manual'] and all(hashlib.sha256(r['data'].encode()).hexdigest() == r['sha256'] for r in after))
    c.close()
    check('no page errors', not errors, errors[:5])
finally:
    srv.kill(); print('FAILED', failed)
