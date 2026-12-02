/* Native settings hub integration. All mutations require the authenticated Desktop session. */
(()=>{
 if(!window.OKESTRE_INTEGRATED_ENGINE)return;
 const modes=[['off','Sem acesso'],['read','Somente leitura'],['write','Leitura e edição']];
 let panel,model,busy=false,timer,loaded=false;
 const q=id=>panel.querySelector('#'+id);
 async function action(name,fields={}){
  const response=await fetch('/desktop/action',{method:'POST',headers:{'Content-Type':'application/json','X-Desktop-Key':window.OKESTRE_DESKTOP_KEY},body:JSON.stringify({action:name,...fields})});
  const value=await response.json();
  if(!response.ok||!value.ok)throw Error(value.error||value.detail||'Não foi possível concluir a operação.');
  return value.data;
 }
 const text=(id,value)=>{q(id).textContent=value;};
 function select(mode,label){
  const control=document.createElement('select');control.className='text-input';control.setAttribute('aria-label',label);
  for(const [id,title] of modes){const opt=document.createElement('option');opt.value=id;opt.textContent=title;control.append(opt);}
  control.value=mode;return control;
 }
 function render(){
  const ready=model.owned&&model.paired;
  text('oc-engine',model.owned?'Serviço integrado ativo':'Serviço anterior / indisponível');
  text('oc-status',model.paused?'Pausado':model.status);
  q('oc-status').dataset.online=String(!model.paused&&model.status==='Conectado');
  text('oc-server',model.server||'Ainda não conectado');
  text('oc-count',model.projects.filter(p=>p.permission!=='off').length+' de '+model.projects.length+' projetos autorizados');
  q('oc-legacy').hidden=model.owned;
  q('oc-pair').hidden=model.paired&&!model.enrollment;
  q('oc-reconnect').hidden=!model.paired;
  q('oc-reconnect').disabled=!model.owned||busy||!!model.enrollment;
  const enrollment=model.enrollment;
  q('oc-pair-submit').disabled=!model.owned||busy||!!enrollment;
  q('oc-pair-server').disabled=busy||!!enrollment;
  q('oc-enroll-pending').hidden=!enrollment;
  q('oc-enroll-link').href=enrollment?.url||'#';
  text('oc-enroll-verification',enrollment?.verification||'');
  q('oc-enroll-cancel').disabled=busy||!model.owned;
  q('oc-legacy-pair').disabled=busy||!model.owned||!!enrollment;
  q('oc-pause').disabled=!ready||busy;
  text('oc-pause',model.paused?'Retomar conexão':'Pausar conexão');
  q('oc-policy').value=model.policy;
  q('oc-policy').disabled=!ready||busy;
  q('oc-policy-save').disabled=!ready||busy;
  q('oc-work').hidden=!model.paired;
  q('oc-central').hidden=!model.paired;
  text('oc-device-id',model.device_id||'Indisponível');
  q('oc-copy-setup').disabled=!model.device_id||busy;
  const central=model.projects.find(p=>p.permission!=='off'&&p.subscribed&&p.subscription_scope==='device');
  const readyVersion=model.projects.some(p=>p.device_events_version===1);
  text('oc-central-state',central?(model.paused?'Inscrição central registrada · conexão pausada':'Inscrição central ativa (última consulta)'):(readyVersion?'Inscrição central não confirmada':'Aguardando consulta ao Connect atualizado'));
  text('oc-central-expiry',central?.subscription_expires_at?'Renovação até '+new Date(central.subscription_expires_at).toLocaleString('pt-BR'):'O cliente Work precisa renovar a inscrição.');
  const query=q('oc-search').value.trim().toLocaleLowerCase();
  const rows=q('oc-rows');rows.replaceChildren();
  const items=model.projects.filter(p=>(p.name+' '+p.path).toLocaleLowerCase().includes(query));
  for(const project of items){
   const row=document.createElement('div');row.className='oc-project';
   const detail=document.createElement('div');detail.className='oc-project-name';
   const title=document.createElement('strong');title.textContent=project.name;
   const path=document.createElement('small');path.textContent=project.path;path.title=project.path;
   detail.append(title,path);
   const status=document.createElement('div');status.className='oc-project-status';
   const sync=document.createElement('span');sync.textContent=project.sync;
   const work=document.createElement('small');work.textContent=project.permission==='off'?'Não autorizado':project.remote_id?'Connect #'+project.remote_id+' · '+(project.subscribed?(project.subscription_scope==='device'?'Work · dispositivo':'Work · projeto'):'Work: inscrição pendente'):'Connect: aguardando vínculo';
   status.append(sync,work);
   const permission=select(project.permission,'Permissão de '+project.name);
   permission.disabled=!ready||busy;
   permission.onchange=()=>{
    const mode=permission.value;
    if(!confirm('Alterar acesso ao projeto '+project.name+' para '+modes.find(m=>m[0]===mode)[1]+'?\n'+project.path+'\nAs permissões OAuth e aprovações de terminal continuam válidas.')){permission.value=project.permission;return;}
    mutate('engine_permission',{project_id:project.id,mode});
   };
   row.append(detail,status,permission);rows.append(row);
  }
  if(!items.length){const empty=document.createElement('p');empty.className='oc-muted';empty.textContent='Nenhum projeto encontrado.';rows.append(empty);}
 }
 async function load(){
  if(!panel||busy)return;
  try{model=await action('engine_state');loaded=true;render();text('oc-error','');}
  catch(error){text('oc-error',error.message);}
 }
 async function mutate(name,fields){
  if(busy)return;busy=true;render();text('oc-error','');
  try{await action(name,fields);text('oc-feedback','Configuração salva. A sincronização ocorre automaticamente.');}
  catch(error){text('oc-feedback','');text('oc-error',error.message);}
  finally{busy=false;const error=q('oc-error').textContent;await load();if(error)text('oc-error',error);}
 }
 function mount(){
  panel=document.getElementById('desktop-connections-panel');if(!panel||panel.dataset.mounted)return;
  panel.dataset.mounted='true';
  panel.innerHTML=`<div class="oc-connections">
   <section class="oc-card"><div class="oc-heading"><div><h2>Computador e Connect</h2><p>O agente faz parte do Desktop e inicia com o aplicativo.</p></div><span id="oc-status" class="oc-badge" role="status">Consultando…</span></div>
   <dl class="oc-summary"><div><dt>Serviço</dt><dd id="oc-engine">—</dd></div><div><dt>Servidor</dt><dd id="oc-server">—</dd></div><div><dt>Projetos</dt><dd id="oc-count">—</dd></div></dl>
   <p id="oc-legacy" class="oc-note" hidden>Se o Okestre Local anterior estiver aberto, encerre-o uma única vez pelo ícone da bandeja. O Desktop assume a conexão sem refazer o pareamento.</p>
   <div class="oc-actions"><button class="btn btn-secondary" id="oc-refresh" type="button">Atualizar</button><button class="btn btn-secondary" id="oc-pause" type="button" disabled>Pausar conexão</button><a id="oc-work" class="btn btn-secondary" href="/chatgpt-work" target="_blank" rel="noopener" hidden>Gerenciar ChatGPT Work</a></div>
   <button class="btn btn-secondary" id="oc-reconnect" type="button" hidden>Reconectar minha conta</button><form id="oc-pair" hidden><h3>Autorizar computador</h3><p>Entre na sua conta do Connect pelo navegador e autorize este computador. O Desktop reconhece a autorização automaticamente, sem copiar ou digitar códigos.</p><label class="oc-field">Servidor<input class="text-input" id="oc-pair-server" type="url" value="https://connect.okestre.com.br" required></label><button class="btn btn-primary" id="oc-pair-submit" type="submit" disabled>Conectar com minha conta</button><div id="oc-enroll-pending" class="oc-note" hidden><p>Confirme no navegador o identificador <strong id="oc-enroll-verification"></strong>. A solicitação é válida por 10 minutos.</p><div class="oc-actions"><a id="oc-enroll-link" class="btn btn-secondary" target="_blank" rel="noopener noreferrer">Abrir autorização no navegador</a><button id="oc-enroll-cancel" class="btn btn-secondary" type="button">Cancelar</button></div></div><details><summary>Conexão legada por código</summary><p class="oc-muted">Use apenas se o Connect ainda não oferecer autenticação integrada.</p><label class="oc-field">Código de conexão<input class="text-input" id="oc-pair-code" type="password" autocomplete="off"></label><button class="btn btn-secondary" id="oc-legacy-pair" type="button" disabled>Conectar por código</button></details></form></section>
   <section class="oc-card" id="oc-central" hidden><div class="oc-heading"><div><h2>ChatGPT Work · Inscrição central</h2><p>Uma única automação para os projetos autorizados deste dispositivo.</p></div></div><p id="oc-central-state" role="status"></p><p id="oc-central-expiry" class="oc-muted"></p><dl class="oc-summary"><div><dt>Identificador do dispositivo</dt><dd id="oc-device-id">—</dd></div><div><dt>Evento MCP</dt><dd>okestre.device.request.created</dd></div></dl><p class="oc-muted">Na primeira configuração, autorize explicitamente projetos atuais e futuros no OAuth do plugin. Copie as instruções e use uma automação Work. O Connect deve estar atualizado; não é necessário cadastrar cada projeto na automação.</p><div class="oc-actions"><button id="oc-copy-setup" class="btn btn-secondary" type="button" disabled>Copiar instruções de conexão</button></div></section>
   <section class="oc-card"><div class="oc-heading"><div><h2>Política de compartilhamento</h2><p>Autorize automaticamente projetos cadastrados e futuros, sem repetir o pareamento.</p></div></div><div class="oc-policy"><label class="oc-field">Novos projetos<select id="oc-policy" class="text-input" disabled><option value="off">Não compartilhar automaticamente</option><option value="read">Somente leitura</option><option value="write">Leitura e edição</option></select></label><button class="btn btn-primary" id="oc-policy-save" type="button" disabled>Aplicar política</button></div><p class="oc-muted">A política não altera permissões já definidas, não restaura acessos removidos e não substitui as autorizações OAuth ou de terminal. Desativar impede novos compartilhamentos; para interromper o acesso existente, altere a permissão do projeto ou pause a conexão.</p></section>
   <section class="oc-card"><div class="oc-heading"><div><h2>Permissões por projeto</h2><p>Controle o acesso de cada pasta do workspace.</p></div><input id="oc-search" class="text-input" type="search" placeholder="Pesquisar projetos" aria-label="Pesquisar projetos"></div><div class="oc-table-head"><span>Projeto</span><span>Sincronização / Work</span><span>Permissão</span></div><div id="oc-rows"><p class="oc-muted">Consultando projetos…</p></div></section>
   <p id="oc-feedback" role="status" class="oc-muted"></p><p id="oc-error" role="alert" class="oc-error"></p></div>`;
  q('oc-refresh').onclick=load;
  q('oc-copy-setup').onclick=async()=>{
   if(!model?.device_id)return;
   const instructions='Crie uma automação Work para o plugin Okestre, evento MCP okestre.device.request.created, filtro device_id: '+model.device_id+'. Use o project_id e request_id recebidos em cada evento, nunca um ID fixo. Chame chatgpt_claim_request com esses IDs; se falhar, não execute. Confirme o device_id retornado e trabalhe exclusivamente no projeto reivindicado com suas permissões existentes. Se mode for contextual_read_only ou contextual_flowchart, siga o contrato retornado; no canvas, aguarde a confirmação real antes de concluir. Finalize com chatgpt_complete_request, os mesmos IDs, claim_token, status e relatório de testes e pendências. Não envie credenciais. Renove a inscrição conforme indicado pelo servidor.';
   try{await navigator.clipboard.writeText(instructions);text('oc-feedback','Instruções copiadas. Cole na automação do ChatGPT Work.');}
   catch{const field=document.createElement('textarea');field.value=instructions;field.readOnly=true;field.className='text-input';field.setAttribute('aria-label','Instruções de inscrição central');q('oc-central').append(field);field.select();}
  };
  q('oc-pause').onclick=()=>{if(model)mutate('engine_pause',{paused:!model.paused});};
  q('oc-policy-save').onclick=()=>{
   const mode=q('oc-policy').value;
   if(mode===model.policy)return;
   if(mode!=='off'&&!confirm('Autorizar automaticamente os projetos cadastrados ainda sem decisão de acesso e os projetos futuros em modo '+modes.find(m=>m[0]===mode)[1]+'? O conteúdo autorizado poderá ser acessado pelo ChatGPT conforme as permissões MCP.')){q('oc-policy').value=model.policy;return;}
   mutate('engine_policy',{mode});
  };
  q('oc-search').oninput=()=>{if(model)render();};
  q('oc-pair').onsubmit=async event=>{
   event.preventDefault();
   if(busy||!model||model.paired||model.enrollment)return;
   busy=true;render();text('oc-error','');
   try{
    model.enrollment=await action('engine_enroll_begin',{server:q('oc-pair-server').value});
    render();
    text('oc-feedback','Autorize o computador no navegador. O Desktop concluirá a conexão automaticamente.');
    // The existing Electron external-link handler opens the system browser.
    q('oc-enroll-link').click();
   }catch(error){text('oc-error',error.message);}
   finally{busy=false;render();}
  };
  q('oc-reconnect').onclick=async()=>{
   if(busy||!model?.paired||model.enrollment)return;
   if(!confirm('Reconectar uma credencial recusada? Após autorizar sua conta, será necessário escolher novamente os projetos compartilhados. Os arquivos locais serão preservados.'))return;
   busy=true;render();
   try{model.enrollment=await action('engine_enroll_reconnect');render();q('oc-enroll-link').click();}
   catch(error){text('oc-error',error.message);}
   finally{busy=false;render();}
  };
  q('oc-enroll-cancel').onclick=()=>mutate('engine_enroll_cancel',{});
  q('oc-legacy-pair').onclick=()=>{
   const code=q('oc-pair-code').value;const server=q('oc-pair-server').value;q('oc-pair-code').value='';
   if(code&&model&&confirm('Conectar este computador ao servidor '+server+'?'))mutate('engine_pair',{server,code});
  };
  async function pollEnrollment(){
   if(busy||!model?.enrollment||!model.owned)return;
   busy=true;
   try{
    const result=await action('engine_enroll_poll');
    if(result.state!=='pending'){
     model.enrollment=null;
     text('oc-feedback',result.state==='connected'?'Computador conectado. Defina a política de compartilhamento dos projetos.':result.state==='denied'?'Autorização recusada.':'Solicitação expirada. Inicie uma nova conexão.');
     busy=false;await load();
    }
   }catch(error){text('oc-error',error.message);}
   finally{busy=false;}
  }
  const enrollmentTimer=setInterval(pollEnrollment,3000);
  window.addEventListener('pagehide',()=>clearInterval(enrollmentTimer),{once:true});
  window.okestreDesktopConnections={load};
  if(!panel.hidden)load();
  timer=setInterval(()=>{if(!panel.hidden&&document.getElementById('tab-settings')?.classList.contains('active')&&!busy&&(!loaded||(!panel.contains(document.activeElement)||document.activeElement===q('oc-search'))))load();},5000);
  window.addEventListener('pagehide',()=>clearInterval(timer),{once:true});
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount);else mount();
})();
