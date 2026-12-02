import {useAtom} from 'jotai';
import {agentConfigAtom} from '@/code/stores/agent-chat-store';
export function ModelSelector(){
 const [config,setConfig]=useAtom(agentConfigAtom);
 const work=!!(window as any).__OKESTRE_NATIVE__;
 const provider=String(config.provider);
 return <div className="flex items-center gap-2"><select aria-label="Provedor de IA" value={provider==='openai'?'openai':work&&provider==='chatgpt-work'?'chatgpt-work':'codex-cli'} onChange={e=>setConfig({...config,provider:e.target.value as any,apiKey:'',model:e.target.value==='openai'?(config.model||'gpt-4.1-mini'):''})} className="bg-transparent text-xs p-1"><option value="codex-cli">Codex CLI</option><option value="openai">OpenAI API</option>{work&&<option value="chatgpt-work">{new URLSearchParams(location.search).get("context")==="tab-flowcharts"?"ChatGPT Work · Canvas":new URLSearchParams(location.search).has("context")?"ChatGPT Work · Consulta":"ChatGPT Work"}</option>}</select>{provider==='openai'&&<input aria-label="Modelo OpenAI" className="bg-transparent text-xs w-28" value={config.model} onChange={e=>setConfig({...config,model:e.target.value})}/>}</div>;
}
