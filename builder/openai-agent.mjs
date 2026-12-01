import fs from 'node:fs';
import path from 'node:path';
export async function runOpenAI({body,tools,runId,callTool,emit,signal,fetchImpl=fetch}) {
 let config={};try{config=JSON.parse(fs.readFileSync(path.join(process.env.GITIDE_DATA_DIR||'', 'agent_config.json'),'utf8'));}catch{}
 const key=config.api_key||process.env.OPENAI_API_KEY;
 if(!key)throw Error('Configure a chave OpenAI API nas configurações de IA do Okestre.');
 const messages=[{role:'system',content:'Você é o agente visual do Okestre. Leia a página antes de editar. Use exclusivamente as ferramentas fornecidas. Confirme apenas resultados reais. Responda em português. '+(body.contextBlock||'')},...body.messages.map(m=>({role:m.role,content:m.content.map(c=>c.type==='image'?{type:'image_url',image_url:{url:c.dataUrl}}:{type:'text',text:c.text})}))];
 const manifest=new Map(tools.map(t=>[t.name,t]));
 const apiTools=[{type:'function',function:{name:'discover_tools',description:'List editor tools with name empty, or get the complete schema for an exact tool name. Read the schema before calling.',parameters:{type:'object',properties:{name:{type:'string'}},required:['name'],additionalProperties:false}}},{type:'function',function:{name:'call_editor',description:'Execute an editor tool. arguments must be a JSON string matching its discovered schema.',parameters:{type:'object',properties:{name:{type:'string'},arguments:{type:'string'}},required:['name','arguments'],additionalProperties:false}}}];
 for(let step=0;step<40;step++) {
  const response=await fetchImpl('https://api.openai.com/v1/chat/completions',{method:'POST',signal,headers:{'Content-Type':'application/json','Authorization':'Bearer '+key},body:JSON.stringify({model:body.model||config.model||'gpt-4.1-mini',messages,parallel_tool_calls:false,tools:apiTools})});
  if(!response.ok)throw Error('OpenAI API retornou '+response.status+'. Verifique chave, modelo e acesso.');
  const data=await response.json(),message=data.choices?.[0]?.message;if(!message)throw Error('Resposta OpenAI inválida.');
  messages.push(message);if(message.content)emit({type:'text',text:message.content});
  if(!message.tool_calls?.length)return;
  for(const call of message.tool_calls){
   const args=JSON.parse(call.function.arguments);
   if(call.function.name==='discover_tools'){messages.push({role:'tool',tool_call_id:call.id,content:JSON.stringify(args.name?manifest.get(args.name)||{error:'Unknown tool'}:tools.map(({name,description})=>({name,description})))});continue;}
   const name=args.name;if(call.function.name!=='call_editor'||!manifest.has(name))throw Error('Ferramenta não autorizada.');
   const input=JSON.parse(args.arguments);emit({type:'tool_call',id:call.id,name,input,label:name});
   let result;try{result=await callTool(name,input,runId);}catch{result={isError:true,error:'Falha ao executar ferramenta.'};}
   const content=JSON.stringify(result);emit({type:'tool_result',id:call.id,ok:!result.isError,content});messages.push({role:'tool',tool_call_id:call.id,content});
  }
 }
 throw Error('Limite de ações atingido. Continue em uma nova mensagem.');
}
