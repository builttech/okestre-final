import json
import base64
from pathlib import Path
import pytest
from fastapi import HTTPException
from playwright.sync_api import sync_playwright, expect
from test_desktop import desktop
from gitide_server import rich_documents as rich


def test_extended_schema_preserves_existing_and_new_blocks():
    original = {"type":"doc","content":[{"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"Documento existente"}]},
        {"type":"callout","attrs":{"type":"info"},"content":[{"type":"paragraph","content":[{"type":"text","text":"Importante"}]}]},
        {"type":"details","content":[{"type":"detailsSummary","content":[{"type":"text","text":"Resumo"}]},{"type":"detailsContent","content":[{"type":"paragraph","content":[{"type":"text","text":"Detalhe preservado"}]}]}]},
        {"type":"mathBlock","attrs":{"text":"E=mc^2"}}]}
    assert json.loads(rich.validate(original)) == original
    from docx import Document
    doc = Document(rich.render_word('Teste', original))
    text = '\n'.join(p.text for p in doc.paragraphs)
    assert all(s in text for s in ['Documento existente','Importante','Resumo','Detalhe preservado','E=mc^2'])
    with pytest.raises(HTTPException):
        rich.validate({'type':'doc','content':[{'type':'image','attrs':{'src':'javascript:alert(1)'}}]})


def test_docmost_editor_roundtrip_assets_and_theme(desktop):
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True)
        page=browser.new_page(viewport={'width':1600,'height':1000})
        errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        try:
            page.goto(desktop['url'])
            page.wait_for_function("typeof state!=='undefined' && state.projects.length>0 && !!window.okestreDocuments")
            page.evaluate("()=>{selectProject(state.projects[0].id);switchTab('tab-documents')}")
            expect(page.locator('#ok-doc-editor')).to_be_visible()
            page.wait_for_function('window.okestreDocuments.editor?.isEditable')
            # Exercise imported React controls, including portal menus and persisted marks.
            page.evaluate("()=>{const e=window.okestreDocuments.editor;e.commands.setContent('<p>Seleção de teste</p>');e.commands.selectAll()}")
            toolbar=page.get_by_role('toolbar',name='Editor Docmost',exact=True)
            toolbar.get_by_role('button',name='Negrito',exact=True).click()
            assert page.evaluate("window.okestreDocuments.editor.isActive('bold')")
            toolbar.get_by_role('button',name='Mais formatação',exact=True).click()
            page.get_by_role('menuitem',name='Sobrescrito',exact=True).click()
            assert page.evaluate("window.okestreDocuments.editor.isActive('superscript')")
            toolbar.get_by_role('button',name='Cor do texto',exact=True).click()
            page.locator('[data-color-grid=text][data-color-index="1"]').click()
            assert page.evaluate("window.okestreDocuments.editor.getAttributes('textStyle').color")=='#2563EB'
            # Use the actual Docmost schema and commands, alongside legacy nodes.
            result=page.evaluate('''async()=>{
                const e=window.okestreDocuments.editor;
                e.commands.setContent({type:'doc',content:[
                  {type:'heading',attrs:{level:1},content:[{type:'text',text:'Documento preservado'}]},
                  {type:'paragraph',content:[{type:'text',text:'Texto original',marks:[{type:'bold'}]}]},
                  {type:'callout',attrs:{type:'info'},content:[{type:'paragraph',content:[{type:'text',text:'Destaque Docmost'}]}]},
                  {type:'details',attrs:{open:true},content:[{type:'detailsSummary',content:[{type:'text',text:'Resumo editável'}]},{type:'detailsContent',content:[{type:'paragraph',content:[{type:'text',text:'Conteúdo recolhível'}]}]}]},
                  {type:'columns',attrs:{layout:'two_equal'},content:[{type:'column',content:[{type:'paragraph',content:[{type:'text',text:'Coluna A'}]}]},{type:'column',content:[{type:'paragraph',content:[{type:'text',text:'Coluna B'}]}]}]},
                  {type:'paragraph',content:[{type:'status',attrs:{text:'Em andamento',color:'blue'}},{type:'date',attrs:{date:'2026-12-04'}}]},
                  {type:'mathBlock',attrs:{text:'E=mc^2'}},{type:'pageBreak'},{type:'paragraph'}
                ]});
                const before=JSON.stringify(e.getJSON());
                const context=await window.okestreDocuments.aiSnapshot();
                return {before,context:context.context.markdown};
            }''')
            assert 'Coluna A' in result['context'] and 'Destaque Docmost' in result['context']
            expect(page.locator('#ok-doc-editor [data-type=callout]')).to_contain_text('Destaque Docmost')
            expect(page.locator('#ok-doc-editor .katex')).to_be_visible()
            page.locator('#ok-doc-refresh').click()
            page.wait_for_function('window.okestreDocuments.editor?.isEditable')
            assert page.evaluate('JSON.stringify(window.okestreDocuments.editor.getJSON())')==result['before']
            page.locator('[data-type=detailsButton]').click()
            expect(page.locator('[data-type=detailsContent]')).to_be_hidden()
            page.locator('[data-type=detailsButton]').click()
            expect(page.locator('[data-type=detailsContent]')).to_be_visible()
            page.get_by_role('button',name='Inserir bloco',exact=True).click()
            page.get_by_role('menuitem',name='Buscar e substituir',exact=True).click()
            page.get_by_label('Buscar no documento',exact=True).fill('Coluna')
            page.get_by_label('Substituir por',exact=True).fill('Seção')
            page.get_by_role('button',name='Substituir todos',exact=True).click()
            expect(page.locator('#ok-doc-editor')).to_contain_text('Seção A')
            page.get_by_role('dialog').get_by_role('button',name='Fechar',exact=True).click()
            page.evaluate("window.okestreDocuments.editor.commands.focus('end')")
            # Upload through the original Docmost media picker.
            import struct,zlib
            def chunk(kind,data):return struct.pack('>I',len(data))+kind+data+struct.pack('>I',zlib.crc32(kind+data)&0xffffffff)
            png=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',240,80,8,2,0,0,0))+chunk(b'IDAT',zlib.compress((b'\0'+bytes([76,118,156])*240)*80))+chunk(b'IEND',b'')
            page.get_by_role('button',name='Inserir mídia',exact=True).click()
            with page.expect_file_chooser() as chooser:
                page.get_by_role('menuitem',name='Imagem',exact=True).click()
            chooser.value.set_files({'name':'pixel.png','mimeType':'image/png','buffer':png})
            page.wait_for_function("[...document.querySelectorAll('#ok-doc-editor img')].some(i=>i.complete && i.naturalWidth>0)")
            # Asset validation and authenticated round-trip must preserve bytes.
            asset_result=page.evaluate('''async()=>{
                const id=state.activeProjectId,url='/api/projects/'+id+'/documents/assets';
                const post=payload=>fetch(url,{method:'POST',headers:getHeaders(),body:JSON.stringify(payload)});
                const bad=await post({name:'fake.png',data:btoa('not an image'),image:true});
                const good=await post({name:'nota.txt',data:btoa('Original preservado'),image:false});
                const asset=await good.json();
                const downloaded=await fetch(asset.url,{headers:getHeaders()}).then(r=>r.text());
                return {bad:bad.status,good:good.status,downloaded};
            }''')
            assert asset_result=={'bad':422,'good':200,'downloaded':'Original preservado'}
            page.evaluate('()=>window.okestreDocuments.aiSnapshot()')
            page.locator('#ok-doc-refresh').click()
            page.wait_for_function("[...document.querySelectorAll('#ok-doc-editor img')].some(i=>i.complete && i.naturalWidth>0)")
            page.wait_for_function("window.okestreDocuments.editor.isEditable && !document.querySelector('#ok-doc-status').textContent.includes('Carregando')")
            out=Path('outputs/docmost-review');out.mkdir(parents=True,exist_ok=True)
            page.screenshot(path=str(out/'dark.png'))
            page.evaluate("document.documentElement.dataset.theme='light'")
            page.screenshot(path=str(out/'light.png'))
            assert not errors,errors
        finally:browser.close()

def test_writing_insertions_roundtrip_and_read_mode(desktop):
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True)
        page=browser.new_page(viewport={'width':1600,'height':1000})
        errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        try:
            page.goto(desktop['url'])
            page.wait_for_function("typeof state!=='undefined' && state.projects.length>0 && !!window.okestreDocuments")
            page.evaluate("()=>{selectProject(state.projects[0].id);switchTab('tab-documents')}")
            page.wait_for_function('window.okestreDocuments.editor?.isEditable')
            page.evaluate("()=>{const e=window.okestreDocuments.editor;e.commands.setContent('<h1>Documento completo</h1><p>Conteúdo preservado.</p>');e.commands.focus('end')}")
            toolbar=page.get_by_role('toolbar',name='Editor Docmost',exact=True)
            def insert(name):
                page.evaluate("window.okestreDocuments.editor.commands.focus('end')")
                toolbar.get_by_role('button',name='Inserir bloco',exact=True).click()
                page.get_by_role('menuitem',name=name,exact=True).click()
            insert('Status')
            page.get_by_label('Texto do status',exact=True).fill('Aprovado')
            page.get_by_role('button',name='Aplicar',exact=True).click()
            expect(page.locator('#ok-doc-editor [data-type=status]')).to_have_text('Aprovado')
            page.locator('#ok-doc-editor [data-type=status]').dblclick()
            page.get_by_label('Texto do status',exact=True).fill('Revisado')
            page.get_by_role('button',name='Aplicar',exact=True).click()
            insert('Data')
            page.get_by_role('dialog').locator('input[type=date]').fill('2026-12-10')
            page.get_by_role('button',name='Aplicar',exact=True).click()
            insert('Fórmula em bloco')
            page.get_by_label('Fórmula LaTeX',exact=True).fill('x^2 + y^2 = z^2')
            page.get_by_role('button',name='Aplicar',exact=True).click()
            expect(page.locator('#ok-doc-editor .katex')).to_be_visible()
            insert('Abas')
            expect(page.locator('.ok-document-tabs')).to_be_visible()
            page.get_by_role('button',name='Adicionar aba',exact=True).click()
            assert page.evaluate("(()=>{let n;window.okestreDocuments.editor.state.doc.descendants(x=>{if(x.type.name==='tabs')n=x});return n.childCount})()")>=3
            # Original tabs commands preserve all panels through rename and selection.
            page.locator('.ok-document-tabs [aria-label^="Opções da aba"]').first.click()
            page.get_by_label('Nome da aba',exact=True).fill('Detalhes')
            page.get_by_role('button',name='Aplicar',exact=True).click()
            page.locator('.ok-document-tabs').get_by_role('button',name='Detalhes',exact=True).click()
            page.get_by_role('button',name='Opções da aba Detalhes',exact=True).click()
            page.get_by_role('button',name='Duplicar aba',exact=True).click()
            assert page.locator('.ok-document-tabs [aria-label^="Opções da aba"]').count()==4
            page.locator('.ok-document-tabs [aria-label^="Opções da aba"]').nth(1).click()
            page.get_by_role('button',name='Excluir aba',exact=True).click()
            assert page.locator('.ok-document-tabs [aria-label^="Opções da aba"]').count()==3
            expect(page.locator('.ok-document-tabs')).to_contain_text('Detalhes')
            page.evaluate("()=>{const e=window.okestreDocuments.editor;e.commands.insertContentAt(e.state.doc.content.size,{type:'paragraph',content:[{type:'text',text:'Referência'}]});e.commands.focus('end')}")
            toolbar.get_by_role('button',name='Tabela',exact=True).click()
            expect(page.locator('#ok-doc-editor table')).to_be_visible()
            page.get_by_role('button',name='Inserir coluna à direita',exact=True).click()
            assert page.locator('#ok-doc-editor table tr').first.locator('th,td').count()==4
            page.evaluate("()=>{const e=window.okestreDocuments.editor;e.commands.insertContentAt(e.state.doc.content.size,{type:'paragraph',content:[{type:'text',text:'Rodapé'}]});e.commands.focus('end')}")
            insert('Nota de rodapé')
            assert page.evaluate("window.okestreDocuments.editor.getJSON().content.some(n=>n.type==='footnotes')")
            # Save rich blocks and reload with a network barrier (not stale editor state).
            before=page.evaluate("async()=>{await window.okestreDocuments.aiSnapshot();return JSON.stringify(window.okestreDocuments.editor.getJSON())}")
            with page.expect_response(lambda r:'/documents/editor/' in r.url and r.request.method=='GET'):
                page.locator('#ok-doc-refresh').click()
            page.wait_for_function("window.okestreDocuments.editor.isEditable && !document.querySelector('#ok-doc-status').textContent.includes('Carregando')")
            assert page.evaluate('JSON.stringify(window.okestreDocuments.editor.getJSON())')==before
            page.get_by_role('button',name='Alternar leitura e edição').click()
            assert not page.evaluate('window.okestreDocuments.editor.isEditable')
            expect(toolbar).to_be_hidden()
            page.get_by_role('button',name='Alternar leitura e edição').click()
            assert page.evaluate('window.okestreDocuments.editor.isEditable')
            assert not errors,errors
        finally:browser.close()


def test_word_preserves_tabs_footnotes_and_media_references():
    from docx import Document
    content={'type':'doc','content':[
        {'type':'tabs','content':[{'type':'tab','attrs':{'id':'one'},'content':[
            {'type':'tabLabel','content':[{'type':'text','text':'Aba original'}]},
            {'type':'tabPanel','content':[{'type':'paragraph','content':[{'type':'text','text':'Conteúdo interno preservado'}]}]}]}]},
        {'type':'footnotes','content':[{'type':'footnote','attrs':{'id':'ref1'},'content':[{'type':'paragraph','content':[{'type':'text','text':'Fonte citada'}]}]}]},
        {'type':'audio','attrs':{'src':'https://example.com/audio.wav','name':'Entrevista'}}]}
    rich.validate(content)
    doc=Document(rich.render_word('Documento',content))
    text='\n'.join(p.text for p in doc.paragraphs)
    assert all(x in text for x in ['Aba original','Conteúdo interno preservado','Fonte citada','Entrevista','https://example.com/audio.wav'])
    for kind in ['video','audio','pdf']:
        with pytest.raises(HTTPException):
            rich.validate({'type':'doc','content':[{'type':kind,'attrs':{'src':'javascript:alert(1)'}}]})


def test_toolbar_popovers_are_compact_and_scoped(desktop):
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True)
        page=browser.new_page(viewport={'width':1600,'height':1000})
        try:
            page.goto(desktop['url'])
            page.wait_for_function("typeof state!=='undefined' && state.projects.length>0 && !!window.okestreDocuments")
            page.evaluate("()=>{selectProject(state.projects[0].id);switchTab('tab-documents')}")
            page.wait_for_function('window.okestreDocuments.editor?.isEditable')
            page.evaluate("()=>{const e=window.okestreDocuments.editor;e.commands.setContent('<h1>Documentação do projeto</h1><p>Selecione o texto para editar a formatação.</p>');e.commands.focus('end')}")
            toolbar=page.get_by_role('toolbar',name='Editor Docmost',exact=True)
            out=Path('outputs/docmost-toolbar-review');out.mkdir(parents=True,exist_ok=True)
            for theme in ['light','dark']:
                page.evaluate('(theme)=>document.documentElement.dataset.theme=theme',theme)
                toolbar.get_by_role('button').first.click()
                menu=page.locator('.ok-writing-menu:visible')
                expect(menu).to_be_visible()
                assert 220<=menu.bounding_box()['width']<=260
                style=menu.get_by_role('menuitem').first.evaluate("e=>({transform:getComputedStyle(e).textTransform,size:parseFloat(getComputedStyle(e).fontSize),font:getComputedStyle(e).fontFamily})")
                assert style['transform']=='none' and style['size']==13
                assert 'mono' not in style['font'].lower()
                page.wait_for_timeout(250)
                page.screenshot(path=str(out/(theme+'-styles.png')))
                page.keyboard.press('Escape')
                expect(menu).to_be_hidden()
                toolbar.get_by_role('button',name='Inserir bloco',exact=True).click()
                expect(menu).to_be_visible()
                assert menu.bounding_box()['width']<=260
                page.wait_for_timeout(250)
                page.screenshot(path=str(out/(theme+'-blocks.png')))
                page.keyboard.press('Escape')
                expect(menu).to_be_hidden()
                page.evaluate("()=>{const e=window.okestreDocuments.editor;e.commands.focus();e.commands.setTextSelection({from:2,to:8})}")
                toolbar.get_by_role('button',name='Cor do texto',exact=True).click()
                palette=page.locator('.ok-writing-popover:visible')
                expect(palette).to_be_visible()
                assert palette.bounding_box()['width']<=250
                expect(palette.locator('[data-color-grid=text]')).to_have_count(10)
                swatches=palette.locator('[data-color-grid=text]')
                assert abs(swatches.nth(0).bounding_box()['y']-swatches.nth(4).bounding_box()['y'])<2
                assert swatches.nth(5).bounding_box()['y']>swatches.nth(0).bounding_box()['y']
                assert palette.bounding_box()['height']<340
                page.wait_for_timeout(250)
                page.screenshot(path=str(out/(theme+'-colors.png')))
                page.keyboard.press('Escape')
                expect(palette).to_be_hidden()
            page.evaluate("()=>{const e=window.okestreDocuments.editor;e.commands.focus();e.commands.setTextSelection({from:2,to:8})}")
            expect(page.locator('#ok-doc-bubble')).to_be_visible()
            expect(page.locator('#ok-doc-bubble svg')).to_have_count(7)
        finally:browser.close()
