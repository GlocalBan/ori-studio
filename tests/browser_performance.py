"""Run with server.mjs listening. Report measured WebGL draw frames separately from RAF callbacks."""
import json,os,time
from pathlib import Path
from playwright.sync_api import sync_playwright

out=Path(__file__).resolve().parents[1]/'artifacts'
out.mkdir(exist_ok=True)
url=os.getenv('ORI_BASE_URL','http://127.0.0.1:5173')
with sync_playwright() as w:
    browser=w.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
    page=browser.new_page(viewport={'width':2560,'height':1600},device_scale_factor=1)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(url)
    page.click('#mode-space')
    canvas=page.locator('#space-wrap canvas')
    canvas.wait_for()
    page.wait_for_timeout(900)
    gpu=canvas.evaluate("""el=>{const gl=el.getContext('webgl2');
      const ext=gl.getExtension('WEBGL_debug_renderer_info');
      return ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'Unknown';}""")
    print(gpu,flush=True)
    report={'gpu':gpu,'viewport':[2560,1600],'errors':errors}
    for case in ('rotate','edit'):
        if case=='edit':
            page.click('#new-btn')
            page.wait_for_selector('.timeline-step:only-child')
            page.fill('#new-angle','60')
            page.click('#fold-v')
            page.wait_for_selector('#space-angle:not([hidden])')
            page.wait_for_timeout(450)
        box=canvas.bounding_box()
        page.mouse.move(box['x']+box['width']*.35,box['y']+box['height']*.5)
        if case=='rotate':
            page.mouse.down()
        report[case]=canvas.evaluate("""async (el,kind)=>{
          const b=el.getBoundingClientRect(),frames=[],slider=document.querySelector('#bend-slider');
          const gl=el.getContext('webgl2'), methods=['drawArrays','drawElements'],original={};
          let submitted=false;
          // Mark frames with an actual WebGL draw, not just a pointer event.
          for(const key of methods){
            original[key]=gl[key];
            gl[key]=function(...args){submitted=true;return original[key].apply(this,args);};
          }
          let start;
          try {
            for(let i=0;i<200;i++){
              if(kind==='rotate')el.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,buttons:1,clientX:b.left+b.width*.35+i*2,clientY:b.top+b.height/2,pointerId:1,pointerType:'mouse',isPrimary:true}));
              else {slider.value=String(80+Math.sin(i*.04)*60);slider.dispatchEvent(new Event('input'));}
              const now=await new Promise(resolve=>requestAnimationFrame(resolve));
              if(i===19)start=now;
              if(submitted&&i>=20)frames.push(now);
              submitted=false;
            }
          } finally {for(const key of methods)gl[key]=original[key];}
          const times=frames.slice(1).map((v,i)=>v-frames[i]).sort((a,b)=>a-b);
          const percentile=q=>Math.round(times[Math.floor(q*times.length)]*10)/10;
          return {drawFrames:frames.length,avgFPS:Math.round(frames.length*1000/(frames.at(-1)-start))||0,
            p50ms:percentile(.5),p95ms:percentile(.95),resolution:[el.width,el.height]};
        }""",case)
        if case=='rotate':
            page.mouse.up()
        print(case,report[case],flush=True)
        assert report[case]['drawFrames']>5
    (out/'performance.json').write_text(json.dumps(report,indent=2),encoding='utf8')
    assert not errors,errors
    duration=int(os.environ.get("ORI_SOAK_SECONDS","0"))
    if duration:
        page.close()
        page=browser.new_page(viewport={'width':1440,'height':900})
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(url)
        page.click('#mode-space')
        page.wait_for_selector('#space-wrap canvas')
        page.click('#scene-options')
        page.check('#show-metrics')
        page.click('[data-close=scene-dialog]')
        start=time.monotonic()
        records=[]
        while time.monotonic()-start<duration:
            for view in ('iso','front','top','left','right'):
                page.select_option('#camera-view',view)
                page.wait_for_timeout(1200)
            page.select_option('#camera-view','iso')
            page.wait_for_timeout(400)
            page.click('#mode-flat')
            page.click('#mode-space')
            page.wait_for_timeout(1500)
            records.append([round(time.monotonic()-start),page.inner_text('#metrics'),
                            page.evaluate("performance.memory?.usedJSHeapSize"),
                            page.locator('#space-wrap canvas').count(),list(errors)])
            (out/'soak.json').write_text(json.dumps(records),encoding='utf8')
            assert not errors and records[-1][3]==1,records[-1]
            page.wait_for_timeout(11000)
        print('Completed cycles',len(records))
    browser.close()
