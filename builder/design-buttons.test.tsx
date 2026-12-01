// @vitest-environment jsdom
import React from 'react';
import {afterEach,expect,it} from 'vitest';
import {render,screen,fireEvent,cleanup} from '@testing-library/react';
import ts from 'typescript';
import * as runtime from '@revyme/runtime';
import {DESIGN_BUTTON_TAGS,buildDesignButton} from './design-buttons';
import {InMemoryProjectFS,createEmptyProject,installBuiltInCodeComponent,syncBuiltInCodeComponents} from './project-fs';
import {parseComponentInfoFromSource,getComponentRootSize} from '../components/component-registry';
import {parseJSXToNodes} from '../parsing/parser';
import {parseVariantConfig} from '../variants/variant-config';
import {parseConnections} from '../variants/connection-config';
import {getToolbarItemConfig} from '@/canvas/drag/toolbar-item-config';
import {parseComponentControlsMeta} from '../components/controls-parser';
import {prepareLogicTarget} from '../generation/component-logic';
afterEach(cleanup);
for(const [item,tag] of Object.entries(DESIGN_BUTTON_TAGS)){
 it(item+' inserts an editable native master, not a code component',()=>{
  const fs=new InMemoryProjectFS(createEmptyProject());
  expect(getToolbarItemConfig(item)?.elementType).toBe(tag);
  const file='components/'+tag+'.tsx';
  installBuiltInCodeComponent(fs,tag);const code=fs.readFile(file)!;
  expect(code).toBe(buildDesignButton(tag));
  expect(parseComponentControlsMeta(code)).toBeNull();
  const info=parseComponentInfoFromSource(file,code,'design-'+tag)!;
  expect(info.controlsMeta).toBeNull();expect(info.props.map(p=>p.name)).toContain('label');
  expect(getComponentRootSize(code)).toEqual({width:'160px',height:'48px'});
  const root=tag.toLowerCase()+'-root',nodes=parseJSXToNodes(code);
  expect(nodes.has(root)).toBe(true);expect(nodes.has(tag.toLowerCase()+'-label')).toBe(true);
  expect(parseVariantConfig(code).map(v=>v.name)).toEqual(['default','default-hover','default-pressed','default-focus','disabled','loading']);
  expect(parseConnections(code).length).toBeGreaterThan(5);
  expect(code).toContain('var(--typo-button-size)');expect(code).toContain('var(--radius-button)');
  expect(prepareLogicTarget(code)).toContain('useRevymeLogicProps');
  fs.writeFile(file,code+'\n// custom');syncBuiltInCodeComponents(fs);installBuiltInCodeComponent(fs,tag);expect(fs.readFile(file)).toBe(code+'\n// custom');
 });
}
it('keeps legacy code-component files available and unchanged on insertion of the new master',()=>{
 const fs=new InMemoryProjectFS(createEmptyProject());installBuiltInCodeComponent(fs,'ButtonElement');
 const legacy=fs.readFile('components/ButtonElement.tsx');expect(legacy).toBeTruthy();
 installBuiltInCodeComponent(fs,'DesignButtonSolid');expect(fs.readFile('components/ButtonElement.tsx')).toBe(legacy);
});
function evaluate(code:string){
 // Motion adapter only: real React state, generated handlers and native button semantics.
 const make=(tag:'button'|'span')=>React.forwardRef<any,any>(function Motion({variants,animate,initial,layout,transition,onHoverStart,onHoverEnd,onTapStart,onTap,onTapCancel,style,...props},ref){
  return React.createElement(tag,{...props,ref,'data-variant':animate?.[1],style:{...style,...variants?.default,...variants?.[animate?.[1]],transition:undefined},onMouseEnter:onHoverStart,onMouseLeave:onHoverEnd,onMouseDown:onTapStart,onMouseUp:onTap,onPointerCancel:onTapCancel});
 });
 const modules:Record<string,unknown>={react:React,'framer-motion':{motion:{button:make('button'),span:make('span')},LayoutGroup:React.Fragment},'@revyme/runtime':runtime};
 const exports:Record<string,any>={};
 const js=ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;
 new Function('require','exports',js)((name:string)=>{if(!(name in modules))throw Error(name);return modules[name];},exports);return exports.default;
}
it('executes hover, pressed and focus transitions and supports real submit, disabled and loading states',()=>{
 const C=evaluate(buildDesignButton('DesignButtonSolid'));
 let submits=0;
 const view=render(<form onSubmit={e=>{e.preventDefault();submits++;}}><C label="Enviar" htmlType="submit"/></form>);
 const btn=screen.getByRole('button',{name:'Enviar'}) as HTMLButtonElement;
 expect(btn.type).toBe('submit');fireEvent.mouseEnter(btn);expect(btn.dataset.variant).toBe('default-hover');
 fireEvent.mouseDown(btn);expect(btn.dataset.variant).toBe('default-pressed');fireEvent.mouseUp(btn);expect(btn.dataset.variant).toBe('default');
 fireEvent.focus(btn);expect(btn.dataset.variant).toBe('default-focus');fireEvent.blur(btn);expect(btn.dataset.variant).toBe('default');
 fireEvent.click(btn);expect(submits).toBe(1);
 view.rerender(<form><C initialVariant="disabled" label="Enviar"/></form>);expect(btn.disabled).toBe(true);fireEvent.mouseEnter(btn);expect(btn.dataset.variant).toBe('disabled');
 view.rerender(<form><C initialVariant="loading" loadingLabel="Aguarde"/></form>);expect(btn.disabled).toBe(true);expect(btn.getAttribute('aria-busy')).toBe('true');expect(screen.getByText('Aguarde').style.display).toBe('block');
});
