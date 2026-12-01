// @vitest-environment jsdom
import React from 'react';
import {afterEach,expect,it,vi} from 'vitest';
import {render,screen,fireEvent,cleanup} from '@testing-library/react';
import ts from 'typescript';
import * as runtime from '@revyme/runtime';
import {DESIGN_CHIP_COMPONENT,DESIGN_CHIP_TAG} from './design-chip';
import {InMemoryProjectFS,createEmptyProject,installBuiltInCodeComponent,syncBuiltInCodeComponents} from './project-fs';
import {parseComponentInfoFromSource,getComponentRootSize} from '../components/component-registry';
import {parseJSXToNodes} from '../parsing/parser';
import {parseVariantConfig} from '../variants/variant-config';
import {getToolbarItemConfig} from '@/canvas/drag/toolbar-item-config';
import {parseComponentControlsMeta} from '../components/controls-parser';
import {prepareLogicTarget} from '../generation/component-logic';
import {FIORD_DEFAULT_TOKENS} from './default-presets';
afterEach(cleanup);
it('inserts a native design component with editable layers and all 18 semantic appearances',()=>{
 const fs=new InMemoryProjectFS(createEmptyProject());
 expect(getToolbarItemConfig('cs-chip')?.elementType).toBe(DESIGN_CHIP_TAG);
 const file='components/DesignChip.tsx';installBuiltInCodeComponent(fs,DESIGN_CHIP_TAG);
 const code=fs.readFile(file)!;expect(code).toBe(DESIGN_CHIP_COMPONENT);
 expect(parseComponentControlsMeta(code)).toBeNull();
 const info=parseComponentInfoFromSource(file,code,'design-chip')!;
 expect(info.controlsMeta).toBeNull();
 expect(info.props.map(p=>p.name)).toEqual(expect.arrayContaining(['label','size','showDot','removable','disabled','removeLabel']));
 expect(getComponentRootSize(code)).toEqual({width:'140px',height:'34px'});
 const nodes=parseJSXToNodes(code);
 for(const layer of ['root','dot','label','remove','remove-icon'])expect(nodes.has('designchip-'+layer),layer).toBe(true);
 const names=parseVariantConfig(code).map(v=>v.name);
 expect(names).toHaveLength(18);
 expect(names).toContain('default');
 for(const palette of ['neutral','brand','info','success','warning','danger'])for(const mode of ['soft','solid','outline'])expect(names).toContain(palette==='neutral'&&mode==='soft'?'default':palette+'-'+mode);
 for(const [,token] of code.matchAll(/var\(--([a-z0-9-]+)\)/g))expect(FIORD_DEFAULT_TOKENS[token],token).toBeDefined();
 expect(prepareLogicTarget(code)).toContain('useRevymeLogicProps');
 fs.writeFile(file,code+'\n// user edit');syncBuiltInCodeComponents(fs);installBuiltInCodeComponent(fs,DESIGN_CHIP_TAG);expect(fs.readFile(file)).toBe(code+'\n// user edit');
});
it('preserves legacy Chip code and customizations',()=>{
 const fs=new InMemoryProjectFS(createEmptyProject());installBuiltInCodeComponent(fs,'Chip');
 const original=fs.readFile('components/Chip.tsx');expect(original).toBeTruthy();
 fs.writeFile('components/Chip.tsx',original+'\n// custom');
 installBuiltInCodeComponent(fs,DESIGN_CHIP_TAG);syncBuiltInCodeComponents(fs);
 expect(fs.readFile('components/Chip.tsx')).toBe(original+'\n// custom');
});
function evaluate(code:string){
 const make=(tag:'div'|'span'|'button')=>React.forwardRef<any,any>(function Motion({variants,animate,initial,layout,transition,style,...props},ref){
  return React.createElement(tag,{...props,ref,'data-variant':animate?.[1],style:{...style,...variants?.default,...variants?.[animate?.[1]]}});
 });
 const modules:Record<string,unknown>={react:React,'framer-motion':{motion:{div:make('div'),span:make('span'),button:make('button')},LayoutGroup:React.Fragment},'@revyme/runtime':runtime};
 const exports:Record<string,any>={};
 const js=ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.React,esModuleInterop:true},reportDiagnostics:true});
 expect(js.diagnostics).toEqual([]);
 new Function('require','exports',js.outputText)((name:string)=>{if(!(name in modules))throw Error(name);return modules[name];},exports);return exports.default;
}
it('renders semantic appearance, live variant changes, sizes and independent instances',()=>{
 const C=evaluate(DESIGN_CHIP_COMPONENT);
 const view=render(<><C label="Ativo" initialVariant="success-solid" showDot size="lg"/><C label="Pendente" initialVariant="warning-outline" size="sm"/></>);
 const a=screen.getByText('Ativo'),b=screen.getByText('Pendente');
 const root=a.closest('[data-id="designchip-root"]') as HTMLElement,other=b.closest('[data-id="designchip-root"]') as HTMLElement;
 expect(root.dataset.variant).toBe('success-solid');expect(other.dataset.variant).toBe('warning-outline');
 expect(root.style.backgroundColor).toBe('var(--color-success)');expect(other.style.backgroundColor).toBe('transparent');
 expect(a.style.color).toBe('var(--color-text-inverse)');expect(a.style.fontSize).toBe('var(--typo-body-sm-size)');
 expect((root.querySelector('[data-id="designchip-dot"]') as HTMLElement).style.display).toBe('block');
 view.rerender(<><C label="Ativo" initialVariant="danger-soft"/><C label="Pendente" initialVariant="warning-outline" size="sm"/></>);
 expect(root.dataset.variant).toBe('danger-soft');expect(root.style.backgroundColor).toBe('var(--color-error-subtle)');expect(other.dataset.variant).toBe('warning-outline');
});
it('supports removable chips, accessible controls, disabled state and no accidental form submit',()=>{
 const C=evaluate(DESIGN_CHIP_COMPONENT),onRemove=vi.fn(),onSubmit=vi.fn(e=>e.preventDefault());
 const view=render(<form onSubmit={onSubmit}><C label="Filtro" removable onRemove={onRemove}/><C label="Outro"/></form>);
 const remove=screen.getByRole('button',{name:'Remover Filtro'}) as HTMLButtonElement;
 expect(screen.queryByRole('button',{name:'Remover Outro'})).toBeNull();expect(remove.type).toBe('button');
 fireEvent.click(remove);expect(onRemove).toHaveBeenCalledTimes(1);expect(onSubmit).not.toHaveBeenCalled();
 view.rerender(<form onSubmit={onSubmit}><C label="Filtro" removable disabled onRemove={onRemove}/></form>);
 expect(remove.disabled).toBe(true);fireEvent.click(remove);expect(onRemove).toHaveBeenCalledTimes(1);
});
