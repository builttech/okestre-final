/* Setup only. Device strings are rendered with textContent, never HTML. */
(() => {
  const el = (id) => document.getElementById(id);
  let csrf = '', devices = [], projects = [], selected = '', step = 1, busy = false, automatic = false, legacyOpen = false;
  const drafts = new Map();
  const errors = { device_not_authorized: 'O computador não está autorizado. Atualize a conexão.', project_name_exists: 'Um dos nomes já está em uso. Altere o nome e tente novamente. Nenhum projeto do lote foi adicionado.', invalid_project: 'Confira as pastas e os nomes dos projetos.', root_session_required: 'Entre novamente com sua conta de administração.', csrf_invalid: 'Sua sessão mudou. Atualize a página.', invalid_request_or_duplicate_project: 'Confira os nomes: cada projeto deve ter um nome exclusivo.' };
  const usable = (d) => !d.revoked && !d.pending && !d.expired;
  const current = () => devices.find((d) => d.id === selected && usable(d));
  const linked = () => projects.filter((p) => p.device_id === selected);
  const key = (root) => selected + ':' + root.id;
  const isBound = (root) => linked().some((p) => p.root_id === root.id);
  function notice(text, error = false) { el('notice').textContent = text; el('notice').className = error ? 'error' : ''; }
  function node(tag, text, className) { const n = document.createElement(tag); if (text) n.textContent = text; if (className) n.className = className; return n; }
  function button(text, callback) { const b = node('button', text, 'secondary'); b.type = 'button'; b.onclick = () => action(callback); return b; }
  async function request(path, body) {
    const response = await fetch('/api/local/' + path, { credentials: 'same-origin', cache: 'no-store',
      ...(body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: JSON.stringify(body) }) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(errors[data.detail] || 'Não foi possível concluir. Atualize a conexão e tente novamente.');
    return data;
  }
  function controls() {
    document.querySelectorAll('button,input,select').forEach((n) => { if(!n.closest('#chatgpt-requests'))n.disabled = busy; });
    const available = (current()?.roots || []).filter((r) => !isBound(r));
    const count = available.filter((r) => drafts.get(key(r))?.checked).length;
    document.querySelector('[data-step="2"]').disabled = busy || !current();
    document.querySelector('[data-step="3"]').disabled = busy || !linked().length || !current();
    el('to-projects').disabled = busy || !current();
    el('add-projects').disabled = busy || !count;
    el('add-projects').textContent = count ? 'Adicionar ' + count + ' projeto(s) selecionado(s)' : 'Adicionar projetos selecionados';
    el('selection-count').textContent = count + ' selecionado(s)';
    el('select-all').disabled = busy || !available.length;
    el('select-all').checked = available.length > 0 && count === available.length;
    el('select-all').indeterminate = count > 0 && count < available.length;
    el('to-gpt').hidden = !linked().length;
  }
  async function action(callback) {
    if (busy) return;
    busy = true; controls();
    try { await callback(); } catch (error) { notice(error.message, true); }
    finally { busy = false; controls(); }
  }
  function go(next, focus = true) {
    if ((next > 1 && !current()) || (next === 3 && !linked().length)) return;
    step = next;
    for (let i = 1; i <= 3; i++) {
      el('step-' + i).hidden = (automatic && !legacyOpen) || i !== step;
      const tab = document.querySelector('[data-step="' + i + '"]');
      if (i === step) tab.setAttribute('aria-current', 'step'); else tab.removeAttribute('aria-current');
    }
    controls();
    if (focus && (!automatic || legacyOpen)) el(['', 'computer-title', 'projects-title', 'gpt-title'][step]).focus();
  }
  function renderOverview() {
    el('connect-overview').hidden = !automatic;
    el('legacy-steps').hidden = automatic && !legacyOpen;
    if (!automatic) return;
    el('connect-title').textContent = 'Dispositivos e projetos';
    el('connect-description').textContent = 'O Connect reconhece automaticamente os computadores autenticados e as pastas autorizadas no Okestre. Nenhum cadastro manual é necessário.';
    el('legacy-toggle').textContent = legacyOpen ? 'Ocultar gerenciamento legado' : 'Gerenciamento legado';
    const active = devices.filter(usable);
    const online = active.filter(d => d.online);
    const shared = active.reduce((n,d)=>n+d.roots.length,0);
    const synchronized = projects.filter(p=>online.some(d=>d.id===p.device_id)).length;
    const summary = el('overview-summary'); summary.replaceChildren();
    for (const [label,value] of [['Computadores online',online.length+' / '+active.length],['Pastas autorizadas',shared],['Projetos registrados',projects.length],['Projetos online',synchronized]]) {
      const metric=node('div',null,'overview-metric');metric.append(node('small',label),node('strong',String(value)));summary.append(metric);
    }
    const list = el('overview-devices');list.replaceChildren();
    if (!active.length) list.append(node('p','Nenhum computador autenticado. Abra Configurações → Conexões e permissões no Okestre para conectar sua conta.','empty'));
    for (const device of active) {
      const group=node('article',null,'overview-device');
      const head=node('div',null,'section-heading');
      const title=node('div');title.append(node('strong',device.name),node('p',device.roots.length+' pasta(s) anunciada(s)'));
      head.append(title,node('span',device.online?'Online':'Offline · aguardando reconexão','badge'+(device.online?'':' offline')));
      group.append(head);
      for (const root of device.roots) {
        const project=projects.find(p=>p.device_id===device.id&&p.root_id===root.id);
        const row=node('div',null,'overview-project');
        const info=node('div');info.append(node('strong',project?.name||root.name),node('p',root.name===project?.name?'Projeto #'+project.id:project?'Pasta: '+root.name+' · Projeto #'+project.id:'Pasta: '+root.name));
        row.append(info,node('span',root.writable?'Leitura e edição':'Somente leitura','root-permission'),
          node('span',!project?'Registro pendente':device.online?'Sincronizado':'Registrado · offline','badge'+(!project||!device.online?' offline':'')));
        group.append(row);
      }
      if(!device.roots.length)group.append(node('p','Nenhuma pasta autorizada anunciada.','hint'));
      list.append(group);
    }
  }
  function render() {
    renderOverview();
    const active = devices.filter(usable);
    el('devices').replaceChildren();
    if (!active.length) el('devices').append(node('div', 'Nenhum computador pareado. Comece gerando um código abaixo.', 'empty'));
    for (const d of devices) {
      const card = node('div', null, 'card');
      const label = node('label', null, 'device-choice');
      const radio = document.createElement('input'); radio.type = 'radio'; radio.name = 'device'; radio.value = d.id; radio.checked = selected === d.id;
      radio.onchange = () => { selected = d.id; notice(''); render(); };
      const info = node('div'); info.append(node('strong', d.name), node('p', d.roots.length + ' pasta(s) compartilhada(s)'), node('span', d.online ? 'Online' : 'Offline — abra o Okestre Local no Windows', 'badge' + (d.online ? '' : ' offline')));
      if (usable(d)) label.append(radio);
      const state = d.revoked ? 'Revogado' : d.pending ? 'Aguardando pareamento' : d.expired ? 'Credencial expirada' : d.expires_at ? 'Acesso válido até ' + new Date(d.expires_at * 1000).toLocaleDateString('pt-BR') : 'Sem expiração automática';
      if (!usable(d)) info.querySelector('.badge').remove();
      info.append(node('p', state));
      label.append(info); card.append(label);
      if (!d.pending && !d.revoked) card.append(button('Revogar', async () => {
        if (!confirm('Revogar o acesso de ' + d.name + '? Os arquivos serão preservados.')) return;
        await request('revoke', { device_id: d.id }); await refresh(); notice('Acesso do computador revogado.');
      })); el('devices').append(card);
    }
    el('pair-details').querySelector('summary').textContent = active.length ? 'Adicionar outro computador' : 'Conectar meu computador';
    if (!active.length) el('pair-details').open = true;
    const device = current();
    el('computer-summary').textContent = device ? 'Selecionado: ' + device.name : 'Escolha um computador para continuar.';
    el('selected-computer').textContent = device ? 'Pastas compartilhadas por ' + device.name + (device.online ? '.' : ' — computador offline.') : '';
    el('roots').replaceChildren();
    if (!device?.roots.length) el('roots').append(node('div', 'Nenhuma pasta recebida ainda. Adicione as pastas no aplicativo Windows e clique em Atualizar pastas.', 'empty'));
    for (const root of device?.roots || []) {
      const card = node('div', null, 'card');
      const bound = linked().find((p) => p.root_id === root.id);
      if (bound) {
        const info = node('div'); info.append(node('strong', bound.name), node('p', 'Pasta: ' + root.name)); card.append(info, node('span', 'Já adicionado', 'badge'));
      } else {
        if (!drafts.has(key(root))) drafts.set(key(root), { checked: false, name: root.name });
        const draft = drafts.get(key(root));
        const choice = node('label', null, 'root-choice');
        const check = document.createElement('input'); check.type = 'checkbox'; check.checked = draft.checked; check.setAttribute('aria-label', 'Selecionar ' + root.name);
        check.onchange = () => { draft.checked = check.checked; controls(); };
        choice.append(check, node('span', root.name));
        const nameLabel = node('label', 'Nome do projeto', 'root-name');
        const name = document.createElement('input'); name.value = draft.name; name.maxLength = 100; name.setAttribute('aria-label', 'Nome do projeto ' + root.name); name.oninput = () => { draft.name = name.value; };
        nameLabel.append(name); card.append(choice, nameLabel);
      }
      card.append(node('span', root.writable ? 'Leitura e edição' : 'Somente leitura', 'root-permission'));
      card.append(button('Remover acesso', async () => {
        if (!confirm('Remover o acesso à pasta ' + root.name + '? Os arquivos no computador serão preservados.')) return;
        await request('remove-root', { device_id: selected, root_id: root.id });
        drafts.delete(key(root));
        await refresh(); notice('Acesso à pasta removido. Nenhum arquivo local foi apagado.');
      }));
      el('roots').append(card);
    }
    el('connected-projects').replaceChildren();
    for (const project of linked()) {
      const root = device?.roots.find((r) => r.id === project.root_id);
      const card = node('div', null, 'card'); const info = node('div');
      info.append(node('strong', project.name), node('p', device?.name || 'Computador indisponível'));
      card.append(info, node('span', !root ? 'Pasta não compartilhada no agente' : !device.online ? 'Computador offline' : 'Cadastrado no Okestre', 'badge'));
      el('connected-projects').append(card);
    }
    if (!current()) step = 1; else if (step === 3 && !linked().length) step = 2;
    go(step, false);
  }
  async function refresh() {
    const data = await request('devices'); csrf = data.csrf_token; devices = data.devices; projects = data.projects; automatic = data.auto_register === true;
    if (!current()) selected = devices.find(usable)?.id || '';
    render();
  }
  document.querySelectorAll('[data-step]').forEach((b) => { b.onclick = () => go(Number(b.dataset.step)); });
  document.querySelectorAll('[data-back]').forEach((b) => { b.onclick = () => go(Number(b.dataset.back)); });
  el('refresh').onclick = el('refresh-roots').onclick = () => action(async () => { await refresh(); notice('Conexão e pastas atualizadas.'); });
  el('to-projects').onclick = () => go(2);
  el('to-gpt').onclick = () => go(3);
  el('select-all').onchange = () => { for (const r of current()?.roots || []) if (!isBound(r)) drafts.get(key(r)).checked = el('select-all').checked; render(); };
  el('add-projects').onclick = () => action(async () => {
    const selections = (current()?.roots || []).filter((r) => !isBound(r) && drafts.get(key(r))?.checked).map((r) => ({ root_id: r.id, name: drafts.get(key(r)).name.trim() }));
    if (!selections.length || selections.some((p) => !p.name)) throw new Error('Selecione as pastas e preencha o nome de cada projeto.');
    if (new Set(selections.map((p) => p.name)).size !== selections.length) throw new Error('Use um nome diferente para cada projeto.');
    await request('bind-many', { device_id: selected, projects: selections });
    await refresh(); go(3); notice(selections.length + ' projeto(s) adicionado(s). Agora autorize o acesso no GPT.');
  });
  el('pair-form').onsubmit = (event) => { event.preventDefault(); action(async () => {
    const expiry = el('device-expiry').value;
    const data = await request('pair', { name: el('device-name').value, expires_in_months: expiry === 'never' ? null : Number(expiry) });
    el('pair-code').value = data.code; el('pair-result').hidden = false; el('pair-expiry').textContent = 'Sem expiração por tempo. Válido para um único pareamento; gerar outro código para este computador substitui o anterior.';
  }); };
  el('server-url').value = location.origin;
  el('device-expiry').onchange = () => { el('never-warning').hidden = el('device-expiry').value !== 'never'; };
  el('pair-details').addEventListener('toggle', () => { if (!el('pair-details').open) { el('pair-code').value = ''; el('pair-result').hidden = true; } });
  window.addEventListener('pagehide', () => { el('pair-code').value = ''; });
  el('copy-code').onclick = () => action(async () => {
    if (!el('pair-code').value) return;
    try { await navigator.clipboard.writeText(el('pair-code').value); notice('Código copiado.'); }
    catch (_) { notice('Selecione o código para copiá-lo.'); }
  });
  el('mcp-url').value = location.origin + '/mcp/';
  el('overview-mcp-url').value = el('mcp-url').value;
  el('overview-copy-url').onclick = () => action(async () => {
    try { await navigator.clipboard.writeText(el('overview-mcp-url').value); notice('URL MCP copiada.'); }
    catch (_) { el('overview-mcp-url').select(); notice('Selecione e copie a URL acima.'); }
  });
  el('legacy-toggle').onclick = () => {legacyOpen = !legacyOpen;render();};
  const inventoryTimer = setInterval(() => {
    if (automatic && !legacyOpen && !busy && !document.hidden) action(refresh);
  }, 10000);
  window.addEventListener('pagehide',()=>clearInterval(inventoryTimer),{once:true});
  el('copy-url').onclick = () => action(async () => {
    try { await navigator.clipboard.writeText(el('mcp-url').value); notice('URL copiada.'); }
    catch (_) { el('mcp-url').focus(); el('mcp-url').select(); notice('Selecione e copie a URL acima.'); }
  });
  const chatgptPanel=el('chatgpt-requests'), chatgptProject=el('chatgpt-project');
  let requestCsrf='', chatgptBusy=false, chatgptSeq=0, retryTimer, pendingSubmit=null;
  const labels={queued:'Na fila',delivering:'Enviando',delivered:'Recebido pelo ChatGPT',running:'Em execução',completed:'Concluída',failed:'Falha',delivery_failed:'Entrega não confirmada',cancelled:'Cancelada'};
  function showRequests(){
    const previous=chatgptProject.value;
    chatgptPanel.hidden=false;
    chatgptProject.replaceChildren(new Option('Selecione um projeto',''));
    for(const project of projects) {
      const device=devices.find(d=>d.id===project.device_id&&usable(d));
      if(device?.roots.some(r=>r.id===project.root_id))chatgptProject.add(new Option(project.name+' (#'+project.id+')',project.id));
    }
    if([...chatgptProject.options].some(o=>o.value===previous))chatgptProject.value=previous;
    chatgptPanel.scrollIntoView({block:'start'});
    loadRequests();
  }
  async function requestJob(project,body){
    const response=await fetch('/api/chatgpt/requests?project_id='+encodeURIComponent(project),{credentials:'same-origin',cache:'no-store',...(body?{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':requestCsrf},body:JSON.stringify(body)}:{})});
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw Error(typeof data.detail==='string'?data.detail:'Não foi possível consultar o ChatGPT Work.');
    return data;
  }
  function jobButton(label,fn){const b=node('button',label,'secondary');b.type='button';b.onclick=fn;return b;}
  async function loadRequests(){
    clearTimeout(retryTimer);
    const seq=++chatgptSeq, project=chatgptProject.value;
    el('chatgpt-send').disabled=true;
    const deviceId=projects.find(p=>String(p.id)===project)?.device_id;
    el('chatgpt-device-id').textContent=deviceId?'device_id: '+deviceId:'Selecione um projeto para identificar seu computador.';
    if(!project){el('chatgpt-subscription').textContent='Selecione o projeto que será utilizado pelo ChatGPT.';el('chatgpt-history').replaceChildren();return;}
    try{
      const data=await requestJob(project);
      if(seq!==chatgptSeq)return;
      requestCsrf=data.csrf_token;
      el('chatgpt-subscription').textContent=data.subscribed?(data.subscription_scope==='device'?'Assinatura Work central ativa para este dispositivo.':'Assinatura Work individual ativa.'):'Sem assinatura ativa. Configure a conexão inicial.';
      const history=el('chatgpt-history');history.replaceChildren();
      let active=false;
      for(const job of data.requests){
        const item=node('article',null,'chatgpt-job');
        const heading=node('div',null,'section-heading');
        heading.append(node('strong',labels[job.status]||job.status),node('small',new Date(job.created_at).toLocaleString('pt-BR')));
        item.append(heading,node('p',job.prompt));
        if(job.delivery_error)item.append(node('p',job.delivery_error));
        if(job.result)item.append(node('pre',job.result));
        const actions=node('div',null,'footer-actions');
        if(['queued','delivery_failed','delivering'].includes(job.status)&&job.attempts<5)actions.append(jobButton('Tentar entrega novamente',()=>mutate({action:'retry',id:job.id})));
        if(['queued','delivery_failed','delivered'].includes(job.status))actions.append(jobButton('Cancelar solicitação',()=>{if(confirm('Cancelar esta solicitação antes de ser assumida pelo ChatGPT?'))mutate({action:'cancel',id:job.id});}));
        item.append(actions,node('small','ID '+job.id));history.append(item);
        if(!['completed','failed','cancelled'].includes(job.status))active=true;
      }
      if(!data.requests.length)history.append(node('p','Nenhuma solicitação para este projeto.','empty'));
      el('chatgpt-send').disabled=chatgptBusy||!data.subscribed||active;
      if(active&&!chatgptPanel.hidden)retryTimer=setTimeout(loadRequests,4000);
    }catch(error){if(seq===chatgptSeq)el('chatgpt-subscription').textContent=error.message;}
  }
  async function mutate(body){
    if(chatgptBusy||!chatgptProject.value)return;
    chatgptBusy=true;el('chatgpt-send').disabled=true;chatgptProject.disabled=true;
    el('chatgpt-feedback').textContent='Processando solicitação…';
    try{
      const result=await requestJob(chatgptProject.value,body);
      if(body.action==='submit'){el('chatgpt-prompt').value='';pendingSubmit=null;}
      el('chatgpt-feedback').textContent=labels[result.status]||'Solicitação registrada.';
    }catch(error){el('chatgpt-feedback').textContent=error.message;}
    finally{chatgptBusy=false;chatgptProject.disabled=false;await loadRequests();}
  }
  el('chatgpt-open').onclick=showRequests;
  el('chatgpt-refresh').onclick=loadRequests;
  chatgptProject.onchange=()=>{pendingSubmit=null;loadRequests();};
  el('chatgpt-request-form').onsubmit=event=>{
    event.preventDefault();
    const prompt=el('chatgpt-prompt').value.trim();
    if(!prompt)return;
    if(!pendingSubmit||pendingSubmit.prompt!==prompt||pendingSubmit.project!==chatgptProject.value)
      pendingSubmit={id:crypto.randomUUID().replaceAll('-',''),prompt,project:chatgptProject.value};
    mutate({action:'submit',id:pendingSubmit.id,prompt});
  };
  action(async () => {
    await refresh();
    const requested = new URLSearchParams(location.search).get('project');
    const project = projects.find((p) => String(p.id) === requested);
    if (project && devices.some((d) => d.id === project.device_id && usable(d))) { selected = project.device_id; step = 3; render(); }
    if(new URLSearchParams(location.search).get('view')==='requests')showRequests();
  });
})();
