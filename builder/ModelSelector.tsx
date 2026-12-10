import {useAtom} from 'jotai';
import {useEffect,useId,useState} from 'react';
import {agentConfigAtom} from '@/code/stores/agent-chat-store';

const SUGGESTIONS=[
 {id:'gpt-6.2-sol',label:'GPT-6.2 Sol'},
 {id:'gpt-6.2-astra',label:'GPT-6.2 Astra'},
 {id:'gpt-6-luna',label:'GPT-6 Luna'},
];
type ModelRow={id:string;label:string};
export function ModelSelector(){
 const [config,setConfig]=useAtom(agentConfigAtom);
 const requestId=useId();
 const work=!!(window as any).__OKESTRE_NATIVE__;
 const provider=String(config.provider);
 const origin=(window as any).__OKESTRE_BUILDER__?.parentOrigin;
 const [models,setModels]=useState<ModelRow[]|null>(origin?null:SUGGESTIONS);
 useEffect(()=>{
  if(!origin)return;
  let received=false;
  const receive=(event:MessageEvent)=>{
   if(event.source!==parent||event.origin!==origin)return;
   const data=event.data;
   if(data?.type==='okestre:openai-models-result'&&data.id===requestId&&!received||data?.type==='okestre:openai-models-changed'){
    if(data.ok!==false&&Array.isArray(data.models)){
     received=true;
     setModels(data.models.filter((m:any)=>typeof m?.id==='string'&&typeof m.label==='string'));
    }
   }
  };
  window.addEventListener('message',receive);
  // Read the host's local catalog, not the provider API.
  parent.postMessage({type:'okestre:openai-models-request',id:requestId},origin);
  const timer=setTimeout(()=>{if(!received)setModels(SUGGESTIONS);},5000);
  return ()=>{clearTimeout(timer);window.removeEventListener('message',receive);};
 },[origin,requestId]);
 const current=models?.some(m=>m.id===config.model)?config.model:(models?.[0]?.id||'');
 useEffect(()=>{
  if(provider==='openai'&&models!==null&&config.model!==current)
   setConfig(old=>old.provider==='openai'?{...old,model:current,apiKey:''}:old);
 },[provider,models,current,config.model,setConfig]);
 return <div className="flex items-center gap-2 flex-wrap min-w-0">
  <select aria-label="Provedor de IA" value={provider==='openai'?'openai':work&&provider==='chatgpt-work'?'chatgpt-work':'codex-cli'} onChange={e=>setConfig({...config,provider:e.target.value as any,apiKey:'',model:e.target.value==='openai'?(models?.find(m=>m.id===config.model)?.id||models?.[0]?.id||''):''})} className="bg-transparent text-xs p-1">
   <option value="codex-cli">Codex CLI</option><option value="openai">OpenAI API</option>
   {work&&<option value="chatgpt-work">{new URLSearchParams(location.search).get("context")==="tab-flowcharts"?"ChatGPT Work · Canvas":new URLSearchParams(location.search).has("context")?"ChatGPT Work · Consulta":"ChatGPT Work"}</option>}
  </select>
  {provider==='openai'&&<select aria-label="Modelo OpenAI" className="bg-transparent text-xs max-w-56 min-w-0 p-1" value={current} disabled={!models?.length} onChange={e=>{if(models?.some(m=>m.id===e.target.value))setConfig({...config,model:e.target.value,apiKey:''});}}>
   {!models?.length&&<option value="">{models===null?'Carregando…':'Nenhum modelo disponível'}</option>}
   {models?.map(m=><option key={m.id} value={m.id}>{m.label}</option>)}
  </select>}
 </div>;
}
