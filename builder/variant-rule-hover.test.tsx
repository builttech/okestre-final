import {test,expect} from 'vitest';
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import ts from 'typescript';
import {prepareLogicTarget,ensureExclusiveVariantSync} from '../generation/component-logic';
import {COMPONENT_LOGIC_RUNTIME} from '../generation/component-logic-runtime';
import {generateConnectionCode,type Connection} from './connection-config';

const base=`import React from 'react';
import { motion } from 'motion/react';
export default function Card({initialVariant = 'default'}:{initialVariant?: string}){
 return <motion.div data-id="card" data-variant={initialVariant} variants={{default:{},hover:{},selected:{},selectedHover:{}}} animate={['default', initialVariant]}><input defaultValue="Keep"/></motion.div>;
}`;
const connections:Connection[]=[
 {from:'default',to:'hover',trigger:'mouseEnter'},
 {from:'hover',to:'default',trigger:'mouseLeave'},
 {from:'selected',to:'selectedHover',trigger:'mouseEnter'},
 {from:'selectedHover',to:'selected',trigger:'mouseLeave'}
];
function evaluate(source:string,modules:Record<string,unknown>){
 const exports:Record<string,any>={};
 const output=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;
 new Function('require','exports',output)((id:string)=>{if(!(id in modules))throw Error('Unexpected module: '+id);return modules[id];},exports);
 return exports;
}
// Only the motion adapter is mocked; React, generated component, native page
// click listener, runtime hook and variant handlers execute for real in jsdom.
const MotionDiv=React.forwardRef<HTMLDivElement,any>(function MotionDiv({onHoverStart,onHoverEnd,animate,variants,initial,onTap,onTapStart,...props},ref){
 return <div {...props} ref={ref} onMouseEnter={onHoverStart} onMouseLeave={onHoverEnd}/>;
});
for(const order of ['rules-first','hover-first','legacy'] as const){
 test('page rules and hover coexist: '+order,async()=>{
  const runtime=evaluate(COMPONENT_LOGIC_RUNTIME,{react:React,'@/integrations/actions':{actions:{}}});
  let source=order==='rules-first'?generateConnectionCode(prepareLogicTarget(base),connections):prepareLogicTarget(generateConnectionCode(base,connections));
  if(order==='legacy'){
   // Simulate a saved component with the old generated sync effect.
   source=source.replace(/\/\* @okestre-exclusive:start \*\/[\s\S]*?\/\* @okestre-exclusive:end \*\//g,'');
   source=source.replace(/(const \[variant, setVariant\] = useState\(initialVariant\);)/,'$1\n  useEffect(() => { setVariant(initialVariant); }, [initialVariant]);');
   source=ensureExclusiveVariantSync(source);
  }
  expect(ensureExclusiveVariantSync(source)).toBe(source);
  const Card=evaluate(source,{react:React,'motion/react':{motion:{div:MotionDiv}},'@/components/__RevymeComponentLogicV2':runtime}).default;
  const host=document.createElement('div');host.setAttribute('data-revyme-logic-scope','page');document.body.append(host);
  const root=createRoot(host);let dispose:(()=>void)|undefined;
  try{
   await act(async()=>root.render(<><Card __revymeLogicId="a"/><Card __revymeLogicId="b"/></>));
   const a=host.children[0] as HTMLElement,b=host.children[1] as HTMLElement;
   const rule=(id:string,other:string)=>({id,sourceId:id,trigger:'click',match:'all',conditions:[],actions:[{targetId:id,kind:'variant',value:'selected'},{targetId:other,kind:'variant',value:'default'}],otherwise:[]});
   dispose=runtime.mountComponentLogic(host,[rule('a','b'),rule('b','a')],{});
   const variant=(el:HTMLElement)=>el.getAttribute('data-variant');
   const hover=async(el:HTMLElement,enter:boolean)=>{await act(async()=>el.dispatchEvent(new MouseEvent(enter?'mouseover':'mouseout',{bubbles:true,relatedTarget:document.body})));};
   const click=async(el:HTMLElement)=>{await act(async()=>el.click());};
   expect(variant(a)).toBe('default');expect(variant(b)).toBe('default');
   await hover(a,true);expect(variant(a)).toBe('hover');
   await click(a);expect(variant(a)).toBe('selected');expect(variant(b)).toBe('default');
   await hover(a,false);expect(variant(a)).toBe('selected');
   await hover(a,true);expect(variant(a)).toBe('selectedHover');
   await hover(a,false);expect(variant(a)).toBe('selected');
   await hover(b,true);expect(variant(b)).toBe('hover');
   await click(b);expect(variant(b)).toBe('selected');expect(variant(a)).toBe('default');
   await hover(b,false);expect(variant(b)).toBe('selected');
   await hover(a,true);await click(a);expect(variant(a)).toBe('selected');expect(variant(b)).toBe('default');
   expect(a.querySelector('input')?.value).toBe('Keep');
  }finally{dispose?.();await act(async()=>root.unmount());host.remove();}
 });
}
