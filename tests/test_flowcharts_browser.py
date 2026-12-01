from pathlib import Path
from playwright.sync_api import sync_playwright, expect


def test_drag_ids_and_undo(tmp_path):
    static = Path(__file__).parents[1] / "gitide_server" / "static"
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page(viewport={"width":1600,"height":1000})
        errors=[]
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.route("http://flow.test/**", lambda route: route.fulfill(
            content_type="application/json", body='{"files":[]}'))
        page.goto("http://flow.test/")
        page.set_content('<style>body{margin:0}#flowcharts-app{height:980px}</style><button data-tab="tab-flowcharts">Fluxogramas</button><div id="flowcharts-app"></div><script>window.state={activeProjectId:1};window.getHeaders=()=>({});</script>')
        page.add_style_tag(path=str(static / "flowcharts.css"))
        page.add_script_tag(path=str(static / "flowcharts.js"))
        nodes=page.locator(".react-flow__node")
        expect(nodes).to_have_count(3)
        expect(nodes.first).to_be_visible()
        page.wait_for_timeout(400)
        page.evaluate("""() => {
            window.hiddenFrames=0;window.watchDrag=true;
            function watch(){if(!window.watchDrag)return;
                for(const n of document.querySelectorAll('.react-flow__node')){
                    const s=getComputedStyle(n);if(s.visibility==='hidden'||s.opacity==='0')window.hiddenFrames++;
                }requestAnimationFrame(watch);
            }requestAnimationFrame(watch);
        }""")
        node=page.locator('.react-flow__node[data-id="n2"]')
        before=node.get_attribute("style")
        box=node.bounding_box()
        page.mouse.move(box['x']+90,box['y']+44)
        page.mouse.down()
        page.mouse.move(box['x']+210,box['y']+110,steps=40)
        page.mouse.up()
        page.evaluate("window.watchDrag=false")
        assert node.get_attribute("style") != before
        assert page.evaluate("window.hiddenFrames") == 0
        page.get_by_role("button",name="Código",exact=True).click()
        source=page.locator('#fc-code').input_value()
        assert 'n1 --> n2' in source and 'n2 --> n3' in source
        assert 'n_' not in source
        page.get_by_role("button",name="Fechar",exact=True).click()
        node.locator(".fc-node > span").click()
        page.get_by_role("button",name="Duplicar nó",exact=True).click()
        expect(page.locator('.react-flow__node[data-id="n4"]')).to_be_visible()
        page.get_by_role("button",name="Desfazer",exact=True).click()
        expect(nodes).to_have_count(3)
        assert not errors, errors
        browser.close()


def test_text_style_routing_clipboard_and_roundtrip(tmp_path):
    import json
    from urllib.parse import urlparse, parse_qs
    static=Path(__file__).parents[1]/'gitide_server/static'
    stored={}
    def respond(route):
        request=route.request
        url=urlparse(request.url)
        if url.path.endswith('/write'):
            body=request.post_data_json
            stored[body['filepath']]=body['content']
            route.fulfill(json={'ok':True})
        elif url.path.endswith('/read'):
            name=parse_qs(url.query)['filepath'][0]
            route.fulfill(status=200 if name in stored else 404,json={'content':stored.get(name,'')})
        else: route.fulfill(json={'files':[{'path':name} for name in stored]})
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True)
        page=browser.new_page(viewport={'width':1600,'height':1000},accept_downloads=True)
        errors=[]
        page.on('pageerror',lambda error:errors.append(str(error)))
        page.route('http://flow.test/**',respond)
        page.goto('http://flow.test/')
        page.set_content('<style>body{margin:0}#flowcharts-app{height:980px}</style><button data-tab="tab-flowcharts">Fluxogramas</button><div id="flowcharts-app"></div><script>window.state={activeProjectId:1};window.getHeaders=()=>({});</script>')
        page.add_style_tag(path=str(static/'flowcharts.css'))
        page.add_script_tag(path=str(static/'flowcharts.js'))
        node=page.locator('.react-flow__node[data-id="n2"]')
        expect(node).to_be_visible()
        expect(node.locator('.react-flow__handle')).to_have_count(4)
        node.locator('.fc-node > span').dblclick()
        page.get_by_label('Texto do nó',exact=True).fill('Cadastro da empresa')
        page.get_by_label('Texto do nó',exact=True).press('Enter')
        expect(node.locator('.fc-node > span')).to_have_text('Cadastro da empresa')
        node.locator('.fc-node > span').click()
        for label,value in [('Cor de fundo','#334455'),('Cor da borda','#aabbcc')]:
            page.get_by_label(label,exact=True).evaluate('(el,value)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(el,value);el.dispatchEvent(new Event("input",{bubbles:true}));el.dispatchEvent(new Event("change",{bubbles:true}));}',value)
        expect(node.locator('.fc-node > svg')).to_have_css('fill','rgb(51, 68, 85)')
        page.locator('.fc-root').focus()
        page.keyboard.press('Control+c')
        page.keyboard.press('Control+v')
        expect(page.locator('.react-flow__node[data-id="n4"]')).to_be_visible()
        page.keyboard.press('Control+d')
        expect(page.locator('.react-flow__node[data-id="n5"]')).to_be_visible()
        # Connect explicit left/right ports, independent of the diagram direction.
        first=page.locator('.react-flow__node[data-id="n1"] .react-flow__handle[data-handleid="right"]')
        last=page.locator('.react-flow__node[data-id="n3"] .react-flow__handle[data-handleid="left"]')
        page.locator('#fc-fit').click()
        page.wait_for_timeout(400)
        a,b=first.bounding_box(),last.bounding_box()
        page.mouse.move(a['x']+a['width']/2,a['y']+a['height']/2)
        page.mouse.down()
        page.mouse.move(b['x']+b['width']/2,b['y']+b['height']/2,steps=20)
        page.mouse.up()
        expect(page.locator('.react-flow__edge')).to_have_count(3)
        # Select an edge then edit its label on the canvas.
        page.locator('.react-flow__edge').first.dispatch_event('click')
        page.get_by_label('Caminho da conexão').select_option('straight')
        page.get_by_label('Caminho da conexão').select_option('default')
        page.get_by_label('Rótulo',exact=True).fill('Sim')
        label=page.get_by_role('button',name='Editar rótulo da conexão').filter(has_text='Sim')
        label.dblclick()
        page.get_by_label('Texto da conexão').fill('Não')
        page.get_by_label('Texto da conexão').press('Enter')
        colors=page.get_by_label('Cor do rótulo',exact=True)
        assert colors.locator('option').all_text_contents()==['Padrão','Vermelho','Verde','Azul','Amarelo']
        edge_stroke=page.locator('.react-flow__edge-path').first.evaluate('(el)=>getComputedStyle(el).stroke')
        for value,rgb in [('red','rgb(252, 165, 165)'),('green','rgb(134, 239, 172)'),('blue','rgb(147, 197, 253)'),('yellow','rgb(253, 224, 71)')]:
            colors.select_option(value)
            expect(page.get_by_role('button',name='Editar rótulo da conexão').filter(has_text='Não')).to_have_css('color',rgb)
        colors.select_option('')
        expect(page.locator('.fc-edge-label[data-label-color]')).to_have_count(0)
        colors.select_option('blue')
        assert page.locator('.react-flow__edge-path').first.evaluate('(el)=>getComputedStyle(el).stroke')==edge_stroke
        page.locator('#fc-name').fill('teste-visual')
        page.locator('#fc-save').click()
        expect(page.locator('#fc-status')).to_have_text('Fluxograma salvo no projeto.')
        source=stored['.documents/fluxogramas/teste-visual.mmd']
        graph=json.loads(stored['.documents/fluxogramas/teste-visual.editor.json'])['graph']
        assert 'style n2 fill:#334455,stroke:#aabbcc' in source
        assert '|"Não"|' in source
        assert graph['edges'][-1]['sourceHandle']=='right'
        assert graph['edges'][-1]['targetHandle']=='left'
        assert graph['edges'][0]['data']['routing']=='default'
        assert graph['edges'][0]['data']['labelColor']=='blue'
        page.get_by_role('button',name='Novo',exact=True).click()
        page.once('dialog',lambda dialog:dialog.accept())
        page.locator('#fc-files button').first.click()
        expect(page.locator('.react-flow__node')).to_have_count(5)
        expect(node.locator('.fc-node > svg')).to_have_css('fill','rgb(51, 68, 85)')
        expect(page.locator('.fc-edge-label[data-label-color=blue] button')).to_have_css('color','rgb(147, 197, 253)')
        # Reapply exported Mermaid without relying on its editor sidecar.
        page.add_script_tag(path=str(static/'vendor/mermaid-11.12.0.min.js'))
        page.get_by_role('button',name='Código',exact=True).click()
        page.get_by_role('button',name='Aplicar ao canvas',exact=True).click()
        expect(page.locator('#fc-code')).to_have_count(0)
        expect(node.locator('.fc-node > svg')).to_have_css('fill','rgb(51, 68, 85)')
        expect(page.locator('.fc-edge-label[data-label-color=blue] button')).to_have_css('color','rgb(147, 197, 253)')
        # Code application now preserves manual positions, including overlapping duplicates.
        page.get_by_role('button',name='Organizar',exact=True).click()
        with page.expect_download() as download:
            page.locator('#fc-export-svg').click()
        svg=Path(download.value.path()).read_text(encoding='utf-8')
        assert '#334455' in svg and '#aabbcc' in svg
        assert 'fill="#1d4ed8"' in svg
        # Link another saved flow, persist the reference and navigate to it.
        page.once('dialog',lambda dialog:dialog.accept())
        page.get_by_role('button',name='Novo',exact=True).click()
        page.get_by_role('button',name='Outro fluxo',exact=True).click()
        page.get_by_label('Fluxograma de destino').select_option('.documents/fluxogramas/teste-visual.mmd')
        page.locator('#fc-name').fill('fluxo-principal')
        page.locator('#fc-save').click()
        expect(page.locator('#fc-status')).to_have_text('Fluxograma salvo no projeto.')
        link_source=stored['.documents/fluxogramas/fluxo-principal.mmd']
        assert '%% okestre-' not in link_source
        page.get_by_role('button',name='Código',exact=True).click()
        page.get_by_role('button',name='Aplicar ao canvas',exact=True).click()
        expect(page.locator('#fc-code')).to_have_count(0)
        expect(page.locator('.fc-open-flow')).to_be_enabled()
        page.once('dialog',lambda dialog:dialog.dismiss())
        page.locator('.fc-open-flow').click()
        expect(page.locator('#fc-name')).to_have_value('fluxo-principal')
        page.locator('#fc-save').click()
        expect(page.locator('#fc-status')).to_have_text('Fluxograma salvo no projeto.')
        page.locator('.fc-open-flow').click()
        expect(page.locator('#fc-name')).to_have_value('teste-visual')
        expect(page.locator('.react-flow__node')).to_have_count(5)
        page.locator('#fc-files button').filter(has_text='fluxo-principal').click()
        expect(page.locator('.fc-open-flow')).to_be_enabled()
        # A missing destination reports an error and keeps the current graph intact.
        del stored['.documents/fluxogramas/teste-visual.mmd']
        page.locator('.fc-open-flow').click()
        expect(page.locator('#fc-status')).to_contain_text('HTTP 404')
        expect(page.locator('#fc-name')).to_have_value('fluxo-principal')
        expect(page.locator('.react-flow__node')).to_have_count(4)
        assert not errors,errors
        page.screenshot(path=str(tmp_path/'flowchart.png'))
        browser.close()


def test_pool_lanes_and_mermaid_roundtrip(tmp_path):
    static = Path(__file__).parents[1] / 'gitide_server/static'
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge', headless=True)
        page = browser.new_page(viewport={'width':1800,'height':1100})
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.route('http://flow.test/**', lambda route: route.fulfill(json={'files':[]}))
        page.goto('http://flow.test/')
        page.set_content('<style>body{margin:0}#flowcharts-app{height:1000px}</style><button data-tab="tab-flowcharts">Fluxogramas</button><div id="flowcharts-app"></div><script>window.state={activeProjectId:1};window.getHeaders=()=>({});</script>')
        page.add_style_tag(path=str(static/'flowcharts.css'))
        page.add_script_tag(path=str(static/'vendor/mermaid-11.12.0.min.js'))
        page.add_script_tag(path=str(static/'flowcharts.js'))
        page.get_by_role('button', name='Piscina (pool)', exact=True).click()
        page.locator('#fc-node-title').fill('Pedido de compra')
        page.get_by_label('Nome da raia 1', exact=True).fill('Solicitante')
        page.get_by_role('button', name='Adicionar raia', exact=True).click()
        expect(page.locator('.fc-pool-lane')).to_have_count(4)
        page.get_by_role('button', name='Desfazer', exact=True).click()
        expect(page.locator('.fc-pool-lane')).to_have_count(3)
        page.get_by_role('button', name='Código', exact=True).click()
        source = page.locator('#fc-code').input_value()
        assert 'subgraph p1["Pedido de compra"]' in source
        assert 'Solicitante' in source
        # The exported document must also be accepted by Mermaid itself.
        page.evaluate('(source)=>window.mermaid.parse(source)', source)
        page.get_by_role('button', name='Aplicar ao canvas', exact=True).click()
        expect(page.locator('#fc-code')).to_have_count(0)
        expect(page.locator('.fc-pool-title')).to_have_text('Pedido de compra')
        expect(page.locator('.fc-pool-lane').first).to_contain_text('Solicitante')
        page.get_by_role('button', name='Ajustar', exact=True).click()
        page.wait_for_timeout(400)
        # Put an activity in the first lane, then move the pool as a group.
        pool = page.locator('.react-flow__node-pool')
        activity = page.locator('.react-flow__node[data-id="n2"]')
        pb, ab = pool.bounding_box(), activity.bounding_box()
        scale = pb['width']/900
        page.mouse.move(ab['x']+ab['width']/2, ab['y']+ab['height']/2)
        page.mouse.down()
        page.mouse.move(pb['x']+220*scale,pb['y']+90*scale,steps=20)
        page.mouse.up()
        before = activity.get_attribute('style')
        pb = pool.bounding_box()
        page.mouse.move(pb['x']+20*scale,pb['y']+200*scale)
        page.mouse.down()
        page.mouse.move(pb['x']+20*scale+70,pb['y']+200*scale+40,steps=20)
        page.mouse.up()
        assert activity.get_attribute('style') != before
        expect(activity.locator('.fc-lane-badge')).to_contain_text('Solicitante')
        activity.locator('.fc-node > span').click()
        page.get_by_label('Piscina / raia', exact=True).select_option('n4:1')
        expect(activity.locator('.fc-lane-badge')).to_contain_text('Compras')
        expect(page.locator('.fc-pool-lane.is-active')).to_have_count(1)
        pool.locator('.fc-pool-title').click()
        page.get_by_label('Orientação da piscina', exact=True).select_option('vertical')
        expect(page.locator('.fc-pool.is-vertical')).to_have_count(1)
        expect(activity.locator('.fc-lane-badge')).to_contain_text('Compras')
        page.get_by_role('button', name='Código', exact=True).click()
        vertical_source=page.locator('#fc-code').input_value()
        assert '%% okestre-' not in vertical_source
        assert 'subgraph r1[' in vertical_source
        assert vertical_source.count('n2[') == 1
        page.get_by_role('button', name='Aplicar ao canvas', exact=True).click()
        expect(page.locator('#fc-code')).to_have_count(0)
        expect(page.locator('.fc-pool.is-vertical')).to_have_count(1)
        expect(activity.locator('.fc-lane-badge')).to_contain_text('Compras')
        pool.locator('.fc-pool-title').click()
        page.get_by_label('Orientação da piscina', exact=True).select_option('horizontal')
        # Moving into an occupied lane may overlap activities: report the blocked route.
        page.get_by_role('button', name='SVG ↓', exact=True).click()
        expect(page.locator('#fc-status')).to_contain_text('sem rota livre')
        activity.locator('.fc-node > span').click(position={'x':5,'y':5})
        page.get_by_label('Piscina / raia', exact=True).select_option('n4:0')
        with page.expect_download() as downloaded:
            page.get_by_role('button', name='SVG ↓', exact=True).click()
        svg = Path(downloaded.value.path()).read_text(encoding='utf-8')
        assert 'Pedido de compra' in svg and 'Solicitante' in svg
        assert not errors, errors
        browser.close()


def test_message_note_save_mermaid_and_svg(tmp_path):
    import json
    from urllib.parse import urlparse,parse_qs
    static=Path(__file__).parents[1]/'gitide_server/static'
    stored={}
    def respond(route):
        req=route.request
        path=urlparse(req.url).path
        if path.endswith('/write'):
            body=req.post_data_json
            stored[body['filepath']]=body['content']
            route.fulfill(json={'ok':True})
        elif path.endswith('/read'):
            name=parse_qs(urlparse(req.url).query)['filepath'][0]
            route.fulfill(status=200 if name in stored else 404,json={'content':stored.get(name,'')})
        else:
            route.fulfill(json={'files':[{'path':name} for name in stored]})
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True)
        page=browser.new_page(viewport={'width':1800,'height':1100})
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.route('http://flow.test/**',respond)
        page.goto('http://flow.test/')
        page.set_content('<style>body{margin:0}#flowcharts-app{height:1000px}</style><button data-tab="tab-flowcharts">Fluxogramas</button><div id="flowcharts-app"></div><script>window.state={activeProjectId:1};window.getHeaders=()=>({});</script>')
        page.add_style_tag(path=str(static/'flowcharts.css'))
        page.add_script_tag(path=str(static/'vendor/mermaid-11.12.0.min.js'))
        page.add_script_tag(path=str(static/'flowcharts.js'))
        page.get_by_role('button',name='Mensagem',exact=True).click()
        page.locator('#fc-node-title').fill('Enviar confirmação')
        page.get_by_label('Tipo de ação',exact=True).select_option('user')
        page.get_by_label('Tag do nó',exact=True).select_option('new')
        page.get_by_role('button',name='Nota',exact=True).click()
        page.locator('#fc-node-title').fill('Revisar o cadastro')
        page.get_by_label('Tipo de ação',exact=True).select_option('automation')
        tags=page.get_by_label('Tag do nó',exact=True)
        assert tags.locator('option').all_text_contents()==['Nenhuma','Novo','Atualização']
        tags.select_option('updated')
        expect(page.locator('.fc-note .fc-node-tag')).to_have_text('Atualização')
        tags.select_option('')
        expect(page.locator('.fc-note .fc-node-tag')).to_have_count(0)
        tags.select_option('updated')
        expect(page.locator('.fc-message')).to_have_count(1)
        expect(page.locator('.fc-note')).to_have_count(1)
        page.get_by_role('button',name='Ação',exact=True).click()
        page.locator('#fc-node-title').fill('Executar rotina')
        page.get_by_label('Tipo de ação',exact=True).select_option('system')
        expect(page.locator('.fc-action > span')).to_have_text('Executar rotina')
        page.get_by_role('button',name='Notificação',exact=True).click()
        page.locator('#fc-node-title').fill('Avisar novo cadastro')
        page.get_by_label('Tipo de ação',exact=True).select_option('email')
        expect(page.locator('.fc-notification > span')).to_have_text('Avisar novo cadastro')
        page.get_by_role('button',name='Feedback',exact=True).click()
        page.locator('#fc-node-title').fill('Coletar avaliação')
        page.get_by_label('Tipo de ação',exact=True).select_option('bird')
        colors=page.get_by_label('Cor do feedback',exact=True)
        assert colors.locator('option').all_text_contents()==['Nenhuma','Vermelho','Verde','Amarelo','Laranja']
        for value,rgb in [('red','rgb(69, 10, 10)'),('green','rgb(5, 46, 22)'),('yellow','rgb(66, 32, 6)'),('orange','rgb(67, 20, 7)')]:
            colors.select_option(value)
            expect(page.locator('.fc-feedback > svg')).to_have_css('fill',rgb)
        colors.select_option('')
        assert page.locator('.fc-feedback > svg').evaluate('(el)=>el.style.fill')==''
        colors.select_option('green')

        expect(page.locator('.fc-feedback > span')).to_have_text('Coletar avaliação')
        expect(page.locator('.fc-feedback > svg')).to_have_css('fill','rgb(5, 46, 22)')
        page.get_by_role('button',name='Organizar',exact=True).click()
        page.locator('#fc-name').fill('mensagens-e-notas')
        page.locator('#fc-save').click()
        expect(page.locator('#fc-status')).to_have_text('Fluxograma salvo no projeto.')
        # Previously saved icon labels still load the exact editor layout.
        old_source=stored['.documents/fluxogramas/mensagens-e-notas.mmd'].replace('[Usuário] ', '👤 ').replace('[Automação] ', '⚡ ').replace('[Sistema] ', '🖥 ').replace('[Email] ', '📧 ').replace('[Bird] ', '🕊 ')
        stored['.documents/fluxogramas/mensagens-e-notas.mmd']=old_source
        sidecar=json.loads(stored['.documents/fluxogramas/mensagens-e-notas.editor.json'])
        sidecar['source']=old_source
        stored['.documents/fluxogramas/mensagens-e-notas.editor.json']=json.dumps(sidecar)
        page.get_by_role('button',name='Novo',exact=True).click()
        page.once('dialog',lambda d:d.accept())
        page.locator('#fc-files button').first.click()
        expect(page.locator('#fc-status')).to_have_text('Fluxograma carregado.')
        expect(page.locator('.fc-message > span')).to_have_text('Enviar confirmação')
        expect(page.locator('.fc-message .fc-node-tag')).to_have_text('Novo')
        expect(page.locator('.fc-note .fc-node-tag')).to_have_text('Atualização')
        expect(page.locator('.fc-note > span')).to_have_text('Revisar o cadastro')
        expect(page.locator('.fc-action > span')).to_have_text('Executar rotina')
        expect(page.locator('.fc-notification > span')).to_have_text('Avisar novo cadastro')
        expect(page.locator('.fc-feedback > span')).to_have_text('Coletar avaliação')
        expect(page.locator('.fc-feedback > svg')).to_have_css('fill','rgb(5, 46, 22)')
        expect(page.get_by_role('img',name='Tipo de ação: Usuário',exact=True)).to_have_count(1)
        expect(page.get_by_role('img',name='Tipo de ação: Automação',exact=True)).to_have_count(1)
        page.get_by_role('button',name='Código',exact=True).click()
        source=page.locator('#fc-code').input_value()
        assert '✉ [Usuário] Enviar confirmação [Novo]' in source and 'shape: notch-rect' in source
        assert '[Ação] [Sistema] Executar rotina' in source
        assert '[Notificação] [Email] Avisar novo cadastro' in source
        assert '[Feedback] [Bird] Coletar avaliação' in source
        assert '%% okestre-' not in source
        page.evaluate('(s)=>window.mermaid.parse(s)',source)
        page.get_by_role('button',name='Aplicar ao canvas',exact=True).click()
        expect(page.locator('#fc-code')).to_have_count(0)
        expect(page.locator('.fc-message > span')).to_have_text('Enviar confirmação')
        expect(page.locator('.fc-message .fc-node-tag')).to_have_text('Novo')
        expect(page.locator('.fc-note .fc-node-tag')).to_have_text('Atualização')
        expect(page.locator('.fc-note > span')).to_have_text('Revisar o cadastro')
        expect(page.locator('.fc-action > span')).to_have_text('Executar rotina')
        expect(page.locator('.fc-notification > span')).to_have_text('Avisar novo cadastro')
        expect(page.locator('.fc-feedback > span')).to_have_text('Coletar avaliação')
        expect(page.locator('.fc-feedback > svg')).to_have_css('fill','rgb(5, 46, 22)')
        expect(page.get_by_role('img',name='Tipo de ação: Usuário',exact=True)).to_have_count(1)
        expect(page.get_by_role('img',name='Tipo de ação: Automação',exact=True)).to_have_count(1)
        # Import from a clean document without an editor sidecar.
        page.once('dialog',lambda d:d.accept())
        page.get_by_role('button',name='Novo',exact=True).click()
        page.get_by_role('button',name='Código',exact=True).click()
        page.locator('#fc-code').fill(source)
        page.get_by_role('button',name='Aplicar ao canvas',exact=True).click()
        expect(page.locator('.fc-message > span')).to_have_text('Enviar confirmação')
        expect(page.locator('.fc-message .fc-node-tag')).to_have_text('Novo')
        expect(page.locator('.fc-note .fc-node-tag')).to_have_text('Atualização')
        expect(page.locator('.fc-note > span')).to_have_text('Revisar o cadastro')
        expect(page.locator('.fc-action > span')).to_have_text('Executar rotina')
        expect(page.locator('.fc-notification > span')).to_have_text('Avisar novo cadastro')
        expect(page.locator('.fc-feedback > span')).to_have_text('Coletar avaliação')
        expect(page.locator('.fc-feedback > svg')).to_have_css('fill','rgb(5, 46, 22)')
        expect(page.get_by_role('img',name='Tipo de ação: Usuário',exact=True)).to_have_count(1)
        expect(page.get_by_role('img',name='Tipo de ação: Automação',exact=True)).to_have_count(1)
        with page.expect_download() as downloaded:
            page.locator('#fc-export-svg').click()
        svg=Path(downloaded.value.path()).read_text(encoding='utf-8')
        assert 'data-node-tag="new"' in svg and 'data-node-tag="updated"' in svg
        assert '#052e16' in svg and '#22c55e' in svg
        assert 'Coletar avaliação' in svg and 'M11 10H30V23H20L14 28V23H11Z' in svg
        assert 'Avisar novo cadastro' in svg and 'M11 24H29L26 20' in svg
        assert 'Executar rotina' in svg and 'M13 11L26 19L13 27Z' in svg
        assert 'Enviar confirmação' in svg and 'Revisar o cadastro' in svg
        assert 'M2 2L90 35L178 2' in svg and 'M150 2V30H178' in svg
        assert not errors,errors
        browser.close()


def test_action_icons_roundtrip_clipboard_and_svg(tmp_path):
    static=Path(__file__).parents[1]/'gitide_server/static'
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True)
        page=browser.new_page(viewport={'width':1800,'height':1100})
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.route('http://flow.test/**',lambda route:route.fulfill(json={'files':[]}))
        page.goto('http://flow.test/')
        page.set_content('<style>body{margin:0}#flowcharts-app{height:1000px}</style><button data-tab="tab-flowcharts">Fluxogramas</button><div id="flowcharts-app"></div><script>window.state={activeProjectId:1};window.getHeaders=()=>({});</script>')
        page.add_style_tag(path=str(static/'flowcharts.css'))
        page.add_script_tag(path=str(static/'vendor/mermaid-11.12.0.min.js'))
        page.add_script_tag(path=str(static/'flowcharts.js'))
        for value,label in [('user','Usuário'),('system','Sistema'),('automation','Automação'),('ai','IA'),('loading','Loading'),('data','Data'),('email','Email'),('resend','Resend'),('supabase','Supabase'),('bird','Bird')]:
            page.get_by_role('button',name='Processo',exact=True).click()
            page.locator('#fc-node-title').fill('Ação '+label)
            page.get_by_label('Tipo de ação',exact=True).select_option(value)
            expect(page.get_by_role('img',name='Tipo de ação: '+label,exact=True)).to_have_count(1)
        expect(page.locator('.fc-action-loading')).to_have_count(1)
        page.get_by_role('button',name='Mensagem',exact=True).click()
        page.locator('#fc-node-title').fill('Avisar usuário')
        page.get_by_label('Tipo de ação',exact=True).select_option('ai')
        page.get_by_label('Tag do nó',exact=True).select_option('new')
        page.locator('.fc-root').focus()
        page.keyboard.press('Control+c')
        page.keyboard.press('Control+v')
        expect(page.get_by_role('img',name='Tipo de ação: IA',exact=True)).to_have_count(3)
        expect(page.locator('.fc-node-tag[data-tag=new]')).to_have_count(2)
        page.get_by_role('button',name='Organizar',exact=True).click()
        page.get_by_role('button',name='Código',exact=True).click()
        source=page.locator('#fc-code').input_value()
        assert '%% okestre-' not in source and '✉ [IA] Avisar usuário' in source
        for label in ['Usuário','Sistema','Automação','IA','Loading','Data','Email','Resend','Supabase','Bird']:
            assert '['+label+'] ' in source
        page.evaluate('(s)=>window.mermaid.parse(s)',source)
        page.get_by_role('button',name='Aplicar ao canvas',exact=True).click()
        expect(page.locator('#fc-code')).to_have_count(0)
        expect(page.locator('.fc-action-icon')).to_have_count(12)
        expect(page.locator('.fc-message > span').first).to_have_text('Avisar usuário')
        expect(page.locator('.fc-node-tag[data-tag=new]')).to_have_count(2)
        # Import without editor metadata, preserving shape and action independently.
        page.once('dialog',lambda d:d.accept())
        page.get_by_role('button',name='Novo',exact=True).click()
        page.get_by_role('button',name='Código',exact=True).click()
        page.locator('#fc-code').fill(source)
        page.get_by_role('button',name='Aplicar ao canvas',exact=True).click()
        expect(page.locator('#fc-code')).to_have_count(0)
        expect(page.locator('.fc-action-icon')).to_have_count(12)
        expect(page.locator('.fc-message > span').first).to_have_text('Avisar usuário')
        expect(page.locator('.fc-node-tag[data-tag=new]')).to_have_count(2)
        with page.expect_download() as downloaded:
            page.locator('#fc-export-svg').click()
        svg=Path(downloaded.value.path()).read_text(encoding='utf-8')
        for action in ['user','system','automation','ai','loading','data','email','resend','supabase','bird']:
            assert 'data-action="'+action+'"' in svg
        page.locator('.react-flow__node[data-id="n4"]').dispatch_event('click')
        page.get_by_label('Tipo de ação',exact=True).select_option('')
        expect(page.get_by_role('img',name='Tipo de ação: Usuário',exact=True)).to_have_count(0)
        assert not errors,errors
        browser.close()


def test_flow_rules_save_export_import_and_edit(tmp_path):
    from urllib.parse import urlparse,parse_qs
    static=Path(__file__).parents[1]/'gitide_server/static'
    stored={}
    def respond(route):
        req=route.request
        path=urlparse(req.url).path
        if path.endswith('/write'):
            body=req.post_data_json
            stored[body['filepath']]=body['content']
            route.fulfill(json={'ok':True})
        elif path.endswith('/read'):
            name=parse_qs(urlparse(req.url).query)['filepath'][0]
            route.fulfill(status=200 if name in stored else 404,json={'content':stored.get(name,'')})
        else:route.fulfill(json={'files':[{'path':name} for name in stored]})
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True)
        page=browser.new_page(viewport={'width':1800,'height':1100})
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.route('http://flow.test/**',respond)
        page.goto('http://flow.test/')
        page.set_content('<style>body{margin:0}#flowcharts-app{height:1000px}</style><button data-tab="tab-flowcharts">Fluxogramas</button><div id="flowcharts-app"></div><script>window.state={activeProjectId:1};window.getHeaders=()=>({});</script>')
        page.add_style_tag(path=str(static/'flowcharts.css'))
        page.add_script_tag(path=str(static/'vendor/mermaid-11.12.0.min.js'))
        page.add_script_tag(path=str(static/'flowcharts.js'))
        page.locator('.react-flow__node[data-id="n2"] .fc-node > span').click()
        page.get_by_role('button',name='Adicionar nota',exact=True).click()
        panel=page.get_by_role('region',name='Regras do fluxo')
        expect(panel).to_be_visible()
        expect(page.get_by_label('Nó da nota 1',exact=True)).to_have_value('n2')
        page.get_by_label('Nome da regra 1',exact=True).fill('Validar e-mail')
        text='Validar e-mail obrigatório.\n\nNão permitir cadastro duplicado.\nstyle click classDef <script>texto</script>'
        page.get_by_label('Texto da nota 1',exact=True).fill(text)
        assert page.get_by_label('Texto da nota 1',exact=True).bounding_box()['height']>=180
        page.get_by_role('button',name='Nova nota',exact=True).click()
        expect(page.get_by_label('Texto da nota 1',exact=True)).to_have_count(0)
        page.get_by_label('Nome da regra 2',exact=True).fill('Política geral')
        page.get_by_label('Nó da nota 2',exact=True).select_option('')
        page.get_by_label('Texto da nota 2',exact=True).fill('Regra geral do fluxo')
        page.get_by_role('button',name='Fechar regras',exact=True).click()
        page.locator('#fc-name').fill('fluxo-com-regras')
        page.locator('#fc-save').click()
        expect(page.locator('#fc-status')).to_have_text('Fluxograma salvo no projeto.')
        source=stored['.documents/fluxogramas/fluxo-com-regras.mmd']
        assert '%% Nome: Validar e-mail' in source and '%% Nome: Política geral' in source
        assert '%% REGRAS' in source and '%% Regra regra1 | Nó: n2' in source
        assert '%% Regra regra2 | Nó: fluxo' in source
        assert source.endswith('%% FIM DAS REGRAS\n')
        page.evaluate('(s)=>window.mermaid.parse(s)',source)
        # Code and export contain rules in the same file.
        page.get_by_role('button',name='Código',exact=True).click()
        expect(page.locator('#fc-code')).to_have_value(source)
        page.locator('#fc-code').fill(source.replace('Regra geral do fluxo','Regra geral editada'))
        page.get_by_role('button',name='Aplicar ao canvas',exact=True).click()
        expect(page.locator('#fc-code')).to_have_count(0)
        page.get_by_role('button',name='Regras (2)',exact=True).click()
        expect(page.get_by_label('Texto da nota 1',exact=True)).to_have_value(text)
        expect(page.get_by_label('Nome da regra 1',exact=True)).to_have_value('Validar e-mail')
        page.locator('.fc-rule-toggle').filter(has_text='Política geral').click()
        expect(page.get_by_label('Texto da nota 1',exact=True)).to_have_count(0)
        expect(page.get_by_label('Texto da nota 2',exact=True)).to_have_value('Regra geral editada')
        page.locator('.fc-rule-toggle').filter(has_text='Política geral').click()
        expect(page.locator('.fc-rule-body')).to_have_count(0)
        page.get_by_role('button',name='Fechar regras',exact=True).click()
        page.locator('#fc-save').click()
        expect(page.locator('#fc-status')).to_have_text('Fluxograma salvo no projeto.')
        page.get_by_role('button',name='Novo',exact=True).click()
        expect(page.get_by_role('button',name='Regras (0)',exact=True)).to_be_visible()
        page.once('dialog',lambda d:d.accept())
        page.locator('#fc-files button').first.click()
        expect(page.get_by_role('button',name='Regras (2)',exact=True)).to_be_visible()
        # Force reconstruction using the .mmd alone, without editor metadata.
        del stored['.documents/fluxogramas/fluxo-com-regras.editor.json']
        page.get_by_role('button',name='Novo',exact=True).click()
        page.once('dialog',lambda d:d.accept())
        page.locator('#fc-files button').first.click()
        page.get_by_role('button',name='Regras (2)',exact=True).click()
        expect(page.get_by_label('Texto da nota 1',exact=True)).to_have_value(text)
        expect(page.get_by_label('Nó da nota 1',exact=True)).to_have_value('n2')
        expect(page.get_by_label('Nome da regra 1',exact=True)).to_have_value('Validar e-mail')
        page.get_by_role('button',name='Excluir nota 1',exact=True).click()
        expect(page.locator('.fc-rule-card')).to_have_count(1)
        page.get_by_role('button',name='Desfazer',exact=True).click()
        expect(page.locator('.fc-rule-card')).to_have_count(2)
        assert not errors,errors
        browser.close()


def test_insert_node_and_auto_layout_in_pool(tmp_path):
    import json
    from urllib.parse import urlparse,parse_qs
    static=Path(__file__).parents[1]/'gitide_server/static'
    stored={}
    def respond(route):
        req=route.request
        path=urlparse(req.url).path
        if path.endswith('/write'):
            body=req.post_data_json
            stored[body['filepath']]=body['content']
            route.fulfill(json={'ok':True})
        elif path.endswith('/read'):
            name=parse_qs(urlparse(req.url).query)['filepath'][0]
            route.fulfill(status=200 if name in stored else 404,json={'content':stored.get(name,'')})
        else:route.fulfill(json={'files':[{'path':name} for name in stored]})
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True)
        page=browser.new_page(viewport={'width':1800,'height':1100})
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.route('http://flow.test/**',respond)
        page.goto('http://flow.test/')
        page.set_content('<style>body{margin:0}#flowcharts-app{height:1000px}</style><button data-tab="tab-flowcharts">Fluxogramas</button><div id="flowcharts-app"></div><script>window.state={activeProjectId:1};window.getHeaders=()=>({});</script>')
        page.add_style_tag(path=str(static/'flowcharts.css'))
        page.add_script_tag(path=str(static/'vendor/mermaid-11.12.0.min.js'))
        page.add_script_tag(path=str(static/'flowcharts.js'))
        code='''flowchart TB
    subgraph n4["Profissional"]
        subgraph r1["Cadastro"]
            n1(["Início"])
            n2["Validar"]
            n3(["Fim"])
            n5["Reenviar"]
        end
        subgraph r2["Login"]
        end
    end
    n1 --> n2
    n2 --> n3
    n2 -.->|"Não"| n5
    n5 --> n2
'''
        page.get_by_role('button',name='Código',exact=True).click()
        page.locator('#fc-code').fill(code)
        page.get_by_role('button',name='Aplicar ao canvas',exact=True).click()
        expect(page.locator('#fc-code')).to_have_count(0)
        page.get_by_label('Organização automática',exact=True).check()
        page.locator('.react-flow__edge').first.dispatch_event('click')
        page.get_by_label('Rótulo',exact=True).fill('Próximo')
        page.get_by_label('Cor do rótulo',exact=True).select_option('blue')
        page.get_by_role('button',name='Inserir nó nesta conexão',exact=True).click()
        expect(page.locator('.react-flow__node')).to_have_count(6)
        expect(page.locator('.react-flow__edge')).to_have_count(5)
        expect(page.locator('#fc-node-title')).to_have_value('Novo processo')
        page.locator('#fc-node-title').fill('Conferir dados')
        page.locator('#fc-name').fill('insercao-automatica')
        page.locator('#fc-save').click()
        expect(page.locator('#fc-status')).to_have_text('Fluxograma salvo no projeto.')
        graph=json.loads(stored['.documents/fluxogramas/insercao-automatica.editor.json'])['graph']
        assert graph['autoLayout'] is True
        nodes={n['id']:n for n in graph['nodes']}
        assert nodes['n6']['data']['poolId']=='n4' and nodes['n6']['data']['lane']==0
        assert nodes['n1']['position']['y']<nodes['n6']['position']['y']<nodes['n2']['position']['y']
        assert any(e['source']=='n1' and e['target']=='n6' and e['label']=='Próximo' and e['data']['labelColor']=='blue' for e in graph['edges'])
        assert any(e['source']=='n6' and e['target']=='n2' for e in graph['edges'])
        assert any(e['source']=='n5' and e['target']=='n2' for e in graph['edges'])
        # One undo restores the entire insertion, including its original connection.
        page.get_by_role('button',name='Novo',exact=True).click()
        page.once('dialog',lambda d:d.accept())
        page.locator('#fc-files button').first.click()
        expect(page.get_by_label('Organização automática',exact=True)).to_be_checked()
        page.locator('.react-flow__edge').first.dispatch_event('click')
        page.get_by_role('button',name='Inserir nó nesta conexão',exact=True).click()
        expect(page.locator('.react-flow__node')).to_have_count(7)
        page.get_by_role('button',name='Desfazer',exact=True).click()
        expect(page.locator('.react-flow__node')).to_have_count(6)
        expect(page.locator('.react-flow__edge')).to_have_count(5)
        # Normal code edits also trigger automatic layout when the option is active.
        page.get_by_role('button',name='Código',exact=True).click()
        source=page.locator('#fc-code').input_value()
        import re
        inserted_id=re.search(r'(n\d+)\["Conferir dados"\]',source).group(1)
        target_id=re.search(r'(n\d+)\["Validar"\]',source).group(1)
        source=source.replace('        end','            n99["Nova etapa"]\n        end',1).replace('    '+inserted_id+' --> '+target_id,'    '+inserted_id+' --> n99\n    n99 --> '+target_id)
        page.locator('#fc-code').fill(source)
        page.get_by_role('button',name='Aplicar ao canvas',exact=True).click()
        expect(page.locator('#fc-code')).to_have_count(0)
        page.locator('#fc-save').click()
        expect(page.locator('#fc-status')).to_have_text('Fluxograma salvo no projeto.')
        graph=json.loads(stored['.documents/fluxogramas/insercao-automatica.editor.json'])['graph']
        nodes={n['id']:n for n in graph['nodes']}
        new_node=next(n for n in graph['nodes'] if n['data'].get('label')=='Nova etapa')
        assert nodes['n6']['position']['y']<new_node['position']['y']<nodes['n2']['position']['y']
        assert graph['autoLayout'] is True
        assert not errors,errors
        browser.close()


def test_live_code_numbering_after_insertion_preserves_rule_target(tmp_path):
    import json
    from urllib.parse import urlparse,parse_qs
    static=Path(__file__).parents[1]/'gitide_server/static'
    stored={}
    def respond(route):
        req=route.request
        path=urlparse(req.url).path
        if path.endswith('/write'):
            body=req.post_data_json
            stored[body['filepath']]=body['content']
            route.fulfill(json={'ok':True})
        elif path.endswith('/read'):
            name=parse_qs(urlparse(req.url).query)['filepath'][0]
            route.fulfill(status=200 if name in stored else 404,json={'content':stored.get(name,'')})
        else:route.fulfill(json={'files':[{'path':name} for name in stored]})
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True)
        page=browser.new_page(viewport={'width':1800,'height':1100})
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.route('http://flow.test/**',respond)
        page.goto('http://flow.test/')
        page.set_content('<style>body{margin:0}#flowcharts-app{height:1000px}</style><button data-tab="tab-flowcharts">Fluxogramas</button><div id="flowcharts-app"></div><script>window.state={activeProjectId:1};window.getHeaders=()=>({});</script>')
        page.add_style_tag(path=str(static/'flowcharts.css'))
        page.add_script_tag(path=str(static/'vendor/mermaid-11.12.0.min.js'))
        page.add_script_tag(path=str(static/'flowcharts.js'))
        source='flowchart TB\n    subgraph p1["Profissional"]\n        subgraph r1["Cadastro"]\n'
        source+='\n'.join('            n'+str(i)+'["Etapa '+str(i)+'"]' for i in range(1,22))
        source+='\n        end\n    end\n'
        source+='\n'.join('    n'+str(i)+' --> n'+str(i+1) for i in range(1,21))
        source+='\n\n%% REGRAS\n%% Regra regra1 | Nó: n2\n%% Nome: Validar segunda etapa\n%% | Regra vinculada à etapa original\n%% FIM DAS REGRAS\n'
        page.get_by_role('button',name='Código',exact=True).click()
        page.locator('#fc-code').fill(source)
        page.get_by_role('button',name='Aplicar ao canvas',exact=True).click()
        expect(page.locator('#fc-code')).to_have_count(0)
        expect(page.get_by_label('Organização automática',exact=True)).not_to_be_checked()
        # Keep the code panel open: the visual change must update it immediately.
        page.get_by_role('button',name='Código',exact=True).click()
        page.locator('.react-flow__edge').first.dispatch_event('click')
        page.get_by_role('button',name='Inserir nó nesta conexão',exact=True).click()
        expect(page.locator('#fc-node-title')).to_have_value('Novo processo')
        expect(page.locator('#fc-code')).to_contain_text('n2["Novo processo"]')
        page.locator('#fc-node-title').fill('Nova etapa')
        source=page.locator('#fc-code').input_value()
        assert 'n2["Nova etapa"]' in source and 'n3["Etapa 2"]' in source and 'n22["Etapa 21"]' in source
        assert source.index('n1["Etapa 1"]')<source.index('n2["Nova etapa"]')<source.index('n3["Etapa 2"]')
        assert 'n1 --> n2' in source and 'n2 --> n3' in source
        assert '%% Regra regra1 | Nó: n3' in source
        expect(page.locator('.fc-node[data-code-id="n2"] > span')).to_have_text('Nova etapa')
        page.evaluate('(s)=>window.mermaid.parse(s)',source)
        page.get_by_role('button',name='Aplicar ao canvas',exact=True).click()
        expect(page.locator('#fc-code')).to_have_count(0)
        expect(page.locator('.fc-node[data-code-id="n2"] > span')).to_have_text('Nova etapa')
        page.get_by_role('button',name='Regras (1)',exact=True).click()
        expect(page.get_by_label('Nó da nota 1',exact=True).locator('option:checked')).to_have_text('n3 — Etapa 2')
        page.get_by_role('button',name='Fechar regras',exact=True).click()
        page.locator('#fc-name').fill('numeracao-em-tempo-real')
        page.locator('#fc-save').click()
        expect(page.locator('#fc-status')).to_have_text('Fluxograma salvo no projeto.')
        saved=stored['.documents/fluxogramas/numeracao-em-tempo-real.mmd']
        assert 'n2["Nova etapa"]' in saved and '%% Regra regra1 | Nó: n3' in saved
        graph=json.loads(stored['.documents/fluxogramas/numeracao-em-tempo-real.editor.json'])['graph']
        target=next(n for n in graph['nodes'] if n['id']==graph['rules'][0]['nodeId'])
        assert target['data']['label']=='Etapa 2'
        page.get_by_role('button',name='Novo',exact=True).click()
        page.once('dialog',lambda d:d.accept())
        page.locator('#fc-files button').first.click()
        expect(page.locator('.fc-node[data-code-id="n2"] > span')).to_have_text('Nova etapa')
        assert not errors,errors
        browser.close()
