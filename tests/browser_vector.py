"""ORI 3 integration tests, real IndexedDB in an isolated browser context."""
import json, os, zipfile
from pathlib import Path
from playwright.sync_api import sync_playwright

art = Path(__file__).resolve().parents[1]/'artifacts'/'vector'
art.mkdir(parents=True,exist_ok=True)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    context=browser.new_context(viewport={'width':1440,'height':960})
    p=context.new_page()
    errors=[]
    p.on('pageerror',lambda error:errors.append(str(error)))
    p.set_default_timeout(12000)

    def xy(x,y):
        return p.locator('#editor').evaluate('(svg,[x,y])=>{const v=new DOMPoint(x,y).matrixTransform(svg.getScreenCTM());return [v.x,v.y]}',[x,y])

    def drag(a,b):
        p.mouse.move(*xy(*a))
        p.mouse.down()
        p.mouse.move(*xy(*b),steps=10)
        p.mouse.up()

    def shot(name):
        p.wait_for_timeout(450)
        p.screenshot(path=art/(name+'.png'))

    def download(selector):
        with p.expect_download(timeout=30000) as event:
            p.click(selector)
        return event.value.path()

    def step(n):
        p.wait_for_function("n=>document.getElementById('scrubber').value===String(n)",arg=n)

    def new():
        p.click('#new-btn')
        p.wait_for_selector('#confirm-dialog[open],.timeline-step:only-child')
        if p.locator('#confirm-dialog').is_visible():
            p.click('#confirm-ok')
        step(0)

    try:
        p.goto(os.getenv('ORI_BASE_URL','http://127.0.0.1:5173'),wait_until='networkidle')
        new()
        p.keyboard.press('g')
        for a,b in [((30,30),(170,30)),((170,30),(170,170)),((170,170),(30,170)),((30,170),(30,30))]:
            drag(a,b)
        p.click('[data-ink=oval]')
        drag((60,60),(140,140))
        p.wait_for_selector('text=5 nét · 2 vùng')
        p.click('[data-ink=bucket]')
        p.mouse.click(*xy(45,100))
        p.wait_for_selector('#preview [data-paint]')
        step(0)
        shot('fill')
        p.click('#ink-go')
        step(1)
        p.wait_for_selector('#editor [data-paint]')
        p.keyboard.press('Control+z')
        step(0)
        p.keyboard.press('Control+y')
        step(1)
        p.click('#file-btn')
        lesson=json.loads(download('#export-btn').read_bytes())
        assert lesson['schemaVersion']==3
        assert len(lesson['operations'][0]['regions'][0])==2
        print('PASS nested multiple strokes, preview, paint, undo, redo, export')
        rendered=download('#png-export').read_bytes()
        p.click('#save-btn')
        p.wait_for_timeout(500)
        p.reload(wait_until='networkidle')
        p.wait_for_selector('#editor [data-paint]')
        assert download('#png-export').read_bytes()==rendered
        p.click('#export-options')
        assert b'id="front"' in download('#layers-svg').read_bytes()
        assert b'$INSUNITS' in download('#dxf-export').read_bytes()
        with zipfile.ZipFile(download('#sequence-export')) as z:
            assert z.testzip() is None and len(z.namelist())==2
        p.select_option('#paper-format','A3')
        p.evaluate("()=>{window.print=()=>window.dispatchEvent(new Event('beforeprint'))}")
        p.click('#print-template')
        assert p.locator('#print-lesson.a3 section').count()==1
        assert p.locator('#print-lesson footer rect').first.get_attribute('width')=='50'
        p.evaluate("()=>window.dispatchEvent(new Event('afterprint'))")
        p.click('#library-btn')
        p.click('.project-tags button')
        p.wait_for_selector('#saved-list [data-star]')
        p.fill('[placeholder="Thư mục"]','Hoa')
        p.keyboard.press('Tab')
        p.wait_for_selector('#saved-list [data-folder="Hoa"]')
        p.select_option('#library-filter','star')
        assert p.locator('#saved-list .lesson-card:visible').count()==1
        data=download('#backup').read_bytes()
        assert json.loads(data)['records'][0]['folder']=='Hoa'
        p.click('.lesson-card:visible .delete')
        p.click('#confirm-ok')
        p.select_option('#library-filter','trash')
        p.locator('#saved-list').get_by_text('Khôi phục',exact=True).click()
        p.wait_for_selector('#saved-list [data-trash]',state='detached')
        p.select_option('#library-filter','all')
        p.set_input_files('#ori-file',dict(name='backup.ori',mimeType='application/json',buffer=data))
        p.click('#confirm-ok')
        p.wait_for_selector('text=Đã nhập 1 dự án.')
        assert p.locator('#saved-list .lesson-card:visible').count()==2
        p.click('[data-close=library-dialog]')
        print('PASS autosave, library tags, favorite, recycle, backup, import, layered SVG, DXF and sequence')
        new()
        p.click('#pleat-settings summary')
        p.click('#pleat')
        p.click('#confirm-ok')
        step(5)
        p.wait_for_selector('#space-wrap canvas')
        shot('pleat')
        p.click('#mode-flat')
        new()
        p.click('#mode-space')
        p.click('[data-tool=fill]')
        p.click('[data-ink=oval]')
        p.wait_for_timeout(400)
        r=p.locator('#space-wrap canvas').bounding_box()
        x,y=r['x']+r['width']/2,r['y']+r['height']/2
        p.mouse.move(x-70,y-50)
        p.mouse.down()
        p.mouse.move(x+70,y+50,steps=16)
        p.mouse.up()
        p.wait_for_selector('text=1 nét · 1 vùng')
        p.click('[data-ink=bucket]')
        p.mouse.click(x,y)
        p.wait_for_selector('#scene-ink [data-fill]')
        step(0)
        p.click('#ink-go')
        step(1)
        p.click('#scene-options')
        glb=download('#glb').read_bytes()
        assert glb[:4]==b'glTF' and b'image/png' in glb
        p.click('[data-close=scene-dialog]')
        shot('painted')
        p.click('#mode-flat')
        print('PASS accordion, direct 3D paint and textured GLB')
        new()
        p.click('[data-tool=fill]')
        p.click('[data-ink=box]')
        drag((40,40),(120,120))
        p.wait_for_selector('text=1 nét · 1 vùng')
        p.click('[data-ink=bucket]')
        p.select_option('#ink-action','cut')
        p.mouse.click(*xy(80,80))
        p.wait_for_selector('#cut-summary')
        p.click('#ink-go')
        step(1)
        p.click('#ink-load')
        p.wait_for_selector('text=1 nét · 1 vùng')
        p.select_option('#ink-action','repair')
        p.mouse.click(*xy(80,80))
        p.click('#ink-go')
        step(2)
        assert p.inner_text('#area-label').startswith('100')
        p.click('[data-ink=line]')
        drag((30,70),(160,140))
        p.click('[data-ink=bold]')
        p.fill('#ink-width','12')
        p.select_option('#ink-style','dash')
        p.select_option('#ink-action','paint')
        p.wait_for_selector('#preview [data-paint]')
        step(2)
        p.keyboard.press('Escape')
        p.wait_for_selector('#editor [data-fill]',state='detached')
        step(2)
        print('PASS solid cut, repair, wide dashed stroke and cancellation')
        p.click('#ink-objects summary')
        p.fill('#object-list input','Viền')
        p.keyboard.press('Tab')
        p.locator('#object-list button').first.click()
        p.wait_for_selector('#editor [data-vector]',state='detached')
        p.locator('#object-list button').first.click()
        p.wait_for_selector('#editor [data-vector]')
        p.wait_for_timeout(600)
        p.reload(wait_until='networkidle')
        p.wait_for_selector('#editor [data-vector]')
        p.click('#ink-objects summary')
        assert p.input_value('#object-list input')=='Viền'
        p.click('#ink-clear')
        p.click('#save-btn')
        p.wait_for_timeout(500)
        tab=p.context.new_page()
        tab.goto(p.url,wait_until='networkidle')
        tab.fill('#lesson-title','Phiên bản khác')
        tab.click('#save-btn')
        tab.wait_for_timeout(550)
        p.fill('#lesson-title','Bản chính')
        p.click('#save-btn')
        p.wait_for_selector('#confirm-dialog[open]')
        assert 'Xung đột' in p.inner_text('#confirm-title')
        p.click('#confirm-ok')
        p.wait_for_timeout(300)
        tab.close()
        print('PASS vector layer visibility, draft recovery and cross-tab save conflict')

        new()
        p.click('[data-tool=fold]')
        if not p.locator('[data-tool=freehand]').is_visible():
            p.click('#more-tools')
        p.click('[data-tool=freehand]')
        p.mouse.move(*xy(45,135))
        p.mouse.down()
        for q in [(45,90),(80,45),(125,55),(155,135)]:
            p.mouse.move(*xy(*q),steps=9)
        p.mouse.up()
        p.fill('#free-width','3')
        assert p.input_value('#slit-width')=='3'
        p.click('#path-confirm [data-fill-drawing]')
        p.wait_for_selector('#preview [data-paint]')
        assert p.input_value('#ink-kind')=='stroke' and p.input_value('#ink-cap')=='round'
        assert p.locator('#editor [data-closing]').count()==0
        p.fill('#ink-size','9')
        assert p.input_value('#ink-width')=='9'
        p.fill('#ink-round','86')
        p.wait_for_selector('#ink-go:enabled')
        shot('round-stroke')
        step(0)
        p.select_option('#ink-kind','auto')
        p.wait_for_selector('#editor [data-closing]',state='attached')
        p.select_option('#ink-kind','stroke')
        p.wait_for_selector('#editor [data-closing]',state='detached')
        p.fill('#ink-width','4')
        p.select_option('#ink-kind','both')
        p.click('[data-pigment="#8549ac"]')
        p.wait_for_selector('#preview [data-paint][fill="#8549ac"]')
        shot('filled-drawing')
        p.wait_for_timeout(500)
        p.reload(wait_until='networkidle')
        p.wait_for_selector('#editor [data-closing]',state='attached')
        assert p.input_value('#ink-kind')=='both' and p.input_value('#ink-width')=='4'
        assert p.input_value('#ink-round')=='86'
        assert p.input_value('#ink-color')=='#8549ac'
        p.click('#ink-go')
        step(1)
        assert '100' in p.inner_text('#area-label')
        p.click('#file-btn')
        doc=json.loads(download('#export-btn').read_bytes())
        assert doc['operations'][0]['style']['fill']['kind']=='both'
        assert doc['operations'][0]['type']=='paint'
        p.click('#ink-load')
        p.wait_for_selector('#editor [data-closing]',state='attached')
        p.keyboard.press('Escape')
        p.wait_for_selector('#editor [data-fill]',state='detached')
        step(1)
        print('PASS quick fill from freehand, temporary closure, color, style, draft reload and JSON')

        new()
        p.keyboard.press('b')
        p.click('#ink-brush [data-brush=flat]')
        p.click('#ink-brush summary')
        p.fill('#ink-brush [data-setting=angle]','63')
        p.fill('#ink-size','12')
        p.mouse.move(*xy(32,122))
        p.wait_for_selector('#editor [data-nib]',state='attached')
        p.mouse.down()
        for q in [(50,65),(78,48),(105,85),(120,132),(151,142),(171,96)]:
            p.mouse.move(*xy(*q),steps=9)
        p.wait_for_selector('#editor [data-vector][fill]:not([fill=none])',state='attached')
        p.mouse.up()
        p.wait_for_selector('#ink-go:enabled')
        p.keyboard.press(']')
        assert p.input_value('#ink-width')=='12.5'
        p.wait_for_selector('#preview [data-paint]')
        shot('brush-flat')
        p.click('#ink-go')
        step(1)
        p.click('#file-btn')
        doc=json.loads(download('#export-btn').read_bytes())
        op=doc['operations'][0]
        assert op['style']['fill']['brush']['angle']==63
        assert len(op['layers'][0]['flow'])>2
        p.click('#ink-load')
        p.wait_for_selector('#ink-go:enabled')
        assert p.input_value('#ink-brush [data-setting=angle]')=='63'
        print('PASS brush shortcut, nib preview, angled stroke, speed profile and reloading')

        assert not errors,errors
    except Exception:
        print(errors,p.inner_text('#toast'))
        shot('failure')
        raise
    finally:
        browser.close()
