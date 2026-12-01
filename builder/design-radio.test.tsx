// @vitest-environment jsdom
import React from 'react';
import {afterEach,expect,it,vi} from 'vitest';
import {render,screen,fireEvent,cleanup,act} from '@testing-library/react';
import ts from 'typescript';
import * as runtime from '@revyme/runtime';
import {DESIGN_RADIO_COMPONENT,DESIGN_RADIO_TAG} from './design-radio';
import {InMemoryProjectFS,createEmptyProject,installBuiltInCodeComponent,syncBuiltInCodeComponents} from './project-fs';
import {parseComponentInfoFromSource,getComponentRootSize} from '../components/component-registry';
import {parseJSXToNodes} from '../parsing/parser';
import {parseVariantConfig} from '../variants/variant-config';
import {parseConnections} from '../variants/connection-config';
import {getToolbarItemConfig} from '@/canvas/drag/toolbar-item-config';
import {parseComponentControlsMeta} from '../components/controls-parser';
import {prepareLogicTarget} from '../generation/component-logic';
import {FIORD_DEFAULT_TOKENS} from './default-presets';
afterEach(cleanup);
it('inserts an editable design master through both routes, with native presets and ten variants',()=>{
 const fs=new InMemoryProjectFS(createEmptyProject());
 for(const key of ['radio','cs-radio'])expect(getToolbarItemConfig(key)?.elementType).toBe(DESIGN_RADIO_TAG);
 const file='components/DesignRadio.tsx';installBuiltInCodeComponent(fs,DESIGN_RADIO_TAG);
 const code=fs.readFile(file)!;expect(code).toBe(DESIGN_RADIO_COMPONENT);expect(parseComponentControlsMeta(code)).toBeNull();
 const info=parseComponentInfoFromSource(file,code,'design-radio')!;
 expect(info.controlsMeta).toBeNull();expect(info.props.map(p=>p.name)).toEqual(expect.arrayContaining(['label','showLabel','helperText','groupName','value','required']));
 expect(getComponentRootSize(code)).toEqual({width:'230px',height:'48px'});
 const nodes=parseJSXToNodes(code);
 for(const layer of ['root','ring','dot','content','label-row','label','required','helper'])expect(nodes.has('designradio-'+layer),layer).toBe(true);
 expect(parseVariantConfig(code).map(v=>v.name)).toEqual(['default','default-hover','default-focus','checked','checked-hover','checked-focus','disabled','checked-disabled','error','checked-error']);
 expect(parseConnections(code)).toHaveLength(10);
 for(const [,token] of code.matchAll(/var\(--([a-z0-9-]+)\)/g))expect(FIORD_DEFAULT_TOKENS[token],token).toBeDefined();
 expect(prepareLogicTarget(code)).toContain('useRevymeLogicProps');
 fs.writeFile(file,code+'\n// custom');syncBuiltInCodeComponents(fs);installBuiltInCodeComponent(fs,DESIGN_RADIO_TAG);expect(fs.readFile(file)).toBe(code+'\n// custom');
});
it('preserves existing Code Component and its customizations',()=>{
 const fs=new InMemoryProjectFS(createEmptyProject());installBuiltInCodeComponent(fs,'Radio');const old=fs.readFile('components/Radio.tsx');
 expect(old).toBeTruthy();fs.writeFile('components/Radio.tsx',old+'\n// custom');installBuiltInCodeComponent(fs,DESIGN_RADIO_TAG);
 expect(fs.readFile('components/Radio.tsx')).toBe(old+'\n// custom');
});
function evaluate(code:string){
 const make=(tag:'div'|'span')=>React.forwardRef<any,any>(function Motion({variants,animate,initial,layout,transition,onHoverStart,onHoverEnd,style,...props},ref){
  return React.createElement(tag,{...props,ref,'data-variant':animate?.[1],style:{...style,...variants?.default,...variants?.[animate?.[1]],transition:undefined},onMouseEnter:onHoverStart,onMouseLeave:onHoverEnd});
 });
 const modules:Record<string,unknown>={react:React,'framer-motion':{motion:{div:make('div'),span:make('span')},LayoutGroup:React.Fragment},'@revyme/runtime':runtime};
 const exports:Record<string,any>={};
 const js=ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.React,esModuleInterop:true},reportDiagnostics:true});
 expect(js.diagnostics).toEqual([]);
 new Function('require','exports',js.outputText)((name:string)=>{if(!(name in modules))throw Error(name);return modules[name];},exports);return exports.default;
}
const C=evaluate(DESIGN_RADIO_COMPONENT);
const radio=(label:string)=>screen.getByRole('radio',{name:label}) as HTMLInputElement;
const root=(input:HTMLInputElement)=>input.closest('[data-id="designradio-root"]') as HTMLElement;
it('selects only one option per group and synchronizes the visual variants and form values',()=>{
 const change=vi.fn(),valueChange=vi.fn();
 const {container}=render(<form><C label="Cliente" groupName="profile" value="client" required initialVariant="checked"/><C label="Profissional" groupName="profile" value="pro" required onCheckedChange={change} onValueChange={valueChange}/><C label="Outro" groupName="other" initialVariant="checked"/></form>);
 const a=radio('Cliente'),b=radio('Profissional'),other=radio('Outro'),form=container.querySelector('form')!;
 expect(a.checked).toBe(true);expect(b.checked).toBe(false);
 fireEvent.mouseEnter(root(b));expect(root(b).dataset.variant).toBe('default-hover');
 fireEvent.click(b);expect(a.checked).toBe(false);expect(root(a).dataset.variant).toBe('default');expect(b.checked).toBe(true);expect(root(b).dataset.variant).toBe('checked');expect(other.checked).toBe(true);
 expect(new FormData(form).get('profile')).toBe('pro');expect(change).toHaveBeenCalledExactlyOnceWith(true);expect(valueChange).toHaveBeenCalledExactlyOnceWith('pro');
 fireEvent.click(b);expect(b.checked).toBe(true);expect(change).toHaveBeenCalledTimes(1);
 fireEvent.mouseEnter(root(b));expect(root(b).dataset.variant).toBe('checked-hover');fireEvent.mouseLeave(root(b));expect(root(b).dataset.variant).toBe('checked');
 fireEvent.focus(b);expect(root(b).dataset.variant).toBe('checked-focus');fireEvent.blur(b);expect(root(b).dataset.variant).toBe('checked');
 act(()=>form.reset());expect(a.checked).toBe(true);expect(b.checked).toBe(false);expect(new FormData(form).get('profile')).toBe('client');
});
it('keeps unnamed instances and same-named groups in different forms independent',()=>{
 render(<><form><C label="A" groupName="x" initialVariant="checked"/></form><form><C label="B" groupName="x"/></form><C label="C"/><C label="D"/></>);
 fireEvent.click(radio('B'));expect(radio('A').checked).toBe(true);expect(radio('B').checked).toBe(true);
 fireEvent.click(radio('C'));fireEvent.click(radio('D'));expect(radio('C').checked).toBe(true);expect(radio('D').checked).toBe(true);expect(radio('C').name).not.toBe(radio('D').name);
});
it('updates groups when external variants change and preserves accessible disabled/error states',()=>{
 const view=render(<form><C label="A" groupName="x" initialVariant="checked"/><C label="B" groupName="x" required showLabel={false} helperText="Descrição"/></form>);
 const a=radio('A'),b=radio('B');
 view.rerender(<form><C label="A" groupName="x" initialVariant="checked"/><C label="B" groupName="x" required showLabel={false} helperText="Descrição" initialVariant="checked-error"/></form>);
 expect(a.checked).toBe(false);expect(root(a).dataset.variant).toBe('default');expect(b.checked).toBe(true);expect(b.getAttribute('aria-invalid')).toBe('true');expect(b.getAttribute('aria-describedby')).toBeTruthy();
 view.rerender(<form><C label="A" groupName="x" initialVariant="checked"/><C label="B" groupName="x" initialVariant="checked-disabled"/></form>);
 expect(b.disabled).toBe(true);expect(b.checked).toBe(true);expect(new FormData(view.container.querySelector('form')!).has('x')).toBe(false);
});
