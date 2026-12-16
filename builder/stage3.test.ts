import {it,expect} from 'vitest';
import {projectInteractiveSource} from './interactive-source';
import {ACTION_REGISTRY_SOURCE} from './business-actions';
import {buildSourceExport} from './source-export';
import {buildCreatedMaster} from '../generation/create-component-gen';
import {parse} from '@babel/parser';

const wrap=(jsx:string)=>"'use client'; export default function Page(){return "+jsx+"}";
const project=(jsx:string)=>projectInteractiveSource('app/page.tsx',wrap(jsx));
it('emits a native generated master with its own identity and forwards instance attributes',()=>{
 const result=buildCreatedMaster({name:'Card',props:[],layout:[{tag:'span',text:'Item'}]});
 if('error' in result)throw Error(result.error);
 expect(result.masterCode).toContain('data-id="card-root" {...rest} data-mroot="card-root"');
 expect(result.masterCode).toContain('...style');
});
it.each(['<button data-id="a" onClick={save}/>','<a href="/" data-id="a" onClick={go}/>','<div data-id="a" onKeyDown={key} onClick={save}/>','<div data-id="a" role="textbox" onClick={save}/>','<div onClick={save}/>','<Widget data-id="a" onClick={save}/>'])('preserves authored and native semantics %s',jsx=>expect(project(jsx)).toBe(wrap(jsx)));
it('projects once and respects explicit tab order and roles',()=>{
 const output=project('<div role="tab" tabIndex={-1} data-id="a" onClick={go}/>');
 expect(output).toContain('onKeyDown=');
 expect(output.match(/tabIndex=/g)).toHaveLength(1);
 expect(projectInteractiveSource('app/page.tsx',output)).toBe(output);
});
it('keeps the directive before the motion import and preserves nested handlers',()=>{
 const output=project('<div data-id="a" onTap={tap}><span data-id="b" onClick={click}>X</span></div>');
 expect(output).toContain('<__RvInteractionMotion.div');
 expect(output).toContain('onTap={tap}');
 expect(output).toContain('onClick={click}');
 expect(parse(output,{sourceType:'module',plugins:['typescript','jsx']}).program.directives[0].value.value).toBe('use client');
});
it('synchronizes exclusive variant state after hook overrides without touching the saved source',()=>{
 const input=wrap('<div/>').replace('return', "const [variant,setVariant]=useState(initialVariant);const rules=useRevymeLogicProps();initialVariant=rules.value;return");
 const output=projectInteractiveSource('components/Card.tsx',input);
 expect(output.indexOf('/* @okestre-exclusive:start */')).toBeGreaterThan(output.indexOf('initialVariant=rules.value'));
 expect(output).toContain('rules.exclusive');
 expect(input).not.toContain('@okestre-exclusive');
});

const files:Record<string,string>={
 'components/__RevymeComponentLogicV2.tsx':COMPONENT_LOGIC_RUNTIME,
 'integrations/actions.ts':ACTION_REGISTRY_SOURCE,
 'components/Owned.tsx':`'use client';
 import {useRevymeComponentLogic} from '@/components/__RevymeComponentLogicV2';
 export default function Owned({label}:{label:string}){
  const scope=useRevymeComponentLogic([{id:'select',sourceId:'pick',trigger:'click',match:'all',conditions:[],actions:[{targetId:'note',kind:'hide',value:''}],otherwise:[]}]);
  return <section data-revyme-logic-scope={scope}><div data-id="choice" data-revyme-logic-id="pick">{label}</div><span data-revyme-logic-id="note">{label} note</span></section>;
 }`,
 'app/layout.tsx':"import './globals.css';export default function Layout({children}:{children:React.ReactNode}){return <html lang='pt-BR'><body>{children}</body></html>}",
 'app/globals.css':'body{margin:0;font:16px Arial} [role=button]:focus-visible{outline:2px solid blue}',
 'app/page.tsx':`import Pair from '@/components/Pair';import Owned from '@/components/Owned';import Link from 'next/link';export default function Page(){return <main><Pair/><Owned label="Alpha"/><Owned label="Beta"/><Link href="/other">Next</Link></main>}`,
 'app/other/page.tsx':"export default function Other(){return <main>Destination</main>}",
 'components/Pair.tsx':`'use client';
 import Card from '@/components/Card';
 import Choice from '@/components/Choice';
 import LogicTab from '@/components/LogicTab';
 import SavedChoice from '@/components/SavedChoice';
 export default function Pair(){return <section><Card data-id="first" label="First" style={{width:150}} data-responsive='{"_bp":[480,768],"480":{"initialVariant":"compact"},"768":{"initialVariant":"tablet"}}'/><Card data-id="second" label="Second" style={{width:180}}/><nav><Choice label="One"/><Choice label="Two"/></nav><nav><Choice label="Three"/><Choice label="Four"/></nav><nav><LogicTab label="TabA" initialVariant="selected"/><LogicTab label="TabB"/><LogicTab label="TabC"/></nav><section><SavedChoice label="ModelA"/><SavedChoice label="ModelB"/></section></section>}`,
 'components/LogicTab.tsx':`'use client';
 import {useState,useEffect} from 'react';
 import {motion,LayoutGroup} from 'framer-motion';
 import {useRevymeLogicProps} from '@/components/__RevymeComponentLogicV2';
 export const variantConfig=[{name:'base'},{name:'selected',interactionType:'active',parentVariant:'base'}];
 export default function LogicTab({initialVariant='base',label}:{initialVariant?:string;label:string}){
 const [variant,setVariant]=useState(initialVariant);
 const _logic=useRevymeLogicProps(['initialVariant'],undefined);
 initialVariant=_logic.read('initialVariant',initialVariant);
 return <LayoutGroup><motion.div data-id="logic-root" ref={_logic.ref} onTap={()=>{
 const _n=variant==='base'?'selected':variant==='selected'?'base':null;
 if(_n)setVariant(_n);
 }}><span>{label} {variant}</span></motion.div></LayoutGroup>}`,
 'components/Choice.tsx':`'use client';
 import {useState} from 'react';
 import {motion} from 'framer-motion';
 import {withResponsiveProps} from '@revyme/runtime';
 export const variantConfig=[{name:'base'},{name:'selected',interactionType:'active',parentVariant:'base'}];
 function Choice({label,initialVariant='base',style}:{label:string;initialVariant?:string;style?:React.CSSProperties}){
 const [variant,setVariant]=useState(initialVariant);
 return <motion.div data-id="choice-root" style={{...style}} onTap={()=>setVariant(variant==='base'?'selected':'base')}>{label} {variant}</motion.div>}
 export default withResponsiveProps(Choice);`,
 'components/Card.tsx':`'use client';
 import {useState,useEffect} from 'react';
 import {withResponsiveProps} from '@revyme/runtime';
 export const variantConfig=[{name:'default'},{name:'open'},{name:'compact'},{name:'tablet'}];
 function Card({style,label,initialVariant='default'}:{style?:React.CSSProperties;label:string;initialVariant?:string}){
 const [variant,setVariant]=useState(initialVariant);
 useEffect(()=>{setVariant(initialVariant)},[initialVariant]);
 return <div data-id="master-root" style={{display:'flex',flexDirection:'column',...style}}>
 <div data-id="toggle" onTap={()=>setVariant(v=>v==='open'?initialVariant:'open')}>{label}</div>
 <span data-id="state">{variant}</span>
 <span data-id="panel" style={{display:variant==='open'?'flex':'none'}}>Details</span>
 <span data-id="close" onClick={()=>setVariant(initialVariant)}>Close</span>
 </div>}
 export default withResponsiveProps(Card);`
};
// Older exports already contain the registry and ref but still have a toggle.
files['components/SavedChoice.tsx']=projectInteractiveSource('components/SavedChoice.tsx',
 files['components/Choice.tsx'].replace(/motion\.div/g,'motion.button')).replace('if(__rvActiveParents.has(variant))return;','');
it('exports two nested instances with independent state, responsive inputs and keyboard triggers',async()=>{
 const before=JSON.stringify(files);
 const result=await buildSourceExport(files,{name:'Interaction parity',runtimeRange:'0.0.32'});
 expect(JSON.stringify(files)).toBe(before);
 const card=result.files['components/Card.tsx'];
 expect(card).not.toContain('__rvActiveOwners');
 const choice=result.files['components/Choice.tsx'];
 expect(choice).toContain('__rvActiveOwners');
 expect(projectInteractiveSource('components/Choice.tsx',choice).match(/const __rvActiveOwners/g)).toHaveLength(1);
 expect(card).toContain('data-mroot');
 expect(card).toContain('onKeyDown');
 expect(result.files['components/Pair.tsx']).toContain('data-responsive');
 if(process.env.STAGE3_FIXTURE){
  const fs=await import('node:fs/promises');
  const path=await import('node:path');
  const out=path.resolve(process.cwd(),'.stage3-proof');
  await fs.mkdir(out,{recursive:true});
  await fs.writeFile(path.join(out,'fixture.json'),before);
  for(const [file,source] of Object.entries(result.files)){
   const dest=path.join(out,file);
   await fs.mkdir(path.dirname(dest),{recursive:true});await fs.writeFile(dest,source);
  }
 }
},30000);
import {buildRouteTable,resolveRoute} from '../../preview-sandbox/router';
it('prefers the editable client page, resolves independent pages and ignores orphan wrappers',()=>{
 const routes=buildRouteTable(new Map([
  ['app/page.tsx','export default function Home(){return <main/>}'],
  ['app/help/page.tsx',"import PageClient from './page.client'"],
  ['app/help/page.client.tsx','export default function Help(){return <main/>}'],
  ['app/gone/page.tsx',"import PageClient from './page.client'"],
 ]));
 expect(routes).toHaveLength(2);
 expect(resolveRoute(routes,'/')?.pageFile).toBe('app/page.tsx');
 expect(resolveRoute(routes,'/help')?.pageFile).toBe('app/help/page.client.tsx');
 expect(resolveRoute(routes,'/gone')).toBeNull();
});
import {COMPONENT_LOGIC_RUNTIME} from '../generation/component-logic-runtime';
import ts from 'typescript';
it('isolates keyboard activation of delegated rules across owners, remounts and cleanup',async()=>{
 const projected=projectInteractiveSource('components/__RevymeComponentLogicV2.tsx',COMPONENT_LOGIC_RUNTIME);
 expect(projectInteractiveSource('components/__RevymeComponentLogicV2.tsx',projected)).toBe(projected);
 const runtime:Record<string,Function>={};
 const js=ts.transpileModule(projected,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.React}}).outputText;
 new Function('require','exports',js)(()=>({actions:{}}),runtime);
 const wrapper=document.createElement('main');
 const markup='<section data-revyme-logic-scope="owner"><div data-revyme-logic-id="a">Item</div><button data-revyme-logic-id="b">Next</button></section>';
 wrapper.innerHTML=markup+markup;document.body.append(wrapper);
 const [left,right]=Array.from(wrapper.querySelectorAll('section'));
 const rules=['a','b'].map(sourceId=>({id:sourceId,sourceId,trigger:'click',match:'all',conditions:[],actions:[],otherwise:[]}));
 const clean=[left,right].map(el=>runtime.mountComponentLogic(el,rules,{}));
 const hits=[0,0];[left,right].forEach((el,i)=>el.addEventListener('click',()=>hits[i]++));
 const press=(el:Element,key:string)=>{for(const type of ['keydown','keyup'])el.dispatchEvent(new KeyboardEvent(type,{key,bubbles:true,cancelable:true}));};
 try{
  expect(left.querySelector('button')!.hasAttribute('role')).toBe(false);
  expect(left.firstElementChild!.getAttribute('role')).toBe('button');
  press(left.firstElementChild!,'Enter');press(right.firstElementChild!,' ');
  expect(hits).toEqual([1,1]);
  left.firstElementChild!.setAttribute('aria-disabled','true');press(left.firstElementChild!,'Enter');
  expect(hits).toEqual([1,1]);
  left.innerHTML='<div data-revyme-logic-id="a">New</div>';await Promise.resolve();
  press(left.firstElementChild!,' ');expect(hits).toEqual([2,1]);
 }finally{clean.forEach(dispose=>dispose());wrapper.remove();}
 expect(left.firstElementChild!.hasAttribute('tabindex')).toBe(false);
 press(left.firstElementChild!,'Enter');expect(hits).toEqual([2,1]);
});
