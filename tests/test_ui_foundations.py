"""Visual acceptance for the shared shell in a disposable desktop workspace."""
from pathlib import Path
from test_desktop import desktop
from playwright.sync_api import sync_playwright, expect

PILOTS = {'files':'Arquivos', 'agent':'Agente', 'system-tests':'Testes E2E'}

def test_ui_foundations(desktop):
    out=Path('outputs/ui-foundations/after')
    out.mkdir(exist_ok=True,parents=True)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='msedge',headless=True)
        page=browser.new_page(viewport={'width':1280,'height':720})
        page.set_default_timeout(10000)
        page.goto(desktop['url'],wait_until='domcontentloaded')
        page.wait_for_function("typeof state!=='undefined' && Boolean(state.apiKey)")
        page.locator('#project-selector').select_option(label='Demo')
        project=page.locator('.workspace-switcher-trigger')
        title=page.locator('.ok-page-title')
        collapse=page.locator('#btn-sidebar-collapse')
        expect(project).to_contain_text('Demo')
        for theme in ('dark','light'):
            page.evaluate('theme=>window.gitideTheme.apply(theme)',theme)
            expect(page.locator('html')).to_have_attribute('data-theme',theme)
            for width,height in ((1280,720),(1024,576),(1920,1080),(1536,864)):
                page.set_viewport_size({'width':width,'height':height})
                for folded in (False,True):
                    if collapse.get_attribute('aria-expanded')!=str(not folded).lower():
                        collapse.click()
                    expect(collapse).to_have_attribute('aria-expanded',str(not folded).lower())
                    page.wait_for_timeout(300)
                    baseline=None
                    for name,label in PILOTS.items():
                        page.locator('[data-tab="tab-'+name+'"]').first.evaluate('el=>el.click()')
                        expect(title).to_have_text(label)
                        expect(page.locator('#tab-'+name)).to_be_visible()
                        page.wait_for_timeout(280)
                        expect(project).to_be_visible()
                        expect(title).to_be_visible()
                        bounds=page.locator('.content-area').first.bounding_box()
                        box=project.bounding_box()
                        tokens=page.evaluate('''()=>Object.fromEntries(['shell-text','shell-muted','shell-panel','shell-bg','ui-selected','ui-accent','ui-action','ui-action-hover','ui-danger','ui-raised'].map(k=>[k,getComputedStyle(document.documentElement).getPropertyValue('--'+k).trim()]))''')
                        for fg in ('shell-text','shell-muted','ui-accent'):
                            for bg in ('shell-panel','shell-bg','ui-raised','ui-selected'):
                                assert contrast(tokens[fg],tokens[bg])>=4.5,(theme,fg,bg)
                        for bg in ('ui-action','ui-action-hover','ui-danger'):
                            assert contrast('#ffffff',tokens[bg])>=4.5
                        assert tokens['ui-action']=='#0f62fe'
                        assert tokens['ui-action-hover']=='#0050e6'
                        if theme=='light':
                            assert tokens['shell-bg']=='#ffffff'
                            assert tokens['ui-selected']=='#edf5ff'
                            assert tokens['ui-accent']=='#0043ce'
                            assert contrast(tokens['ui-danger'],tokens['shell-bg'])>=4.5
                        if not folded and name=='files':
                            item=page.locator('.nav-item.active[data-tab=tab-files]')
                            expect(item).to_have_css('background-color',rgb(tokens['ui-selected']))
                        if name=='system-tests':
                            expect(page.locator('#e2e-summary')).to_have_css('color',rgb(tokens['shell-muted']))
                            expect(page.locator('#e2e-new')).to_have_css('background-color',rgb(tokens['ui-action']))
                        if name=='agent':
                            frame=page.frame_locator('#tab-agent iframe').first
                            expect(frame.locator('textarea,[contenteditable=true]').first).to_be_visible(timeout=30000)
                        assert box['y']>=0 and box['y']+box['height']<=48
                        assert box['x']+box['width']<=width
                        assert title.evaluate('e=>e.scrollWidth<=e.clientWidth+1')
                        assert project.locator('.workspace-switcher-title').evaluate('e=>e.clientWidth>0')
                        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
                        pos=[bounds['x'],bounds['y'],bounds['width']]
                        if baseline is None:
                            baseline=pos
                        assert pos==baseline
                        page.screenshot(path=out/f'{theme}-{width}-{int(folded)}-{name}.png',mask=[page.locator('#btn-copy-token')])
            collapse.click()
            action=page.locator('#e2e-new')
            action.hover()
            expect(action).to_have_css('background-color',rgb(tokens['ui-action-hover']))
            page.mouse.down()
            expect(action).to_have_css('filter','brightness(0.88)')
            page.mouse.move(350,30)
            page.mouse.up()
            project.click()
            expect(page.locator('.workspace-switcher-menu').first).to_be_visible()
            page.keyboard.press('Escape')
            page.mouse.click(400,20)
            page.keyboard.press('Tab')
            collapse.focus()
            expect(collapse).to_have_css('outline-style','solid')
        browser.close()


def channels(color):
    if len(color)==4:
        color='#'+''.join(c*2 for c in color[1:])
    return [int(color[i:i+2],16) for i in (1,3,5)]

def rgb(color):
    return 'rgb(%d, %d, %d)' % tuple(channels(color))

def contrast(a,b):
    def luminance(color):
        values=[c/255 for c in channels(color)]
        return sum(w*(c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4)
                   for c,w in zip(values,(.2126,.7152,.0722)))
    lo,hi=sorted((luminance(a),luminance(b)))
    return (hi+.05)/(lo+.05)


def test_builder_palette_matches_export():
    import re
    def palette(path):
        return dict(re.findall(r'(--color-[\w-]+):\s*([^;]+);', Path(path).read_text(encoding='utf8')))
    source=palette('frontend/app/globals.css')
    desktop=palette('gitide_server/static/workspace-shell.css')
    assert source and {key:desktop[key] for key in source}==source
