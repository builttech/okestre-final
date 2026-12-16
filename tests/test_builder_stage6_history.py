"""The browser can traverse while the destination is still hydrating."""
import asyncio
import subprocess
import socket
import time
import urllib.request
from playwright.async_api import async_playwright, expect
from builder_stage6_export import WORK


async def exercise(url):
    async with async_playwright() as pw:
        browser=await pw.webkit.launch()
        try:
            for attempt in range(8):
                page=await browser.new_page(viewport={'width':360,'height':800})
                await page.goto(url)
                await page.wait_for_selector('[data-rv-hydrated]')
                await page.get_by_role('link',name='Next').click()
                await expect(page.get_by_text('Destination',exact=True)).to_be_visible()
                before=await page.evaluate('history.length')
                # Hold hydration scripts while the server-rendered destination is visible.
                gate=asyncio.Event()
                async def delay(route):
                    if route.request.resource_type=='script':
                        await asyncio.wait_for(gate.wait(),10)
                    await route.continue_()
                if attempt%2==0:
                    await page.route('**/*',delay)
                try:
                    await page.reload(wait_until='commit')
                    await expect(page.get_by_text('Destination',exact=True)).to_be_visible()
                    await page.evaluate('history.back()')
                    await expect(page).to_have_url(url+'/')
                finally:
                    gate.set()
                # Wait for responsive SSR copies to reconcile before checking visibility.
                await expect(page.locator('[data-id=first]')).to_have_count(1,timeout=15000)
                await expect(page.locator('[data-id=first]')).to_be_visible(timeout=15000)
                await expect(page.locator('[data-id=second]')).to_be_visible()
                assert await page.evaluate('history.length')==before
                await page.go_forward()
                await expect(page.get_by_text('Destination',exact=True)).to_be_visible()
                print('WebKit',attempt+1,'PASS',flush=True)
                await page.close()
        finally:
            await browser.close()


def test_early_back():
    work=WORK/'component-library'
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
    url=f'http://127.0.0.1:{port}'
    app=subprocess.Popen(['node','node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',str(port)],cwd=work)
    try:
        for _ in range(100):
            try:
                urllib.request.urlopen(url,timeout=2).close()
                break
            except OSError:
                time.sleep(.2)
        else:
            raise RuntimeError('Next startup failed')
        asyncio.run(exercise(url))
    finally:
        app.terminate()
        app.wait(timeout=15)
