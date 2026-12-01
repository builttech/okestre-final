// @vitest-environment jsdom
import React from 'react';
import { describe,it,expect,afterEach,vi } from 'vitest';
import { render,screen,fireEvent,cleanup } from '@testing-library/react';
import { compileCodeComponent } from '@/canvas/code-component-runtime';
import { InMemoryProjectFS,createEmptyProject,syncBuiltInCodeComponents } from './project-fs';
import { RADIO_COMPONENT,BEFORE_FOCUS_RADIO_COMPONENT } from './default-code-components/Radio';
import { CHECKBOX_COMPONENT,BEFORE_FOCUS_CHECKBOX_COMPONENT } from './default-code-components/Checkbox';
import { CHOICEBOX_COMPONENT,CHOICEBOX_INLINE_COMPONENT,CHOICEBOX_DESCRIPTION_COMPONENT,BEFORE_FOCUS_CHOICEBOX_COMPONENT } from './default-code-components/Choicebox';
import { BUTTON_ELEMENT_COMPONENT,BUTTON_OUTLINE_COMPONENT,BUTTON_GHOST_COMPONENT,BUTTON_SOFT_COMPONENT } from './default-code-components/ButtonElement';
import { INPUT_TEXT_COMPONENT,BEFORE_FOCUS_INPUT_TEXT_COMPONENT } from './default-code-components/InputText';
afterEach(()=>{cleanup();vi.restoreAllMocks();});
const Radio=compileCodeComponent(RADIO_COMPONENT,'Radio',{previewMode:true,skipCache:true})!;
const Checkbox=compileCodeComponent(CHECKBOX_COMPONENT,'Checkbox',{previewMode:true,skipCache:true})!;
function focus(input:HTMLElement,keyboard:boolean){
 const matches=input.matches.bind(input);
 vi.spyOn(input,'matches').mockImplementation(s=>s===':focus-visible'?keyboard:matches(s));
 fireEvent.focus(input);
}
function rings(root:HTMLElement){
 return Array.from(root.querySelectorAll<HTMLElement>('[style]')).filter(el=>el.style.outline.includes('var(--border-hairline-width)'));
}
describe('subtle native focus',()=>{
 for(const [tag,Component,role] of [['Radio',Radio,'radio'],['Checkbox',Checkbox,'checkbox']] as const){
  it(tag+' uses a single thin keyboard-only ring',()=>{
   const {container}=render(<Component/>);
   const input=screen.getByRole(role);
   focus(input,false);expect(rings(container)).toHaveLength(0);
   fireEvent.blur(input);focus(input,true);
   expect(rings(container)).toHaveLength(1);
   expect(rings(container)[0].style.outlineOffset).toBe('var(--space-px)');
   fireEvent.blur(input);expect(rings(container)).toHaveLength(0);
  });
 }
 for(const [tag,code] of Object.entries({Choicebox:CHOICEBOX_COMPONENT,ChoiceboxInline:CHOICEBOX_INLINE_COMPONENT,ChoiceboxDescription:CHOICEBOX_DESCRIPTION_COMPONENT})){
  for(const selectionMode of ['single','multiple']){
   it(tag+' '+selectionMode+' focuses only the parent card',()=>{
    const C=compileCodeComponent(code,tag,{previewMode:true,skipCache:true,extraModules:{'@/components/Radio':{default:Radio},'@/components/Checkbox':{default:Checkbox}}})!;
    const {container}=render(<C selectionMode={selectionMode}/>);
    const input=screen.getAllByRole(selectionMode==='single'?'radio':'checkbox')[0];
    focus(input,false);expect(rings(container)).toHaveLength(0);
    fireEvent.blur(input);focus(input,true);
    const active=rings(container);
    expect(active).toHaveLength(1);
    expect(active[0].hasAttribute('data-choice-card')).toBe(true);
    fireEvent.blur(input);expect(rings(container)).toHaveLength(0);
   });
  }
 }
 for(const [tag,code] of Object.entries({ButtonElement:BUTTON_ELEMENT_COMPONENT,ButtonOutline:BUTTON_OUTLINE_COMPONENT,ButtonGhost:BUTTON_GHOST_COMPONENT,ButtonSoft:BUTTON_SOFT_COMPONENT})){
  it(tag+' has a thin focus ring and no mouse ring',()=>{
   const C=compileCodeComponent(code,tag,{previewMode:true,skipCache:true})!;
   const {container}=render(<C/>);
   const button=screen.getByRole('button');
   focus(button,false);expect(rings(container)).toHaveLength(0);
   fireEvent.blur(button);focus(button,true);
   expect(rings(container)).toHaveLength(1);
   fireEvent.blur(button);expect(rings(container)).toHaveLength(0);
  });
 }
 it('reduces field halo without removing focus and migrates only known native templates',()=>{
  expect(INPUT_TEXT_COMPONENT).toContain('0 0 0 var(--border-hairline-width) color-mix(in srgb, var(--color-focus) 40%, transparent)');
  const fs=new InMemoryProjectFS(createEmptyProject());
  for(const [tag,old,updated] of [['Radio',BEFORE_FOCUS_RADIO_COMPONENT,RADIO_COMPONENT],['Checkbox',BEFORE_FOCUS_CHECKBOX_COMPONENT,CHECKBOX_COMPONENT],['Choicebox',BEFORE_FOCUS_CHOICEBOX_COMPONENT,CHOICEBOX_COMPONENT],['InputText',BEFORE_FOCUS_INPUT_TEXT_COMPONENT,INPUT_TEXT_COMPONENT]]){
   const file='components/'+tag+'.tsx';
   fs.writeFile(file,old);syncBuiltInCodeComponents(fs);expect(fs.readFile(file)).toBe(updated);
   fs.writeFile(file,old+'\n// custom');syncBuiltInCodeComponents(fs);expect(fs.readFile(file)).toBe(old+'\n// custom');
  }
 });
});
