// @vitest-environment jsdom
import React from 'react';
import * as runtime from 'react/jsx-runtime';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import ts from 'typescript';
import { CHECKBOX_COMPONENT, PREVIOUS_CHECKBOX_COMPONENT } from './default-code-components/Checkbox';
import { parseComponentControlsMeta } from '@/code/components/controls-parser';
import { FIORD_DEFAULT_TOKENS } from './default-presets';
import { InMemoryProjectFS, syncBuiltInCodeComponents } from './project-fs';

const compiled=ts.transpileModule(CHECKBOX_COMPONENT,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true},reportDiagnostics:true});
const mod:{exports:Record<string,unknown>}={exports:{}};
new Function('require','module','exports',compiled.outputText)((id:string)=>{
 if(id==='react')return React;
 if(id==='react/jsx-runtime')return runtime;
 if(id==='@revyme/runtime')return {withResponsiveProps:(x:unknown)=>x};
 throw Error(id);
},mod,mod.exports);
const Checkbox=mod.exports.default as React.ComponentType<Record<string,unknown>>;

describe('Okestre Checkbox',()=>{
 it('declares valid groups and existing token references',()=>{
  expect(compiled.diagnostics).toEqual([]);
  const controls=parseComponentControlsMeta(CHECKBOX_COMPONENT)!.controls;
  expect(controls.showLabel.default).toBe(true);
  expect(controls.layout.controls!.gap.type).toBe('select');
  expect(controls.typography.controls!.labelColor.default).toBe('var(--color-text)');
  expect(controls.colors.controls!.checkedMark.default).toBe('var(--color-text-inverse)');
  for(const [,key] of CHECKBOX_COMPONENT.matchAll(/var\(--([a-z0-9-]+)\)/g))
   expect(FIORD_DEFAULT_TOKENS[key],key).toBeDefined();
  expect(CHECKBOX_COMPONENT).not.toMatch(/#[a-fA-F0-9]{3,8}\b/);
 });
 it('renders label, suffix, multiline description and error with native accessible input',()=>{
  const {container,unmount}=render(<Checkbox label="Security alerts" suffix="Recommended" helperText="Get notified about important updates." error errorText="Required" required checked/>);
  const input=screen.getByRole('checkbox',{name:'Security alerts'}) as HTMLInputElement;
  expect(input.checked).toBe(true);
  expect(input.required).toBe(true);
  expect(input.getAttribute('aria-invalid')).toBe('true');
  expect(input.getAttribute('aria-describedby')?.split(' ')).toHaveLength(2);
  expect(container.textContent).toContain('Recommended');
  expect(container.textContent).toContain('Get notified');
  expect(container.textContent).toContain('Required');
  unmount();
 });
 it('keeps hidden labels accessible and emits one change per click',()=>{
  const callback=vi.fn();
  const {container,unmount}=render(<Checkbox label="Marketing emails" showLabel={false} helperText="Description" indeterminate onCheckedChange={callback}/>);
  const input=screen.getByRole('checkbox',{name:'Marketing emails'}) as HTMLInputElement;
  expect(container.textContent).not.toContain('Marketing emails');
  expect(input.indeterminate).toBe(true);
  fireEvent.click(input);
  expect(input.indeterminate).toBe(false);
  expect(input.checked).toBe(true);
  expect(callback).toHaveBeenCalledTimes(1);
  expect(callback).toHaveBeenCalledWith(true);
  unmount();
 });
 it('preserves form name, value and disabled state',()=>{
  const callback=vi.fn();
  const {container,unmount}=render(<form><Checkbox label="Subscribe" name="subscribe" value="yes" checked disabled onCheckedChange={callback}/></form>);
  const input=screen.getByRole('checkbox') as HTMLInputElement;
  expect(input.disabled).toBe(true);
  expect(input.name).toBe('subscribe');
  expect(input.value).toBe('yes');
  expect(new FormData(container.querySelector('form')!).has('subscribe')).toBe(false);
  unmount();
 });
 it('migrates only the exact original and preserves edited source',()=>{
  const original=new InMemoryProjectFS(new Map([['components/Checkbox.tsx',PREVIOUS_CHECKBOX_COMPONENT]]));
  syncBuiltInCodeComponents(original);
  expect(original.readFile('components/Checkbox.tsx')).toBe(CHECKBOX_COMPONENT);
  const edited=PREVIOUS_CHECKBOX_COMPONENT+'\n// custom';
  const custom=new InMemoryProjectFS(new Map([['components/Checkbox.tsx',edited]]));
  syncBuiltInCodeComponents(custom);
  expect(custom.readFile('components/Checkbox.tsx')).toBe(edited);
 });
});
