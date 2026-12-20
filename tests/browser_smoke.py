"""Real-origin browser test. Start npm run dev first. No storage stubs.

The test uses a fresh browser context with its own IndexedDB and offline cache.
"""
from pathlib import Path
import json
import os
from playwright.sync_api import sync_playwright

BASE_URL = os.environ.get('ORI_BASE_URL', 'http://127.0.0.1:5173')
ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'artifacts' / 'native-smoke'
OUTPUT.mkdir(parents=True, exist_ok=True)

with sync_playwright() as p:
    options = {'headless': True}
    if os.environ.get('CHROMIUM_PATH'):
        options['executable_path'] = os.environ['CHROMIUM_PATH']
    browser = p.chromium.launch(**options)
    context = browser.new_context(viewport={'width': 1440, 'height': 1100})
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('dialog', lambda dialog: dialog.accept())
    try:
        page.goto(BASE_URL, wait_until='networkidle')
        page.wait_for_selector('.timeline-step')
        page.click('#play-btn')
        assert page.input_value('#scrubber') == '0'
        page.click('#play-btn')
        page.click('#learning-exit')
        page.click('#new-btn')
        page.wait_for_selector('.timeline-step:only-child')
        page.fill('#lesson-title', 'Native smoke lesson')
        page.click('#fold-v')
        page.click('#fold-h')
        assert page.locator('.timeline-step').count() == 3
        page.click('#undo-btn')
        assert page.locator('.timeline-step.active').get_attribute('data-step') == '1'
        page.click('#redo-btn')
        page.click('#palette [data-color="#477cb1"]')
        assert page.locator('#preview g[filter] > path').first.get_attribute('fill') == '#477cb1'
        page.click('#undo-btn')
        assert page.locator('#preview g[filter] > path').first.get_attribute('fill') == '#477cb1'
        page.click('#redo-btn')
        page.click('#save-btn')
        page.wait_for_timeout(700)
        page.reload(wait_until='networkidle')
        page.wait_for_selector('.timeline-step')
        assert page.locator('#lesson-title').input_value() == 'Native smoke lesson'
        assert page.locator('#preview g[filter] > path').first.get_attribute('fill') == '#477cb1'
        assert page.locator('.timeline-step').count() == 3
        page.click('#library-btn')
        page.locator('#saved-list .lesson-card:visible').filter(has_text='Native smoke lesson').wait_for()
        assert page.locator('#saved-list .lesson-card:visible').count() == 1
        page.click('[data-close="library-dialog"]')
        # A straight cut through both edges should offer two independently saved lessons.
        page.click('#new-btn')
        page.wait_for_selector('.timeline-step:only-child')
        page.click('[data-tool="line"]')
        def point(x, y):
            return page.locator('#editor').evaluate(
                '(svg,[x,y])=>{const p=new DOMPoint(x,y).matrixTransform(svg.getScreenCTM());return [p.x,p.y]}',
                [x,y])
        page.mouse.move(*point(-5,100))
        page.mouse.down()
        page.mouse.move(*point(205,100), steps=10)
        page.mouse.up()
        assert page.input_value('#scrubber') == '0'
        page.click('#path-apply')
        page.click('#split-products')
        page.wait_for_selector('#split-products', state='hidden')
        page.click('#keep-inside')
        page.wait_for_selector('#region-dialog', state='hidden')
        assert page.input_value('#scrubber') == '1'
        page.click('#library-btn')
        page.wait_for_selector('#saved-list .lesson-card:nth-child(3)')
        page.fill('#library-search','manh')
        assert page.locator('#saved-list .lesson-card:visible').count() == 2
        page.click('[data-close="library-dialog"]')
        page.click('#image-btn')
        page.click('#image-example')
        page.click('#generate-lesson')
        page.wait_for_selector('#image-dialog', state='hidden')
        assert page.locator('.timeline-step').count() > 5
        page.click('#file-btn')
        with page.expect_download() as event:
            page.click('#export-btn')
        event.value.save_as(str(OUTPUT / 'lesson.json'))
        assert json.loads((OUTPUT / 'lesson.json').read_text())['schemaVersion'] == 1
        page.wait_for_timeout(700)
        # Test the real service worker after it becomes active.
        page.evaluate('navigator.serviceWorker.ready')
        page.reload(wait_until='networkidle')
        page.wait_for_selector('.timeline-step')
        page.wait_for_function('navigator.serviceWorker.controller !== null')
        context.set_offline(True)
        page.reload(wait_until='load')
        page.wait_for_selector('.timeline-step')
        assert page.locator('.timeline-step').count() > 5
        context.set_offline(False)
        assert not errors, errors
        page.screenshot(path=str(OUTPUT / 'desktop.png'), full_page=True)
        print('PASS: playback, folding, color, IndexedDB reload, split products, search, image planner, JSON export, offline reload.')
    finally:
        browser.close()
