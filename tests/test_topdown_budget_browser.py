from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from test_desktop import desktop

def test_topdown_finalize_actuals_and_api_lock(desktop):
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True)
        page=browser.new_page(viewport={'width':1600,'height':1000});errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('dialog',lambda d:d.accept())
        try:
            page.goto(desktop['url'])
            page.wait_for_function("typeof state!=='undefined' && state.projects.length>0 && window.okestreTopdown")
            page.evaluate("()=>{selectProject(state.projects[0].id);switchTab('tab-estimation')}")
            root=page.locator('#topdown-budget')
            expect(root.get_by_role('tab')).to_have_count(2)
            expect(root.get_by_role('heading',name='Estimativa por tarefa',exact=True)).to_be_visible()
            page.set_viewport_size({'width':1366,'height':768})
            expect(root.locator('.estimation-summary > .estimation-card')).to_have_count(4)
            expect(root.locator('.td-summary')).to_have_count(0)
            root.locator('[data-estimation-mode="ai"]').click()
            expect(root.locator('#estimation-table')).to_have_attribute('data-mode','ai')
            root.locator('[data-estimation-mode="comparison"]').click()
            # A long task report must scroll within the workspace, not be clipped.
            page.evaluate("""()=>renderEstimationReport({tasks:Array.from({length:30},(_,i)=>({id:'TASK-'+i,title:'Entrega de teste',manual_hours:8,ai_hours:4})),totals:{task_count:30,manual_hours:240,ai_hours:120}})""")
            before=root.evaluate('e=>e.scrollTop');box=root.bounding_box()
            page.mouse.move(box['x']+box['width']-35,box['y']+200)
            page.mouse.wheel(0,700);page.wait_for_timeout(250)
            assert root.evaluate('e=>e.scrollTop')>before
            root.evaluate('e=>e.scrollTop=0')
            root.get_by_role('button',name='Orçamento',exact=True).click()
            dialog=root.get_by_role('dialog')
            expect(dialog).to_be_visible()
            box=dialog.bounding_box();before=dialog.evaluate('e=>e.scrollTop')
            page.mouse.move(box['x']+box['width']-25,box['y']+200)
            page.mouse.wheel(0,700);page.wait_for_timeout(250)
            assert dialog.evaluate('e=>e.scrollTop')>before
            expect(dialog.get_by_role('button',name='Salvar rascunho',exact=True)).to_be_in_viewport()
            page.set_viewport_size({'width':1600,'height':1000})
            root.get_by_label('Escopo e entregas incluídas').fill('Portal de serviços e cadastro de clientes.')
            root.get_by_label('Base da estimativa e premissas').fill('Projeto de referência: 160 horas; equipe de um profissional; reserva de 15%.')
            root.get_by_role('button',name='Salvar rascunho',exact=True).click()
            expect(root.get_by_role('status')).to_contain_text('Rascunho salvo')
            root.get_by_role('button',name='Fechar orçamento',exact=True).click()
            root.get_by_role('button',name='Efetivar',exact=True).click()
            expect(root.get_by_role('status')).to_contain_text('efetivado e bloqueado')
            expect(root.get_by_label('Esforço global (horas)',exact=True)).to_be_disabled()
            result=page.evaluate('''async()=>{
              const url='/api/projects/'+state.activeProjectId+'/pricing/topdown';
              const before=await fetch(url,{headers:getHeaders()}).then(r=>r.json());
              const edit=await fetch(url,{method:'PUT',headers:getHeaders(),body:JSON.stringify({revision:before.revision,estimate:{...before.estimate,hours:1}})});
              const after=await fetch(url,{headers:getHeaders()}).then(r=>r.json());
              return {status:edit.status,same:before.sha256===after.sha256,hours:after.estimate.hours};
            }''')
            assert result=={'status':409,'same':True,'hours':160}
            out=Path('outputs/topdown-review');out.mkdir(parents=True,exist_ok=True)
            root.locator('.estimation-header h3').scroll_into_view_if_needed()
            page.screenshot(path=str(out/'budget-finalized.png'))
            root.get_by_role('tab',name='Execução real',exact=True).click()
            root.get_by_label('Horas realizadas',exact=True).fill('10')
            root.get_by_label('Custo realizado (R$)',exact=True).fill('1500')
            root.get_by_label('Atividade, evidência e aprendizado',exact=True).fill('Planejamento entregue; evidência TASK-01. Integração exigiu investigação adicional.')
            root.get_by_role('button',name='Registrar apontamento',exact=True).click()
            expect(root.get_by_role('status')).to_contain_text('Execução registrada')
            expect(root.locator('.td-entry')).to_have_count(1)
            root.locator('.estimation-header h3').scroll_into_view_if_needed()
            page.screenshot(path=str(out/'actual.png'))
            page.evaluate("window.okestreTopdown.load(state.activeProjectId)")
            expect(root.get_by_label('Esforço global (horas)',exact=True)).to_be_disabled()
            assert not errors,errors
        finally:browser.close()
