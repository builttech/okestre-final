// @vitest-environment jsdom
import React from 'react';
import ts from 'typescript';
import * as ReactDOM from 'react-dom';
import * as runtime from '@revyme/runtime';
function actualSelect(){const exports:Record<string,any>={};const js=ts.transpileModule(INPUT_SELECT_COMPONENT,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;new Function('require','exports',js)((name:string)=>{if(name==='react')return React;if(name==='react-dom')return ReactDOM;if(name==='@revyme/runtime')return runtime;throw Error(name);},exports);return exports.default;}
import {afterEach,it,expect,vi} from 'vitest';
import {render,cleanup,fireEvent,screen} from '@testing-library/react';
import {compileCodeComponent} from '@/canvas/code-component-runtime';
import {INPUT_SELECT_COMPONENT,BEFORE_FORM_INPUT_SELECT_COMPONENT} from './default-code-components/InputSelect';
import {buildFormField} from '../generation/form-fields';
import {addNodeInCode} from '../generation/generator-crud';
import {InMemoryProjectFS,createEmptyProject,syncBuiltInCodeComponents,installBuiltInCodeComponent} from './project-fs';
import {parseComponentControlsMeta} from '../components/controls-parser';
afterEach(cleanup);
if(!HTMLElement.prototype.scrollIntoView)HTMLElement.prototype.scrollIntoView=()=>{};
it('inserts a single native parameterized select with independent form name',()=>{
 const a=buildFormField('select'),b=buildFormField('select');
 expect(a.node.type).toBe('InputSelect');expect(a.rules).toEqual([]);expect(a.node.attrs?.inputName).not.toBe(b.node.attrs?.inputName);
 const code=addNodeInCode('export default function Page(){return <form data-id="form"><button type="submit">Enviar</button></form>}', 'form',a.node as any,0);
 expect(code).toContain('<InputSelect');expect(code.indexOf(a.node.id)).toBeLessThan(code.indexOf('type="submit"'));
 const fs=new InMemoryProjectFS(createEmptyProject());installBuiltInCodeComponent(fs,'InputSelect');expect(fs.readFile('components/InputSelect.tsx')).toBe(INPUT_SELECT_COMPONENT);
 expect(parseComponentControlsMeta(INPUT_SELECT_COMPONENT)).toBeTruthy();
});
it('preserves form validity, named values, change events, reset and disabled options',()=>{
 const C=actualSelect();
 const change=vi.fn();
 const {container}=render(<form><C required inputName="profile" options={[{label:'Cliente',value:'client'},{label:'Profissional',value:'pro',disabled:true}]} onValueChange={change}/></form>);
 const form=container.querySelector('form')!;const select=form.querySelector('select')!;const trigger=screen.getByRole('combobox');
 expect(form.checkValidity()).toBe(false);expect(new FormData(form).get('profile')).toBe('');
 const event=vi.fn();form.addEventListener('change',event);
 fireEvent.click(trigger);fireEvent.click(screen.getByRole('option',{name:'Profissional'}));expect(select.value).toBe('');
 fireEvent.click(screen.getByRole('option',{name:'Cliente'}));expect(select.value).toBe('client');expect(form.checkValidity()).toBe(true);expect(new FormData(form).get('profile')).toBe('client');expect(change).toHaveBeenCalledWith('client');expect(event).toHaveBeenCalled();
 fireEvent.reset(form);expect(select.value).toBe('');expect(form.checkValidity()).toBe(false);
});
it('binds instance presets and custom colors without changing the component master',()=>{
 const C=actualSelect();
 render(<C fieldTypography="body-lg" fieldHeight="12" fieldRadiusPreset="card" fieldTextColor="#123456" showIcon={false} menuRadiusPreset="xl" menuShadowPreset="lg"/>);
 const trigger=screen.getByRole('combobox');expect(trigger.style.fontSize).toBe('var(--typo-body-lg-size)');expect(trigger.style.height).toBe('var(--space-12)');expect(trigger.style.borderRadius).toBe('var(--radius-card)');expect(trigger.querySelector('svg')).toBeNull();
 fireEvent.click(trigger);const menu=screen.getByRole('listbox');expect(menu.style.borderRadius).toBe('var(--radius-xl)');expect(menu.style.boxShadow).toBe('var(--shadow-lg)');
});
it('migrates only the exact previous shipped template',()=>{
 const fs=new InMemoryProjectFS(createEmptyProject());fs.writeFile('components/InputSelect.tsx',BEFORE_FORM_INPUT_SELECT_COMPONENT);syncBuiltInCodeComponents(fs);expect(fs.readFile('components/InputSelect.tsx')).toBe(INPUT_SELECT_COMPONENT);
 fs.writeFile('components/InputSelect.tsx',BEFORE_FORM_INPUT_SELECT_COMPONENT+'\n// custom');syncBuiltInCodeComponents(fs);expect(fs.readFile('components/InputSelect.tsx')).toBe(BEFORE_FORM_INPUT_SELECT_COMPONENT+'\n// custom');
});

import {convertFormSelect} from '../generation/convert-form-select';
it('converts the existing HTML select inside a Custom Form preserving identity and option data',()=>{
 const code='export default function Page(){return <form data-id="form"><select data-id="old" name="profile" required style={{width:"100%",height:"67px"}}><option value="client">Cliente</option><option value="pro" selected>Profissional</option><option value="off" disabled>Indisponível</option></select></form>}';
 const next=convertFormSelect(code,'old');
 expect(next).toContain('<InputSelect');expect(next).toContain('data-id="old"');expect(next).toContain('inputName={"profile"}');expect(next).toContain('required={true}');expect(next).toContain('defaultValue={"pro"}');expect(next).toContain('label: "Cliente"');expect(next).toContain('disabled: true');expect(next).toContain('height: "67px"');expect(next).not.toContain('<option');
});
it('routes input type conversion to the native component and rejects unsafe dynamic options',()=>{
 expect(convertFormSelect('export default function Page(){return <form><input data-id="field" name="name" required/></form>}','field')).toContain('<InputSelect');
 expect(()=>convertFormSelect('export default function Page(){return <form><select data-id="field">{items.map(x=><option>{x}</option>)}</select></form>}','field')).toThrow();
 expect(()=>convertFormSelect('export default function Page(){return <select data-id="field"/>}','field')).toThrow();
});
