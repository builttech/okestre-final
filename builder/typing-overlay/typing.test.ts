import {InMemoryProjectFS,createDefaultProject,installBuiltInCodeComponent} from './project-fs';
import {syncImports} from '../mutation/mutation-queue';
import {it,expect} from 'vitest';
import {createOverlayInCode,updateOverlayTriggerInCode} from '../generation/overlay-gen';
import {parseOverlayTriggerCalls} from '../parsing/overlay-parser';
import {projectInteractiveSource} from './interactive-source';
import {buildSourceExport} from './source-export';
import {defaultTyping} from '@/editor/tools/TypingControls';

it('retains settings and shares typing projection across preview and export',async()=>{
 let code="'use client';\nimport React from 'react';\nexport default function Page(){\n  return (\n    <div data-id=\"root\"><input data-id=\"prompt\" aria-label=\"Prompt\"/><textarea data-id=\"other\" aria-label=\"Other\"/><input data-id=\"action\" aria-label=\"Action\"/><button data-id=\"outside\">Outside</button></div>\n  );\n}";
 for(const triggerId of ['prompt','other','action']){
  const targetId='overlay-'+triggerId+'-1';
  const cfg={targetId,trigger:'click' as const,dismiss:'outside' as const};
  code=createOverlayInCode(code,triggerId,targetId,{type:triggerId==='prompt'?'fixed':'relative',nativeSurface:triggerId!=='other',triggerId,side:'bottom',align:'center',offsetX:0,offsetY:10},cfg,triggerId==='action'?{styles:{},inner:'<button type="button" data-id="run" onClick={()=>document.title="done"}>Run</button>'}:undefined);
  const typing=triggerId==='prompt'?defaultTyping:encodeURIComponent(JSON.stringify({chars:'#$',action:triggerId==='action',filter:false,items:'Alpha\nBeta'}));
  code=updateOverlayTriggerInCode(code,triggerId,{...cfg,trigger:'typing',typing});
  expect(parseOverlayTriggerCalls(code).find(t=>t.triggerId===triggerId)?.config.typing).toBe(typing);
  expect(updateOverlayTriggerInCode(code,triggerId,cfg)).toContain('"trigger":"click"');
 }
 code=syncImports(code);
 const files={'app/layout.tsx':'export default function Layout({children}:{children:React.ReactNode}){return <html lang="pt-BR"><body>{children}</body></html>}', 'app/page.tsx':code};
 const preview=projectInteractiveSource('app/page.tsx',code);
 expect(preview.match(/=>__okTyping\(/g)).toHaveLength(3);
 const built=await buildSourceExport(files,{name:'Commands',runtimeRange:'^0.0.32'});
 expect(built.files['app/page.tsx']).toContain('__okTyping');
 if(process.env.TYPING_PROOF){
  const fs=await import('node:fs/promises'),path=await import('node:path');
  const dest=path.resolve('../typing-proof');
  await fs.mkdir(dest,{recursive:true});
  const project=new InMemoryProjectFS(createDefaultProject());
  const components:Record<string,string>={};
  for(const tag of ['InputText','ButtonElement','Checkbox','Textarea','Chip','ButtonOutline']){
   installBuiltInCodeComponent(project,tag);
   const file='components/'+tag+'.tsx';
   const content=project.readFile(file);
   if(!content)throw Error('Missing '+tag);
   components[file]=content;
  }
  await fs.writeFile(path.resolve('../elements-fixture.json'),JSON.stringify(components));
  await fs.writeFile(path.join(dest,'fixture.json'),JSON.stringify(files));
  for(const [key,content] of Object.entries(built.files)){
   const filename=path.join(dest,'app',key);
   await fs.mkdir(path.dirname(filename),{recursive:true});
   await fs.writeFile(filename,content);
  }
 }
});
