/** Native Electron and the external browser do not share window.opener or cookies. */
export function startNativePreviewSync(){
  if(window.parent!==window)return null;
  const key='okestre-native-preview';let id=new URLSearchParams(location.search).get('nativePreview');
  try{if(id)sessionStorage.setItem(key,id);else id=sessionStorage.getItem(key);}catch{}
  if(!id)return null;
  let stopped=false,busy=false,version=0,initial=true;
  const status=document.createElement('div');status.setAttribute('role','status');status.style.cssText='position:fixed;bottom:16px;left:16px;padding:12px;border-radius:8px;background:#222;color:#fff;font:14px sans-serif;z-index:2147483647';status.textContent='Carregando preview do Okestre…';document.body.append(status);
  const emit=(data:object)=>window.dispatchEvent(new MessageEvent('message',{data,origin:location.origin,source:window}));
  const sync=async()=>{
    if(stopped||busy)return;busy=true;
    try{
      const response=await fetch('/api/native/browser-preview/'+encodeURIComponent(id!)+'?version='+version,{cache:'no-store'});
      if(response.status===204){status.remove();return;}
      if(!response.ok)throw Error('Preview expirado. Abra novamente pelo Builder no Okestre.');
      const data=await response.json();if(stopped)return;
      if(data.version!==version){
        emit({type:'preview:force-theme',theme:data.theme});emit({type:'preview:force-locale',locale:data.locale});
        emit({type:'preview:project-files',files:data.files});version=data.version;
        if(initial){if(data.component)emit({type:'preview:component',filePath:data.component});else emit({type:'preview:navigate',url:data.route});initial=false;}
      }
      status.remove();
    }catch(error){if(!stopped){status.textContent=error instanceof Error?error.message:'Okestre indisponível. Mantenha o aplicativo aberto.';document.body.append(status);}}
    finally{busy=false;}
  };
  const timer=setInterval(sync,2000);void sync();
  return()=>{stopped=true;clearInterval(timer);status.remove();};
}
