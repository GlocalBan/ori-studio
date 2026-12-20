"""Integration checks for the 2D/3D editor in a throwaway browser context."""
from pathlib import Path
import json,os,struct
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
        p.click('#library-btn')
        p.click('text=Mở 3D')
        p.wait_for_selector('#space-wrap canvas')
        shot('lantern')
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
