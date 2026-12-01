"""Run after npm install in outputs/frontend-preview-fixture (Vite, React and Vue)."""
from pathlib import Path
import json
import pytest

from gitide_server.frontend_preview import PreviewEngine, InputEvent


ROOT = Path(__file__).parents[1] / 'outputs/frontend-preview-fixture'


def setup_framework_fixture(root=ROOT):
    (root / 'src').mkdir(exist_ok=True, parents=True)
    (root / 'vite.config.js').write_text("import {defineConfig} from 'vite';import react from '@vitejs/plugin-react';import vue from '@vitejs/plugin-vue';export default defineConfig({plugins:[react(),vue()]});", encoding='utf-8')
    (root / 'index.html').write_text('<meta charset="utf-8"><div id="root"></div><script type="module" src="/src/react.jsx"></script>', encoding='utf-8')
    (root / 'vue.html').write_text('<meta charset="utf-8"><div id="root"></div><script type="module" src="/src/vue.js"></script>', encoding='utf-8')
    (root / 'src/react.jsx').write_text("import React from 'react';import{createRoot}from'react-dom/client';import App from './App.jsx';createRoot(document.getElementById('root')).render(<App/>);", encoding='utf-8')
    (root / 'src/App.jsx').write_text('''import React,{useState} from 'react';import styles from './react.module.css';
export default function App(){const[count,setCount]=useState(0);return <main><div className={styles.card}>React original</div><button onClick={()=>setCount(count+1)}>Contar {count}</button><input aria-label="Nome"/><a href="/second">Segunda página</a><p>{location.pathname}</p><div style={{height:1200}}/><p>Fim da página</p></main>}''', encoding='utf-8')
    (root / 'src/react.module.css').write_text('.card { color: red; padding: 20px; }\n', encoding='utf-8')
    (root / 'src/vue.js').write_text("import{createApp}from'vue';import App from './App.vue';createApp(App).mount('#root');", encoding='utf-8')
    (root / 'src/App.vue').write_text('''<script setup>import{ref}from'vue';const count=ref(0);</script>
<template><div class="card">Vue original</div><button @click="count++">Contar {{count}}</button><input aria-label="Nome"/></template>
<style scoped>.card { color: red; padding: 20px; }</style>
''', encoding='utf-8')


@pytest.fixture
def engine():
    if not (ROOT / 'node_modules/vite/bin/vite.js').exists():
        pytest.skip('Instale o fixture Vite/React/Vue para executar a integração.')
    setup_framework_fixture()
    engine = PreviewEngine()
    yield engine
    for key in list(engine.sessions):
        engine.close(key)
    if engine.browser:
        engine.browser.close()
    if engine.playwright:
        engine.playwright.stop()


def click(engine, session, locator):
    box = locator.bounding_box()
    x, y = int(box['x'] + box['width'] / 2), int(box['y'] + box['height'] / 2)
    return engine.interact(1, session, [InputEvent(kind='down', x=x, y=y), InputEvent(kind='up', x=x, y=y)])


@pytest.mark.parametrize('framework', ['React', 'Vue'])
def test_source_runtime_navigation_and_original_css(engine, framework):
    rendered = engine.open(1, str(ROOT), 'index.html', 1280, 'auto', '.')
    session = rendered['session']
    page = engine.sessions[1]['page']
    process = engine.sessions[1]['runtime'].process
    assert rendered['mode'] == 'vite'
    if framework == 'Vue':
        engine.interact(1, session, [InputEvent(kind='navigate', text='/vue.html')])
    page.get_by_text(framework + ' original', exact=True).wait_for()
    click(engine, session, page.get_by_role('button', name='Contar 0'))
    assert page.get_by_role('button', name='Contar 1').count() == 1
    click(engine, session, page.get_by_role('textbox', name='Nome'))
    engine.interact(1, session, [InputEvent(kind='text', text='Olá React/Vue'), InputEvent(kind='keydown', key='Backspace'), InputEvent(kind='keyup', key='Backspace')])
    assert page.get_by_role('textbox', name='Nome').input_value() == 'Olá React/Vu'
    box = page.get_by_text(framework + ' original', exact=True).bounding_box()
    inspected = engine.inspect(1, session, int(box['x'] + 30), int(box['y'] + 20))
    editable = [rule for rule in inspected['rules'] if rule['editable'] and 'color:' in rule['text']]
    assert len(editable) == 1, json.dumps(inspected, ensure_ascii=False)
    rule = editable[0]
    assert rule['file'] == ('src/App.vue' if framework == 'Vue' else 'src/react.module.css')
    file, updated, sha = engine.prepare_save(1, session, rule['token'], rule['text'].replace('red', 'blue'))
    original = (ROOT / file).read_bytes().decode('utf-8')
    assert updated == original.replace('color: red', 'color: blue')
    (ROOT / file).write_bytes(updated.encode('utf-8'))
    engine.refresh(1, session)
    page.wait_for_function("getComputedStyle([...document.querySelectorAll('div')].find(x=>x.textContent==='%s original')).color==='rgb(0, 0, 255)'" % framework)
    assert page.get_by_role('button', name='Contar 1').count() == 1, 'HMR must preserve app state'
    if framework == 'React':
        click(engine, session, page.get_by_role('link', name='Segunda página'))
        assert page.url.endswith('/second')
        engine.interact(1, session, [InputEvent(kind='back')])
        assert page.url.endswith('/')
        engine.interact(1, session, [InputEvent(kind='forward')])
        assert page.url.endswith('/second')
        engine.interact(1, session, [InputEvent(kind='wheel', x=100, y=300, dy=700)])
        page.wait_for_function('scrollY > 0')
    page.screenshot(path=str(ROOT / (framework.lower() + '-validated.png')))
    engine.close(1)
    assert process.poll() is not None
