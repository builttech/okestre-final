import {updateVariantStyleInCode} from '../generation/generator-styles';
import {it,expect} from 'vitest';
import {projectInteractiveSource} from './interactive-source';
import {buildSourceExport} from './source-export';
import {stateOptions} from '../variants/state-options';
import fs from 'node:fs/promises';
import path from 'node:path';

it('offers pairs only for existing states of this variant',()=>{
 const options=stateOptions([{parentVariant:'base',interactionType:'hover'},{parentVariant:'base',interactionType:'selected'},{parentVariant:'other',interactionType:'active'}],'base');
 expect(options.filter(o=>o.label.includes('+'))).toEqual([{label:'Hover + Selected',type:'hover-and-selected'}]);
 expect(options.length).toBe(13);
});
it('projects visual states once across root and child on delivery',async()=>{
 const files:Record<string,string>={'app/layout.tsx':'export default function Layout({children}:{children:React.ReactNode}){return <html lang="pt-BR"><body>{children}</body></html>}'};
 let imports='',body='';
 for(const [name,states,child] of [
  ['Pick','hover selected hover-and-selected','Pick'],
  ['Box','checked','<input type="checkbox"/>'],
  ['Entry','filled invalid read-only','<input type="email"/>'],
  ['Within','focus-within','<input/>'],
  ['VisibleKey','focus-visible','<button>Key</button>'],
  ['Disclosure','expanded','Expand'],
  ['Popup','open','<details><summary>Open</summary>Contents</details>']
 ]){
  const config=[{name:'default',label:'Default',isPrimary:true,x:0,y:0},...states.split(' ').map((type,i)=>({name:'default-'+type,label:type,interactionType:type,parentVariant:'default',x:0,y:100*(i+1)}))];
  const file='components/'+name+'.tsx';
  files[file]=`'use client';
import React from 'react';
const variantConfig=${JSON.stringify(config)};
export default function ${name}({initialVariant='default'}:{initialVariant?:string}){
 return <div data-id="${name}" data-variant={initialVariant} tabIndex={0}><span data-id="label" style={{color:initialVariant==='default'?'black':'red'}}>${child}</span></div>
}`;
  const projected=projectInteractiveSource(file,files[file]);
  expect(projected).toContain('data-ok-state-scope');
  expect(projectInteractiveSource(file,projected)).toBe(projected);
  imports+="import "+name+" from '@/components/"+name+"';\n";
  body+='<'+name+'/>'+(name==='Pick'?'<Pick/>':'');
 }
 if(process.env.STATES_CANVAS){
  const saved=await fs.readFile(path.resolve('../states-proof/canvas.tsx'),'utf8');
  const edited=updateVariantStyleInCode(saved,'rule-label','default-hover-and-selected',{color:'rgb(10, 90, 230)'});
  expect(edited).toContain('10, 90, 230');
  files['components/RuleCard.tsx']=edited;
  imports+="import RuleCard from '@/components/RuleCard';\n";
  body+='<RuleCard/>';
 }
 files['app/page.tsx']="'use client';\nimport React from 'react';\n"+imports+'export default function Page(){return <main data-id="page">'+body+'</main>}';
 const built=await buildSourceExport(files,{name:'States',runtimeRange:'^0.0.32'});
 expect(built.files['components/Pick.tsx']).toContain('__useOkStates');
 if(process.env.STATES_FIXTURE){
  const dest=path.resolve('../states-proof');
  await fs.mkdir(dest,{recursive:true});
  await fs.writeFile(path.join(dest,'fixture.json'),JSON.stringify(files));
  for(const [key,content] of Object.entries(built.files)){
   const filename=path.join(dest,'app',key);
   await fs.mkdir(path.dirname(filename),{recursive:true});
   await fs.writeFile(filename,content);
  }
 }
});
