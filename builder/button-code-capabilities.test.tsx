// @vitest-environment jsdom
import React from 'react';
import {it,expect,afterEach,vi} from 'vitest';
import {render,fireEvent,cleanup,act,waitFor} from '@testing-library/react';
import ts from 'typescript';
import {codeVariantOptions,codeStateOptions,readCodeCapabilities,validateCodeVariant} from '../components/code-component-capabilities';
import {prepareLogicTarget,writeComponentRules,type ComponentRule} from '../generation/component-logic';
import {COMPONENT_LOGIC_RUNTIME} from '../generation/component-logic-runtime';
import {InMemoryProjectFS,createEmptyProject,syncBuiltInCodeComponents,installBuiltInCodeComponent} from './project-fs';
import {parseComponentControlsMeta} from '../components/controls-parser';
import * as buttons from './default-code-components/ButtonElement';
afterEach(cleanup);
function evaluate(code:string,modules:Record<string,unknown>={}){
 const exports:Record<string,any>={};
 const js=ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true},reportDiagnostics:true});
 expect(js.diagnostics).toEqual([]);
 new Function('require','exports',js.outputText)((name:string)=>{if(name==='react')return React;if(name==='@revyme/runtime')return {withResponsiveProps:(c:unknown)=>c,useStaticCanvas:()=>false};if(name==='@/integrations/actions')return {actions:{}};if(name in modules)return modules[name];throw Error(name);},exports);
 return exports;
}
const runtime=evaluate(COMPONENT_LOGIC_RUNTIME),logicModule={'@/components/__RevymeComponentLogicV2':runtime};
const specs=[
 ['ButtonElement',buttons.BUTTON_ELEMENT_COMPONENT,buttons.BEFORE_CAPABILITIES_BUTTON_ELEMENT_COMPONENT,buttons.BEFORE_STATES_BUTTON_ELEMENT_COMPONENT],
 ['ButtonOutline',buttons.BUTTON_OUTLINE_COMPONENT,buttons.BEFORE_CAPABILITIES_BUTTON_OUTLINE_COMPONENT,buttons.BEFORE_STATES_BUTTON_OUTLINE_COMPONENT],
 ['ButtonGhost',buttons.BUTTON_GHOST_COMPONENT,buttons.BEFORE_CAPABILITIES_BUTTON_GHOST_COMPONENT,buttons.BEFORE_STATES_BUTTON_GHOST_COMPONENT],
 ['ButtonSoft',buttons.BUTTON_SOFT_COMPONENT,buttons.BEFORE_CAPABILITIES_BUTTON_SOFT_COMPONENT,buttons.BEFORE_STATES_BUTTON_SOFT_COMPONENT],
] as const;
const dispatch=(el:HTMLElement,value:string)=>act(()=>{el.dispatchEvent(new CustomEvent('revyme:logic-prop',{detail:{prop:'initialVariant',value}}));});
for(const [tag,source,previous,legacy] of specs){
 it(tag+' discovers visual variants separately from functional states and migrates untouched templates',()=>{
  expect(codeVariantOptions(source)?.map(x=>x.value)).toEqual(['tone-default','tone-neutral','tone-brand','tone-info','tone-success','tone-warning','tone-danger','tone-error']);
  expect(codeStateOptions(source)).toEqual([{value:'loading',label:'Loading'},{value:'disabled',label:'Disabled'}]);
  expect(codeVariantOptions(source,'loading')?.find(x=>x.value==='loading')?.label).toContain('legado');
  expect(codeStateOptions(legacy)).toEqual(codeStateOptions(source));
  expect(readCodeCapabilities(source)?.legacyVariants).toHaveLength(10);
  expect(parseComponentControlsMeta(source)).toEqual(parseComponentControlsMeta(previous));
  expect(()=>validateCodeVariant(source,'hover')).toThrow();
  const fs=new InMemoryProjectFS(createEmptyProject()),file='components/'+tag+'.tsx';
  expect(installBuiltInCodeComponent(fs,tag)).toBe(true);
  expect(fs.readFile(file)).toBe(source);
  fs.writeFile(file,previous);syncBuiltInCodeComponents(fs);expect(fs.readFile(file)).toBe(source);
  fs.writeFile(file,previous+'\n// custom');syncBuiltInCodeComponents(fs);expect(fs.readFile(file)).toBe(previous+'\n// custom');
  fs.writeFile(file,legacy);syncBuiltInCodeComponents(fs);expect(fs.readFile(file)).toBe(source);
  fs.writeFile(file,legacy+'\n// custom');syncBuiltInCodeComponents(fs);expect(fs.readFile(file)).toBe(legacy+'\n// custom');
  const prepared=prepareLogicTarget(source);expect(prepareLogicTarget(prepared)).toBe(prepared);
 });
 it(tag+' controls loading and disabled independently of the semantic variant',()=>{
  const C=evaluate(prepareLogicTarget(source),logicModule).default;
  const clicked=vi.fn();
  const {container}=render(<><C __revymeLogicId="first" variant="warning" label="Salvar" loadingLabel="Aguarde" radiusPreset="var(--radius-xl)" onClick={clicked}/><C __revymeLogicId="second"/></>);
  const first=container.querySelector<HTMLElement>('[data-revyme-logic-id="first"]')!,second=container.querySelector<HTMLElement>('[data-revyme-logic-id="second"]')!;
  const btn=first.querySelector('button')!,peer=second.querySelector('button')!;
  const state=(prop:string,value:boolean)=>act(()=>{first.dispatchEvent(new CustomEvent('revyme:logic-prop',{detail:{prop,value:String(value)}}));});
  const tone=()=>[btn.style.color,btn.style.backgroundColor,btn.style.borderColor].join(' ');
  state('loading',true);expect(btn.disabled).toBe(true);expect(btn.textContent).toBe('Aguarde');expect(tone()).toContain('--color-warning');expect(peer.disabled).toBe(false);
  dispatch(first,'tone-success');expect(tone()).toContain('--color-success');expect(btn.getAttribute('aria-busy')).toBe('true');expect(btn.querySelector('[data-button-spinner]')).toBeTruthy();
  state('disabled',true);state('loading',false);expect(btn.disabled).toBe(true);expect(btn.getAttribute('aria-busy')).toBeNull();expect(tone()).toContain('--color-success');
  state('disabled',false);expect(btn.disabled).toBe(false);expect(btn.textContent).toBe('Salvar');expect(tone()).toContain('--color-success');
  dispatch(first,'tone-default');expect(tone()).toContain('--color-warning');expect(btn.style.borderRadius).toBe('var(--radius-xl)');
  expect(first.querySelector('button')).toBe(btn);fireEvent.click(btn);expect(clicked).toHaveBeenCalledTimes(1);
 });
 it(tag+' switches real button behavior, preserves configured tone and presets, isolates instances',()=>{
  const C=evaluate(prepareLogicTarget(source),logicModule).default;
  const clicked=vi.fn();
  const {container}=render(<><C __revymeLogicId="first" variant="warning" label="Salvar" loadingLabel="Aguarde" radiusPreset="var(--radius-xl)" onClick={clicked}/><C __revymeLogicId="second" label="Outro"/></>);
  const first=container.querySelector<HTMLElement>('[data-revyme-logic-id="first"]')!,second=container.querySelector<HTMLElement>('[data-revyme-logic-id="second"]')!;
  const btn=first.querySelector('button')!,peer=second.querySelector('button')!;
  const base={color:btn.style.color,background:btn.style.backgroundColor,border:btn.style.borderColor};
  dispatch(first,'loading');expect(btn.disabled).toBe(true);expect(btn.getAttribute('aria-busy')).toBe('true');expect(btn.textContent).toBe('Aguarde');expect(btn.querySelector('[data-button-spinner]')).toBeTruthy();expect(peer.disabled).toBe(false);
  fireEvent.click(btn);expect(clicked).not.toHaveBeenCalled();
  dispatch(first,'disabled');expect(btn.disabled).toBe(true);expect(btn.getAttribute('aria-busy')).toBeNull();expect(btn.querySelector('[data-button-spinner]')).toBeNull();
  dispatch(first,'success');expect(btn.disabled).toBe(false);expect([btn.style.color,btn.style.backgroundColor,btn.style.borderColor].join(' ')).toContain('--color-success');
  dispatch(first,'error');expect([btn.style.color,btn.style.backgroundColor,btn.style.borderColor].join(' ')).toContain('--color-error');
  dispatch(first,'unknown');expect([btn.style.color,btn.style.backgroundColor,btn.style.borderColor].join(' ')).toContain('--color-error');
  dispatch(first,'default');expect(btn.disabled).toBe(false);expect(btn.textContent).toBe('Salvar');
  expect({color:btn.style.color,background:btn.style.backgroundColor,border:btn.style.borderColor}).toEqual(base);
  expect(btn.style.borderRadius).toBe('var(--radius-xl)');expect(first.querySelector('button')).toBe(btn);
  fireEvent.click(btn);expect(clicked).toHaveBeenCalledTimes(1);
 });
}
it('uses the existing saved rule pipeline for then/else and restores the original button tone',async()=>{
 const C=evaluate(prepareLogicTarget(buttons.BUTTON_ELEMENT_COMPONENT),logicModule).default;
 const rules:ComponentRule[]=[{id:'button-watch',sourceId:'field',trigger:'watch',match:'all',conditions:[{nodeId:'field',fieldName:'',operator:'notEmpty',value:''}],actions:[{targetId:'submit',kind:'variant',value:'default'}],otherwise:[{targetId:'submit',kind:'variant',value:'disabled'}]}];
 const page=writeComponentRules("export default function Page(){return <div data-id=\"page\"><input data-id=\"field\"/><C data-id=\"submit\" variant=\"warning\"/></div>}",rules);
 const Page=evaluate("import React from 'react';import C from '@/components/C';\n"+page.code,{...logicModule,'@/components/C':{__esModule:true,default:C}}).default;
 const {container}=render(<Page/>);
 const btn=container.querySelector('button')!,field=container.querySelector('input')!;
 await waitFor(()=>expect(btn.disabled).toBe(true));
 fireEvent.input(field,{target:{value:'ok'}});await waitFor(()=>expect(btn.disabled).toBe(false));
 expect(btn.style.backgroundColor).toContain('--color-warning');
 fireEvent.input(field,{target:{value:''}});await waitFor(()=>expect(btn.disabled).toBe(true));
 expect(container.querySelectorAll('button')).toHaveLength(1);
});

it.each(['success','error'])('drives loading lifecycle through the system action %s and keeps its tone',async outcome=>{
 const C=evaluate(prepareLogicTarget(buttons.BUTTON_ELEMENT_COMPONENT),logicModule).default;
 const {container}=render(<C __revymeLogicId="button" variant="warning" loadingLabel="Aguarde"/>);
 const host=container.firstElementChild as HTMLElement;host.setAttribute('data-revyme-logic-scope','scope');
 const btn=host.querySelector('button')!;
 let resolve!: (x:unknown)=>void,reject!: (e:Error)=>void;
 const operation=vi.fn(()=>new Promise((yes,no)=>{resolve=yes;reject=no;}));
 const rule=(trigger:ComponentRule['trigger'],actions:ComponentRule['actions']):ComponentRule=>({id:trigger,sourceId:'button',trigger,match:'all',conditions:[],actions,otherwise:[]});
 const loading=(value:string):ComponentRule['actions'][number]=>({targetId:'button',kind:'setProp',prop:'loading',value});
 const rules=[rule('click',[{targetId:'button',kind:'runAction',value:'save'}]),rule('loading',[loading('true')]),rule('success',[loading('false'),{targetId:'button',kind:'variant',value:'tone-success'}]),rule('error',[loading('false'),{targetId:'button',kind:'variant',value:'tone-error'}])];
 const stop=runtime.mountComponentLogic(host,rules,{save:operation});
 try{
  fireEvent.click(btn);await waitFor(()=>expect(btn.getAttribute('aria-busy')).toBe('true'));
  expect(btn.style.backgroundColor).toContain('--color-warning');expect(btn.disabled).toBe(true);expect(operation).toHaveBeenCalledTimes(1);
  await act(async()=>{if(outcome==='success')resolve({ok:true});else reject(new Error('Falha'));});
  await waitFor(()=>expect(btn.getAttribute('aria-busy')).toBeNull());expect(btn.disabled).toBe(false);
  expect(btn.style.backgroundColor).toContain(outcome==='success'?'--color-success':'--color-error');
 }finally{stop();}
});
