import {it,expect,vi} from 'vitest';
import {buildSourceExport} from './source-export';
import {approveDelivery,checkTypes} from './delivery';
import {visibilityProjection,visibilityRuntime} from './visibility';
import {COMPONENT_LOGIC_RUNTIME} from '../generation/component-logic-runtime';

import {ACTION_REGISTRY_SOURCE} from './business-actions';
const opts={name:'Site',runtimeRange:'^0.0.32'};
const layout='export default function Layout({children}:{children:React.ReactNode}){return <html lang="pt-BR"><body>{children}</body></html>}';
const sample={
 'app/layout.tsx':layout,
 'app/page.tsx':"export const metadata={title:'Teste'};export default function Page(){return <p>Olá</p>}",
};
const valid=async()=>[];
it('preserves configured language, metadata and safe environment names',async()=>{
 const result=await approveDelivery(await buildSourceExport({...sample,'.env.local':'PRIVATE=secret','app/api/form/route.ts':'export function GET(){return Response.json({enabled:!!process.env.PRIVATE})}'},opts),valid);
 expect(result.files['app/layout.tsx']).toContain('pt-BR');
 expect(result.files['app/page.tsx']).toContain('Teste');
 expect(result.files['.env.example']).toContain('PRIVATE=');
 expect(JSON.stringify(result.files)).not.toContain('PRIVATE=secret');
 expect(JSON.parse(result.files['package.json']).dependencies.next).toMatch(/^\d+\.\d+\.\d+$/);
});
it('fails closed on invalid output or unavailable validator',async()=>{
 const out=await buildSourceExport(sample,opts);
 await expect(approveDelivery({...out,failed:['remote']},valid)).rejects.toThrow();
 for(const [path,content] of Object.entries({'app/page.tsx':'<img src="/absent.png"/>','app/globals.css':'body{background:url(/missing.webp)}','next.config.mjs':'export default {typescript:{ignoreBuildErrors:true}}','app/video.tsx':'<video src="blob:temp"/>','app/error.tsx':'import x from "missing-module";','../test':'x'})){
  await expect(approveDelivery({...out,files:{...out.files,[path]:content}},valid)).rejects.toThrow();
 }
 await expect(approveDelivery(out,async()=>[{path:'x.ts',line:1,message:'TS2322'}])).rejects.toThrow('TS2322');
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({})));
 try{await expect(checkTypes(out.files)).rejects.toThrow();}finally{vi.unstubAllGlobals();}
});
const panel=`'use client';
import {useRevymeComponentLogic} from '@/components/__RevymeComponentLogicV2';
export default function Panel(){
 const scope=useRevymeComponentLogic([
 {id:'open',sourceId:'open',trigger:'click',match:'all',conditions:[],actions:[{targetId:'panel',kind:'show',value:''}],otherwise:[]},
 {id:'close',sourceId:'close',trigger:'click',match:'all',conditions:[],actions:[{targetId:'panel',kind:'hide',value:''}],otherwise:[]}
 ]);
 return <section data-revyme-logic-scope={scope}><button data-revyme-logic-id="open">Mostrar</button><button data-revyme-logic-id="close">Ocultar</button>
 {false && <div data-id="panel" data-revyme-logic-id="panel" style={{display:'flex'}}>PanelPrompt</div>}
 {false && <div data-id="other">Unrelated</div>}</section>}`;
it('projects only explicitly addressed static guards and keeps dynamic visibility',()=>{
 const code=visibilityProjection(panel);
 expect(code).toContain('__rvVisible.has("panel")');
 expect(code).toContain('false && <div data-id="other"');
 expect(visibilityProjection(code)).toBe(code);
 expect(visibilityRuntime(COMPONENT_LOGIC_RUNTIME)).toContain('revyme:visibility');
 const dynamic=panel.replace('false &&','enabled &&');
 expect(visibilityProjection(dynamic)).toBe(dynamic);
});
it('checks the generated project and writes isolated proof only when requested',async()=>{
 const files:Record<string,string>={...sample,'components/Panel.tsx':panel,'components/__RevymeComponentLogicV2.tsx':COMPONENT_LOGIC_RUNTIME,
 'integrations/actions.ts':ACTION_REGISTRY_SOURCE,
 'app/page.tsx':"import Panel from '@/components/Panel';export default function Page(){return <main><Panel/><Panel/></main>}"};
 const fs=await import('node:fs/promises');
 const path=await import('node:path');
 if(process.env.STAGE5_REAL){
  const base=path.resolve('../..');
  const tracked=JSON.parse(await fs.readFile(path.join(base,'.okestre/builder-source.json'),'utf8')).files;
  for(const key of Object.keys(tracked)){
   if(!/^(app|components|lib|licenses|messages|integrations|i18n|icons)\//.test(key)||key.includes('..'))continue;
   files[key]=await fs.readFile(path.join(base,'frontend',key),'utf8');
  }
  files['app/prova/page.tsx']="import Panel from '@/components/Panel';export default function Page(){return <main><Panel/><Panel/></main>}";
 }
 const raw=JSON.stringify(files);
 const built=await buildSourceExport(files,opts);
 const out=await approveDelivery(built,valid);
 expect(JSON.stringify(files)).toBe(raw);
 expect(out.files['components/Panel.tsx']).toContain('__rvVisible');
 expect(out.files['components/__RevymeComponentLogicV2.tsx']).toContain('revyme:visibility');
 if(process.env.STAGE5_FIXTURE){
  const root=path.resolve(process.env.STAGE5_FIXTURE);
  if(!root.startsWith(path.resolve('..')+path.sep))throw Error('Invalid proof directory');
  for(const [name,code] of Object.entries({...out.files,...out.assets})){
   const dest=path.join(root,'app-export',name);
   await fs.mkdir(path.dirname(dest),{recursive:true});
   await fs.writeFile(dest,code,name in out.assets?'base64':'utf8');
  }
  await fs.writeFile(path.join(root,'fixture.json'),raw);
 }
},60000);
