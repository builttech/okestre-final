// @vitest-environment jsdom
import React from 'react';
import {render,fireEvent,cleanup} from '@testing-library/react';
import {it,expect,afterEach,vi} from 'vitest';
import ts from 'typescript';
import fs from 'node:fs';
import path from 'node:path';
import {renderToStaticMarkup} from 'react-dom/server';
import {DEFAULT_DESIGN_PRESETS_CSS} from './default-presets';
import {FIELD_BORDER_HELPER,refineInputBorders} from './input-border-style';
import {compileCodeComponent} from '@/canvas/code-component-runtime';
import {InMemoryProjectFS,createEmptyProject,syncBuiltInCodeComponents} from './project-fs';
import {INPUT_TEXT_COMPONENT,BEFORE_FIELD_BORDER_INPUT_TEXT_COMPONENT} from './default-code-components/InputText';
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
const normalize=new Function(ts.transpile(FIELD_BORDER_HELPER)+'\nreturn __okestreFieldBorder;')();
afterEach(cleanup);
it('normalizes all four outline sides, prevents the native inset bevel and preserves color overrides',()=>{
 const s=normalize({border:'var(--border-hairline-width) solid var(--color-border)',borderBottom:undefined,borderRadius:'var(--radius-control)',borderColor:'var(--color-error)'},true);
 expect(s).toEqual({borderWidth:'var(--border-hairline-width)',borderStyle:'solid',borderColor:'var(--color-error)',borderRadius:'var(--radius-control)',appearance:'none',WebkitAppearance:'none'});
});
it('keeps the intentional underline and the internal phone separator',()=>{
 const s=normalize({border:'none',borderBottom:'1.5px solid var(--color-info)'},true);
 expect(s.borderWidth).toBe('0 0 1.5px 0');expect(s.borderStyle).toBe('none none solid none');expect(s.borderColor).toBe('currentColor currentColor var(--color-info) currentColor');
 const separator=normalize({border:'none',borderRight:'1px solid var(--color-border)'},false);
 expect(separator.borderWidth).toBe('0 var(--border-hairline-width) 0 0');
 expect(separator.borderStyle).toBe('none solid none none');
});
for(const [tag,source] of Object.entries(sources)){
 it(tag+' renders native controls without browser bevel and survives appearance changes',()=>{
  expect(refineInputBorders(source)).toBe(source);
  const Select=compileCodeComponent(INPUT_SELECT_COMPONENT,'InputSelect',{previewMode:true,skipCache:true});
  const C=compileCodeComponent(source,tag,{previewMode:true,skipCache:true,extraModules:{'@/components/InputSelect':{default:Select}}})!;
  const error=vi.spyOn(console,'error').mockImplementation(()=>{});
  try{
   const {container,rerender}=render(<C appearance="outline"/>);
   const verify=()=>{
    const fields=Array.from(container.querySelectorAll<HTMLElement>('input:not([type=hidden]),textarea,button,select'));
    expect(container.querySelector('input,textarea,button,select,[role="combobox"]')).toBeTruthy();
    for(const el of fields.filter(el=>el.hasAttribute('style')))expect(tag==='InputCounter'&&el instanceof HTMLInputElement?['none','textfield']:['none']).toContain(el.style.appearance);
   };
   verify();rerender(<C appearance="underline"/>);verify();rerender(<C appearance="soft" error/>);verify();rerender(<C appearance="outline"/>);verify();
   expect(error.mock.calls.map(args=>args.join(' ')).filter(s=>s.includes('conflicting property')&&s.includes('border'))).toEqual([]);
  }finally{error.mockRestore();}
 });
}
it('preserves the original input DOM and value during focus, blur and variant changes',()=>{
 const C=compileCodeComponent(INPUT_TEXT_COMPONENT,'InputText',{previewMode:true,skipCache:true})!;
 const {container,rerender}=render(<C appearance="outline"/>);
 const field=container.querySelector('input')!;
 fireEvent.change(field,{target:{value:'Teste'}});fireEvent.focus(field);fireEvent.blur(field);
 rerender(<C appearance="underline"/>);rerender(<C appearance="outline" error/>);
 expect(container.querySelector('input')).toBe(field);expect(field.value).toBe('Teste');
 expect(field.style.appearance).toBe('none');
});
it('updates only exact previously shipped field masters',()=>{
 const fs=new InMemoryProjectFS(createEmptyProject()),path='components/InputText.tsx';
 fs.writeFile(path,BEFORE_FIELD_BORDER_INPUT_TEXT_COMPONENT);syncBuiltInCodeComponents(fs);expect(fs.readFile(path)).toBe(INPUT_TEXT_COMPONENT);
 fs.writeFile(path,BEFORE_FIELD_BORDER_INPUT_TEXT_COMPONENT+'\n// custom');syncBuiltInCodeComponents(fs);expect(fs.readFile(path)).toBe(BEFORE_FIELD_BORDER_INPUT_TEXT_COMPONENT+'\n// custom');
});

it('exports the native InputText appearances for computed-style browser verification',()=>{
 const C=compileCodeComponent(INPUT_TEXT_COMPONENT,'InputText',{previewMode:true,skipCache:true})!;
 const markup=['outline','soft','underline'].map(appearance=>'<section data-field-case="'+appearance+'">'+renderToStaticMarkup(<C appearance={appearance} label="Label" placeholder="Digite aqui..." style={{width:300}}/>)+'</section>').join('');
 const target=path.resolve(process.cwd(),'../input-border-review.html');
 fs.writeFileSync(target,'<!doctype html><html><head><meta charset="utf-8"><style>'+DEFAULT_DESIGN_PRESETS_CSS+'\nbody{padding:24px;background:var(--color-surface);color:var(--color-text)}section{margin-bottom:24px}</style></head><body>'+markup+'</body></html>');
});
