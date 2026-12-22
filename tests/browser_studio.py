"""Integration checks for the 2D/3D editor in a throwaway browser context."""
from pathlib import Path
import json,math,os,random,struct
from playwright.sync_api import sync_playwright

url=os.environ.get('ORI_BASE_URL','http://127.0.0.1:5173')
output=Path(__file__).resolve().parents[1]/'artifacts'/'studio'
output.mkdir(parents=True,exist_ok=True)
with sync_playwright() as w:
    b=w.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'))
    p=b.new_page(viewport={'width':1440,'height':1000})
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.set_default_timeout(10000)
    def pt(x,y):
        return p.locator('#editor').evaluate('(svg,[x,y])=>{const v=new DOMPoint(x,y).matrixTransform(svg.getScreenCTM());return [v.x,v.y]}',[x,y])
    def drag(a,c):
        p.mouse.move(*pt(*a))
        p.mouse.down()
        p.mouse.move(*pt(*c),steps=9)
        p.mouse.up()
    def shot(name):
        p.wait_for_timeout(450)
        p.screenshot(path=str(output/(name+'.png')),full_page=True)
    def download(selector):
        if selector=='#export-btn':
            p.click('#file-btn')
        with p.expect_download(timeout=35000) as event:
            p.click(selector)
        return event.value.path().read_bytes()
    def new():
        p.click('#new-btn')
        p.wait_for_selector('#confirm-dialog[open],.timeline-step:only-child')
        if p.locator('#confirm-dialog').is_visible():
            p.click('#confirm-ok')
        p.wait_for_selector('.timeline-step:nth-child(2)',state='detached')
    try:
        p.goto(url,wait_until='networkidle')
        p.wait_for_selector('.timeline-step')
        assert p.locator('#space-wrap canvas').count()==0
        board=p.locator('#editor-wrap')
        initial=board.bounding_box()
        divider=p.locator('#pane-divider')
        divider.press('ArrowRight')
        assert board.bounding_box()['width']>initial['width']
        assert p.input_value('#scrubber')=='11'
        divider.press('Enter')
        assert board.bounding_box()['width']==initial['width']
        rect=divider.bounding_box()
        p.mouse.move(rect['x']+rect['width']/2,rect['y']+100)
        p.mouse.down()
        p.mouse.move(rect['x']-100,rect['y']+100,steps=4)
        p.mouse.up()
        assert board.bounding_box()['width']<initial['width']-60
        divider.dblclick()
        assert board.bounding_box()['width']==initial['width']
        p.click('#timeline-toggle')
        assert board.bounding_box()['height']>initial['height']
        p.click('#timeline-toggle')
        p.click('#tool-toggle')
        assert p.locator('#tool-settings').bounding_box()['height']>300
        p.click('#tool-toggle')
        p.click('#mat-toggle')
        assert p.locator('.result-wrap.dark-mat').count()==0
        p.click('#mat-toggle')
        p.click('#file-btn')
        p.keyboard.press('Escape')
        p.wait_for_selector('#file-menu',state='hidden')
        print('PASS resizable panels, compact tools, timeline, mat and file menu')
        new()
        p.click('#fold-v')
        p.click('#fold-h')
        p.mouse.move(*pt(30,30))
        p.wait_for_selector('#stack-info:visible')
        assert '4 lớp' in p.inner_text('#stack-info')
        p.click('#stack-btn')
        p.click('#spread')
        assert p.locator('#editor [data-layer]').count()==4
        shot('layers')
        p.click('#stack-close')
        p.click('[data-tool=ellipse]')
        drag([25,25],[55,55])
        p.wait_for_selector('#editor [data-waste]')
        assert p.locator('#editor [data-waste]').count()==4
        p.wait_for_selector('#preview [data-cut-preview=result]')
        assert p.locator('#preview [data-waste]').count()==4
        shot('layers-cut')
        p.click('#stack-btn')
        p.click('#spread')
        p.wait_for_selector('#editor [data-cut-preview=layer-0]')
        assert p.locator('#editor [data-waste]').count()==4
        p.click('#stack-close')
        p.click('#shape-apply')
        p.wait_for_selector('.timeline-step:nth-child(4)')
        p.click('#open-x')
        p.wait_for_selector('#preview [data-cut-rim]')
        assert p.input_value('#scrubber')=='3'
        assert p.input_value('#joint-list')=='step-0'
        p.keyboard.press('Escape')
        assert p.input_value('#scrubber')=='3'
        p.click('#open-x')
        p.click('#joint-apply')
        p.wait_for_selector('.timeline-step:nth-child(5)')
        assert p.inner_text('#stack-count')=='2 lớp'
        p.click('#open-y')
        p.click('#joint-apply')
        p.wait_for_selector('.timeline-step:nth-child(6)')
        assert p.inner_text('#stack-count')=='1 lớp'
        assert p.locator('#open-x').is_disabled() and p.locator('#open-y').is_disabled()
        lesson=json.loads(download('#export-btn'))
        assert [op['foldUid'] for op in lesson['operations'][-2:]]==['step-0','step-1']
        p.click('#undo-btn')
        assert p.inner_text('#stack-count')=='2 lớp'
        p.click('#redo-btn')
        assert p.inner_text('#stack-count')=='1 lớp'
        print('PASS stack inspection, material masks, both opening directions, undo and redo')
        new()
        p.click('#mode-space')
        canvas=p.locator('#space-wrap canvas')
        canvas.wait_for()
        assert canvas.bounding_box()['width']>1.75*board.bounding_box()['width']
        p.click('[data-tool=rect]')
        p.wait_for_timeout(400)
        r=canvas.bounding_box()
        x,y=r['x']+r['width']/2,r['y']+r['height']/2
        p.mouse.move(x-45,y-32)
        p.mouse.down()
        p.mouse.move(x+25,y+55,steps=12)
        p.mouse.up()
        p.wait_for_selector('#editor [data-waste]')
        assert p.locator('#scene-ink [data-pen]').count()==1
        p.wait_for_selector('#scene-ink [data-cut-preview=space]')
        assert p.input_value('#scrubber')=='0'
        shot('direct-cut')
        p.click('#scene-apply')
        p.wait_for_selector('.timeline-step:nth-child(2)')
        cut=json.loads(download('#export-btn'))['operations'][0]
        assert cut['type']=='profile' and cut['plane']=='p'
        p.click('[data-mode=joint]')
        p.wait_for_selector('#scene-ink [data-cut-rim]')
        new()
        p.click('[data-mode=joint]')
        r=canvas.bounding_box()
        x,y=r['x']+r['width']/2,r['y']+r['height']/2
        p.mouse.move(x,y-70)
        p.mouse.down()
        p.mouse.move(x,y+60,steps=8)
        p.mouse.up()
        p.fill('#bend-value','55')
        p.click('#bend-side')
        assert p.input_value('#scrubber')=='0'
        p.click('#bend-apply')
        p.wait_for_selector('.timeline-step:nth-child(2)')
        fold=json.loads(download('#export-btn'))['operations'][0]
        assert fold['type']=='fold' and fold['angle']==55 and fold['side']==1
        print('PASS new 3D crease, side flip, preview and apply')
        new()
        p.click('#mode-flat')
        assert abs(board.bounding_box()['width']-initial['width'])<2
        print('PASS direct 3D cut, shared 2D preview and per-view split')
        p.click('#library-btn')
        p.click('text=Mở 3D')
        p.wait_for_selector('#space-wrap canvas')
        shot('lantern')
        p.click('[data-mode=joint]')
        handle=p.locator('[data-hinge="step-2"] circle')
        handle.wait_for()
        r=handle.bounding_box()
        x,y=r['x']+r['width']/2,r['y']+r['height']/2
        p.mouse.move(x,y)
        p.mouse.down()
        p.mouse.move(x,y-55,steps=8)
        p.mouse.up()
        assert p.input_value('#bend-list')=='step-2'
        assert float(p.input_value('#bend-value'))!=-96
        assert p.input_value('#scrubber')=='6'
        p.keyboard.press('Escape')
        assert float(p.input_value('#bend-value'))==-96
        p.select_option('#bend-list','step-5')
        shot('hinges')
        p.click('[data-mode=orbit]')
        print('PASS select, drag and cancel an older 3D crease')
        assert p.locator('#layer-list>div').count()==6
        p.click('#scene-options')
        p.check('#show-metrics')
        p.select_option('#scene-bg','dark')
        p.check('#orthographic')
        glb=download('#glb')
        assert glb[:4]==b'glTF' and struct.unpack('<I',glb[8:12])[0]==len(glb)
        assert download('#photo')[:4]==b'\x89PNG'
        p.check('#soft-mode')
        p.click('[data-close=scene-dialog]')
        p.wait_for_timeout(400)
        assert p.locator('#space-angle').is_hidden()
        p.click('#scene-options')
        p.uncheck('#soft-mode')
        p.click('[data-close=scene-dialog]')
        p.fill('#bend-value','45')
        p.click('#bend-apply')
        p.wait_for_selector('#bend-apply:disabled')
        lesson=json.loads(download('#export-btn'))
        assert lesson['schemaVersion']==2 and lesson['operations'][-1]['angle']==45
        assert len(lesson['operations'])==7 and lesson['operations'][-1]['type']=='refold'
        assert lesson['operations'][-1]['foldUid']=='step-5'
        p.click('#play-mode')
        p.click('#next-btn')
        p.click('#next-btn')
        p.wait_for_timeout(870)
        p.click('#learning-exit')
        print('PASS GLB, camera, soft paper, fold editing and playback')
        new()
        p.fill('#new-angle','90')
        p.click('#fold-v')
        p.select_option('#work-plane','p1')
        p.select_option('#layer-mode','checked')
        p.check('#layer-list>div:nth-child(2) input')
        p.click('[data-tool=rect]')
        drag([125,70],[145,90])
        p.wait_for_selector('#shape-choose')
        p.click('#shape-choose')
        p.wait_for_selector('#region-dialog')
        assert '1.0%' in p.inner_text('#inside-preview')
        p.click('#keep-outside')
        p.wait_for_selector('.timeline-step:nth-child(3)')
        assert p.inner_text('#area-label').startswith('99.0%')
        saved=json.loads(download('#export-btn'))
        assert saved['operations'][1]['targets']==['p1']
        print('PASS reference plane, layer selection and dimensions')
        p.click('#mode-flat')
        new()
        p.click('#more-tools')
        p.click('[data-tool=freehand]')
        assert p.input_value('#smooth')=='60'
        # These corners arrive in one event. Release exactly at the first point.
        p.mouse.move(*pt(55,55))
        p.mouse.down()
        p.locator('#editor').evaluate("""(svg,points)=>{
            const samples=points.map(([clientX,clientY])=>({clientX,clientY}))
            const event=new PointerEvent('pointermove',{isPrimary:true,pointerId:1,buttons:1,...samples.at(-1)})
            Object.defineProperty(event,'getCoalescedEvents',{value:()=>samples})
            svg.dispatchEvent(event)
        }""",[pt(145,55),pt(145,145),pt(55,145)])
        p.mouse.up()
        p.click('#path-region')
        p.wait_for_selector('#region-dialog[open]')
        assert 'Phần trong' in p.inner_text('#inside-preview')
        p.keyboard.press('Escape')
        p.click('#path-cancel')
        assert p.input_value('#scrubber')=='0'
        start,end=pt(0,0),pt(200,200)
        rng=random.Random(8)
        for i in range(161):
            t=i/160
            x=8+184*t
            y=100-46*math.sin(t*math.pi*2.5)+rng.uniform(-1.5,1.5)
            p.mouse.move(start[0]+x*(end[0]-start[0])/200,start[1]+y*(end[1]-start[1])/200)
            if i==0:
                p.mouse.down()
            if i==80:
                assert p.locator('#path-confirm').is_hidden()
        p.mouse.up()
        p.wait_for_selector('#result-title:text("Xem trước")')
        assert p.input_value('#scrubber')=='0'
        ink=p.locator('#editor [data-ink] path')
        assert ink.count()==2
        smoothed=ink.last.get_attribute('d')
        shot('freehand')
        def ink_width():
            return ink.last.evaluate("el=>el.getScreenCTM().a*Number(el.getAttribute('stroke-width'))")
        assert abs(ink_width()-2.6)<.02
        p.click('[data-zoom=out]')
        assert abs(ink_width()-2.6)<.02
        p.click('[data-zoom=fit]')
        assert ink.last.get_attribute('d')==smoothed
        p.locator('#smooth').fill('0')
        p.wait_for_function("d=>document.querySelector('#editor [data-ink] path').getAttribute('d')!==d",arg=smoothed)
        assert p.inner_text('#smooth-value')=='0%'
        p.locator('#smooth').fill('60')
        p.wait_for_function("d=>document.querySelector('#editor [data-ink] path').getAttribute('d')===d",arg=smoothed)
        sheet=p.locator('#editor g[filter]>path').first
        product=p.locator('#preview g[filter]>path').first
        color=product.get_attribute('fill')
        assert sheet.get_attribute('fill')=='#fffdf5'
        p.click('#drawing-view')
        assert sheet.get_attribute('fill')==color
        p.click('#drawing-view')
        assert product.get_attribute('fill')==color and ink.last.get_attribute('d')==smoothed
        p.click('#path-apply')
        p.wait_for_selector('.timeline-step:nth-child(2)')
        cut=json.loads(download('#export-btn'))['operations'][0]
        assert cut['type']=='profile' and len(cut['regions'])==1
        assert ink.count()==0
        print('PASS freehand smoothing, contrast, preview and confirmed cut')
        new()
        for name in ['star','arc','polygon','ring','bezier','freehand','line']:
            p.click('[data-tool='+name+']')
            drag([55,60],[115,135])
            p.wait_for_selector('#result-title:text("Xem trước")')
            assert p.input_value('#scrubber')=='0'
            p.keyboard.press('Escape')
        p.click('[data-tool=star]')
        drag([105,110],[132,143])
        p.click('#copy-settings summary')
        p.select_option('#pattern','radial')
        p.wait_for_selector('#result-title:text("Xem trước")')
        shot('radial')
        p.click('#shape-choose')
        p.click('#keep-outside')
        p.wait_for_selector('.timeline-step:nth-child(2)')
        assert len(json.loads(download('#export-btn'))['operations'][0]['regions'])==6
        print('PASS pending cuts and radial repetition')
        new()
        p.click('#fold-v')
        p.click('#fold-h')
        p.click('#history-btn')
        p.click('#rev-list button:first-child')
        p.fill('#rev-fields input','45')
        p.keyboard.press('Tab')
        p.wait_for_selector('#rev-message.bad')
        assert p.locator('#rev-accept').is_disabled()
        assert p.input_value('#scrubber')=='2'
        p.click('#rev-revert')
        p.click('#rev-fork')
        p.wait_for_selector('#rev-compare option:nth-child(2)',state='attached')
        p.select_option('#rev-compare',index=1)
        p.click('#rev-restore')
        p.click('#rev-accept')
        p.wait_for_selector('#history-dialog',state='hidden')
        print('PASS failed downstream validation and restore')
        p.click('#image-btn')
        p.click('#image-example')
        p.select_option('#image-resolution','vector')
        p.wait_for_selector('#generate-lesson:enabled')
        p.click('#image-dialog summary')
        p.select_option('#brush-mode','2')
        p.click('#source-image')
        p.wait_for_selector('#generate-lesson:enabled')
        p.click('#generate-lesson')
        p.click('#confirm-ok')
        p.wait_for_selector('#image-dialog',state='hidden')
        assert p.input_value('#lesson-title')=='Đường cắt từ ảnh'
        p.click('#export-options')
        p.select_option('#png-size','8192')
        p.click('[data-close=output-dialog]')
        image=download('#png-export')
        assert struct.unpack('>II',image[16:24])==(8192,8192)
        p.click('#export-options')
        p.check('#export-outline')
        p.evaluate("()=>{window.print=()=>window.dispatchEvent(new Event('beforeprint'))}")
        p.click('#print-template')
        assert p.locator('#print-lesson section').count()==2
        assert p.locator('#print-lesson footer rect').first.get_attribute('width')=='50'
        p.evaluate("()=>window.dispatchEvent(new Event('afterprint'))")
        print('PASS vector trace, PNG 8K and A4 calibration')
        p.evaluate('navigator.serviceWorker.ready')
        p.reload(wait_until='networkidle')
        p.context.set_offline(True)
        p.reload(wait_until='load')
        p.click('#mode-space')
        p.wait_for_selector('#space-wrap canvas')
        p.click('#library-btn')
        p.click('text=Mở 3D')
        p.wait_for_selector('#confirm-dialog[open],#layer-list>div:nth-child(6)',state='attached')
        if p.locator('#confirm-dialog').is_visible():
            p.click('#confirm-ok')
        p.wait_for_selector('#layer-list>div:nth-child(6)',state='attached')
        assert not errors,errors
        print('PASS offline 3D workspace, worker and templates')
    except Exception:
        print('Errors',errors,'Toast',p.locator('#toast').text_content())
        shot('failure')
        raise
    finally:
        b.close()
