// Only the packaged Node child can use the parent's private stdin/stdout RPC.
// This file is outside all served asset directories.
import {randomUUID} from 'node:crypto';
let transport;
const pending=new Map();
export function configureGateway(write=message=>process.stdout.write(JSON.stringify(message)+'\n')){
 if(transport)throw Error('Gateway already configured');
 transport=write;
}
export function receiveGateway(line){
 let frame;try{frame=JSON.parse(line);}catch{return;}
 if(frame.type!=='ai_gateway_result')return;
 const waiter=pending.get(frame.id);if(!waiter)return;
 pending.delete(frame.id);clearTimeout(waiter.timer);
 if(frame.error)waiter.reject(Object.assign(Error(frame.error),{code:typeof frame.code==='string'?frame.code:'gateway_error'}));else waiter.resolve(frame.result);
}
export function gatewayRequest(data,timeoutMs=55000){
 if(!transport)return Promise.reject(Error('Gateway indisponível. Abra o Builder pelo Okestre atualizado.'));
 return new Promise((resolve,reject)=>{
  const id=randomUUID();
  const timer=setTimeout(()=>{pending.delete(id);reject(Error('Gateway interno não respondeu. Reabra o Builder.'));},timeoutMs);
  pending.set(id,{resolve,reject,timer});
  try{transport({type:'ai_gateway',id,data});}catch{clearTimeout(timer);pending.delete(id);reject(Error('Gateway interno indisponível.'));}
 });
}
export async function beginGateway(provider,model){
 const lease=await gatewayRequest({action:'begin',provider,model});
 return {
  id:lease.run_id, timeout:lease.timeout_seconds*1000, idleTimeout:(lease.idle_seconds??lease.timeout_seconds)*1000,
  maxTurns:lease.max_turns??40,
  observedTokens:lease.observed_tokens??60000,
  guidance: typeof lease.prompt_guidance==='string'?lease.prompt_guidance:'',
  knowledgeEnabled: lease.knowledge_enabled===true,
  validateKnowledge:async answer=>(await gatewayRequest({action:'knowledge_validate',run_id:lease.run_id,answer})).answer,
  knowledge:async query=>(await gatewayRequest({action:'knowledge',run_id:lease.run_id,query})).result,
  tool:(kind='operation',name,args)=>gatewayRequest({action:'tool',run_id:lease.run_id,kind,...(name?{name,args}: {})}),
  toolResult:result=>gatewayRequest({action:'tool_result',run_id:lease.run_id,result}),
  sanitize:async value=>(await gatewayRequest({action:'sanitize',run_id:lease.run_id,value})).value,
  chat:(messages,tools)=>gatewayRequest({action:'chat',run_id:lease.run_id,messages,tools},Math.max(55000,(lease.idle_seconds??lease.timeout_seconds)*1000+15000)),
  finish:(outcome,failureCode=null,finalText=null)=>gatewayRequest({action:'finish',run_id:lease.run_id,outcome,...(failureCode?{failure_code:failureCode}:{}),...(typeof finalText==='string'&&finalText.length<=12000?{final_text:finalText}:{})}),
 };
}
