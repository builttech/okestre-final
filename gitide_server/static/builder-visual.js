(() => {
  'use strict';
  const frames = new Map(), pending = new Map();
  let active = null;
  const starting = new Set();
  const status = (text, retry=false) => {
    text=text||frames.get(active)?.sourceWarning||'';
    document.getElementById('builder-status').textContent=text;
    document.getElementById('builder-notice').hidden=!text;
    document.getElementById('builder-retry').hidden=!retry;
  };
  function command(entry, action, args={}) {
    if(!entry?.ready) return Promise.reject(new Error('O Builder ainda está carregando. Aguarde antes de sair.'));
    return new Promise((resolve,reject)=>{
      const id=crypto.randomUUID();
      const timeout=setTimeout(()=>{pending.delete(id);reject(new Error('O salvamento não foi confirmado. Mantenha o Builder aberto e tente novamente.'));},25000);
      pending.set(id,{entry,resolve,reject,timeout});
      entry.frame.contentWindow.postMessage({type:'okestre:builder-command',id,action,...args},entry.origin);
    });
  }
  async function flushAll() {
    await window.okestreNativeAI?.flushAll();
    for(const entry of frames.values()) await command(entry,'save');
    return true;
  }
  async function open() {
    document.body.classList.add('builder-tools-active');
    if(typeof state !== 'undefined') active=state.activeProjectId;
    for(const [id,entry] of frames) entry.frame.hidden=id!==active;
    if(starting.has(active))return;
    if(!window.OKESTRE_DESKTOP_KEY){status('O Builder Visual está disponível no Okestre Desktop.');return;}
    if(!active){status('Selecione um projeto do Okestre.');return;}
    const existing=frames.get(active);
    document.querySelectorAll('[data-builder-panel]').forEach(button=>button.disabled=!existing?.ready);
    if(existing){existing.frame.hidden=false;selectTool(existing.panel||'layers');if(existing.ready){syncTheme(existing);status('');}return;}
    const projectId=active;starting.add(projectId);
    status('Iniciando Builder Visual…');
    try {
      const response=await fetch('/desktop/action',{method:'POST',headers:{'Content-Type':'application/json','X-Desktop-Key':window.OKESTRE_DESKTOP_KEY},body:JSON.stringify({action:'builder_start',project_id:projectId})});
      const data=await response.json();
      if(!response.ok||!data.ok)throw new Error(data.error||'Não foi possível abrir o Builder.');
      const url=new URL(data.url);
      if(url.protocol!=='http:'||url.hostname!=='127.0.0.1'||url.origin!==data.origin)throw new Error('Endereço do Builder inválido.');
      await window.okestreWindow?.allowEditorClipboard?.(url.origin);
      const frame=document.createElement('iframe');
      frame.title='Builder Visual — projetos e editor';
      frame.allow='clipboard-read; clipboard-write';
      frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-forms allow-downloads allow-popups allow-modals');
      url.searchParams.set('okestreTheme',document.documentElement.dataset.theme==='light'?'light':'dark');
      frame.src=url.href;frame.hidden=active!==projectId;
      frames.set(projectId,{frame,origin:data.origin,ready:false});
      document.getElementById('builder-frame-container').append(frame);
    } catch(error){if(active===projectId)status(error.message,true);} finally {starting.delete(projectId);}
  }
  window.addEventListener('okestre:model-catalog-changed',event=>{
    for(const entry of frames.values())entry.frame.contentWindow?.postMessage({type:'okestre:openai-models-changed',models:event.detail},entry.origin);
  });
  window.addEventListener('message',async event=>{
    const entry=[...frames.values()].find(item=>event.source===item.frame.contentWindow&&event.origin===item.origin);
    if(!entry)return;
    if(event.data?.type==='okestre:openai-models-request'){
      await window.okestreReplyModelCatalog?.(entry,event.data.id);
      return;
    }
    if(event.data?.type==='okestre:builder-source') {
      const projectId=[...frames.entries()].find(([,value])=>value===entry)?.[0];
      try {
        const response=await fetch(`/api/projects/${projectId}/builder/source`,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+state.apiKey},body:JSON.stringify({files:event.data.files,assets:event.data.assets,directories:event.data.directories||[]})});
        const data=await response.json();
        if(!response.ok)throw new Error(data.detail||'Falha ao atualizar o front-end.');
        entry.sourceWarning=data.code==='external_source_conflict'
          ? 'Builder disponível. Sincronização do front-end pendente; alterações externas preservadas: '+data.conflicts.join(', ')
          : '';
        entry.frame.contentWindow.postMessage({type:'okestre:builder-source-result',id:event.data.id,ok:true,synced:data.synced!==false,warning:entry.sourceWarning},entry.origin);
        if(frames.get(active)===entry)status('');
      } catch(error) {
        entry.frame.contentWindow.postMessage({type:'okestre:builder-source-result',id:event.data.id,ok:false,error:error.message},entry.origin);
        if(frames.get(active)===entry)status(error.message);
      }
    }
    if(event.data?.type==='okestre:builder-ready') {
      entry.ready=true;
      syncTheme(entry);
      if(frames.get(active)===entry){status('');document.querySelectorAll('[data-builder-panel]').forEach(button=>button.disabled=false);}
    }
    if(event.data?.type==='okestre:builder-panel') {
      entry.panel=event.data.panel;
      if(frames.get(active)===entry)selectTool(entry.panel);
    }
    if(event.data?.type==='okestre:builder-save-status' && frames.get(active)===entry)status(event.data.ok?'':event.data.error);
    if(event.data?.type==='okestre:builder-result') {
      const request=pending.get(event.data.id);
      if(!request||request.entry!==entry)return;
      clearTimeout(request.timeout);pending.delete(event.data.id);
      if(event.data.ok)request.resolve(true);else request.reject(new Error(event.data.error||'Não foi possível salvar.'));
    }
  });
  function visualRequest(entry,action,args={},signal){
    if(!entry?.ready||signal?.aborted)return Promise.reject(Error('Builder indisponível.'));
    return new Promise((resolve,reject)=>{
      const id=crypto.randomUUID();
      const finish=(error,result)=>{clearTimeout(timer);window.removeEventListener('message',receive);signal?.removeEventListener('abort',abort);error?reject(error):resolve(result);};
      const abort=()=>{entry.frame.contentWindow.postMessage({type:'okestre:builder-visual-action',id,action:'cancel'},entry.origin);finish(Error('Operação visual interrompida.'));};
      const receive=e=>{if(e.source===entry.frame.contentWindow&&e.origin===entry.origin&&e.data?.type==='okestre:builder-visual-result'&&e.data.id===id)finish(e.data.ok?null:Error(e.data.error),e.data.result);};
      const timer=setTimeout(()=>finish(Error('Builder não confirmou a operação.')),5000);
      signal?.addEventListener('abort',abort,{once:true});window.addEventListener('message',receive);
      entry.frame.contentWindow.postMessage({type:'okestre:builder-visual-action',id,action,...args},entry.origin);
    });
  }
  async function visualInspector(signal){
    const before=visualSnapshot(),entry=frames.get(active);
    const details=await visualRequest(entry,'snapshot',{},signal);
    if(signal?.aborted||frames.get(active)!==entry||visualSnapshot().project!==before.project)throw Error('Projeto do Builder alterado.');
    return {...before,...details,context:{...before.context,...details.context}};
  }
  async function visualEdit(kind,action,expected,signal){
    const before=visualSnapshot(),entry=frames.get(active);
    if(before.project!==expected.project||before.context.panel!==expected.context.panel||!expected.revision||!['select','layout','padding'].includes(kind))throw Error('Consulte o inspetor do Builder.');
    const result=await visualRequest(entry,kind,{revision:expected.revision,...action},signal);
    if(signal?.aborted||frames.get(active)!==entry||visualSnapshot().project!==before.project)throw Error('Projeto alterado; confira o editor.');
    return {ok:true,message:result.message};
  }
  function visualSnapshot(){
    const entry=frames.get(active);
    if(!entry?.ready||entry.frame.hidden||state.activeTab!=='tab-builder-visual'||String(active)!==String(state.activeProjectId))throw Error('Builder ainda indisponível.');
    return {project:String(active),context:{panel:entry.panel||'layers',panels:['insert','layers','pages-layers','library','presets','media','locale','cms','branches','code']}};
  }
  async function visualPanel(panel,expected,signal){
    const before=visualSnapshot();
    if(signal?.aborted||before.project!==expected.project||before.context.panel!==expected.context.panel||!before.context.panels.includes(panel))throw Error('O estado do Builder mudou.');
    const entry=frames.get(active);
    await command(entry,'panel',{panel});
    if(signal?.aborted||frames.get(active)!==entry||visualSnapshot().context.panel!==panel)throw Error('Painel não confirmado pelo Builder.');
    return {ok:true,message:'Painel '+panel+' aberto. Nenhum componente foi editado.'};
  }
  window.okestreBuilderUI={open,flushAll,visualSnapshot,visualPanel,visualInspector,visualEdit};
  function selectTool(panel) {
    document.querySelectorAll('[data-builder-panel]').forEach(button=>{
      const selected=button.dataset.builderPanel===panel;
      button.classList.toggle('active',selected);button.setAttribute('aria-pressed',String(selected));
    });
  }
  // The iframe is cross-origin; send only the resolved public design tokens.
  const themeTokens=['--shell-bg','--shell-panel','--shell-hover','--shell-active','--shell-border','--shell-text','--shell-muted','--shell-font'];
  function syncTheme(entry) {
    if(!entry.ready)return;
    const root=document.documentElement, styles=getComputedStyle(root);
    const tokens=Object.fromEntries(themeTokens.map(name=>[name,styles.getPropertyValue(name).trim()]).filter(([,value])=>value));
    command(entry,'theme',{theme:root.dataset.theme==='light'?'light':'dark',tokens}).catch(()=>{});
  }
  document.addEventListener('DOMContentLoaded',()=>{
    const navigation=document.createElement('nav');navigation.className='builder-tool-navigation';navigation.setAttribute('aria-label','Ferramentas do Builder');
    const tools=[['vibe','sparkles','IA do Builder'],['insert','plus','Inserir elementos'],['layers','layers','Camadas'],['pages-layers','files','Páginas'],['library','library','Componentes'],['presets','palette','Estilos'],['media','image','Imagens'],['locale','languages','Idiomas'],['cms','database','CMS'],['branches','git-branch','Versões visuais'],['code','code','Código']];
    navigation.innerHTML=tools.map(([id,icon,label])=>`<button type="button" class="builder-tool-button" data-builder-panel="${id}" aria-pressed="false" disabled><i data-lucide="${icon}"></i><span>${label}</span></button>`).join('')+'<button type="button" class="builder-tool-button" data-builder-agent><i data-lucide="bot"></i><span>Agente IA do Okestre</span></button>';
    document.querySelector('.sidebar').append(navigation);
    navigation.querySelector('[data-builder-agent]').onclick=()=>switchTab('tab-agent');
    navigation.addEventListener('click',async event=>{
      const button=event.target.closest('[data-builder-panel]');if(!button)return;
      try{await command(frames.get(active),'panel',{panel:button.dataset.builderPanel});}catch(error){status(error.message);}
    });
    window.refreshLucideIcons?.();
    new MutationObserver(()=>{
      const isBuilder=document.getElementById('tab-builder-visual').classList.contains('active');
      if(!isBuilder)document.body.classList.remove('builder-tools-active');
      else if(!document.body.classList.contains('builder-tools-active'))open();
    }).observe(document.getElementById('tab-builder-visual'),{attributes:true,attributeFilter:['class']});
    new MutationObserver(()=>frames.forEach(syncTheme)).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme','style']});
    document.getElementById('builder-retry').onclick=open;
    window.addEventListener('gitide:active-project-changed',event=>{
      active=event.detail.projectId;
      selectTool(frames.get(active)?.panel||'layers');
      for(const [id,entry] of frames){entry.frame.hidden=id!==active;if(id!==active&&entry.ready)command(entry,'save').catch(error=>status(error.message));}
      if(document.getElementById('tab-builder-visual').classList.contains('active'))open();
    });
  });
})();
