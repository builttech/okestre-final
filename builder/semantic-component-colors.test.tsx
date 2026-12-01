// @vitest-environment jsdom
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {it,expect} from 'vitest';
import {parse} from '@babel/parser';
import {compileCodeComponent} from '@/canvas/code-component-runtime';
import {parseComponentControlsMeta} from '../components/controls-parser';
import {readCodeCapabilities} from '../components/code-component-capabilities';
import {bindSemanticComponentColors} from './semantic-component-colors';
import {InMemoryProjectFS,createEmptyProject,installBuiltInCodeComponent,syncBuiltInCodeComponents,listBuiltInCodeComponents} from './project-fs';
import {STATUS_COLORS} from './semantic-colors';
import {parsePresetTokens,updatePresetTokenInCSS} from '../generation/preset-gen';
import * as buttons from './default-code-components/ButtonElement';
import {CHIP_COMPONENT,BEFORE_STATUS_COLORS_CHIP_COMPONENT} from './default-code-components/Chip';
import {INPUT_OTP_COMPONENT} from './default-code-components/InputOTP';
const tones=['info','success','warning','danger','error'];
const buttonSources={ButtonElement:buttons.BUTTON_ELEMENT_COMPONENT,ButtonOutline:buttons.BUTTON_OUTLINE_COMPONENT,ButtonGhost:buttons.BUTTON_GHOST_COMPONENT,ButtonSoft:buttons.BUTTON_SOFT_COMPONENT};
function mount(source:string,tag:string,props:Record<string,unknown>){
 const C=compileCodeComponent(source,tag,{previewMode:true,skipCache:true})!;
 expect(C,tag).toBeTruthy();
 const root=document.createElement('div');
 root.innerHTML=renderToStaticMarkup(React.createElement(C,props));return root;
}
for(const [tag,source] of Object.entries(buttonSources)){
 it(tag+' resolves each tone to its independent editable preset and respects manual overrides',()=>{
  for(const variant of tones){
   const btn=mount(source,tag,{variant}).querySelector('button')!;
   expect([btn.style.color,btn.style.backgroundColor,btn.style.borderColor].join(' ')).toContain('var(--color-'+variant+')');
  }
  const btn=mount(source,tag,{variant:'danger',useCustomColors:true,textColor:'#123456',backgroundColor:'#abcdef',borderColor:'#654321'}).querySelector('button')!;
  expect(btn.style.color).toBe('rgb(18, 52, 86)');
  const meta=readCodeCapabilities(source)!;
  expect(meta.variants.find(v=>v.id==='tone-error')?.props.logicTone).toBe('error');
  expect(meta.variants.find(v=>v.id==='tone-danger')?.props.logicTone).toBe('danger');
 });
}
it('uses semantic references for both Chip solid and soft appearances',()=>{
 for(const variant of tones.slice(0,4)){
  for(const appearance of ['solid','soft','outline']){
   const el=mount(CHIP_COMPONENT,'Chip',{variant,appearance}).firstElementChild as HTMLElement;
   expect(el.getAttribute('style')).toContain('--color-'+variant+')');
  }
 }
});
it('keeps validation Error distinct from selected Danger in OTP and the SDK',()=>{
 expect(INPUT_OTP_COMPONENT).toContain('PALETTES.error.main');
 expect(readCodeCapabilities(INPUT_OTP_COMPONENT)?.variants.find(v=>v.id==='error')?.props.variant).toBe('error');
 const root=mount(INPUT_OTP_COMPONENT,'InputOTP',{variant:'danger',error:true,errorText:'Código inválido'});
 expect(root.innerHTML).toContain('--color-error)');
});
it('upgrades untouched masters only; project edits and colors are preserved',()=>{
 const fs=new InMemoryProjectFS(createEmptyProject());
 const path='components/Chip.tsx';
 fs.writeFile(path,BEFORE_STATUS_COLORS_CHIP_COMPONENT);
 const customCSS=updatePresetTokenInCSS(fs.readFile('app/globals.css')!,'color-danger','#123456');
 fs.writeFile('app/globals.css',customCSS);
 syncBuiltInCodeComponents(fs);
 expect(fs.readFile(path)).toBe(CHIP_COMPONENT);
 expect(parsePresetTokens(fs.readFile('app/globals.css')!).find(t=>t.name==='color-danger')?.value).toBe('#123456');
 fs.writeFile(path,BEFORE_STATUS_COLORS_CHIP_COMPONENT+'\n// custom');
 syncBuiltInCodeComponents(fs);
 expect(fs.readFile(path)).toBe(BEFORE_STATUS_COLORS_CHIP_COMPONENT+'\n// custom');
 expect(parseComponentControlsMeta(CHIP_COMPONENT)).toEqual(parseComponentControlsMeta(BEFORE_STATUS_COLORS_CHIP_COMPONENT));
});
it('audits all registered semantic UI component palettes and real preset references',()=>{
 const fs=new InMemoryProjectFS(createEmptyProject());
 const known=new Set(Object.keys(STATUS_COLORS));
 let checked=0;
 for(const {tag,path} of listBuiltInCodeComponents()){
  if(!/^(?:Alert|Avatar|Badge|Breadcrumb|Button(?:Element|Outline|Ghost|Soft|Icon)|Checkbox|Chip|Choicebox(?:Inline|Description)?|Empty|FileUpload|Input(?:Counter|Date|Email|Multiselect|OTP|Password|Select|Text|Time)|PhoneInput|Textarea|InlineEdit|Link(?:Element)?|Radio|Slider|SpinnerText|StarRating|Switch|Tabs|Toast|Tooltip)$/.test(tag))continue;
  installBuiltInCodeComponent(fs,tag);
  const source=fs.readFile(path)!;
  expect(()=>parse(source,{sourceType:'module',plugins:['typescript','jsx']}),tag).not.toThrow();
  expect(bindSemanticComponentColors(source,tag),tag).toBe(source);
  for(const [,ref] of source.matchAll(/var\(--(color-(?:info|success|warning|danger|error))\)/g))expect(known.has(ref),tag).toBe(true);
  checked++;
 }
 expect(checked).toBeGreaterThanOrEqual(30);
});
