// @vitest-environment jsdom
import React from 'react';
import {it,expect,afterEach} from 'vitest';
import {render,screen,fireEvent,cleanup,waitFor,act} from '@testing-library/react';
import ts from 'typescript';
import {readCodeCapabilities,codeVariantOptions,validateCodeVariant} from '../components/code-component-capabilities';
import {prepareLogicTarget,writeComponentRules,type ComponentRule} from '../generation/component-logic';
import {COMPONENT_LOGIC_RUNTIME} from '../generation/component-logic-runtime';
import {INPUT_OTP_COMPONENT,BEFORE_CAPABILITIES_INPUT_OTP_COMPONENT} from './default-code-components/InputOTP';
import {InMemoryProjectFS,createEmptyProject,syncBuiltInCodeComponents} from './project-fs';
afterEach(cleanup);
function evaluate(code:string,modules:Record<string,unknown>={}){
 const exports:Record<string,any>={};
 const js=ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true},reportDiagnostics:true});
 expect(js.diagnostics).toEqual([]);
 new Function('require','exports',js.outputText)((name:string)=>{if(name==='react')return React;if(name==='@revyme/runtime')return {withResponsiveProps:(c:unknown)=>c};if(name==='@/integrations/actions')return {actions:{}};if(name in modules)return modules[name];throw Error(name);},exports);
 return exports;
}
const runtime=evaluate(COMPONENT_LOGIC_RUNTIME);
const logicModule={'@/components/__RevymeComponentLogicV2':runtime};
const options=()=>codeVariantOptions(INPUT_OTP_COMPONENT)?.map(x=>x.value);
it('discovers explicitly declared code variants, rejects unsupported ids and malformed mappings',()=>{
 expect(options()).toEqual(['default','validating','success','error','disabled']);
 expect(codeVariantOptions('export default function X(){return <div/>}')).toBeNull();
 expect(()=>validateCodeVariant(INPUT_OTP_COMPONENT,'missing')).toThrow();
 expect(()=>readCodeCapabilities('/** @codeCapabilities {"version":1,"variants":[{"id":"a","label":"A","props":{"ref":"x"}}]} */')).toThrow();
 expect(()=>readCodeCapabilities('/** @codeCapabilities {"version":1,"variants":[{"id":"a","label":"A","props":{"label":"a"}},{"id":"b","label":"B","props":{"disabled":true}}]} */')).toThrow();
});
it('binds metadata to existing rule hook idempotently and preserves original native variant behavior',()=>{
 const code=prepareLogicTarget(INPUT_OTP_COMPONENT);
 expect(code).toContain('useRevymeLogicProps');expect(code).toContain('id: "validating"');
 expect(prepareLogicTarget(code)).toBe(code);
 const design="export default function X({initialVariant='default'}){return <div>{initialVariant}</div>}";
 expect(prepareLogicTarget(design)).toContain('initialVariant');
 expect(codeVariantOptions(design)).toBeNull();
});
it('upgrades only untouched OTP templates',()=>{
 const fs=new InMemoryProjectFS(createEmptyProject());fs.writeFile('components/InputOTP.tsx',BEFORE_CAPABILITIES_INPUT_OTP_COMPONENT);
 syncBuiltInCodeComponents(fs);expect(fs.readFile('components/InputOTP.tsx')).toBe(INPUT_OTP_COMPONENT);
 fs.writeFile('components/InputOTP.tsx',BEFORE_CAPABILITIES_INPUT_OTP_COMPONENT+'\n// custom');syncBuiltInCodeComponents(fs);expect(fs.readFile('components/InputOTP.tsx')).toBe(BEFORE_CAPABILITIES_INPUT_OTP_COMPONENT+'\n// custom');
});
const OTP=evaluate(prepareLogicTarget(INPUT_OTP_COMPONENT),logicModule).default;
const slots=(el:HTMLElement)=>Array.from(el.querySelectorAll<HTMLInputElement>('input:not([type=hidden])'));
it('changes OTP variants on one instance, preserves entered value and ignores unknown variant',()=>{
 const {container}=render(<><OTP __revymeLogicId="one"/><OTP __revymeLogicId="two"/></>);
 const a=container.querySelector<HTMLElement>('[data-revyme-logic-id="one"]')!,b=container.querySelector<HTMLElement>('[data-revyme-logic-id="two"]')!;
 fireEvent.paste(slots(a)[0],{clipboardData:{getData:()=> '123456'}});
 const field=a.querySelector<HTMLInputElement>('input[type=hidden]')!;
 const set=(id:string)=>act(()=>a.dispatchEvent(new CustomEvent('revyme:logic-prop',{detail:{prop:'initialVariant',value:id}})));
 set('validating');expect(slots(a).every(i=>i.readOnly)).toBe(true);expect(slots(b).every(i=>!i.readOnly)).toBe(true);
 set('error');expect(a.querySelector('[role=alert]')).toBeTruthy();expect(b.querySelector('[role=alert]')).toBeNull();
 set('missing');expect(a.querySelector('[role=alert]')).toBeTruthy();
 set('disabled');expect(slots(a).every(i=>i.disabled)).toBe(true);
 set('default');expect(slots(a).every(i=>!i.disabled&&!i.readOnly)).toBe(true);expect(a.querySelector('[role=alert]')).toBeNull();
 expect(field.value).toBe('123456');expect(a.querySelector('input[type=hidden]')).toBe(field);
});
it('runs existing saved rule pipeline against aggregate OTP completion without duplicating components',async()=>{
 const rules:ComponentRule[]=[{id:'otp-watch',sourceId:'otp',trigger:'watch',match:'all',conditions:[{nodeId:'otp',fieldName:'',operator:'valid',value:''}],actions:[{targetId:'result',kind:'variant',value:'success'}],otherwise:[{targetId:'result',kind:'variant',value:'error'}]}];
 const page=writeComponentRules("export default function Page(){return <div data-id=\"page\"><OTP data-id=\"otp\"/><OTP data-id=\"result\"/></div>}",rules);
 const Page=evaluate("import React from 'react';import OTP from '@/components/OTP';\n"+page.code,{...logicModule,'@/components/OTP':{__esModule:true,default:OTP}}).default;
 const {container}=render(<Page/>);
 const a=container.querySelector<HTMLElement>('[data-revyme-logic-id="otp"]')!,b=container.querySelector<HTMLElement>('[data-revyme-logic-id="result"]')!;
 const field=a.querySelector<HTMLInputElement>('input[type=hidden]')!;
 expect(field.getAttribute('data-logic-field')).toBe('primary');
 await waitFor(()=>expect(b.querySelector('[role=alert]')).toBeTruthy());
 fireEvent.paste(slots(a)[0],{clipboardData:{getData:()=> '123'}});
 await waitFor(()=>expect(field.getAttribute('data-logic-valid')).toBe('false'));
 expect(b.querySelector('[role=alert]')).toBeTruthy();
 fireEvent.paste(slots(a)[0],{clipboardData:{getData:()=> '123456'}});
 await waitFor(()=>expect(field.getAttribute('data-logic-valid')).toBe('true'));
 await waitFor(()=>expect(b.querySelector('[role=alert]')).toBeNull());
 expect(container.querySelectorAll('[data-revyme-logic-id="otp"]')).toHaveLength(1);
});
