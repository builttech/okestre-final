import {projectFS} from '@/code/project/project-fs';
import {flushNow} from '@/code/mutation/mutation-queue';
import {canvasThemeMode} from '@/canvas/canvas-theme';
import {filePathToSlug,isComponentFilePath} from '@/code/project/active-file-store';
import {migrateLegacyDarkBlock} from '@/code/project/preset-ops';
import {cmsRelationRuntimeFiles} from '@/shared/cms-relations';
import {toast} from 'sonner';
let release:undefined|(()=>void);
export async function openNativeBrowserPreview(activeFile:string,locale:string){
  flushNow();release?.();let id:string|undefined,stopped=false,inFlight=false,dirty=true,timer:ReturnType<typeof setTimeout>;
  const send=async()=>{
    if(stopped||inFlight||!dirty)return;inFlight=true;dirty=false;
    try{
      const files=Object.entries(cmsRelationRuntimeFiles(Object.fromEntries([...projectFS.getSnapshot()].map(([p,s])=>[p,p==='app/globals.css'?migrateLegacyDarkBlock(s):s]))));
      const slug=filePathToSlug(activeFile);
      const response=await fetch('/api/native/browser-preview',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,files,route:slug==='home'?'/':'/'+slug.replace(/^\//,''),component:isComponentFilePath(activeFile)?activeFile:null,locale,theme:canvasThemeMode()})});
      if(!response.ok)throw Error('Não foi possível preparar o preview. Abra novamente pelo Builder.');
      const result=await response.json();if(!id){id=result.id;window.open(result.url,'_blank','noopener');}
    }catch(error){stopped=true;toast.error(error instanceof Error?error.message:'Falha ao abrir preview.');}
    finally{inFlight=false;if(dirty&&!stopped)timer=setTimeout(send,250);}
  };
  const unsubscribe=projectFS.subscribe(()=>{dirty=true;clearTimeout(timer);timer=setTimeout(send,250);});
  release=()=>{stopped=true;clearTimeout(timer);unsubscribe();};
  await send();
}
