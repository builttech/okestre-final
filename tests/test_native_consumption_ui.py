from pathlib import Path
from playwright.sync_api import expect, sync_playwright
from test_desktop import desktop


def test_floating_consumption_card(desktop):
    sample = {
        'usage': None,
        'budget': {'tool_calls': 0, 'max_tool_calls': 12, 'result_chars': 0,
                   'max_result_chars': 48000, 'timeout_seconds': 180, 'observed_token_limit': 60000},
        'context': {'history_messages': 2, 'history_chars': 59, 'omitted_messages': 0},
        'rate_limits': {'primary': {'usedPercent': 100, 'resetsAt': 1900000000},
                        'secondary': {'usedPercent': 89, 'resetsAt': 1900000000}},
    }
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge', headless=True)
        page = browser.new_page(viewport={'width': 1440, 'height': 950})
        origin = desktop['origin']
        page.route('**/desktop/action', lambda route: route.fulfill(json={
            'ok': True, 'url': origin+'/native-test-frame', 'origin': origin
        }) if route.request.post_data_json.get('action') == 'builder_start' else route.continue_())
        page.route('**/native-test-frame**', lambda route: route.fulfill(
            content_type='text/html', body='<html><body>Agent test</body></html>'))
        page.route('**/agent/consumption', lambda route: route.fulfill(json={'consumption': sample}))
        page.goto(desktop['url'])
        page.wait_for_function("typeof state !== 'undefined' && state.apiKey && window.okestreNativeAI")
        page.evaluate("""async () => {
            const projects=await (await fetch('/api/projects',{headers:getHeaders()})).json();
            await loadProjects();
            selectProject(projects.find(x=>x.name==='Demo').id);
            switchTab('tab-agent');
        }""")
        card = page.locator('#tab-agent > .native-consumption')
        expect(card).to_be_visible()
        expect(card.get_by_text('89%', exact=True)).to_be_visible()
        expect(card.get_by_text('Não informado', exact=True)).to_be_visible()
        assert page.locator('.native-chat-navigation .native-consumption').count() == 0
        primary = card.get_by_role('progressbar', name='Janela principal')
        expect(primary).to_have_attribute('aria-valuenow', '100')
        expect(primary).to_have_attribute('data-level', 'critical')
        expect(card.get_by_role('progressbar', name='Janela secundária')).to_have_attribute('data-level', 'warning')
        assert primary.evaluate('(el) => el.getBoundingClientRect().height') == 4
        assert card.evaluate("(el) => getComputedStyle(el).position") == 'absolute'
        assert card.evaluate("(el) => Math.abs(el.parentElement.getBoundingClientRect().right-el.getBoundingClientRect().right-16)<3")
        assert card.evaluate("(el) => Math.abs(el.getBoundingClientRect().top-el.parentElement.getBoundingClientRect().top-16)<3")
        summary = card.locator(':scope > summary')
        output = Path('outputs/consumption-card-review'); output.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(output/'dark.png'))
        summary.click()
        expect(card.locator('.native-consumption-body')).to_be_hidden()
        expect(summary).to_be_visible()
        page.evaluate('window.okestreNativeAI.open()')
        expect(card.locator('.native-consumption-body')).to_be_hidden()
        summary.focus()
        page.keyboard.press('Enter')
        expect(card.locator('.native-consumption-body')).to_be_visible()
        card.get_by_text('Detalhes da execução', exact=True).click()
        expect(card.get_by_role('progressbar', name='Ferramentas')).to_have_attribute('aria-valuenow', '0')
        page.evaluate("document.documentElement.dataset.theme='light'")
        page.screenshot(path=str(output/'light.png'))
        page.evaluate("switchTab('tab-files')")
        expect(card).to_be_hidden()
        page.evaluate("switchTab('tab-agent')")
        expect(card).to_be_visible()
        page.set_viewport_size({'width': 800, 'height': 600})
        assert card.evaluate("(el) => el.getBoundingClientRect().width <= el.parentElement.clientWidth")
        browser.close()
