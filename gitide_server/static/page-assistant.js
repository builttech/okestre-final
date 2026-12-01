/* Dock only: the conversation, composer, model selector and events are the existing AgentChat. */
(() => {
 const pages={
  'tab-files':'Arquivos','tab-documents':'Documentos','tab-project-flow':'Fluxo do projeto',
  'tab-flowcharts':'Fluxogramas','tab-diagrams':'Diagramas ER',
  'tab-terminal':'Terminal','tab-git':'Git','tab-ops-infra':'Computer','tab-database':'Banco',
  'tab-tokens':'Tokens','tab-system-tests':'Testes E2E','tab-qa':'QA','tab-engineering-metrics':'Metrics',
  'tab-estimation':'Estimativas','tab-logs':'Histórico','tab-sdd':'Harness',
  'tab-discovery':'Discovery','tab-settings':'Configurações'
 };
 function selection(page){
  if(page==='tab-flowcharts'){
   const input=document.getElementById('fc-name');
   if(!input||!input.closest('.fc-studio-editor'))return 'Biblioteca de fluxogramas';
   return ('Fluxograma: '+input.value+(input.closest('.fc-root')?.querySelector('.fc-statusbar')?.textContent.includes('Não salvo')?' (alterações não salvas)':'')).slice(0,300);
  }
  if(page==='tab-project-flow')return ('Fluxo oficial · '+(document.getElementById('pf-fc-name')?.value||'')).slice(0,300);
  if(page==='tab-files')return (document.getElementById('active-file-name')?.textContent||'').trim().slice(0,300);
  if(page==='tab-settings')return ('Seção: '+(document.querySelector('[data-settings-tab-panel]:not([hidden])')?.dataset.settingsTabPanel||'')).slice(0,300);
  return '';
 }
 function mount(){
  const trigger=document.getElementById('btn-page-assistant'),surface=document.querySelector('.ok-workspace-surface');
  if(!trigger||!surface||document.getElementById('page-assistant'))return;
  const panel=document.createElement('aside');panel.id='page-assistant';panel.className='ok-context-panel';panel.hidden=true;panel.setAttribute('aria-label','IA contextual da página');
  panel.innerHTML='<header class="pa-header ok-context-panel-header"><strong data-pa-title>IA contextual</strong><button type="button" class="pa-icon ok-context-panel-close" data-pa-close aria-label="Fechar painel de IA" title="Fechar painel de IA"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></header><div class="pa-controls"><select aria-label="Conversas desta página" data-pa-chats disabled><option>Nova conversa</option></select><button type="button" class="pa-icon" data-pa-new aria-label="Nova conversa" title="Nova conversa" disabled><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button></div><p class="pa-notice" role="status" hidden></p><div class="pa-native-host"></div>';
  surface.append(panel);
  const $=s=>panel.querySelector(s),host=$('.pa-native-host'),title=$('[data-pa-title]'),chats=$('[data-pa-chats]'),fresh=$('[data-pa-new]'),notice=$('.pa-notice');
  let current=null,entry=null,generation=0;
  function active(){
   const app=typeof state!=='undefined'?state:window.gitideAppState||{};
   const page=app.activeTab,project=app.activeProjectId;
   return project&&pages[page]?{page,projectId:project,key:JSON.stringify([String(project),page])}:null;
  }
  function message(text){notice.textContent=text||'';notice.hidden=!text;}
  function controls(value){
   if(!value||current?.key!==value.key||panel.hidden)return;
   entry=value;
   const data=value.chats;
   chats.replaceChildren();
   chats.add(new Option('Nova conversa',''));
   for(const chat of data?.chats||[])chats.add(new Option(chat.title,chat.id));
   chats.value=data?.active||'';chats.disabled=!data||data.running;fresh.disabled=!data||data.running;
   message(value.saveError?'Não foi possível salvar a conversa. Mantenha a janela aberta.':value.ready?'':'Carregando IA…');
  }
  function hide(){generation++;current=null;entry=null;panel.hidden=true;trigger.setAttribute('aria-expanded','false');trigger.setAttribute('aria-label','Abrir IA contextual');}
  async function sync(){
   const next=active();trigger.disabled=!next;trigger.hidden=!next;
   if(!next){hide();return;}
   if(panel.hidden)return;
   if(current?.key===next.key)return;
   const seq=++generation;current=next;entry=null;
   title.textContent='IA · '+pages[next.page];
   title.title='Consulta · '+(selection(next.page)||pages[next.page]);
   host.querySelectorAll('iframe').forEach(frame=>frame.hidden=true);
   chats.replaceChildren(new Option('Nova conversa',''));chats.disabled=true;fresh.disabled=true;message('Carregando IA…');
   try{
    const value=await window.okestreNativeAI.openContext({...next,host,selection:()=>selection(next.page),onUpdate:controls});
    if(seq!==generation||panel.hidden)return;
    entry=value;value.frame.hidden=false;controls(value);
   }catch(error){if(seq===generation){message(error.message);current=null;}}
  }
  function show(){if(!active()||window.okestreSkills?.closeVisible?.()===false)return;panel.hidden=false;trigger.setAttribute('aria-expanded','true');trigger.setAttribute('aria-label','Fechar IA contextual');sync();}
  trigger.onclick=()=>panel.hidden?show():hide();
  $('[data-pa-close]').onclick=()=>{hide();trigger.focus();};
  fresh.onclick=()=>window.okestreNativeAI.selectContext(entry,null);
  chats.onchange=()=>window.okestreNativeAI.selectContext(entry,chats.value||null);
  panel.addEventListener('keydown',event=>{if(event.key==='Escape'){hide();trigger.focus();}});
  const observer=new MutationObserver(()=>queueMicrotask(sync));
  document.querySelectorAll('.tab-pane.ok-page').forEach(el=>observer.observe(el,{attributes:true,attributeFilter:['class']}));
  window.addEventListener('gitide:active-project-changed',()=>{window.okestreNativeAI?.cancelContexts(active()?.projectId);sync();});
  window.addEventListener('gitide:projects-loaded',sync);
  sync();
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount);else mount();
})();
