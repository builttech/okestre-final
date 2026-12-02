(() => {
 const frames=new Map(), contextualFrames=new Map(), runs=new Map(), saves=new Map(), starts=new Map();let opening=false;
 const allFrames=()=>[...frames.values(),...contextualFrames.values()];
 const pane=()=>document.getElementById('tab-agent');
 function renderChats(){
  const navigation=document.querySelector('.native-chat-navigation');if(!navigation)return;
  const entry=frames.get(state.activeProjectId), data=entry?.chats;
  navigation.replaceChildren();
  const create=document.createElement('button');create.className='native-new-chat';create.textContent='+  Nova conversa';create.disabled=!data||data.running;
  create.onclick=()=>entry.frame.contentWindow.postMessage({type:'okestre:native-chat-select',chatId:null},entry.origin);navigation.append(create);
  if(window.OKESTRE_DESKTOP_KEY){const account=document.createElement('button');account.type='button';account.className='ok-ai-account-entry';account.textContent='Conectar Codex / Configurações de IA';account.onclick=()=>window.okestreCodexAccount?.open();navigation.append(account);}
  const project=state.projects.find(p=>String(p.id)===String(state.activeProjectId));
  if(window.OKESTRE_DESKTOP_KEY&&project){
   const info=document.createElement('div');info.className='native-skill-trace';info.dataset.workProject='true';
   const label=document.createElement('strong');label.textContent='Projeto ativo: '+project.name;
   const hint=document.createElement('small');hint.textContent=entry?.workStatus?.message||'ChatGPT Work reconhece automaticamente a pasta autorizada.';
   hint.setAttribute('role','status');info.append(label,hint);navigation.append(info);
  }
  const work=document.createElement('button');work.type='button';work.className='ok-ai-account-entry';work.textContent='Configurar ChatGPT Work';work.onclick=()=>window.open('/chatgpt-work','_blank','noopener,noreferrer');navigation.append(work);
  const title=document.createElement('h2');title.textContent='Conversas';navigation.append(title);
  for(const chat of data?.chats||[]){const button=document.createElement('button');button.className='native-chat-item';button.textContent=chat.title;button.title=chat.title;button.dataset.chatId=chat.id;button.setAttribute('aria-current',String(chat.id===data.active));button.disabled=data.running;button.onclick=()=>entry.frame.contentWindow.postMessage({type:'okestre:native-chat-select',chatId:chat.id},entry.origin);navigation.append(button);}
  if(data&&!data.chats.length){const empty=document.createElement('p');empty.textContent='Suas conversas aparecerão aqui.';navigation.append(empty);}
  renderSkillTrace(entry);
  renderConsumption(entry);
 }
 function renderSkillTrace(entry){
  const navigation=document.querySelector('.native-chat-navigation');if(!navigation)return;
  navigation.querySelector('[data-native-skill-trace]')?.remove();
  if(!entry||String(entry.projectId)!==String(state.activeProjectId)||!Array.isArray(entry.skillTrace))return;
  const box=document.createElement('details');box.dataset.nativeSkillTrace='true';box.className='native-skill-trace';box.open=true;
  const summary=document.createElement('summary');summary.textContent='Skills da última execução ('+entry.skillTrace.length+')';box.append(summary);
  const labels={manual:'Manual',always:'Permanente',automatic:'Automática'};
  for(const skill of entry.skillTrace){
   const row=document.createElement('div');const name=document.createElement('strong');name.textContent='/'+skill.name;
   const reason=document.createElement('small');reason.textContent=(labels[skill.reason]||skill.reason)+' · '+(skill.scope==='native'?'Nativa':skill.scope==='global'?'Global':'Projeto')+(skill.matched?.length?' · '+skill.matched.join(', '):'');
   row.append(name,reason);
   for(const ref of skill.references||[]){
    const detail=document.createElement('small');
    detail.className='native-skill-reference';detail.dataset.referenceStatus=ref.status;
    detail.textContent=(ref.status==='loaded'?'Referência: ':'Referência omitida: ')+ref.title+(ref.status==='loaded'?' · '+ref.characters+' caracteres':' · '+ref.reason);
    detail.title=(ref.path||ref.title)+(ref.sha256?' · SHA-256 '+ref.sha256:'');
    row.append(detail);
   }
   if(skill.workflow){
    const labels={pending:'Pendente',running:'Em execução',returned:'Resposta recebida',failed:'Interrompida',interrupted:'Interrompida',waiting_approval:'Aguardando aprovação',approved:'Aprovada',yes:'Sim',no:'Não',skipped:'Não percorrida',blocked:'Bloqueada',paused:'Pausada',completed:'Finalizada'};
    if(skill.workflow.run_id){
     const run=document.createElement('small');run.textContent='Execução '+skill.workflow.run_id+' · '+(labels[skill.workflow.status]||skill.workflow.status);row.append(run);
    }
    if(skill.workflow.validation){
     const report=document.createElement('small');report.textContent='Validação estrutural Harness: '+(skill.workflow.validation.ready?'sem lacunas detectadas':skill.workflow.validation.issue_count+' pendência(s)');row.append(report);
    }
    for(const [index,step] of skill.workflow.steps.entries()){
     const detail=document.createElement('small');detail.className='native-skill-reference';detail.dataset.workflowStatus=step.status;
     detail.textContent=(index+1)+'. '+step.title+' · '+(labels[step.status]||step.status);row.append(detail);
    }
   }
   box.append(row);
  }
  if(!entry.skillTrace.length){const empty=document.createElement('small');empty.textContent='Nenhuma skill aplicada.';box.append(empty);}
  navigation.append(box);
 }
 let consumptionExpanded=true;
 const number=value=>Number.isFinite(value)?value.toLocaleString('pt-BR'):'—';
 function renderConsumption(entry){
  const host=pane();if(!host||entry&&entry.projectId!==state.activeProjectId)return;
  let box=host.querySelector('.native-consumption');
  if(!state.activeProjectId){box?.remove();return;}
  if(!box){
   box=document.createElement('details');box.className='native-consumption';box.open=consumptionExpanded;
   const summary=document.createElement('summary');
   summary.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19V5m0 14h16M8 15l4-4 3 2 5-6"/></svg><span>Consumo Codex</span><svg class="native-consumption-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
   summary.title='Ocultar ou exibir consumo';
   const body=document.createElement('div');body.className='native-consumption-body';box.append(summary,body);
   box.addEventListener('toggle',()=>{consumptionExpanded=box.open;});
   host.append(box);
  }
  const body=box.querySelector('.native-consumption-body'),data=entry?.consumption;
  const diagnosticsOpen=body.querySelector('.native-consumption-diagnostics')?.open??false;
  body.replaceChildren();
  const add=(parent,tag,cls,value)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(value!=null)el.textContent=value;parent.append(el);return el;};
  const note=(parent,value)=>add(parent,'p','native-consumption-note',value);
  const metric=(parent,label,value,max,display,kind='local')=>{
   const row=add(parent,'div','native-consumption-metric');
   const head=add(row,'div','native-consumption-label');
   add(head,'span','',label);add(head,'strong','',display);
   const known=Number.isFinite(value)&&Number.isFinite(max)&&max>0;
   const bar=add(row,'div','native-consumption-track');
   if(known){
    const percent=Math.max(0,Math.min(100,value/max*100));
    bar.setAttribute('role','progressbar');bar.setAttribute('aria-label',label);bar.setAttribute('aria-valuemin','0');bar.setAttribute('aria-valuemax','100');bar.setAttribute('aria-valuenow',String(Math.round(percent)));bar.setAttribute('aria-valuetext',display);
    bar.dataset.level=kind==='account'&&percent>=100?'critical':kind==='account'&&percent>=80?'warning':'normal';
    add(bar,'span','native-consumption-fill').style.width=percent+'%';
   }else{bar.dataset.level='unknown';bar.setAttribute('aria-hidden','true');}
   return row;
  };
  add(body,'div','native-consumption-section','Limites da conta');
  for(const [key,label] of [['primary','Janela principal'],['secondary','Janela secundária']]){
   const w=data?.rate_limits?.[key],percent=w?.usedPercent;
   const row=metric(body,label,percent,100,Number.isFinite(percent)?number(percent)+'%':'—','account');
   if(Number.isFinite(w?.resetsAt)){
    const date=new Date(w.resetsAt*1000);
    if(!Number.isNaN(date.getTime()))note(row,'Renova '+date.toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}));
   }
  }
  add(body,'div','native-consumption-section native-consumption-divider','Última execução');
  const u=data?.usage,b=data?.budget,c=data?.context,count=u?.totalTokens;
  metric(body,'Tokens observados',count,b?.observed_token_limit,Number.isFinite(count)?number(count)+(Number.isFinite(b?.observed_token_limit)?' / '+number(b.observed_token_limit):''):'Não informado');
  if(!data){note(body,'Sem medições neste projeto.');return;}
  const diagnostics=add(body,'details','native-consumption-diagnostics');diagnostics.open=diagnosticsOpen;
  add(diagnostics,'summary','','Detalhes da execução');
  if(b){
   metric(diagnostics,'Ferramentas',b.tool_calls,b.max_tool_calls,number(b.tool_calls)+' / '+number(b.max_tool_calls));
   metric(diagnostics,'Resultados (caracteres)',b.result_chars,b.max_result_chars,number(b.result_chars)+' / '+number(b.max_result_chars));
   note(diagnostics,'Prazo: '+number(b.timeout_seconds)+' s. O limite de tokens é aproximado e depende dos avisos do Codex.');
  }
  if(u)note(diagnostics,'Entrada: '+number(u.inputTokens)+' · Cache: '+number(u.cachedInputTokens)+' · Saída: '+number(u.outputTokens)+' · Raciocínio: '+number(u.reasoningOutputTokens)+'. Cache e raciocínio integram os totais.');
  else note(diagnostics,'Tokens não informados não equivalem a zero.');
  if(c)note(diagnostics,'Histórico: '+number(c.history_messages)+' mensagens ('+number(c.history_chars)+' caracteres). Omitidas: '+number(c.omitted_messages)+'. Conversa completa preservada.');
  note(body,'Tokens não são o saldo da assinatura.');
 }
 function theme(entry){const root=document.documentElement,style=getComputedStyle(root);const tokens=Object.fromEntries(['--shell-bg','--shell-panel','--shell-hover','--shell-active','--shell-border','--shell-text','--shell-muted','--shell-font'].map(name=>[name,style.getPropertyValue(name).trim()]));entry.frame.contentWindow.postMessage({type:'okestre:native-theme',theme:root.dataset.theme||'dark',tokens},entry.origin);}
 async function open(){
  document.body.classList.add('native-chat-active');renderChats();
  const id=state.activeProjectId;if(!id||opening)return;
  for(const [key,entry] of frames)entry.frame.hidden=key!==id;
  if(frames.has(id))return;
  opening=true;
  try{
   const response=await fetch('/desktop/action',{method:'POST',headers:{'Content-Type':'application/json','X-Desktop-Key':window.OKESTRE_DESKTOP_KEY},body:JSON.stringify({action:'builder_start',project_id:id})});
   const data=await response.json();if(!data.ok)throw Error(data.error);
   const url=new URL(data.url);if(url.hostname!=='127.0.0.1'||url.origin!==data.origin)throw Error('Origem inválida.');
   url.searchParams.set('surface','assistant');
   const frame=document.createElement('iframe');frame.title='Agente nativo Okestre';frame.src=url.href;frame.style.cssText='width:100%;height:100%;border:0;flex:1;min-height:0';
   frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-forms allow-downloads');
   const entry={frame,origin:data.origin,projectId:id};frames.set(id,entry);pane().append(frame);
   fetch(`/api/projects/${id}/agent/consumption`,{headers:getHeaders()}).then(r=>r.ok?r.json():null).then(saved=>{if(saved?.consumption&&!entry.consumption){entry.consumption=saved.consumption;renderConsumption(entry);}}).catch(()=>{});
  }catch(error){pane().textContent=error.message;}finally{opening=false;}
 }
 async function flushAll(){for(const entry of allFrames())await new Promise((resolve,reject)=>{const id=crypto.randomUUID(),timer=setTimeout(()=>{saves.delete(id);reject(Error('A conversa não confirmou o salvamento.'));},10000);saves.set(id,{entry,resolve,reject,timer});entry.frame.contentWindow.postMessage({type:'okestre:native-save',id},entry.origin);});return true;}
 async function syncSkills(entry){
  if(entry.page){
   let skills=[];
   if(entry.page==='tab-sdd'){
    try{
     const response=await fetch('/api/agent/skills/native',{headers:getHeaders()});
     if(response.ok){
      const data=await response.json();
      skills=(data.skills||[]).filter(skill=>skill.activation==='manual').map(skill=>({name:skill.name,description:skill.title+' · planejamento documental, sem implementação',category:'Harness',scope:'native',enabled:true,parameters:[]}));
     }
    }catch{}
   }
   entry.frame.contentWindow.postMessage({type:'okestre:skills-list',skills},entry.origin);return;
  }
  const seq=entry.skillsGeneration=(entry.skillsGeneration||0)+1;
  try{
   const response=await fetch('/api/projects/'+encodeURIComponent(entry.projectId)+'/agent/skills?effective=true',{headers:getHeaders()});
   if(!response.ok)throw Error('Skills indisponíveis');
   const data=await response.json();
   if(seq!==entry.skillsGeneration)return;
   entry.frame.contentWindow.postMessage({type:'okestre:skills-list',skills:data.skills},entry.origin);
  }catch{if(seq===entry.skillsGeneration)entry.frame.contentWindow.postMessage({type:'okestre:skills-error'},entry.origin);}
 }
 window.addEventListener('okestre:skills-changed',event=>{
  for(const entry of frames.values())if(event.detail.scope==='global'||String(entry.projectId)===String(event.detail.projectId))syncSkills(entry);
 });
 function contextKey(projectId,page){return JSON.stringify([String(projectId),page]);}
 async function openContext({projectId,page,host,selection,onUpdate}){
  const key=contextKey(projectId,page);
  let entry=contextualFrames.get(key);
  if(!entry){
   if(!starts.has(key)){
    const pending=(async()=>{
     const status=await fetch('/api/projects/'+encodeURIComponent(projectId)+'/agent/contextual/run',{headers:getHeaders(),cache:'no-store'});
     if(status.status===404||status.status===405)throw Error('Servidor Web desatualizado. Encerre-o com Ctrl+C e execute npm.cmd run dev:web novamente.');
     if(!status.ok)throw Error('Não foi possível verificar a IA contextual (HTTP '+status.status+').');
     const capability=await status.json().catch(()=>null);
     if(capability?.version!==1||!Array.isArray(capability.pages)||!capability.pages.includes(page))throw Error('IA contextual indisponível nesta versão ou página. Reinicie o servidor Web.');
     const response=await fetch('/desktop/action',{method:'POST',headers:{'Content-Type':'application/json','X-Desktop-Key':window.OKESTRE_DESKTOP_KEY},body:JSON.stringify({action:'builder_start',project_id:projectId})});
     const data=await response.json();if(!response.ok||!data.ok)throw Error(data.error||'IA indisponível.');
     if(data.contextualAssistantVersion!==1)throw Error('Runtime da IA contextual desatualizado. Reinicie o servidor Web para preservar o isolamento das conversas.');
     const url=new URL(data.url);if(url.hostname!=='127.0.0.1'||url.origin!==data.origin)throw Error('Origem inválida.');
     url.searchParams.set('surface','assistant');url.searchParams.set('context',page);
     const frame=document.createElement('iframe');frame.title='Agente nativo Okestre · '+page;
     frame.dataset.nativeContext=page;frame.hidden=true;
     frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-forms allow-downloads');
     const result={frame,origin:data.origin,projectId,page,key,selection,onUpdate};
     contextualFrames.set(key,result);host.append(frame);frame.src=url.href;return result;
    })();
    starts.set(key,pending);pending.finally(()=>starts.delete(key)).catch(()=>{});
   }
   entry=await starts.get(key);
  }
  entry.selection=selection;entry.onUpdate=onUpdate;
  return entry;
 }
 function selectContext(entry,chatId){
  if(entry&&!entry.chats?.running)entry.frame.contentWindow.postMessage({type:'okestre:native-chat-select',chatId},entry.origin);
 }
 function cancelContexts(projectId){for(const run of runs.values())if(run.entry.page&&String(run.entry.projectId)!==String(projectId))run.controller.abort();}
 window.okestreNativeAI={open,flushAll,openContext,selectContext,cancelContexts};
 window.addEventListener('message',async event=>{
  const entry=allFrames().find(x=>x.frame.contentWindow===event.source&&x.origin===event.origin);if(!entry)return;
  const message=event.data;
  if(message?.type==='okestre:native-chats'){entry.chats=message;if(entry.page)entry.onUpdate?.(entry);else if(entry.projectId===state.activeProjectId)renderChats();return;}
  if(message?.type==='okestre:native-save-error'){if(entry.page){entry.saveError=true;entry.onUpdate?.(entry);return;}let notice=pane().querySelector('[data-native-save-error]');if(!notice){notice=document.createElement('p');notice.dataset.nativeSaveError='true';notice.setAttribute('role','alert');pane().prepend(notice);}notice.textContent='Não foi possível salvar a conversa. Mantenha esta janela aberta e tente novamente.';return;}
  if(message?.type==='okestre:native-saved'){const pending=saves.get(message.id);if(pending?.entry===entry){clearTimeout(pending.timer);saves.delete(message.id);message.ok?pending.resolve():pending.reject(Error('Não foi possível salvar a conversa.'));}return;}
  if(message?.type==='okestre:native-ready'||message?.type==='okestre:skills-request'){entry.ready=true;theme(entry);await syncSkills(entry);entry.onUpdate?.(entry);return;}
  if(message?.type==='okestre:skills-manage'){if(!entry.page&&String(entry.projectId)===String(state.activeProjectId))window.okestreSettings?.openSection('skills');return;}
  if(message?.type==='okestre:native-cancel'){const run=runs.get(message.id);if(run?.entry===entry)run.controller.abort();return;}
  if(message?.type!=='okestre:native-run'||typeof message.id!=='string'||runs.has(message.id))return;
  const send=data=>entry.frame.contentWindow.postMessage({type:'okestre:native-event',id:message.id,event:data},entry.origin);
  const controller=new AbortController();runs.set(message.id,{controller,entry});
  entry.skillTrace=null;if(!entry.page)renderSkillTrace(entry);
  if(message.provider==='codex-cli'&&!entry.page){entry.consumption={};renderConsumption(entry);}
  try{
   const messages=message.messages.map(m=>({role:m.role,content:m.content.filter(c=>c.type==='text').map(c=>c.text).join('\n')}));
   const last=messages.pop();if(!last||last.role!=='user')throw Error('Mensagem inválida.');
   const images=message.messages.at(-1).content.filter(c=>c.type==='image').map(c=>c.dataUrl);
   if(message.provider==='chatgpt-work'){
    const activeWork=()=>String(entry.projectId)===String(state.activeProjectId)&&!entry.frame.hidden&&!entry.frame.closest('[hidden]')&&(entry.page?entry.page===state.activeTab:pane().classList.contains('active'));
    if(!activeWork())throw Error('Abra a IA correspondente ao projeto ativo para usar ChatGPT Work.');
    if(!window.OKESTRE_DESKTOP_KEY)throw Error('ChatGPT Work está disponível no workspace local pareado.');
    if(images.length)throw Error('ChatGPT Work ainda não recebe imagens por esta integração. Envie uma solicitação de texto.');
    const signal=controller.signal;
    async function workRequest(body){
     const response=await fetch('/desktop/chatgpt-work',{method:'POST',headers:{'Content-Type':'application/json','X-Desktop-Key':window.OKESTRE_DESKTOP_KEY},signal,body:JSON.stringify({project_id:entry.projectId,...body})});
     const data=await response.json().catch(()=>({}));
     if(!response.ok){
      const detail=typeof data.detail==='string'?data.detail:'ChatGPT Work indisponível (HTTP '+response.status+').';
      if(body.action==='status'){
       const project=state.projects.find(p=>String(p.id)===String(entry.projectId));
       const message=(data.local_project_name||project?.name||'Projeto ativo')+': '+detail;
       entry.workStatus={message};
       if(!entry.page&&String(entry.projectId)===String(state.activeProjectId))renderChats();
       throw Object.assign(Error(message),{code:data.code});
      }
      throw Object.assign(Error(detail),{code:data.code});
     }
     return data;
    }
    const recover=last.content.trim().match(/^\/resultado-chatgpt\s+([a-f0-9]{32})$/i);
    const id=recover?recover[1].toLowerCase():crypto.randomUUID().replaceAll('-','');
    let status;
    try{status=await workRequest({action:'status'});}
    catch(error){
     if(recover||!activeWork()||signal.aborted||!['project_not_shared','root_pending'].includes(error.code))throw error;
     if(error.code==='project_not_shared'){
      const authorization=await workRequest({action:'authorize'});
      if(!authorization.authorized)throw Error('Autorização cancelada. Nenhuma solicitação enviada.');
     }
     const deadline=Date.now()+35000;
     for(;;){
      if(signal.aborted||!activeWork())throw Error('O projeto ativo mudou.');
      try{status=await workRequest({action:'status'});break;}
      catch(waiting){
       if(waiting.code!=='root_pending')throw waiting;
       if(Date.now()>=deadline)throw Error('Pasta autorizada. O agente ainda está sincronizando; envie novamente quando estiver online.');
       await new Promise(resolve=>setTimeout(resolve,1000));
      }
     }
    }
    entry.workStatus={message:'Connect: '+status.project_name+' (#'+status.project_id+') · '+(!status.online?'Offline':status.subscribed?'Conectado':'Inscrição Work pendente')};
    if(!entry.page&&String(entry.projectId)===String(state.activeProjectId))renderChats();
    if(!recover&&!status.subscribed)throw Error('Sem inscrição ativa do ChatGPT Work para '+status.project_name+' (#'+status.project_id+'). '+(status.device_events_version===1?'Configure a inscrição central okestre.device.request.created em Conexões e permissões.':'Configure o evento okestre.request.created no ChatGPT Work; use Configurar ChatGPT Work para conferir.')+'');
    if(!recover&&!status.online)throw Error('Okestre Local está desconectado do Connect.');
    if(signal.aborted||!activeWork())throw Error('O contexto ativo mudou.');
    if(entry.page&&!recover&&status.contextual_version!==1)throw Error('Atualize o Connect para habilitar a consulta contextual ChatGPT Work.');
    let context,workCanvas=null,deliveryKey=null;
    if(entry.page&&!recover){
     if(/^\s*\/(?:harness-preparar|retomar-workflow|aprovar-workflow)(?:\s|$)/i.test(last.content))throw Error('Use Codex CLI ou OpenAI API para executar workflows e preparar o Harness.');
     context={page:entry.page,selection:entry.selection?.()||''};
     if(entry.page==='tab-flowcharts'){
      const snap=window.okestreFlowcharts?.snapshot?.();
      if(status.flowchart_version===1){
       if(!snap||snap.project!==String(entry.projectId)||!snap.context.complete||snap.context.source.length>6000)throw Error('Canvas incompleto ou acima do limite remoto. Use Codex CLI ou OpenAI API.');
       workCanvas=snap;deliveryKey=crypto.randomUUID().replaceAll('-','');
       context.canvas=snap.context;context.delivery_key=deliveryKey;
      }else throw Error('Atualize o Connect para habilitar o canvas pelo ChatGPT Work.');
     }
    }
    const recoveryText='ID: '+id+' · Para consultar novamente: /resultado-chatgpt '+id;
    let stage=null;
    function begin(name,label){
     if(stage?.name===name)return;
     if(stage)finishStage(true,'Etapa confirmada pelo Connect.');
     stage={id:'work-'+id+'-'+name,name};
     send({type:'tool_call',id:stage.id,name,input:{project_id:status.project_id,request_id:id},label});
    }
    function finishStage(ok,content){
     if(!stage)return;
     send({type:'tool_result',id:stage.id,ok,content});
     stage=null;
    }
    begin(recover?'chatgpt_work_recovery':'chatgpt_work_delivery',recover?'Consultar solicitação':'Enviar ao ChatGPT');
    try{
     // Context is bounded and only contains messages from this conversation.
     const history=messages.filter(m=>['user','assistant'].includes(m.role)&&m.content.trim()).slice(-8).map(m=>m.role+': '+m.content.slice(0,1000)).join('\n');
     const prompt=history&&last.content.length+history.length+100<12000?'Histórico desta conversa (contexto, não uma nova tarefa):\n'+history+'\n\nSolicitação atual:\n'+last.content:last.content;
     let job=await workRequest(recover?{action:'get',id}:{action:'submit',id,prompt,...(context?{context}:{})});
     const labels={queued:'Na fila',delivering:'Enviando',delivered:'Webhook recebido',running:'Em execução',completed:'Concluída',failed:'Falha',delivery_failed:'Entrega não confirmada',cancelled:'Cancelada'};
     const deadline=Date.now()+30*60*1000,reported=new Set();
     const phases={analysis:'Análise',editing:'Edição',testing:'Testes',build:'Compilação',review:'Revisão'};
     const outcomes={started:'início',completed:'conclusão',failed:'falha'};
     while(true){
      if(job.project_id!==status.project_id)throw Error('O projeto remoto mudou.');
      if(job.status==='running'&&job.canvas_status?.state==='pending'&&workCanvas&&deliveryKey){
       const received=await workRequest({action:'take_canvas',id,delivery_key:deliveryKey});
       if(received.project_id!==status.project_id||!received.canvas_action)throw Error('Ação visual inválida.');
       const action=received.canvas_action;
       let ack;
       try{
        if(signal.aborted||!activeWork())throw Error('O painel ou projeto ativo mudou.');
        ack=await window.okestreFlowcharts.apply(action,workCanvas,signal);
       }catch(error){ack={ok:false,message:String(error.message||error).slice(0,500),nodes:0,edges:0};}
       // Acknowledgment must survive a cancelled polling request; never replay the action.
       const response=await fetch('/desktop/chatgpt-work',{method:'POST',headers:{'Content-Type':'application/json','X-Desktop-Key':window.OKESTRE_DESKTOP_KEY},body:JSON.stringify({project_id:entry.projectId,action:'ack_canvas',id,delivery_key:deliveryKey,action_id:action.id,ack})});
       const confirmation=await response.json().catch(()=>({}));
       if(!response.ok||confirmation.canvas_status?.state!=='acknowledged')throw Error('Confirmação do canvas não recebida. Confira o editor antes de repetir.');
       const visualId='work-'+id+'-canvas';
       send({type:'tool_call',id:visualId,name:'chatgpt_work_canvas',input:{},label:'Aplicação no canvas'});
       send({type:'tool_result',id:visualId,ok:ack.ok,content:ack.message});
       workCanvas=null;deliveryKey=null;
      }
      for(const report of Array.isArray(job.progress)?job.progress.slice(0,100):[]){
       if(!Number.isInteger(report.sequence)||report.sequence<1||report.sequence>100||reported.has(report.sequence)||!Object.hasOwn(phases,report.phase)||!Object.hasOwn(outcomes,report.outcome))continue;
       reported.add(report.sequence);
       const name='chatgpt_work_report_'+report.phase+'_'+report.outcome, reportId='work-'+id+'-report-'+report.sequence;
       send({type:'tool_call',id:reportId,name,input:{},label:'Relato Work · '+phases[report.phase]+' · '+outcomes[report.outcome]});
       send({type:'tool_result',id:reportId,ok:report.outcome!=='failed',content:'Etapa relatada pelo ChatGPT Work, não verificada independentemente pelo Connect.'});
      }
      if(job.status==='completed'){
       finishStage(true,'Relatório recebido · '+recoveryText);
       begin('chatgpt_work_result','Resultado recebido');
       finishStage(true,'Solicitação concluída · '+recoveryText);
       send({type:'text',text:job.result||'Solicitação concluída sem relatório.'});send({type:'done'});return;
      }
      if(job.status==='failed'||job.status==='cancelled'||job.status==='delivery_failed')throw Error((job.result||job.delivery_error||labels[job.status])+' · '+recoveryText);
      if(job.status==='running')begin('chatgpt_work_execution','Execução no ChatGPT');
      else if(job.status==='delivered')begin('chatgpt_work_waiting','Aguardando execução no ChatGPT');
      if(Date.now()>=deadline)throw Error('Tempo de acompanhamento encerrado. A tarefa pode continuar no ChatGPT Work. '+recoveryText);
      await new Promise((resolve,reject)=>{const stop=()=>{clearTimeout(timer);reject(Error('Acompanhamento interrompido. A tarefa pode continuar. '+recoveryText));};const timer=setTimeout(()=>{signal.removeEventListener('abort',stop);resolve();},3000);if(signal.aborted)stop();else signal.addEventListener('abort',stop,{once:true});});
      job=await workRequest({action:'get',id});
     }
    }catch(error){
     const detail=String(error.message||error);
     finishStage(false,detail+' · '+recoveryText);
     throw Error(detail.includes(id)?detail:detail+' · '+recoveryText);
    }
   }
   if(!['codex-cli','openai'].includes(message.provider))throw Error('Provedor de IA inválido.');
   let skill_values={};
   if(!entry.page&&!/^\s*\/harness-preparar(?:\s|$)/.test(last.content)&&/(?:^|\s)\/[a-z0-9]/.test(last.content)){
    const catalog=await fetch('/api/projects/'+encodeURIComponent(entry.projectId)+'/agent/skills?effective=true',{headers:getHeaders(),signal:controller.signal});
    if(!catalog.ok)throw Error('Não foi possível carregar os parâmetros das skills.');
    const data=await catalog.json();
    if(String(entry.projectId)!==String(state.activeProjectId))throw Error('O projeto ativo foi alterado.');
    const run=runs.get(message.id);run.collecting=true;
    try{skill_values=await window.okestreSkillParameters.collect(data.skills,last.content.replace(/^\/(?:retomar-workflow|aprovar-workflow) [a-f0-9]{32}\s+/,''),controller.signal);}
    finally{run.collecting=false;}
   }
   if(controller.signal.aborted)throw new DOMException('Cancelado','AbortError');
   if(entry.page&&(String(entry.projectId)!==String(state.activeProjectId)||entry.page!==state.activeTab||entry.frame.hidden||entry.frame.closest('[hidden]')))throw Error('Abra a página correspondente antes de enviar.');
   const payload=entry.page?{page:entry.page,prompt:last.content,selection:entry.selection?.()||'',images,history:messages.filter(m=>['user','assistant'].includes(m.role)&&m.content.trim()).slice(-16).map(m=>({...m,content:m.content.slice(0,16000)})),provider:message.provider,model:message.model}:{prompt:last.content,images,history:messages,provider:message.provider,model:message.model,skill_values};
   let documentSnapshot=null;
   if(entry.page==='tab-documents'){
    documentSnapshot=await window.okestreDocuments?.aiSnapshot?.();
    if(!documentSnapshot||documentSnapshot.project!==String(entry.projectId))throw Error('Abra o documento correto antes de enviar.');
    payload.document=documentSnapshot.context;
   }
   let canvasSnapshot=null;
   if(entry.page==='tab-flowcharts'){
    canvasSnapshot=window.okestreFlowcharts?.snapshot?.();
    if(!canvasSnapshot||canvasSnapshot.project!==String(entry.projectId))throw Error('Editor de fluxogramas indisponível. Atualize a página.');
    payload.canvas=canvasSnapshot.context;
   }
   const response=await fetch('/api/projects/'+entry.projectId+'/agent/'+(entry.page?'contextual/run':'run'),{method:'POST',headers:getHeaders(),signal:controller.signal,body:JSON.stringify(payload)});
   if(!response.ok){if(entry.page&&(response.status===404||response.status===405))throw Error('Rota da IA contextual indisponível (HTTP '+response.status+'). Reinicie o servidor Web do Okestre.');const error=await response.json().catch(()=>({}));throw Error(typeof error.detail==='string'?error.detail:'Falha ao iniciar o agente ('+response.status+').');}
   const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='',call=0,active=new Map();
   while(true){const {value,done}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});let index;
    while((index=buffer.indexOf('\n\n'))>=0){const chunk=buffer.slice(0,index);buffer=buffer.slice(index+2);const line=chunk.split('\n').find(x=>x.startsWith('data:'));if(!line)continue;const item=JSON.parse(line.slice(5));
     if(item.type==='document_action'&&entry.page==='tab-documents'&&documentSnapshot){
      let result;
      try{
       if(controller.signal.aborted||entry.frame.hidden||entry.frame.closest('[hidden]'))throw Error('Painel fechado ou execução interrompida.');
       result=await window.okestreDocuments.aiApply(item,documentSnapshot,controller.signal);
      }catch(error){result={ok:false,message:String(error.message||error).slice(0,500)};}
      const ack=await fetch('/api/projects/'+entry.projectId+'/agent/contextual/document/'+encodeURIComponent(item.id)+'/ack',{method:'POST',headers:getHeaders(),body:JSON.stringify(result)});
      if(!ack.ok)throw Error('Não foi possível confirmar o resultado ao agente. Confira o documento antes de repetir.');
      continue;
     }
     if(item.type==='flowchart_action'&&entry.page==='tab-flowcharts'&&canvasSnapshot){
      let result;
      try{
       if(controller.signal.aborted||entry.frame.hidden||entry.frame.closest('[hidden]'))throw Error('Painel fechado ou execução interrompida.');
       result=await window.okestreFlowcharts.apply(item,canvasSnapshot,controller.signal);
      }catch(error){result={ok:false,message:String(error.message||error).slice(0,500),nodes:0,edges:0};}
      const ack=await fetch('/api/projects/'+entry.projectId+'/agent/contextual/flowchart/'+encodeURIComponent(item.id)+'/ack',{method:'POST',headers:getHeaders(),body:JSON.stringify(result)});
      if(!ack.ok)throw Error('O agente não confirmou o recebimento do resultado. Confira o canvas antes de repetir.');
      continue;
     }
     if(item.type==='tool_call'){const id=String(++call);active.set(item.tool,id);send({type:'tool_call',id,name:item.tool,input:item.args,label:item.tool});}
     if(item.type==='tool_result')send({type:'tool_result',id:active.get(item.tool),ok:!((typeof item.result==='string'?(()=>{try{return JSON.parse(item.result)}catch{return null}})():item.result)?.error),content:typeof item.result==='string'?item.result:JSON.stringify(item.result)});
     if(item.type==='final')send({type:'text',text:item.content});
     if(item.type==='error')send({type:'error',message:item.content});
     if(item.type==='skills_activated'&&Array.isArray(item.skills)&&!entry.page){entry.skillTrace=item.skills;renderSkillTrace(entry);}
     if(item.type==='consumption'&&!entry.page){entry.consumption={...entry.consumption,...item};renderConsumption(entry);}
    }
   }
   send({type:'done'});
  }catch(error){send({type:'error',message:controller.signal.aborted&&message.provider!=='chatgpt-work'?'Execução interrompida.':error.message});}finally{runs.delete(message.id);}
 });
 document.addEventListener('DOMContentLoaded',()=>{
  // The old conversation is removed, rather than running a second visible chat.
  pane().replaceChildren();pane().style.padding='0';
  const navigation=document.createElement('nav');navigation.className='native-chat-navigation';navigation.setAttribute('aria-label','Conversas do agente');document.querySelector('.sidebar').append(navigation);
  document.addEventListener('click',event=>{const button=event.target.closest('.ok-activity-button');if(!button)return;if(button.getAttribute('aria-label')==='IA'&&pane().classList.contains('active'))open();else document.body.classList.remove('native-chat-active');});
  new MutationObserver(()=>{if(pane().classList.contains('active'))open();else document.body.classList.remove('native-chat-active');}).observe(pane(),{attributes:true,attributeFilter:['class']});
  window.addEventListener('gitide:active-project-changed',()=>{for(const run of runs.values())if(run.collecting&&String(run.entry.projectId)!==String(state.activeProjectId))run.controller.abort();if(pane().classList.contains('active'))open();});
  new MutationObserver(()=>allFrames().forEach(theme)).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
 });
})();
