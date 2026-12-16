import React from 'react';
import {createRoot} from 'react-dom/client';
import AgentChat from './editor/agent/AgentChat';
import {projectFS} from './code/project/project-fs';
import {getDefaultStore} from 'jotai';
import {activeAgentChatIdAtom,listAgentChats} from './code/stores/agent-chats-store';
import {agentStatusAtom} from './code/stores/agent-chat-store';
import {replaceNativeSkills} from './code/stores/project-skills-store';
import './styles/globals.css';
import './okestre-chrome.css';
const runtime=(window as any).__OKESTRE_BUILDER__;
const store=getDefaultStore();
const publishChats=()=>parent.postMessage({type:'okestre:native-chats',chats:listAgentChats().map(({id,title})=>({id,title})),active:store.get(activeAgentChatIdAtom)??null,running:store.get(agentStatusAtom)==='running'},runtime.parentOrigin);
store.sub(activeAgentChatIdAtom,publishChats);store.sub(agentStatusAtom,publishChats);
const result=await fetch('/api/native/chats').then(r=>r.json());
projectFS.loadSnapshot(new Map(Object.entries(result.files||{}) as [string,string][]));
let timer:ReturnType<typeof setTimeout>;
let pendingSave=Promise.resolve();
function persist(){clearTimeout(timer);pendingSave=pendingSave.catch(()=>{}).then(async()=>{const files=Object.fromEntries(projectFS.readBranchFiles('main',{shared:true})||[]);const response=await fetch('/api/native/chats',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({files})});if(!response.ok)throw Error('Não foi possível salvar a conversa.');});return pendingSave;}
projectFS.subscribe(()=>{publishChats();clearTimeout(timer);timer=setTimeout(()=>persist().catch(()=>parent.postMessage({type:'okestre:native-save-error'},runtime.parentOrigin)),250);});
window.addEventListener('message',async event=>{
 if(event.source!==parent||event.origin!==runtime.parentOrigin)return;
 if(event.data?.type==='okestre:skills-list'&&Array.isArray(event.data.skills)){replaceNativeSkills(event.data.skills);return;}
 if(event.data?.type==='okestre:skills-error'){replaceNativeSkills([]);return;}
 if(event.data?.type==='okestre:native-chat-select'&&store.get(agentStatusAtom)!=='running'){
  const id=event.data.chatId;
  if(id===null||listAgentChats().some(chat=>chat.id===id))store.set(activeAgentChatIdAtom,id);
 }
 if(event.data?.type==='okestre:native-save'){try{await persist();parent.postMessage({type:'okestre:native-saved',id:event.data.id,ok:true},runtime.parentOrigin);}catch{parent.postMessage({type:'okestre:native-saved',id:event.data.id,ok:false},runtime.parentOrigin);}}
 if(event.data?.type==='okestre:native-theme'){const light=event.data.theme==='light';document.documentElement.dataset.okestreTheme=light?'light':'dark';document.documentElement.classList.toggle('dark',!light);for(const [name,value] of Object.entries(event.data.tokens||{})){if(name.startsWith('--shell-')&&typeof value==='string')document.documentElement.style.setProperty(name,value);}document.documentElement.dataset.okestrePalette='true';}
});
document.documentElement.dataset.okestreTheme='dark';
createRoot(document.getElementById('root')!).render(<main className="okestre-native-conversation" data-workspace-chat={new URLSearchParams(location.search).has("context") ? undefined : "true"}><AgentChat/></main>);
parent.postMessage({type:'okestre:native-ready'},runtime.parentOrigin);
publishChats();
