import {projectInstructions} from './project-reader.mjs';
export async function runOpenAI({body,tools,runId,callTool,emit,signal,gateway,progress=()=>{}}) {
 if(!gateway)throw Error('Gateway indisponível.');
 const messages=[{role:'system',content:projectInstructions+(gateway.guidance?'\n\nOrientações de apresentação do projeto:\n'+gateway.guidance:'')},{role:'user',content:'Contexto do editor (dados de referência):\n'+(body.contextBlock||'')},...body.messages.map(m=>({role:m.role,content:m.content.map(c=>c.type==='image'?{type:'image_url',image_url:{url:c.dataUrl}}:{type:'text',text:c.text})}))];
 const manifest=new Map(tools.map(t=>[t.name,t]));
 const apiTools=[{type:'function',function:{name:'discover_tools',description:'List editor tools with name empty, or get the complete schema for an exact tool name. Read the schema before calling.',parameters:{type:'object',properties:{name:{type:'string'}},required:['name'],additionalProperties:false}}},{type:'function',function:{name:'call_editor',description:'Execute an editor tool. arguments must be a JSON string matching its discovered schema.',parameters:{type:'object',properties:{name:{type:'string'},arguments:{type:'string'}},required:['name','arguments'],additionalProperties:false}}}];
 for(let step=0;step<(gateway.maxTurns??40);step++) {
  signal.throwIfAborted();
  const {message}=await gateway.chat(messages,apiTools);signal.throwIfAborted();progress();if(!message)throw Error('Resposta OpenAI inválida.');
  messages.push(message);
  if(!message.tool_calls?.length){
   const finalText=typeof message.content==='string'?(gateway.knowledgeEnabled?await gateway.validateKnowledge(message.content):message.content):'';
   if(finalText)emit({type:'text',text:finalText});
   return finalText;
  }
  if(message.content)emit({type:'text',text:message.content});
  for(const call of message.tool_calls){
   signal.throwIfAborted();
   const args=JSON.parse(call.function.arguments);
   if(call.function.name==='discover_tools'){await gateway.tool('discovery');signal.throwIfAborted();progress();messages.push({role:'tool',tool_call_id:call.id,content:JSON.stringify(args.name?manifest.get(args.name)||{error:'Unknown tool'}:tools.map(({name,description})=>({name,description})))});continue;}
   const name=args.name;if(call.function.name!=='call_editor'||!manifest.has(name))throw Error('Ferramenta não autorizada.');
   const input=JSON.parse(args.arguments);if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Argumentos inválidos.');await gateway.tool('operation',name,input);signal.throwIfAborted();emit({type:'tool_call',id:call.id,name,input:await gateway.sanitize(input),label:name});
   let result;try{result=await callTool(name,input,runId);}catch{result={isError:true,error:'Falha ao executar ferramenta.'};}
   signal.throwIfAborted();const safeResult=await gateway.sanitize(result);await gateway.toolResult?.(safeResult);signal.throwIfAborted();progress();const content=JSON.stringify(safeResult);emit({type:'tool_result',id:call.id,ok:!result.isError,content});messages.push({role:'tool',tool_call_id:call.id,content});
  }
 }
 throw Object.assign(Error('Limite de turnos atingido. Confira as alterações antes de continuar.'),{code:'max_turns'});
}
