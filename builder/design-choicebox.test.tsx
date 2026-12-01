// @vitest-environment jsdom
import React from 'react';
import {afterEach,expect,it,vi} from 'vitest';
import {render,screen,fireEvent,cleanup,act} from '@testing-library/react';
import ts from 'typescript';
import * as runtime from '@revyme/runtime';
import {DESIGN_CHOICEBOX_MASTERS,DESIGN_CHOICEBOX_TAGS} from './design-choicebox';
import {DESIGN_RADIO_COMPONENT} from './design-radio';
import {DESIGN_CHECKBOX_COMPONENT} from './design-checkbox';
import {PREVIOUS_CHOICEBOX_INDICATOR_MASTERS} from './design-choicebox-previous';
import {InMemoryProjectFS,createEmptyProject,installBuiltInCodeComponent,syncBuiltInCodeComponents} from './project-fs';
import {parseComponentInfoFromSource,getComponentRootSize} from '../components/component-registry';
import {parseJSXToNodes} from '../parsing/parser';
import {parseProjectFile} from '../parsing/project-parser';
import {parseVariantConfig} from '../variants/variant-config';
import {parseConnections} from '../variants/connection-config';
import {getToolbarItemConfig} from '@/canvas/drag/toolbar-item-config';
import {parseComponentControlsMeta} from '../components/controls-parser';
import {FIORD_DEFAULT_TOKENS} from './default-presets';
afterEach(cleanup);
const master=(tag:string)=>DESIGN_CHOICEBOX_MASTERS.find(([p])=>p==='components/'+tag+'.tsx')![1];
for(const [id,tag] of Object.entries(DESIGN_CHOICEBOX_TAGS)){
 it(tag+' installs native group and editable option dependency',()=>{
  const fs=new InMemoryProjectFS(createEmptyProject());
  expect(getToolbarItemConfig(id)?.elementType).toBe(tag);
  const path='components/'+tag+'.tsx';expect(installBuiltInCodeComponent(fs,tag)).toBe(true);
  expect(fs.readFile(path)).toBe(master(tag));expect(fs.readFile('components/DesignChoiceOption.tsx')).toBe(master('DesignChoiceOption'));expect(fs.readFile('components/DesignRadio.tsx')).toBe(DESIGN_RADIO_COMPONENT);expect(fs.readFile('components/DesignCheckbox.tsx')).toBe(DESIGN_CHECKBOX_COMPONENT);
  expect(parseComponentControlsMeta(master(tag))).toBeNull();
  const info=parseComponentInfoFromSource(path,master(tag),'group-'+tag)!;
  expect(info.controlsMeta).toBeNull();expect(info.props.map(p=>p.name)).toEqual(expect.arrayContaining(['selectionMode','name','label1','value1','defaultValue']));
  expect(getComponentRootSize(master(tag))).toEqual({width:'320px',height:tag.endsWith('Description')?'220px':'100px'});
  const nodes=parseJSXToNodes(master(tag));const prefix=tag.toLowerCase();
  for(const layer of ['root','option-1','option-2','error'])expect(nodes.has(prefix+'-'+layer),layer).toBe(true);
  if(tag.endsWith('Description'))expect(nodes.has(prefix+'-option-3')).toBe(true);
  fs.writeFile(path,master(tag)+'\n// custom');syncBuiltInCodeComponents(fs);installBuiltInCodeComponent(fs,tag);expect(fs.readFile(path)).toBe(master(tag)+'\n// custom');
 });
}
it('option master has real editable layers, ten variants, connections and valid presets',()=>{
 const code=master('DesignChoiceOption'),nodes=parseJSXToNodes(code);
 for(const layer of ['root','content','title-row','label','detail','description','indicator','radio','checkbox'])expect(nodes.has('designchoiceoption-'+layer),layer).toBe(true);
 expect(parseComponentControlsMeta(code)).toBeNull();
 expect(parseVariantConfig(code)).toHaveLength(10);expect(parseConnections(code)).toHaveLength(10);
 for(const [,source] of DESIGN_CHOICEBOX_MASTERS)for(const [,token] of source.matchAll(/var\(--([a-z0-9-]+)\)/g))expect(FIORD_DEFAULT_TOKENS[token],token).toBeDefined();
});
it('keeps legacy groups and dependencies available',()=>{
 const fs=new InMemoryProjectFS(createEmptyProject());
 installBuiltInCodeComponent(fs,'Choicebox');const old=fs.readFile('components/Choicebox.tsx');
 expect(old).toBeTruthy();expect(fs.readFile('components/Radio.tsx')).toBeTruthy();expect(fs.readFile('components/Checkbox.tsx')).toBeTruthy();
 installBuiltInCodeComponent(fs,'DesignChoicebox');expect(fs.readFile('components/Choicebox.tsx')).toBe(old);
});
const make=(tag:'div'|'span')=>React.forwardRef<any,any>(function Motion({variants,animate,initial,layout,transition,onHoverStart,onHoverEnd,style,...props},ref){
 return React.createElement(tag,{...props,ref,'data-variant':animate?.[1],style:{...style,...variants?.default,...variants?.[animate?.[1]],transition:undefined},onMouseEnter:onHoverStart,onMouseLeave:onHoverEnd});
});
function evaluate(code:string,extra:Record<string,unknown>={}){
 const modules:Record<string,unknown>={react:React,'framer-motion':{motion:{div:make('div'),span:make('span')},LayoutGroup:React.Fragment},'@revyme/runtime':runtime,...extra};
 const exports:Record<string,any>={};
 const js=ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.React,esModuleInterop:true},reportDiagnostics:true});
 expect(js.diagnostics).toEqual([]);
 new Function('require','exports',js.outputText)((name:string)=>{if(!(name in modules))throw Error(name);return modules[name];},exports);return exports.default;
}
const Radio=evaluate(DESIGN_RADIO_COMPONENT),Checkbox=evaluate(DESIGN_CHECKBOX_COMPONENT);
const Option=evaluate(master('DesignChoiceOption'),{'@/components/DesignRadio':{__esModule:true,default:Radio},'@/components/DesignCheckbox':{__esModule:true,default:Checkbox}});
const group=(tag:string)=>evaluate(master(tag),{'@/components/DesignChoiceOption':{__esModule:true,default:Option}});
const input=(role:string,label:string)=>screen.getByRole(role,{name:label}) as HTMLInputElement;
const card=(el:HTMLInputElement)=>el.closest('[data-choice-card]') as HTMLElement;
it('single selection synchronizes visuals, disabled options, independent groups and reset',()=>{
 const C=group('DesignChoicebox'),changed=vi.fn();
 const {container}=render(<form><C name="plan" required onValueChange={changed}/><C name="other" label1="A" label2="B" disabled2/></form>);
 const a=input('radio','Starter'),b=input('radio','Pro'),other=input('radio','A'),off=input('radio','B'),form=container.querySelector('form')!;
 expect(a.checked).toBe(true);expect(b.checked).toBe(false);expect(other.checked).toBe(true);
 fireEvent.mouseEnter(card(b));expect(card(b).dataset.variant).toBe('default-hover');
 fireEvent.click(b);expect(b.checked).toBe(true);expect(a.checked).toBe(false);expect(card(a).dataset.variant).toBe('default');expect(card(b).dataset.variant).toBe('checked');expect(other.checked).toBe(true);
 expect(changed).toHaveBeenCalledExactlyOnceWith('pro');expect(new FormData(form).get('plan')).toBe('pro');
 expect(off.disabled).toBe(true);fireEvent.click(off);expect(off.checked).toBe(false);
 act(()=>form.reset());expect(a.checked).toBe(true);expect(b.checked).toBe(false);
});
it('multiple selection submits values, enforces at least one and resets',()=>{
 const C=group('DesignChoicebox'),changed=vi.fn();
 const {container}=render(<form><C selectionMode="multiple" name="features" defaultValue="" required onValueChange={changed}/></form>);
 const form=container.querySelector('form')!,a=input('checkbox','Starter'),b=input('checkbox','Pro');
 expect(form.checkValidity()).toBe(false);fireEvent.click(a);fireEvent.click(b);expect(form.checkValidity()).toBe(true);
 expect(new FormData(form).getAll('features')).toEqual(['starter','pro']);expect(changed).toHaveBeenLastCalledWith(['starter','pro']);
 fireEvent.click(a);expect(new FormData(form).getAll('features')).toEqual(['pro']);
 act(()=>form.reset());expect(a.checked).toBe(false);expect(b.checked).toBe(false);expect(form.checkValidity()).toBe(false);
});
it('preserves inline and description layouts, controlled values and error accessibility',()=>{
 const Inline=group('DesignChoiceboxInline'),Desc=group('DesignChoiceboxDescription');
 const view=render(<Inline/>);expect(screen.getByText('$12 / month')).toBeTruthy();expect(input('radio','Monthly').checked).toBe(true);
 view.rerender(<Desc value="team" error errorText="Erro"/>);const team=input('radio','Team');expect(team.checked).toBe(true);expect(team.getAttribute('aria-invalid')).toBe('true');expect(document.getElementById(team.getAttribute('aria-describedby')!)?.textContent).toBe('Collaborate with up to 10 members.');
 view.rerender(<Desc value="solo"/>);expect(input('radio','Solo').checked).toBe(true);expect(team.checked).toBe(false);
});

it('reuses the actual Radio and Checkbox masters with only one form input per option',()=>{
 const C=group('DesignChoicebox');const view=render(<form><C name="plan"/></form>);
 const form=view.container.querySelector('form')!;
 expect(form.querySelectorAll('input')).toHaveLength(2);
 const first=card(input('radio','Starter'));
 const radio=first.querySelector('[data-id="designradio-ring"]') as HTMLElement;
 expect(radio.style.borderRadius).toBe('var(--radius-full)');
 expect((first.querySelector('[data-id="designchoiceoption-radio-slot"]') as HTMLElement).style.display).toBe('flex');
 expect((first.querySelector('[data-id="designchoiceoption-checkbox-slot"]') as HTMLElement).style.display).toBe('none');
 view.rerender(<form><C name="plan" selectionMode="multiple"/></form>);
 expect(form.querySelectorAll('input')).toHaveLength(2);
 const check=card(input('checkbox','Starter')).querySelector('[data-id="designcheckbox-box"]') as HTMLElement;
 expect(check.style.borderRadius).toBe('var(--radius-xs)');
 expect(new FormData(form).getAll('plan')).toEqual(['starter']);
});
it('migrates only untouched prior masters and installs missing indicator dependencies',()=>{
 const fs=new InMemoryProjectFS(createEmptyProject());
 for(const [path,previous] of PREVIOUS_CHOICEBOX_INDICATOR_MASTERS)fs.writeFile(path,previous);
 syncBuiltInCodeComponents(fs);
 expect(fs.readFile('components/DesignChoiceOption.tsx')).toBe(master('DesignChoiceOption'));
 expect(fs.readFile('components/DesignRadio.tsx')).toBe(DESIGN_RADIO_COMPONENT);
 expect(fs.readFile('components/DesignCheckbox.tsx')).toBe(DESIGN_CHECKBOX_COMPONENT);
 const [path,previous]=PREVIOUS_CHOICEBOX_INDICATOR_MASTERS[0];
 fs.writeFile(path,previous+'\n// custom');
 syncBuiltInCodeComponents(fs);expect(fs.readFile(path)).toBe(previous+'\n// custom');
});

it('canvas expands each group with exactly one visible indicator and no label overflow',()=>{
 const fs=new InMemoryProjectFS(createEmptyProject());
 for(const tag of Object.values(DESIGN_CHOICEBOX_TAGS)){
  installBuiltInCodeComponent(fs,tag);
  for(const mode of ['single','multiple']){
   fs.writeFile('components/TestChoice.tsx',"import "+tag+" from '@/components/"+tag+"';export default function Page(){return <div data-id=\"page\"><"+tag+" data-id=\"choice\" selectionMode=\""+mode+"\"/></div>}");
   const nodes=parseProjectFile('components/TestChoice.tsx',fs);
   const prefix='choice:'+tag.toLowerCase()+'-option-1:designchoiceoption-';
   expect(nodes.get(prefix+'radio-slot')?.styles.display).toBe(mode==='single'?'flex':'none');
   expect(nodes.get(prefix+'checkbox-slot')?.styles.display).toBe(mode==='multiple'?'flex':'none');
   expect(nodes.get(prefix+'radio-slot')?.styles.overflow).toBe('hidden');
   expect(nodes.get(prefix+'checkbox-slot')?.styles.width).toBe('var(--space-5)');
   expect(nodes.get(prefix+'radio:designradio-content')?.styles.display).toBe('none');
   expect(nodes.get(prefix+'checkbox:designcheckbox-content')?.styles.display).toBe('none');
  }
 }
});
