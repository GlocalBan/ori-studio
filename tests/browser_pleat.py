"""Exercise synchronized folds in an isolated WebGL browser context."""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

out = Path(__file__).resolve().parents[1] / 'artifacts' / 'pleat'
out.mkdir(parents=True, exist_ok=True)
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    page = browser.new_page(viewport={'width': 1440, 'height': 960})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.set_default_timeout(10000)
    slider = page.locator('#pleat-slider')
    cursor = page.locator('#scrubber')
    try:
        page.goto(os.getenv('ORI_BASE_URL', 'http://127.0.0.1:5173'))
        page.click('#library-btn')
        page.locator('#template-list article').filter(has_text='Bình phong hoàng hôn').get_by_role('button').click()
        expect(slider).to_have_value('100')
        expect(slider).to_be_visible()
        page.click('#pleat-flat')
        expect(slider).to_have_value('0')
        expect(cursor).to_have_value('14')
        page.keyboard.press('Escape')
        expect(slider).to_have_value('100')
        slider.press('Home')
        for _ in range(5):
            slider.press('PageUp')
        expect(slider).to_have_value('50')
        page.wait_for_timeout(450)
        page.screenshot(path=out / 'half.png')
        page.click('#pleat-apply')
        expect(cursor).to_have_value('15')
        expect(page.locator('#bend-value')).to_have_value('26')
        page.click('#undo-btn')
        expect(slider).to_have_value('100')
        page.click('#redo-btn')
        expect(slider).to_have_value('50')
        page.click('#pleat-play')
        expect(page.locator('#pleat-play')).to_have_attribute('aria-pressed', 'false', timeout=8000)
        expect(slider).to_have_value('0')
        page.click('#pleat-apply')
        expect(cursor).to_have_value('16')
        page.click('#pleat-full')
        page.click('#pleat-apply')
        expect(cursor).to_have_value('17')
        expect(page.locator('#bend-value')).to_have_value('52')
        page.click('#file-btn')
        with page.expect_download() as download:
            page.click('#export-btn')
        lesson = json.loads(download.value.path().read_bytes())
        assert [op['percent'] for op in lesson['operations'][-3:]] == [50, 0, 100]
        page.click('#history-btn')
        expect(page.locator('#rev-fields input[type=number]').first).to_have_value('100')
        page.click('[data-close=history-dialog]')
        page.click('#mode-flat')
        page.click('#undo-btn')
        expect(cursor).to_have_value('16')
        page.wait_for_timeout(650)
        expect(page.locator('#fold-motion > *')).to_have_count(0)
        page.click('#redo-btn')
        expect(cursor).to_have_value('17')
        page.wait_for_timeout(650)
        expect(page.locator('#fold-motion > *')).to_have_count(0)
        page.click('#new-btn')
        page.click('#confirm-ok')
        expect(cursor).to_have_value('0')
        page.click('#pleat-settings summary')
        page.select_option('#pleat-direction', 'y')
        page.click('#screen-fold')
        page.click('#confirm-ok')
        expect(cursor).to_have_value('7')
        expect(slider).to_be_visible()
        page.click('#pleat-flat')
        page.click('#pleat-cancel')
        expect(slider).to_have_value('100')
        page.set_viewport_size({'width': 390, 'height': 844})
        if not slider.is_visible():
            page.click('#mobile-preview')
        expect(slider).to_be_visible()
        assert page.locator('#pleat-bar').evaluate('el=>el.scrollWidth<=el.clientWidth')
        page.screenshot(path=out / 'mobile.png')
        assert not errors, errors
        print('PASS synchronized preview, cancel, commit, playback, history, JSON and horizontal preset')
    except Exception:
        print(errors)
        page.screenshot(path=out / 'failure.png')
        raise
    finally:
        browser.close()
