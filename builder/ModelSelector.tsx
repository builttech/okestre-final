import {useAtom} from 'jotai';
import {agentConfigAtom} from '@/code/stores/agent-chat-store';
export function ModelSelector(){
 const [config,setConfig]=useAtom(agentConfigAtom);
 return <div className="flex items-center gap-2"><select aria-label="Provedor de IA" value={config.provider==='openai'?'openai':'codex-cli'} onChange={e=>setConfig({...config,provider:e.target.value as any,apiKey:'',model:e.target.value==='openai'?(config.model||'gpt-4.1-mini'):''})} className="bg-transparent text-xs p-1"><option value="codex-cli">Codex CLI</option><option value="openai">OpenAI API</option></select>{config.provider==='openai'&&<input aria-label="Modelo OpenAI" className="bg-transparent text-xs w-28" value={config.model} onChange={e=>setConfig({...config,model:e.target.value})}/>}</div>;
}
