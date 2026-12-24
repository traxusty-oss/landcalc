"""বড় প্রকল্প (~৯৮ MiB PNG, ৫০০০ বিন্দু, রেখা, টীকা): backup, restore, export/import-এ তথ্য হুবহু থাকে কি না।"""
import subprocess, sys, time, os, json
from PIL import Image
from playwright.sync_api import sync_playwright
failed = 0
def check(n, ok, extra=''):
    global failed; failed += not ok; print(('PASS ' if ok else 'FAIL ') + n + ('' if ok else f' {extra}'), flush=True)
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8792'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
Image.frombytes('RGB', (6000, 5700), os.urandom(6000 * 5700 * 3)).save('/tmp/big.png', compress_level=0)
BUILD = """async()=>{const [m,h,s]=await Promise.all(['core/model','core/history','core/store'].map(x=>import('/js/'+x+'.js')));
  const row=(await s.listProjects())[0], p=JSON.parse(row.data), q=m.createParcel('বড় জমি');
  h.execute(p,{type:'parcel.add',index:0,parcel:q});
  for(let i=0;i<5000;i++){const a=i/5000*2*Math.PI; h.execute(p,{type:'point.add',parcelId:q.id,index:i,point:m.createPoint(3000+2500*Math.cos(a),2800+2500*Math.sin(a))});}
  h.execute(p,{type:'parcel.patch',parcelId:q.id,from:{closed:false},to:{closed:true}});
  const pts=p.parcels[0].points;
  for(let i=0;i<50;i++){h.execute(p,{type:'item.add',list:'measureLines',index:i,item:{id:m.newId(),a:{x:pts[i].x,y:pts[i].y},b:{x:pts[i+9].x,y:pts[i+9].y},bind:{a:pts[i].id,b:pts[i+9].id}}});
    h.execute(p,{type:'item.add',list:'annotations',index:i,item:{id:m.newId(),x:i,y:i,text:'টীকা '+i}});}
  await s.saveProject(m.serialize(p),null,row.rev);}"""
# everything but identity, name and last-change time, and the drawing's bytes
STATE = """async()=>{const s=await import('/js/core/store.js'),out=[];
  for(const r of await s.listProjects()){const p=JSON.parse(r.data),f=await s.loadFile(p.map.sha256);
    const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await f.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
    const {id,name,updatedAt,...rest}=p;out.push({id,name,same:JSON.stringify(rest),fileOk:sha===p.map.sha256});}
  return out;}"""
try:
  with sync_playwright() as p:
    br = p.chromium.launch(); errors = []
    def fresh():
        c = br.new_context(accept_downloads=True); g = c.new_page(); g.set_default_timeout(90000)
        g.on('dialog', lambda d: d.accept()); g.on('pageerror', lambda e: errors.append(str(e)))
        g.goto('http://localhost:8792/'); g.wait_for_timeout(800); return g
    ready = "!document.body.inert && document.querySelector('#mapInfo').textContent.includes('.png')"
    g = fresh(); g.set_input_files('#file', '/tmp/big.png'); g.wait_for_function("document.querySelector('#saveState').textContent.startsWith('সংরক্ষিত')"); g.wait_for_timeout(2500)
    g.evaluate(BUILD); g.reload(); g.wait_for_function(ready)
    original = g.evaluate(STATE)[0]
    g.click('#backupBtn'); g.click('#backupNow'); g.wait_for_selector('#backupState:has-text("তৈরি")')
    g.wait_for_function("document.querySelector('#backupList').textContent.includes('বিন্দু 5000, যাচাই ঠিক')")
    check('large backup made and verified', original['fileOk'])
    g.locator('#backupList p').first.get_by_role('button', name='পুনরুদ্ধার').click(); g.wait_for_function("document.querySelector('#projects').options.length>2"); g.wait_for_function(ready)
    s = g.evaluate(STATE); copy = [x for x in s if x['id'] != original['id']]
    check('restore: a second project, identical content and drawing', len(s) == 2 and copy[0]['same'] == original['same'] and copy[0]['fileOk'])
    check('restore: original unchanged', [x for x in s if x['id'] == original['id']][0]['same'] == original['same'])
    with g.expect_download(timeout=90000) as got: g.select_option('#actions', 'complete')
    got.value.save_as('/tmp/large.bhumipro')
    g2 = fresh(); g2.set_input_files('#importFile', '/tmp/large.bhumipro'); g2.wait_for_function(ready)
    s = g2.evaluate(STATE)
    check('complete export/import on a clean browser: identical', len(s) == 1 and s[0]['same'] == original['same'] and s[0]['fileOk'])
    check('no errors', not errors, errors)
finally:
    srv.kill(); print('FAILED', failed)
