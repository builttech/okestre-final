"""FinOps dashboard: BRL roundtrip, layout, tabs, imports and persistence."""
import json
import calendar
from datetime import datetime, timezone
from playwright.sync_api import sync_playwright, expect
from test_desktop import desktop


def test_finops_studio(desktop,tmp_path):
    with sync_playwright() as p:
        browser=p.chromium.launch(channel="msedge",headless=True)
        page=browser.new_page(viewport={"width":1440,"height":900})
        page.on("dialog",lambda d:d.accept())
        errors=[]
        page.on("pageerror",lambda e:errors.append(str(e)))
        try:
            page.goto(desktop["url"])
            page.wait_for_function("typeof state!=='undefined' && state.apiKey && state.projects.length && window.okestreSettings")
            pid=page.evaluate("state.projects.find(p=>p.name==='Demo').id")
            page.evaluate("id=>selectProject(id)",pid)
            page.evaluate("window.okestreSettings.openSection('finops')")
            panel=page.locator('[data-settings-tab-panel="finops"]')
            expect(panel).to_be_visible()
            expect(panel.locator('[data-fin-status]')).to_contain_text('Histórico carregado')
            expect(panel.locator('[data-fin-summary] .finops-kpi')).to_have_count(4)
            expect(panel.locator('[data-fin-fx-note]')).to_contain_text('Configure a referência cambial')
            panel.locator('[data-fin-fx-open]').click()
            expect(panel.locator('#fin-limit')).to_be_disabled()
            panel.locator('#fin-fx').fill('5,0000')
            panel.locator('[data-fin-fx-save]').click()
            expect(panel.locator('[data-fin-fx-note]')).to_contain_text('5,00')
            expect(panel.locator('#fin-limit')).to_be_enabled()
            panel.locator('#fin-limit').fill('50,00')
            panel.locator('#fin-inference').fill('5,00')
            panel.locator('#fin-embedding').fill('0,25')
            panel.locator('[data-fin-policy]').click()
            expect(panel.locator('[data-fin-summary]')).to_contain_text('50,00')
            panel.locator('[data-fin-tab="rates"]').click()
            panel.locator('#fin-model').fill('synthetic-test-model')
            panel.locator('#fin-input').fill('12,50')
            panel.locator('#fin-output').fill('50,00')
            panel.locator('[data-fin-rate]').click()
            expect(panel.locator('[data-fin-rates]')).to_contain_text('synthetic-test-model')
            expect(panel.locator('[data-fin-rates]')).to_contain_text('12,50')
            panel.get_by_text('Importar tarifas JSON em lote',exact=True).click()
            payload={"version":1,"currency":"BRL","rates":[{"model":"import-test","kind":"inference","input":10,"output":40,"cached_input":2.5}]}
            panel.locator('#fin-rate-file').set_input_files({"name":"rates.json","mimeType":"application/json","buffer":json.dumps(payload).encode()})
            panel.locator('[data-fin-import-rates]').click()
            expect(panel.locator('[data-fin-rates]')).to_contain_text('import-test')
            expect(panel.locator('[data-fin-rates]')).to_contain_text('10,00')
            panel.locator('[data-fin-tab="provider"]').click()
            panel.get_by_text('Importar custos por arquivo JSON',exact=True).click()
            period=panel.locator('#fin-period').input_value()
            start=int(datetime.fromisoformat(period+'-01').replace(tzinfo=timezone.utc).timestamp())
            costs={"object":"page","has_more":False,"next_page":None,"data":[{"object":"bucket","start_time":start,"end_time":start+86400,"results":[{"project_id":"proj_synthetic","amount":{"currency":"usd","value":1.25}}]}]}
            panel.locator('#fin-provider-project').fill('proj_synthetic')
            panel.locator('#fin-cost-file').set_input_files({"name":"costs.json","mimeType":"application/json","buffer":json.dumps(costs).encode()})
            panel.locator('[data-fin-import-costs]').click()
            expect(panel.locator('[data-fin-provider-costs]')).to_contain_text('6,25')
            data=page.evaluate("async id=>await (await fetch('/api/projects/'+id+'/finops',{headers:getHeaders()})).json()",pid)
            assert data["policy"]["monthly_limit"]==10_000_000
            assert data["fx"]["brl_per_usd"]==5_000_000
            assert data["provider_costs"]["amount"]==1_250_000
            assert next(r for r in data["rates"] if r["model"]=="synthetic-test-model")["input_rate"]==2_500_000
            page.reload()
            page.wait_for_function("id=>typeof state!=='undefined' && state.apiKey && window.okestreSettings && state.projects.some(p=>Number(p.id)===Number(id)) && Number(state.activeProjectId)===Number(id)",arg=pid)
            page.evaluate("window.okestreSettings.openSection('finops')")
            expect(panel.locator('[data-fin-summary]')).to_contain_text('50,00')
            expect(panel.locator('[data-fin-summary]')).to_contain_text('6,25')
            expect(panel.locator('[data-fin-codex]')).to_contain_text('Codex:')
            expect(panel.locator('[data-fin-section="rates"]')).not_to_be_visible()
            panel.locator('[data-fin-tab="transactions"]').click()
            expect(panel.locator('[data-fin-entries]')).to_contain_text('Nenhuma transação')
            panel.locator('#fin-filter-status').select_option('estimated')
            expect(panel.locator('[data-fin-status]')).to_contain_text('Histórico carregado')
            # Generate actual ledger rows using the isolated desktop database.
            from gitide_server.persistence import create_sqlite_engine
            from gitide_server.ai.finops import Store
            engine=create_sqlite_engine(desktop["home"]/"server"/"gitide.db")
            try:
                store=Store(engine)
                entry=store.reserve(pid,"ui-test","agent","inference","synthetic-test-model")
                store.settle(entry,dict(input_tokens=100000,output_tokens=10000,total_tokens=110000),True)
            finally:
                engine.dispose()
            panel.locator('[data-fin-refresh]').click()
            expect(panel.locator('[data-fin-entries]')).to_contain_text('1,75')
            expect(panel.locator('[data-fin-count]')).to_contain_text('1 registros')
            panel.locator('[data-fin-tab="overview"]').click()
            expect(panel.locator('[data-fin-summary]')).to_contain_text('48,25')
            expect(panel.locator('[data-fin-daily] .finops-chart-column')).to_have_count(calendar.monthrange(int(period[:4]),int(period[5:]))[1])
            expect(panel.locator('[data-fin-operations]')).to_contain_text('110.000')
            panel.locator('[data-fin-tab="transactions"]').click()
            panel.get_by_role('button',name='Reconciliar',exact=True).click()
            panel.locator('#fin-reconcile-value').fill('2,00')
            panel.locator('[data-fin-reconcile-save]').click()
            expect(panel.locator('[data-fin-entries]')).to_contain_text('Nenhuma transação')
            panel.locator('#fin-filter-status').select_option('reconciled')
            expect(panel.locator('[data-fin-entries]')).to_contain_text('2,00')
            expect(panel.locator('[data-fin-entries]')).to_contain_text('Reconciliado')
            panel.locator('[data-fin-tab="overview"]').click()
            expect(panel.locator('[data-fin-summary]')).to_contain_text('48,00')
            page.screenshot(path=str(tmp_path/"finops-desktop.png"))
            for width in (1100,800,640):
                page.set_viewport_size({"width":width,"height":850})
                page.wait_for_timeout(100)
                assert panel.locator('.finops-dashboard').evaluate("e=>e.scrollWidth<=e.clientWidth+2")
                assert panel.locator('.finops-kpis').evaluate("e=>e.scrollWidth<=e.clientWidth+2")
            page.screenshot(path=str(tmp_path/"finops-compact.png"))
            assert not errors,errors
        finally:
            browser.close()
