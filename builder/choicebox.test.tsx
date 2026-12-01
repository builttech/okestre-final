// @vitest-environment jsdom
import React from 'react';
import { describe,it,expect,vi,afterEach } from 'vitest';
import { render,screen,fireEvent,cleanup } from '@testing-library/react';
import { compileCodeComponent } from '@/canvas/code-component-runtime';
import { parseComponentControlsMeta } from '@/code/components/controls-parser';
import { getToolbarItemConfig } from '@/canvas/drag/toolbar-item-config';
import { DEFAULT_DESIGN_PRESETS_CSS } from './default-presets';
import { InMemoryProjectFS,createEmptyProject,installBuiltInCodeComponent } from './project-fs';
import { RADIO_COMPONENT } from './default-code-components/Radio';
import { CHECKBOX_COMPONENT } from './default-code-components/Checkbox';
import { CHOICEBOX_COMPONENT,CHOICEBOX_INLINE_COMPONENT,CHOICEBOX_DESCRIPTION_COMPONENT } from './default-code-components/Choicebox';
afterEach(cleanup);
const Radio=compileCodeComponent(RADIO_COMPONENT,'Radio',{previewMode:true,skipCache:true})!;
const Checkbox=compileCodeComponent(CHECKBOX_COMPONENT,'Checkbox',{previewMode:true,skipCache:true})!;
const variants=[['Choicebox','cs-choicebox',CHOICEBOX_COMPONENT],['ChoiceboxInline','cs-choiceboxInline',CHOICEBOX_INLINE_COMPONENT],['ChoiceboxDescription','cs-choiceboxDescription',CHOICEBOX_DESCRIPTION_COMPONENT]] as const;
function compile(code:string,tag:string){
 const C=compileCodeComponent(code,tag,{previewMode:true,skipCache:true,extraModules:{'@/components/Radio':{default:Radio},'@/components/Checkbox':{default:Checkbox}}})!;
 expect(C).toBeTruthy();return C;
}
describe('Choicebox native components',()=>{
 for(const [tag,id,code] of variants){
  it(tag+' installs with native controls and dependencies',()=>{
   const fs=new InMemoryProjectFS(createEmptyProject());
   expect(getToolbarItemConfig(id)?.elementType).toBe(tag);
   expect(installBuiltInCodeComponent(fs,tag)).toBe(true);
   expect(fs.readFile('components/'+tag+'.tsx')).toBe(code);
   expect(fs.readFile('components/Radio.tsx')).toBe(RADIO_COMPONENT);
   expect(fs.readFile('components/Checkbox.tsx')).toBe(CHECKBOX_COMPONENT);
   const controls=parseComponentControlsMeta(code)!.controls;
   expect(controls.items.type).toBe('objectList');
   expect(controls.items.item?.controls.disabled.type).toBe('toggle');
   for(const [,token] of code.matchAll(/var\(--([a-z0-9-]+)(?:\)|,)/g)){
    if(token.startsWith('choicebox-'))continue;
    expect(DEFAULT_DESIGN_PRESETS_CSS,token).toContain('--'+token+':');
   }
   expect(code).not.toMatch(/#[a-fA-F0-9]{3,8}\b/);
  });
  it(tag+' selects a single card and submits the selected option',()=>{
   const C=compile(code,tag),changed=vi.fn();
   const {container}=render(<form><C items={[{label:'A',value:'a'},{label:'B',value:'b'},{label:'C',value:'c',disabled:true}]} name="plan" defaultValue="a" onValueChange={changed}/></form>);
   const radios=screen.getAllByRole('radio') as HTMLInputElement[];
   expect(radios.map(x=>x.checked)).toEqual([true,false,false]);
   fireEvent.click(screen.getByText('B'));
   expect(radios.map(x=>x.checked)).toEqual([false,true,false]);
   expect(changed).toHaveBeenCalledWith('b');
   fireEvent.click(screen.getByText('C'));
   expect(changed).toHaveBeenCalledTimes(1);
   expect(new FormData(container.querySelector('form')!).get('plan')).toBe('b');
   expect(radios[1].closest('[data-choice-card]')?.getAttribute('data-selected')).toBe('true');
  });
 }
 it('supports multiple independent values, native form submission and reset',()=>{
  const C=compile(CHOICEBOX_COMPONENT,'Choicebox'),changed=vi.fn();
  const {container}=render(<form><C items={[{label:'A',value:'a'},{label:'B',value:'b'}]} selectionMode="multiple" defaultValue="a" name="features" onValueChange={changed}/></form>);
  fireEvent.click(screen.getByText('B'));
  expect(changed).toHaveBeenLastCalledWith(['a','b']);
  expect(new FormData(container.querySelector('form')!).getAll('features')).toEqual(['a','b']);
  fireEvent.click(screen.getByText('A'));
  expect(changed).toHaveBeenLastCalledWith(['b']);
  fireEvent.reset(container.querySelector('form')!);
  expect((screen.getAllByRole('checkbox') as HTMLInputElement[]).map(x=>x.checked)).toEqual([true,false]);
 });
 it('renders inline complement and descriptive content with accessible association',()=>{
  const Inline=compile(CHOICEBOX_INLINE_COMPONENT,'ChoiceboxInline');
  const Desc=compile(CHOICEBOX_DESCRIPTION_COMPONENT,'ChoiceboxDescription');
  const {unmount}=render(<Inline/>);
  expect(screen.getByText('$12 / month')).toBeTruthy();
  expect(screen.getByRole('radio',{name:'Monthly'}).getAttribute('aria-describedby')).toBeTruthy();
  unmount();
  render(<Desc/>);
  expect(screen.getByText('Collaborate with up to 10 members.')).toBeTruthy();
  const selected=screen.getByRole('radio',{name:'Team'}) as HTMLInputElement;
  expect(selected.checked).toBe(true);
  expect(document.getElementById(selected.getAttribute('aria-describedby')!)?.textContent).toBe('Collaborate with up to 10 members.');
 });
});
