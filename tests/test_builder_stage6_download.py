"""Download twice from a temporary Desktop project, with an editor reload."""
import json
import zipfile
from datetime import datetime
from playwright.sync_api import sync_playwright, expect
from okestre_desktop.builder import BuilderManager
from builder_stage6_export import BUNDLE


def test_reopen_and_download(tmp_path):
    manager = BuilderManager(tmp_path, 'http://127.0.0.1:45678')
    manager.bundle = BUNDLE
    try:
        ready = manager.start(1, 'Acceptance')
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            try:
                page = browser.new_page(viewport={'width':1600,'height':1000})
                page.goto(ready['url'])
                results = []
                for index in range(2):
                    if index:
                        page.reload()
                    expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
                    page.get_by_text('Export',exact=True).first.click(timeout=10000)
                    with page.expect_download(timeout=45000) as event:
                        page.get_by_text('Export project',exact=True).click(timeout=10000)
                    with zipfile.ZipFile(event.value.path()) as archive:
                        files = {k:archive.read(k) for k in archive.namelist()}
                        assert 'app/okestre-canvas-base.css' in files
                        assert 'app/layout.tsx' in files
                        # Download records wall-clock time. All other fields and files must match.
                        package = json.loads(files['package.json'])
                        stamp = package['revyme'].pop('exportedAt')
                        assert datetime.fromisoformat(stamp.replace('Z','+00:00')).tzinfo is not None
                        files['package.json'] = package
                        results.append(files)
                assert results[0].keys()==results[1].keys()
                assert not [k for k in results[0] if results[0][k]!=results[1][k]]
            except Exception:
                print(page.locator('body').inner_text()[-800:])
                raise
            finally:
                browser.close()
    finally:
        manager.close()
