// @vitest-environment jsdom
import React from 'react';
import {afterEach,describe,it,expect} from 'vitest';
import {render,cleanup,fireEvent,screen} from '@testing-library/react';
import fs from 'node:fs';
import path from 'node:path';
import {compileCodeComponent} from '@/canvas/code-component-runtime';
import {InMemoryProjectFS,createEmptyProject,syncBuiltInCodeComponents} from './project-fs';
import {INPUT_TEXT_COMPONENT,BEFORE_INPUT_INPUT_TEXT_COMPONENT} from './default-code-components/InputText';
import {INPUT_EMAIL_COMPONENT} from './default-code-components/InputEmail';
import {INPUT_PASSWORD_COMPONENT} from './default-code-components/InputPassword';
import {INPUT_SELECT_COMPONENT} from './default-code-components/InputSelect';
import {INPUT_MULTISELECT_COMPONENT} from './default-code-components/InputMultiselect';
import {INPUT_DATE_COMPONENT} from './default-code-components/InputDate';
import {INPUT_TIME_COMPONENT} from './default-code-components/InputTime';
import {INPUT_COUNTER_COMPONENT} from './default-code-components/InputCounter';
import {INPUT_OTP_COMPONENT} from './default-code-components/InputOTP';
import {PHONE_INPUT_COMPONENT} from './default-code-components/PhoneInput';
import {TEXTAREA_COMPONENT} from './default-code-components/Textarea';
import {PROMPT_INPUT_COMPONENT} from './default-code-components/PromptInput';
import {INLINE_EDIT_COMPONENT} from './default-code-components/InlineEdit';
const sources={InputText:INPUT_TEXT_COMPONENT,InputEmail:INPUT_EMAIL_COMPONENT,InputPassword:INPUT_PASSWORD_COMPONENT,InputSelect:INPUT_SELECT_COMPONENT,InputMultiselect:INPUT_MULTISELECT_COMPONENT,InputDate:INPUT_DATE_COMPONENT,InputTime:INPUT_TIME_COMPONENT,InputCounter:INPUT_COUNTER_COMPONENT,InputOTP:INPUT_OTP_COMPONENT,PhoneInput:PHONE_INPUT_COMPONENT,Textarea:TEXTAREA_COMPONENT,PromptInput:PROMPT_INPUT_COMPONENT,InlineEdit:INLINE_EDIT_COMPONENT};
afterEach(cleanup);
describe('native input presets',()=>{
 for(const [tag,source] of Object.entries(sources))it(tag+' compiles, renders, and binds typography and spacing',()=>{
  const Select=compileCodeComponent(INPUT_SELECT_COMPONENT,'InputSelect',{previewMode:true,skipCache:true});
  const C=compileCodeComponent(source,tag,{previewMode:true,skipCache:true,extraModules:{'@/components/InputSelect':{default:Select}}});expect(C).toBeTruthy();
  const {container}=render(<C/>);
  const styles=Array.from(container.querySelectorAll('[style]')).map(el=>el.getAttribute('style')).join('\n');
  expect(styles).toContain('var(--typo-');
  expect(styles).toContain('var(--space-');
  expect(styles).not.toMatch(/\)\d*px/);
  expect(container.querySelector('input,textarea,button,[role="combobox"]')).toBeTruthy();
 });
 it('preserves editing and explicit instance overrides',()=>{
  const C=compileCodeComponent(INPUT_TEXT_COMPONENT,'InputText',{previewMode:true,skipCache:true})!;
  const {container}=render(<C label="Nome" style={{padding:'19px',fontFamily:'serif'}}/>);
  const input=screen.getByRole('textbox');fireEvent.change(input,{target:{value:'Meu nome'}});
  expect((input as HTMLInputElement).value).toBe('Meu nome');
  expect((container.firstElementChild as HTMLElement).style.padding).toBe('19px');
  expect((container.firstElementChild as HTMLElement).style.fontFamily).toBe('serif');
 });
 it('updates only unchanged shipped templates',()=>{
  const project=new InMemoryProjectFS(createEmptyProject());
  project.writeFile('components/InputText.tsx',BEFORE_INPUT_INPUT_TEXT_COMPONENT);
  syncBuiltInCodeComponents(project);
  expect(project.readFile('components/InputText.tsx')).toBe(INPUT_TEXT_COMPONENT);
  project.writeFile('components/InputText.tsx',BEFORE_INPUT_INPUT_TEXT_COMPONENT+'\n// custom');
  syncBuiltInCodeComponents(project);
  expect(project.readFile('components/InputText.tsx')).toBe(BEFORE_INPUT_INPUT_TEXT_COMPONENT+'\n// custom');
 });
 it('exports the tested native templates for browser verification',()=>{
  fs.writeFileSync(path.resolve('..','builder-input-fixtures.json'),JSON.stringify(sources));
 });
});
