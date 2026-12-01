// @vitest-environment jsdom
import React from 'react';
import {afterEach,expect,it,vi} from 'vitest';
import {render,screen,fireEvent,cleanup,act} from '@testing-library/react';
import ts from 'typescript';
import * as runtime from '@revyme/runtime';
import {DESIGN_CHECKBOX_COMPONENT,DESIGN_CHECKBOX_TAG} from './design-checkbox';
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
it('routes both insert entries to an editable design master, with real layers, variants and native presets',()=>{
 const fs=new InMemoryProjectFS(createEmptyProject());
 expect(getToolbarItemConfig('checkbox')?.elementType).toBe(DESIGN_CHECKBOX_TAG);
 expect(getToolbarItemConfig('cs-checkbox')?.elementType).toBe(DESIGN_CHECKBOX_TAG);
 const file='components/DesignCheckbox.tsx';installBuiltInCodeComponent(fs,DESIGN_CHECKBOX_TAG);
 const code=fs.readFile(file)!;expect(code).toBe(DESIGN_CHECKBOX_COMPONENT);
 expect(parseComponentControlsMeta(code)).toBeNull();
 const info=parseComponentInfoFromSource(file,code,'design-checkbox')!;
 expect(info.controlsMeta).toBeNull();expect(info.props.map(p=>p.name)).toEqual(expect.arrayContaining(['label','helperText','suffix','required','name','value']));
 expect(getComponentRootSize(code)).toEqual({width:'320px',height:'64px'});
 const nodes=parseJSXToNodes(code);
 for(const layer of ['root','box','check','mixed','content','label','suffix','helper'])expect(nodes.has('designcheckbox-'+layer),layer).toBe(true);
 expect(parseVariantConfig(code).map(v=>v.name)).toEqual(['default','default-hover','default-focus','checked','checked-hover','checked-focus','mixed','disabled','checked-disabled','error']);
 expect(parseConnections(code)).toHaveLength(10);
 for(const [,token] of code.matchAll(/var\(--([a-z0-9-]+)\)/g))expect(FIORD_DEFAULT_TOKENS[token],token).toBeDefined();
 expect(prepareLogicTarget(code)).toContain('useRevymeLogicProps');
 fs.writeFile(file,code+'\n// user edit');syncBuiltInCodeComponents(fs);installBuiltInCodeComponent(fs,DESIGN_CHECKBOX_TAG);expect(fs.readFile(file)).toBe(code+'\n// user edit');
});
it('preserves original code component for existing instances',()=>{
 const fs=new InMemoryProjectFS(createEmptyProject());installBuiltInCodeComponent(fs,'Checkbox');
 const original=fs.readFile('components/Checkbox.tsx');expect(original).toBeTruthy();
 installBuiltInCodeComponent(fs,DESIGN_CHECKBOX_TAG);expect(fs.readFile('components/Checkbox.tsx')).toBe(original);
});
function evaluate(code:string){
 // Only the Motion rendering adapter is replaced; state and the HTML input are real.
 const make=(tag:'div'|'span')=>React.forwardRef<any,any>(function Motion({variants,animate,initial,layout,transition,onHoverStart,onHoverEnd,style,...props},ref){
  return React.createElement(tag,{...props,ref,'data-variant':animate?.[1],style:{...style,...variants?.default,...variants?.[animate?.[1]],transition:undefined},onMouseEnter:onHoverStart,onMouseLeave:onHoverEnd});
 });
 const modules:Record<string,unknown>={react:React,'framer-motion':{motion:{div:make('div'),span:make('span')},LayoutGroup:React.Fragment},'@revyme/runtime':runtime};
 const exports:Record<string,any>={};
 const js=ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.React,esModuleInterop:true},reportDiagnostics:true});
 expect(js.diagnostics).toEqual([]);
 new Function('require','exports',js.outputText)((name:string)=>{if(!(name in modules))throw Error(name);return modules[name];},exports);return exports.default;
}
it('toggles native form value, hover and focus without losing selection, resets, and isolates instances',()=>{
 const C=evaluate(DESIGN_CHECKBOX_COMPONENT),changed=vi.fn();
 const {container}=render(<form><C label="Aceitar" helperText="Termos" suffix="Obrigatório" name="terms" value="yes" required onCheckedChange={changed}/><C label="Outro" name="other"/></form>);
 const input=screen.getByRole('checkbox',{name:'Aceitar'}) as HTMLInputElement,other=screen.getByRole('checkbox',{name:'Outro'}) as HTMLInputElement;
 const root=input.closest('[data-id="designcheckbox-root"]') as HTMLElement,form=container.querySelector('form')!;
 expect(form.checkValidity()).toBe(false);expect(input.checked).toBe(false);
 fireEvent.mouseEnter(root);expect(root.dataset.variant).toBe('default-hover');
 fireEvent.click(input);expect(root.dataset.variant).toBe('checked');expect(input.checked).toBe(true);expect(other.checked).toBe(false);
 expect(form.checkValidity()).toBe(true);expect(new FormData(form).get('terms')).toBe('yes');expect(changed).toHaveBeenCalledExactlyOnceWith(true);
 expect((root.querySelector('[data-id="designcheckbox-check"]') as HTMLElement).style.display).toBe('flex');
 fireEvent.mouseEnter(root);expect(root.dataset.variant).toBe('checked-hover');fireEvent.mouseLeave(root);expect(root.dataset.variant).toBe('checked');
 fireEvent.focus(input);expect(root.dataset.variant).toBe('checked-focus');fireEvent.blur(input);expect(root.dataset.variant).toBe('checked');expect(input.checked).toBe(true);
 act(()=>form.reset());expect(input.checked).toBe(false);expect(form.checkValidity()).toBe(false);
});
it('supports mixed, disabled, error and external initial variant updates',()=>{
 const C=evaluate(DESIGN_CHECKBOX_COMPONENT),changed=vi.fn();
 const view=render(<C label="Selecionar" initialVariant="mixed" onCheckedChange={changed}/>);
 const input=screen.getByRole('checkbox') as HTMLInputElement;expect(input.indeterminate).toBe(true);expect(input.getAttribute('aria-checked')).toBe('mixed');
 fireEvent.click(input);expect(input.indeterminate).toBe(false);expect(input.checked).toBe(true);expect(changed).toHaveBeenCalledExactlyOnceWith(true);
 view.rerender(<C label="Selecionar" initialVariant="checked-disabled"/>);expect(input.checked).toBe(true);expect(input.disabled).toBe(true);
 view.rerender(<C label="Selecionar" initialVariant="error"/>);expect(input.checked).toBe(false);expect(input.disabled).toBe(false);expect(input.getAttribute('aria-invalid')).toBe('true');
});
