from pathlib import Path
import json,traceback,os
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1];out=root/'artifacts'/'isolated-ui';out.mkdir(parents=True,exist_ok=True)
# This adapter is used only for isolated tests. browser_smoke.py uses real storage.
storage_stub='''
const db=window.__testStore||(window.__testStore={lessons:new Map(),draft:null});
export async function saveProducts(products){for(const product of products)await saveLesson(product);}
export async function saveLesson(value){db.lessons.set(value.id,structuredClone(value));}
export async function listLessons(){return [...db.lessons.values()].map(v=>structuredClone(v));}
export async function deleteLesson(id){db.lessons.delete(id);}
export async function saveDraft(value){db.draft=structuredClone(value);}
export async function editRecord(id,changes){Object.assign(db.lessons.get(id),changes);}
export async function listDrafts(){return [];}
export async function dropDraft(){}
export async function importRecords(records){for(const r of records)await saveLesson(r);}
export async function getDraft(){return db.draft&&structuredClone(db.draft);}
'''
def serve(route):
 url=urlsplit(route.request.url)
 path=(root/(url.path.lstrip('/') or 'index.html')).resolve()
 if url.hostname!='studio.test' or not path.is_relative_to(root) or not path.is_file():return route.abort()
 if path==root/'src'/'storage.js':return route.fulfill(body=storage_stub,content_type='text/javascript')
 mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'}
 route.fulfill(body=path.read_bytes(),content_type=mime[path.suffix])
results=[]
def ok(name): results.append({'name':name,'passed':True});print('PASS',name)
def accept_confirm(page,timeout=1500):
 try:
  page.wait_for_selector('#confirm-dialog[open]',timeout=timeout)
  page.click('#confirm-ok')
  page.wait_for_selector('#confirm-dialog[open]',state='hidden',timeout=timeout)
 except Exception:
  pass
def launch_page(browser,width=1440,height=1100):
 page=browser.new_page(viewport={'width':width,'height':height},device_scale_factor=1,service_workers='block')
 page.set_default_timeout(6500)
 page.context.route('**/*',serve)
 page.goto('https://studio.test/',wait_until='domcontentloaded')
 page.wait_for_selector('.timeline-step')
 page.on('dialog',lambda d:d.accept())
 return page
def point(page,x,y):
 return page.evaluate('''([x,y])=>{const p=new DOMPoint(x,y).matrixTransform(document.getElementById('editor').getScreenCTM());return [p.x,p.y];}''',[x,y])
with sync_playwright() as p:
 options={'headless':True}
 if os.environ.get('CHROMIUM_PATH'):options['executable_path']=os.environ['CHROMIUM_PATH']
 browser=p.chromium.launch(**options)
 page=launch_page(browser);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 try:
  assert page.locator('.timeline-step').count()==13
  assert page.locator('#area-label').inner_text().startswith('40.1%')
  page.wait_for_timeout(500);page.screenshot(path=str(out/'ori-studio-desktop.png'),full_page=True);ok('initial template renders both paper views and thirteen timeline states')
  page.click('#new-btn');assert page.locator('.timeline-step').count()==1
  page.click('#fold-v');page.click('#fold-h');assert page.locator('.timeline-step').count()==3
  page.click('#undo-btn');assert page.locator('.timeline-step.active').get_attribute('data-step')=='1'
  page.click('#redo-btn');assert page.locator('.timeline-step.active').get_attribute('data-step')=='2';ok('quick folds, undo and redo')
  page.click('[data-tool="rect"]');a=point(page,20,20);b=point(page,40,40)
  page.mouse.move(*a);page.mouse.down();page.mouse.move(*b,steps=6);page.mouse.up()
  assert page.locator('.timeline-step').count()==3
  page.wait_for_selector('#shape-confirm:not([hidden])')
  page.wait_for_function("document.getElementById('area-label').textContent.startsWith('96.0')")
  assert page.locator('#result-title').inner_text()=='Xem trước'
  page.click('#expand-preview')
  assert page.locator('#large-preview g[filter] > path').first.get_attribute('d') == page.locator('#preview g[filter] > path').first.get_attribute('d')
  page.click('[data-close="viewer"]')
  page.click('#shape-choose')
  page.wait_for_selector('#region-dialog[open]')
  assert '96.0%' in page.locator('#outside-preview').inner_text()
  assert '4.0%' in page.locator('#inside-preview').inner_text()
  page.click('#region-close')
  assert page.locator('.timeline-step').count()==3
  ok('enlarged preview and both region choices keep the cut pending')
  page.evaluate('''async () => {
   document.getElementById('apply-shape').click();
   document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
   const {compute}=await import('/src/tasks.js');
   await compute('contact',{state:{pieces:[]}});
  }''')
  assert page.locator('.timeline-step').count()==3
  assert page.locator('#shape-confirm').is_hidden()
  ok('Escape invalidates pending cut work before it can alter the timeline')
  page.click('#preview-shape')
  page.click('#apply-shape')
  page.wait_for_selector('.timeline-step:nth-child(4)')
  assert page.locator('.timeline-step').count()==4
  assert page.locator('#area-label').inner_text().startswith('96.0');ok('drag cut penetrates four layers and removes expected area')
  page.click('#undo-btn');page.click('#unfold-btn');accept_confirm(page);assert page.locator('.timeline-step').count()==4
  assert page.locator('#area-label').inner_text().startswith('100.0');ok('editing after undo truncates redo branch')
  page.fill('#lesson-title','UI saved lesson');page.click('#save-btn');page.wait_for_timeout(100)
  page.click('#library-btn');assert page.locator('#saved-list .lesson-card').count()==1;page.click('[data-close="library-dialog"]');ok('save and library flow with in-memory storage adapter')
  page.click('#first-btn');page.click('#play-mode');assert page.locator('body').get_attribute('class')=='learning'
  page.select_option('#play-speed','1000');page.click('#play-btn');page.wait_for_timeout(1150)
  assert int(page.locator('.timeline-step.active').get_attribute('data-step'))>=1
  page.click('#play-btn');page.click('#play-mode');ok('learning mode and timed step playback')
  page.click('#last-btn');page.click('#note-btn');page.fill('#note-input','<img src=x onerror=alert(1)> test note');page.click('#note-save')
  assert '<img' in page.locator('#step-text').inner_text();assert page.locator('#step-text img').count()==0;ok('notes render as text rather than HTML')
  page.click('#image-btn');page.click('#image-example');page.wait_for_selector('#generate-lesson:enabled')
  page.click('#generate-lesson');accept_confirm(page);page.wait_for_selector('.timeline-step:nth-child(6)');assert page.locator('.timeline-step').count()>5
  assert page.locator('#lesson-title').input_value()=='Silhouette t\u1eeb \u1ea3nh'
  page.wait_for_timeout(400);page.screenshot(path=str(out/'ori-studio-silhouette.png'),full_page=True);ok('image example produces a real cut lesson and silhouette')
  for button,ext in [('#export-btn','.json'),('#svg-export','.svg'),('#png-export','.png')]:
   if button=='#export-btn':page.click('#file-btn')
   with page.expect_download(timeout=10000) as event:page.click(button)
   download=event.value;assert download.suggested_filename.endswith(ext);download.save_as(str(out/('export'+ext)))
  assert json.loads((out/'export.json').read_text())['schemaVersion']==1
  assert (out/'export.png').stat().st_size>1000;ok('JSON SVG and PNG exports produce files')
  valid=json.loads((out/'export.json').read_text());count=page.locator('.timeline-step').count()
  bad=dict(valid);bad['operations']=[{'type':'invalid'}]
  page.set_input_files('#json-file',{'name':'bad.json','mimeType':'application/json','buffer':json.dumps(bad).encode()});page.wait_for_timeout(100)
  assert page.locator('.timeline-step').count()==count
  page.set_input_files('#json-file',{'name':'valid.json','mimeType':'application/json','buffer':json.dumps(valid).encode()});page.wait_for_timeout(150);accept_confirm(page);page.wait_for_timeout(150)
  assert page.locator('.timeline-step').count()==count;ok('invalid import leaves lesson intact and valid import round trips')
  # Simulated camera stream: verifies capture wiring and lifecycle, not hardware permissions.
  page.evaluate('''() => {Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async options=>{window.__cameraOptions=options;const c=document.createElement('canvas');c.width=c.height=320;const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,320,320);ctx.fillStyle='black';ctx.fillRect(60,60,200,200);window.__cameraCanvas=c;window.__testStream=c.captureStream(10);return window.__testStream;}}});}''')
  page.click('#image-btn');page.click('#camera-start');page.wait_for_timeout(250)
  assert page.locator('#camera-capture').is_visible()
  assert page.evaluate('window.__cameraOptions.audio')==False
  page.click('#camera-capture');assert page.evaluate('window.__testStream.getTracks()[0].readyState')=='ended'
  page.wait_for_selector('#generate-lesson:enabled');page.click('[data-close="image-dialog"]');ok('camera capture and stream cleanup using a simulated stream')
  # Fresh mobile view, not the desktop CSS scaled down.
  mobile=launch_page(browser,390,844);mobile.wait_for_timeout(450)
  assert mobile.evaluate('document.documentElement.scrollWidth')<=390
  mobile.screenshot(path=str(out/'ori-studio-mobile.png'),full_page=True)
  mobile.click('#new-btn');mobile.click('#settings-btn');mobile.click('#fold-v');assert mobile.locator('.timeline-step').count()==2
  mobile.click('#image-btn');mobile.click('#image-example');mobile.wait_for_selector('#generate-lesson:enabled')
  assert mobile.evaluate('document.documentElement.scrollWidth')<=390
  mobile.screenshot(path=str(out/'ori-studio-image-mobile.png'),full_page=True);ok('390px responsive layout and mobile controls')
  assert not errors,errors;ok('no uncaught JavaScript errors in UI scenarios')
 except Exception as e:
  results.append({'name':'suite failure','passed':False,'error':str(e)});traceback.print_exc();page.screenshot(path=str(out/'failure.png'),full_page=True)
 finally:
  (out/'ui-results.json').write_text(json.dumps({'mode':'isolated local routes with in-memory storage and simulated camera','results':results,'pageErrors':errors},indent=2))
  browser.close()
 if any(not r['passed'] for r in results):raise SystemExit(1)
