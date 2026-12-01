"""Real canvas rendering and live native preset propagation for every input."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from okestre_desktop.builder import BuilderManager

ROOT=Path(__file__).resolve().parents[1]


def test_native_inputs_follow_presets(tmp_path):
    sources=json.loads((ROOT/'outputs/builder-input-fixtures.json').read_text('utf-8'))
    manager=BuilderManager(tmp_path,'http://127.0.0.1:45678')
    try:
        ready=manager.start(1)
        with sync_playwright() as pw:
            browser=pw.chromium.launch(channel='msedge',headless=True)
            page=browser.new_page(viewport={'width':1600,'height':1000})
            page.goto(ready['url'])
            expect(page.locator('[data-canvas-viewport]').first).to_be_visible(timeout=60000)
            base=ready['origin']+'/api/local/projects'
            pid=page.request.get(base).json()['projects'][0]['id']
            endpoint=base+'/'+pid
            for _ in range(100):
                record=page.request.get(endpoint).json()
                if (record.get('project') or {}).get('files',{}).get('app/page.client.tsx'):break
                page.wait_for_timeout(150)
            project=record['project']
            for tag,source in sources.items():project['files']['components/'+tag+'.tsx']=source
            imports='\n'.join(f"import {tag} from '@/components/{tag}';" for tag in sources)
            cards='\n'.join(f'<section data-id="card-{tag}" data-input-test="{tag}" style={{{{height:240,padding:16,border:"1px solid var(--color-border)"}}}}><h2 style={{{{fontSize:16}}}}>{tag}</h2><div style={{{{height:150}}}}><{tag} data-id="field-{tag}" /></div></section>' for tag in sources)
            project['files']['app/page.client.tsx']="""'use client';
/** @canvas {"viewports":[{"id":"desktop","label":"Desktop","width":1200,"isPrimary":true,"order":0}],"positions":{"desktop":{"x":0,"y":0}}} */
import React from 'react';
"""+imports+'\nexport default function Page(){return <main data-id="inputs-root" style={{width:1200,minHeight:1500,display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:16,background:"var(--color-surface)",color:"var(--color-text)"}}>'+cards+'</main>;}'
            page.goto('about:blank')
            record=page.request.get(endpoint).json()
            result=page.request.post(endpoint,data={'project':project,'expectedRevision':record['revision']})
            assert result.ok,result.text()
            page.goto(ready['origin']+'/builder/'+pid)
            for _ in range(150):
                canvas=next((f for f in page.frames if f.locator('[data-id^="card-"]').count()==len(sources)),None)
                if canvas:break
                page.wait_for_timeout(200)
            assert canvas,[(f.url,f.locator('[data-id]').count(),f.locator('body').inner_text()[:500]) for f in page.frames]
            for tag in sources:
                expect(canvas.locator(f'[data-id="card-{tag}"]')).to_be_visible()
            # Update the same CSS custom properties owned by Library > Presets.
            # No component JS is regenerated: all consumers must react immediately.
            changed=canvas.evaluate("""() => {
              const updates={'--space-3':'22px','--radius-control':'18px'};
              for(const type of ['overline','caption','label','body-sm','body','h6','body-lg','lead','h4'])updates['--typo-'+type+'-size']='23px';
              function update(rules){for(const rule of rules){if(rule.style)for(const [name,value] of Object.entries(updates))if(rule.style.getPropertyValue(name))rule.style.setProperty(name,value);if(rule.cssRules)update(rule.cssRules);}}
              for(const sheet of document.styleSheets){try{update(sheet.cssRules);}catch{}}
              return Array.from(document.querySelectorAll('[data-id^="card-"]')).map(card=>{
                const el=card.querySelector('input:not([type="hidden"]),textarea,[role="combobox"],button');
                return {tag:card.dataset.id.replace('card-',''),font:el?getComputedStyle(el).fontSize:null,style:el?.getAttribute('style'),token:el?getComputedStyle(el).getPropertyValue('--typo-body-sm-size'):null};
              });
            }""")
            assert all(item['font']=='23px' for item in changed),changed
            text=canvas.locator('[data-id="card-InputText"] input:not([type="hidden"])')
            expect(text).to_have_css('padding-left','22px')
            expect(text).to_have_css('border-top-left-radius','18px')
            page.screenshot(path=str(ROOT/'outputs/builder-input-presets-gallery.png'))
            browser.close()
    finally:
        manager.close()
