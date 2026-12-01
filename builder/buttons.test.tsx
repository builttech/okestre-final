// @vitest-environment jsdom
import React from 'react';
import {writeFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe,it,expect } from 'vitest';
import { compileCodeComponent } from '@/canvas/code-component-runtime';
import { parseComponentControlsMeta } from '@/code/components/controls-parser';
import { DEFAULT_DESIGN_PRESETS_CSS } from './default-presets';
import { InMemoryProjectFS,createEmptyProject,syncBuiltInCodeComponents } from './project-fs';
import { BUTTON_ELEMENT_COMPONENT,BUTTON_OUTLINE_COMPONENT,BUTTON_GHOST_COMPONENT,BUTTON_SOFT_COMPONENT,PREVIOUS_OKESTRE_BUTTONS,PREVIOUS_PARAMETRIC_BUTTONS,PREVIOUS_SEMANTIC_BUTTONS } from './default-code-components/ButtonElement';
const sources={ButtonElement:BUTTON_ELEMENT_COMPONENT,ButtonOutline:BUTTON_OUTLINE_COMPONENT,ButtonGhost:BUTTON_GHOST_COMPONENT,ButtonSoft:BUTTON_SOFT_COMPONENT};
describe('Okestre button presets',()=>{
 for(const [tag,code] of Object.entries(sources)){
  it(tag+' binds style controls to the actual Library',()=>{
   const controls=parseComponentControlsMeta(code)!.controls;
   for(const name of ['layout','typographyStyle','iconStyle','buttonStyle','stateStyle','formStyle'])expect(controls[name].type).toBe('group');
   expect(controls.appearance).toBeUndefined();
   for(const group of Object.values(controls))for(const control of Object.values(group.controls||{})){
    for(const value of [control.default,...(control.options||[]).map(x=>x.value)]){
     if(typeof value!=='string')continue;
     for(const [,token] of value.matchAll(/var\(--([a-z0-9-]+)\)/g))expect(DEFAULT_DESIGN_PRESETS_CSS,token).toContain('--'+token+':');
    }
   }
   expect(code).not.toMatch(/#[a-fA-F0-9]{3,8}\b/);
  });
  it(tag+' renders automatic size, custom presets and accessible icon-only content',()=>{
   const Component=compileCodeComponent(code,tag,{previewMode:true,skipCache:true})!;
   expect(Component).toBeTruthy();
   const root=document.createElement('div');
   root.innerHTML=renderToStaticMarkup(<Component label="Salvar" showLabel={false} showIcon icon="save" style={{width:'fit-content',height:'fit-content'}} radiusPreset="var(--radius-xl)" paddingX="var(--space-3)" typography="label" />);
   const btn=root.querySelector('button')!;
   expect(btn.getAttribute('aria-label')).toBe('Salvar');
   expect(btn.textContent).toBe('');
   expect(btn.querySelector('svg')).toBeTruthy();
   expect(btn.style.width).toBe('auto');
   expect(btn.style.height).toBe('auto');
   expect(btn.style.borderRadius).toBe('var(--radius-xl)');
   expect(btn.style.fontSize).toBe('var(--typo-label-size)');
   expect(btn.style.padding).toContain('var(--space-3)');
   expect(btn.style.backgroundColor).toBe(tag==='ButtonElement'?'var(--color-primary)':tag==='ButtonSoft'?'color-mix(in srgb, var(--color-primary) 8%, var(--color-surface))':'transparent');
  });
  it(tag+' uses semantic tokens for every visual variant',()=>{
   const Component=compileCodeComponent(code,tag,{previewMode:true,skipCache:true})!;
   for(const [variant,token] of [['info','info'],['success','success'],['warning','warning'],['danger','error'],['error','error']]){
    const root=document.createElement('div');
    root.innerHTML=renderToStaticMarkup(<Component variant={variant}/>);
    const btn=root.querySelector('button')!;
    const ref='var(--color-'+token+', var(--color-primary))';
    expect(btn.style.color).toBe(tag==='ButtonElement'?'var(--color-on-status, var(--color-text-inverse))':ref);
    expect(btn.style.backgroundColor).toBe(tag==='ButtonElement'?ref:tag==='ButtonSoft'?'color-mix(in srgb, '+ref+' 8%, var(--color-surface))':'transparent');
    if(tag==='ButtonOutline')expect(btn.style.borderColor).toBe(ref);
   }
  });
  it(tag+' contains loading animation inside a token-sized flex item',()=>{
   const Component=compileCodeComponent(code,tag,{previewMode:true,skipCache:true})!;
   for(const iconPosition of ['left','right']){
    const root=document.createElement('div');
    root.innerHTML=renderToStaticMarkup(<Component loading loadingLabel="Processando..." showIcon={false} iconPosition={iconPosition} iconSize="var(--space-5)" variant="success" />);
    const btn=root.querySelector('button')!;
    const spinner=btn.querySelector<HTMLElement>('[data-button-spinner]')!;
    const svg=spinner.querySelector('svg')!;
    expect(btn.disabled).toBe(true);
    expect(btn.getAttribute('aria-busy')).toBe('true');
    expect(btn.style.opacity).toBe('1');
    expect(btn.style.cursor).toBe('progress');
    expect(btn.textContent).toBe('Processando...');
    expect(spinner.parentElement).toBe(btn);
    expect(iconPosition==='left'?btn.firstElementChild:btn.lastElementChild).toBe(spinner);
    expect(spinner.style.width).toBe('var(--space-5)');
    expect(spinner.style.height).toBe('var(--space-5)');
    expect(spinner.style.position).toBe('relative');
    expect(spinner.style.overflow).toBe('hidden');
    expect(svg.style.transform).toBe('none');
    expect(svg.querySelector('animateTransform')?.parentElement?.tagName).toBe('g');
   }
  });
  it(tag+' safely migrates only original built-ins',()=>{
   const fs=new InMemoryProjectFS(createEmptyProject());
   const file='components/'+tag+'.tsx';
   const old=PREVIOUS_OKESTRE_BUTTONS[tag as keyof typeof PREVIOUS_OKESTRE_BUTTONS];
   fs.writeFile(file,old);syncBuiltInCodeComponents(fs);expect(fs.readFile(file)).toBe(code);
   fs.writeFile(file,PREVIOUS_PARAMETRIC_BUTTONS[tag as keyof typeof PREVIOUS_PARAMETRIC_BUTTONS]);syncBuiltInCodeComponents(fs);expect(fs.readFile(file)).toBe(code);
   fs.writeFile(file,PREVIOUS_SEMANTIC_BUTTONS[tag as keyof typeof PREVIOUS_SEMANTIC_BUTTONS]);syncBuiltInCodeComponents(fs);expect(fs.readFile(file)).toBe(code);
   fs.writeFile(file,old+'\n// custom');syncBuiltInCodeComponents(fs);expect(fs.readFile(file)).toBe(old+'\n// custom');
  });
 }
});

it('emits browser fixture for loading geometry across all appearances',()=>{
 const rows:string[]=[];
 for(const [tag,code] of Object.entries(sources)){
  const Component=compileCodeComponent(code,tag,{previewMode:true,skipCache:true})!;
  for(const position of ['left','right'])for(const width of ['207px','fit-content']){
   const markup=renderToStaticMarkup(<Component loading loadingLabel="Processando..." iconPosition={position} variant="info" style={{width,height:'48px'}} />);
   rows.push('<section data-case="'+tag+'-'+position+'-'+width+'">'+markup+'</section>');
  }
 }
 const target=resolve(process.cwd(),'../button-loading-review');
 mkdirSync(target,{recursive:true});
 writeFileSync(resolve(target,'index.html'),'<!doctype html><html><head><meta charset="utf-8"><style>'+DEFAULT_DESIGN_PRESETS_CSS+'\nbody{background:var(--color-surface);margin:24px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}section{min-width:0;display:flex;align-items:center;justify-content:center;padding:12px;}</style></head><body>'+rows.join('')+'</body></html>');
});
