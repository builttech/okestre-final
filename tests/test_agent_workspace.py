import json
import pytest
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from test_desktop import desktop


@pytest.mark.skip(reason='Historical pre-iframe UI: the Desktop intentionally replaced these DOM elements. Current bridge tests below cover the active surface.')
def test_agent_workspace_states_and_safe_rendering(desktop):
    output = Path('outputs/agent-workspace-review')
    output.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge', headless=True)
        context = browser.new_context(viewport={'width': 1440, 'height': 1000}, permissions=['clipboard-read', 'clipboard-write'])
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.route('**/api/agent/config', lambda route: route.fulfill(json={
            'provider': 'openai', 'model': 'gpt-4.1-mini', 'api_key': '', 'environment_key_available': True,
            'enabled_tools': ['read_file', 'git_status', 'write_file'],
            'available_tools': [{'name': name, 'description': name} for name in ['read_file', 'git_status', 'write_file']],
        }))
        page.goto(desktop['url'])
        page.wait_for_function("typeof state !== 'undefined' && state.apiKey && state.projects.length")
        project_id = page.evaluate("state.projects.find(p => p.name === 'Demo').id")
        page.evaluate('(id) => selectProject(id)', project_id)
        page.evaluate("switchTab('tab-agent')")
        expect(page.locator('#ai-status')).to_have_text('Pronto para começar')
        page.wait_for_function('!agentUI.historyLoading')
        expect(page.locator('.ai-starters button')).to_have_count(4)
        page.screenshot(path=str(output / 'dark-empty.png'))
        page.locator('[data-ai-prompt]').first.click()
        assert 'arquitetura' in page.locator('#agent-user-prompt').input_value()
        page.locator('#agent-user-prompt').fill('Analise este exemplo')
        page.locator('#agent-user-prompt').press('Shift+Enter')
        assert '\n' in page.locator('#agent-user-prompt').input_value()
        page.locator('#ai-file-input').set_input_files({'name': 'sample.py', 'mimeType': 'text/plain', 'buffer': b'print("hello")'})
        expect(page.locator('#ai-attachments')).to_contain_text('sample.py')
        requests = []
        code = "# sample.py\nprint('**literal**')\nprint(`<img src=x onerror=alert(1)>`)"
        final = '## Resultado\n\nArquivo revisado com **sucesso**.\n\n```python\n' + code + '\n```\n\n- Alteração revisada\n- Teste recomendado'
        events = [{'type': 'status', 'content': 'Analisando projeto'}, {'type': 'tool_call', 'tool': 'read_file', 'args': {'filepath': 'sample.py'}}, {'type': 'tool_result', 'tool': 'read_file', 'result': 'Conteúdo lido'}, {'type': 'final', 'content': final}]
        def stream(route):
            requests.append(route.request.post_data_json)
            route.fulfill(content_type='text/event-stream', body='\r\n\r\n'.join('data: ' + json.dumps(item) for item in events))
        page.route('**/agent/run', stream)
        page.locator('#agent-user-prompt').press('Enter')
        expect(page.locator('.ai-message-assistant')).to_have_count(1)
        page.wait_for_function('!agentUI.run')
        assert len(requests) == 1 and 'Anexo de texto: sample.py' in requests[0]['prompt']
        expect(page.locator('.ai-code-block code')).to_have_text(code)
        assert page.locator('.ai-message-content img').count() == 0
        formatted = page.evaluate('''() => formatAgentMessage('`**literal**`\\n\\n| Item | Estado |\\n| --- | --- |\\n| Arquivo | Revisado |\\n\\n[Seguro](https://example.com) [Bloqueado](javascript:alert)')''')
        assert '<code>**literal**</code>' in formatted
        assert '<table>' in formatted and '<td>Revisado</td>' in formatted
        assert 'href="https://example.com"' in formatted and 'href="javascript:' not in formatted
        page.locator('[data-ai-copy-code]').click()
        assert page.evaluate('navigator.clipboard.readText()').replace('\r\n', '\n') == code
        expect(page.locator('#agent-monitor-logs')).to_contain_text('read_file')
        page.screenshot(path=str(output / 'dark-response.png'))
        page.evaluate("document.documentElement.dataset.theme = 'light'")
        expect(page.locator('#ai-settings')).to_have_css('color', 'rgb(37, 39, 34)')
        page.screenshot(path=str(output / 'light-response.png'), animations='disabled')
        with page.expect_download() as download:
            page.locator('#btn-agent-export').click()
        assert final in Path(download.value.path()).read_text(encoding='utf-8')
        # Real history endpoint persisted the conversation.
        stored = json.loads((desktop['project'] / '.documents/agent/history.json').read_text(encoding='utf-8'))
        assert len(stored['messages']) == 2
        page.locator('[data-ai-reuse="0"]').click()
        assert 'Analise este exemplo' in page.locator('#agent-user-prompt').input_value()
        # A truncated SSE stream must surface an error, never a fabricated success.
        page.unroute('**/agent/run', stream)
        page.route('**/agent/run', lambda route: route.fulfill(content_type='text/event-stream', body='data: {"type":"status","content":"Conectado"}\n\n'))
        page.locator('#btn-send-agent-prompt').click()
        expect(page.locator('#ai-notice')).to_contain_text('antes da resposta final')
        page.wait_for_function('!agentUI.run')
        # Abort an in-flight transport and restore the composer without losing history.
        page.evaluate('''() => {
          window.originalAgentFetch = window.fetch;
          window.fetch = (url, options) => String(url).endsWith('/agent/run')
            ? new Promise((resolve, reject) => options.signal.addEventListener('abort', () => { window.abortObserved = true; reject(new DOMException('Aborted', 'AbortError')); }))
            : window.originalAgentFetch(url, options);
        }''')
        page.locator('#agent-user-prompt').fill('Execução cancelável')
        page.locator('#btn-send-agent-prompt').click()
        expect(page.locator('#ai-stop')).to_be_visible()
        page.locator('#ai-stop').click()
        expect(page.locator('#ai-notice')).to_contain_text('Execução interrompida')
        page.wait_for_function('!agentUI.run')
        assert page.evaluate('window.abortObserved')
        # Switch projects during another pending execution: never save it into the new project.
        second = desktop['project'].parent / 'Other'
        second.mkdir()
        headers = page.evaluate('getHeaders()')
        response = page.request.post(desktop['origin'] + '/api/projects', headers=headers, data={'name': 'Other', 'path': str(second)})
        assert response.ok, response.text()
        page.evaluate('loadProjects()')
        other_id = page.evaluate("state.projects.find(p => p.name === 'Other').id")
        page.locator('#agent-user-prompt').fill('Somente para o projeto original')
        page.locator('#btn-send-agent-prompt').click()
        expect(page.locator('#ai-stop')).to_be_visible()
        page.evaluate('(id) => selectProject(id)', other_id)
        page.wait_for_function('!agentUI.run && !agentUI.historyLoading')
        assert page.evaluate('state.agentChatMessages.length') == 0
        page.evaluate('(id) => selectProject(id)', project_id)
        page.wait_for_function('!agentUI.historyLoading && state.agentChatMessages.length > 0')
        assert 'Somente para o projeto original' in page.evaluate('JSON.stringify(state.agentChatMessages)')
        assert not (second / '.documents/agent/history.json').exists()
        page.evaluate('window.fetch = window.originalAgentFetch')
        # Responsive composer and inspector stay within the pane.
        page.set_viewport_size({'width': 1024, 'height': 768})
        page.locator('#ai-toggle-inspector').click()
        assert page.locator('#ai-inspector').is_hidden()
        assert page.locator('#agent-chat-form').evaluate('(e) => e.getBoundingClientRect().right <= innerWidth')
        page.screenshot(path=str(output / 'compact.png'))
        # History failures preserve in-memory messages and prevent overwriting disk.
        before = page.evaluate('state.agentChatMessages.length')
        page.route('**/agent/history', lambda route: route.fulfill(status=500, body='unavailable') if route.request.method == 'GET' else route.continue_())
        page.locator('#btn-agent-history').click()
        expect(page.locator('#ai-notice')).to_contain_text('Não foi possível carregar')
        assert page.evaluate('state.agentChatMessages.length') == before
        expect(page.locator('#btn-send-agent-prompt')).to_be_disabled()
        page.locator('#ai-model-button').click()
        expect(page.locator('[data-settings-tab-panel="agent-config"]')).to_be_visible()
        page.evaluate("switchTab('tab-agent')")
        page.evaluate("window.okestreAgentUI.setConfig({provider:'openai',model:'gpt-4.1-mini',api_key:'',available_tools:[],enabled_tools:[]})")
        page.locator('#agent-user-prompt').fill('Sem configuração')
        expect(page.locator('#btn-send-agent-prompt')).to_be_disabled()
        assert not errors, errors
        browser.close()


@pytest.mark.parametrize("decision", [True, False, None], ids=["approve","reject","unavailable"])
def test_native_agent_critical_review_dialog(desktop, decision):
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page(viewport={"width":1440,"height":900})
        try:
            ticket = "a" * 32
            decisions, dialogs, requests = [], [], []
            def approval(route):
                if route.request.method == "GET":
                    if decision is None:
                        route.fulfill(status=404, json={"detail":"expired"})
                    else:
                        route.fulfill(json={"id":ticket,"tool":"execute_command","status":"pending",
                            "arguments":{"command":"echo reviewed"},"expires_in":300})
                else:
                    decisions.append(route.request.post_data_json)
                    route.fulfill(json={"status":"approved" if decision else "rejected"})
            page.route("**/agent/approvals/" + ticket, approval)
            def review(dialog):
                dialogs.append(dialog.message)
                if decision:
                    dialog.accept()
                else:
                    dialog.dismiss()
            page.on("dialog", review)
            events = [
                {"type":"tool_call","tool":"execute_command","args":{"command":"untrusted preview"}},
                {"type":"tool_result","tool":"execute_command","result":json.dumps({"status":"pending_approval","approval_id":ticket})},
                {"type":"tool_result","tool":"execute_command","result":json.dumps({"status":"pending_approval","approval_id":ticket})},
                {"type":"final","content":"Operação aguardando revisão."},
            ]
            def stream(route):
                requests.append(route.request.post_data_json)
                route.fulfill(content_type="text/event-stream",body="".join("data: " + json.dumps(event) + "\n\n" for event in events))
            page.route("**/agent/run", stream)
            page.goto(desktop["url"])
            page.wait_for_function("typeof state !== 'undefined' && state.apiKey && state.projects.length")
            page.evaluate("(id) => selectProject(id)", page.evaluate("state.projects.find(p => p.name === 'Demo').id"))
            page.evaluate("switchTab('tab-agent')")
            frame = page.frame_locator('#tab-agent iframe:not([hidden])')
            expect(frame.locator('[data-testid="agent-composer"] textarea')).to_be_visible(timeout=60000)
            # Exercise the real iframe-to-host protocol; no model provider is contacted.
            child = page.locator('#tab-agent iframe:not([hidden])').element_handle().content_frame()
            child.evaluate("""origin => {
                window.reviewEvents = [];
                addEventListener('message', event => {
                    if (event.origin === origin && event.data?.id === 'review-test') window.reviewEvents.push(event.data.event);
                });
                parent.postMessage({type:'okestre:native-run',id:'review-test',provider:'openai',model:'test-model',
                    messages:[{role:'user',content:[{type:'text',text:'Execute a operação crítica'}]}]},origin);
            }""", desktop["origin"])
            child.wait_for_function("window.reviewEvents.some(e=>e.type==='done')", timeout=30000)
            received = child.evaluate("window.reviewEvents")
            assert len(requests) == 1
            assert requests[0]["provider"] == "openai"
            results = [e for e in received if e["type"] == "tool_result"]
            assert len(results) == 2 and all(not e["ok"] for e in results)
            if decision is None:
                assert not dialogs and not decisions
                assert "indisponível" in results[0]["content"]
            else:
                assert decisions == [{"approved":decision}]
                assert len(dialogs) == 1 and "echo reviewed" in dialogs[0]
                assert "untrusted preview" not in dialogs[0]
                assert ("Operação aprovada" if decision else "Operação rejeitada") in results[0]["content"]
        finally:
            browser.close()
