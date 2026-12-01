import {test,expect,vi} from 'vitest';
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {RevymeSplitText} from '@revyme/runtime';
import ts from 'typescript';
import {TEXT_ANIM_PRESETS} from '@/editor/tools/AnimationTool/motion/text-anim-presets';
import {COMPONENT_LOGIC_RUNTIME} from './component-logic-runtime';
import {writeComponentRules,readComponentRules,validateComponentRules,prepareLogicTarget,prepareRuleTextTarget,type ComponentRule} from './component-logic';

const rule:ComponentRule={id:'text',sourceId:'trigger',trigger:'click',match:'all',conditions:[],actions:[{targetId:'button',kind:'setProp',prop:'content',value:'Novo texto',textAnimation:{effect:'Masked Rise'}}],otherwise:[]};
function evaluate(source:string,modules:Record<string,unknown>){
 const exports:Record<string,any>={};const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;
 new Function('require','exports',js)((id:string)=>{if(!(id in modules))throw Error('Unexpected module: '+id);return modules[id];},exports);return exports;
}
const runtime=()=>evaluate(COMPONENT_LOGIC_RUNTIME,{react:React,'@/integrations/actions':{actions:{}}});
const base='import React from "react"; export default function Card({content="Original",title="Title"}:{content?:string;title?:string}){const label=String(content);return <button><svg aria-hidden="true"/><span>{label}</span><strong>{title}</strong></button>}';
test('all 25 native effects round-trip, legacy rules remain valid, and invalid presets fail validation',()=>{
 const source='export default function Page(){return <main><button data-id="trigger"/><Card data-id="button"/></main>}';
 expect(TEXT_ANIM_PRESETS).toHaveLength(26);
 for(const preset of TEXT_ANIM_PRESETS.filter(p=>p.name!=='None')){
  const next={...rule,actions:[{...rule.actions[0],textAnimation:{effect:preset.name}}]};
  expect(readComponentRules(writeComponentRules(source,[next]).code)).toEqual([next]);
 }
 expect(()=>validateComponentRules([{...rule,actions:[{...rule.actions[0],textAnimation:{effect:'slideUp',durationMs:250}}]}])).not.toThrow();
 for(const textAnimation of [{effect:'unknown'},{effect:'None'},{effect:'Fade In',durationMs:20}]){
  expect(()=>validateComponentRules([{...rule,actions:[{...rule.actions[0],textAnimation}]}])).toThrow();
 }
});
test('instruments a derived text binding without changing other text or adding layers; re-saving is idempotent',()=>{
 const source=prepareRuleTextTarget(prepareLogicTarget(base),['content']);
 expect(source).toContain('RevymeSplitText');
 expect(source.match(/<RevymeSplitText\b/g)).toHaveLength(1);
 expect(source).toContain('<strong>{title}</strong>');
 expect(source).toContain('.textSpec(["content"])');
 expect(prepareRuleTextTarget(source,['content'])).toBe(source);
 expect((ts.createSourceFile('card.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX) as ts.SourceFile & {parseDiagnostics:readonly ts.Diagnostic[]}).parseDiagnostics).toHaveLength(0);
});
test('real React + native SplitText: rule clicks replay masked/staggered text and preserve the button and sibling instance',async()=>{
 const logic=runtime();const prepared=prepareRuleTextTarget(prepareLogicTarget(base),['content']);
 const specs:any[]=[];
 function NativeSplit(props:React.ComponentProps<typeof RevymeSplitText>){specs.push(props.spec);return React.createElement(RevymeSplitText,props);}
 const Card=evaluate(prepared,{react:React,'@revyme/runtime':{RevymeSplitText:NativeSplit},'@/components/__RevymeComponentLogicV2':logic}).default;
 const host=document.createElement('main');host.setAttribute('data-revyme-logic-scope','page');document.body.append(host);
 const root=createRoot(host);let dispose:(()=>void)|undefined;
 const secondRule={...rule,id:'second',sourceId:'other',actions:[{...rule.actions[0],value:'Texto diferente',textAnimation:{effect:'Kinetic Pop'}}]};
 try{
  await act(async()=>root.render(React.createElement(React.Fragment,null,React.createElement("button",{"data-revyme-logic-id":"trigger"},"Alterar"),React.createElement("button",{"data-revyme-logic-id":"other"},"Outro"),React.createElement(Card,{__revymeLogicId:"button"}),React.createElement(Card,{__revymeLogicId:"sibling"}))));
  const trigger=host.children[0] as HTMLElement,other=host.children[1] as HTMLElement,button=host.children[2] as HTMLElement,sibling=host.children[3] as HTMLElement,icon=button.querySelector('svg');
  dispose=logic.mountComponentLogic(host,[rule,secondRule],{});
  await act(async()=>trigger.click());
  expect(specs.some(spec=>spec.mask===true&&spec.animationType==='word'&&spec.trigger==='appear'&&spec.y==='110%')).toBe(true);
  expect(button.textContent).toContain('Novo texto');expect(sibling.textContent).toContain('Original');
  const span=button.querySelector('span span');expect(span).not.toBeNull();
  await act(async()=>trigger.click());expect(button.querySelector('span span')).toBe(span);
  await act(async()=>other.click());
  expect(specs.some(spec=>spec.animationType==='character'&&spec.scale===0.68&&spec.transition.type==='spring')).toBe(true);
  expect(button.textContent).toContain('Texto diferente');expect(button.querySelector('span span')).not.toBe(span);
  expect(host.children[2]).toBe(button);expect(button.querySelector('svg')).toBe(icon);
 }finally{dispose?.();await act(async()=>root.unmount());host.remove();}
});
test('native editable input remains intact and reduced motion disables animation',()=>{
 const host=document.createElement('main');host.setAttribute('data-revyme-logic-scope','page');host.innerHTML='<button data-revyme-logic-id="trigger">Alterar</button><input data-revyme-logic-id="button" value="Original">';document.body.append(host);
 const trigger=host.children[0] as HTMLElement,input=host.children[1] as HTMLInputElement;
 const animate=vi.fn(()=>({cancel:vi.fn()}));Object.defineProperty(input,'animate',{value:animate});
 const original=Object.getOwnPropertyDescriptor(window,'matchMedia');Object.defineProperty(window,'matchMedia',{configurable:true,value:vi.fn(()=>({matches:false}))});
 const dispose=runtime().mountComponentLogic(host,[{...rule,actions:[{...rule.actions[0],kind:'setValue',textAnimation:{effect:'Fade In',durationMs:300}}]}],{});
 try{trigger.click();expect(input.value).toBe('Novo texto');expect(animate).toHaveBeenCalledWith([expect.objectContaining({color:'transparent'}),expect.objectContaining({color:expect.any(String)})],expect.objectContaining({duration:300}));
 trigger.click();expect(animate).toHaveBeenCalledTimes(1);input.value='Outro';Object.defineProperty(window,'matchMedia',{configurable:true,value:()=>({matches:true})});trigger.click();expect(input.value).toBe('Novo texto');expect(animate).toHaveBeenCalledTimes(1);
 }finally{dispose();host.remove();if(original)Object.defineProperty(window,'matchMedia',original);else delete (window as any).matchMedia;}
});
