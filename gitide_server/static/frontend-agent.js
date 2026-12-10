/* Native visual execution: fixed semantic adapters, no arbitrary DOM or script actions. */
(() => {
 const pages={'tab-files':'Arquivos','tab-documents':'Documentos','tab-flowcharts':'Fluxogramas','tab-project-flow':'Project Flow','tab-agent-studio':'Agent Studio','tab-builder-visual':'Builder Visual','tab-diagrams':'Diagramas ER','tab-discovery':'Discovery'};
 const formRegistry={workflow_name:{page:'tab-project-flow',selector:'#pf-fc-name',limit:200},flowchart_filter:{page:'tab-flowcharts',selector:'#tab-flowcharts input[aria-label="Buscar fluxogramas"]',limit:120},discovery_url:{page:'tab-discovery',selector:'#discovery-url-input',limit:2000}};
 const supports=page=>Object.hasOwn(pages,page);
 const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 let active=null;
 const fail=message=>{throw Error(message);};
 function resolve(mode,page,prompt){
  if(mode==='backend')return 'backend';
  if(mode==='frontend')return 'frontend';
  // Deterministic selection once, before any provider or backend tool call.
  if(page)return supports(page)?'frontend':'backend';
  const q=String(prompt).toLocaleLowerCase('pt-BR');
  return /\b(fluxogramas?|mermaid|tiptap|monaco|project flow|agent studio|builder visual|diagramas? er|erdiagram|discovery)\b/.test(q)||/\b(documento|arquivo)\s+(?:aberto|atual|no editor)\b/.test(q)?'frontend':'backend';
 }
 function begin(entry,controller){
  if(active)fail('Já existe uma execução visual ativa nesta janela.');
  const project=String(entry.projectId),signal=controller.signal;
  let expectedPage=entry.page||state.activeTab,documentSnapshot=null,canvasSnapshot=null,codeSnapshot=null,closed=false,editorSnapshot=null,formSnapshot=new Map();
  const panel=document.createElement('section');panel.className='ok-frontend-run';panel.setAttribute('aria-label','Execução visual');
  const status=document.createElement('span');status.setAttribute('role','status');status.textContent='IA · execução visual';
  const stop=document.createElement('button');stop.type='button';stop.textContent='Interromper';stop.onclick=()=>controller.abort();
  const back=document.createElement('button');back.type='button';back.textContent='Voltar ao chat';back.onclick=()=>{controller.abort();if(String(state.activeProjectId)===project)switchTab('tab-agent');};
  panel.append(status,stop,back);document.body.append(panel);
  const guard=()=>{
   if(closed||signal.aborted||String(state.activeProjectId)!==project||state.activeTab!==expectedPage)fail('Execução interrompida: projeto ou página alterada.');
   if(entry.page&&(entry.frame.hidden||entry.frame.closest('[hidden]')))fail('Painel contextual fechado.');
  };
  const wait=async predicate=>{for(let i=0;i<100;i++){guard();if(predicate())return;await pause(100);}fail('Editor não ficou disponível.');};
  const checkProject=()=>{if(String(state.activeProjectId)!==project)controller.abort();};
  window.addEventListener('gitide:active-project-changed',checkProject);
  const observer=new MutationObserver(()=>{if(!closed&&(String(state.activeProjectId)!==project||state.activeTab!==expectedPage||entry.page&&(entry.frame.hidden||entry.frame.closest('[hidden]'))))controller.abort();});
  document.querySelectorAll('.tab-pane,#page-assistant').forEach(el=>observer.observe(el,{attributes:true,attributeFilter:['class','hidden']}));
  function clearSnapshots(){documentSnapshot=canvasSnapshot=codeSnapshot=editorSnapshot=null;formSnapshot.clear();}
  function readForms(result){
   const fields=[];
   for(const [field,definition] of Object.entries(formRegistry)){
    if(definition.page!==expectedPage)continue;
    const el=document.querySelector(definition.selector);
    if(!el||el.disabled||el.readOnly||!el.getClientRects().length)continue;
    formSnapshot.set(field,{element:el,value:el.value});
    fields.push({field,maxLength:definition.limit,filled:!!el.value,...(field==='discovery_url'?{}:{value:el.value})});
   }
   if(fields.length)result.form_fields=fields;
  }
  async function readState(){
   guard();clearSnapshots();
   const result={page:expectedPage,available:Object.keys(pages)};
   if(expectedPage==='tab-flowcharts'){
    await wait(()=>!!window.okestreFlowcharts?.snapshot);
    canvasSnapshot=window.okestreFlowcharts.snapshot();if(canvasSnapshot.project!==project)fail('Canvas de outro projeto.');
    result.canvas=canvasSnapshot.context;
   }else if(expectedPage==='tab-documents'){
    if(window.okestreDocuments?.documentKey?.startsWith(project+':')){
     documentSnapshot=await window.okestreDocuments.aiSnapshot(true);guard();if(documentSnapshot.project!==project)fail('Documento de outro projeto.');result.document=documentSnapshot.context;
    }else result.message='Selecione um documento na biblioteca antes de editar.';
   }else if(expectedPage==='tab-diagrams'){
    await wait(()=>{try{editorSnapshot=window.okestreDiagramUI?.snapshot();return !!editorSnapshot&&editorSnapshot.project===project;}catch{return false;}});
    result.editor=editorSnapshot.context;result.dirty=!!editorSnapshot.dirty;
   }else if(expectedPage==='tab-builder-visual'){
    await wait(()=>{try{return window.okestreBuilderUI?.visualSnapshot()?.project===project;}catch{return false;}});
    editorSnapshot=await window.okestreBuilderUI.visualInspector(signal);guard();
    result.editor=editorSnapshot.context;
   }else if(expectedPage==='tab-project-flow'||expectedPage==='tab-agent-studio'){
    const adapter=expectedPage==='tab-project-flow'?window.okestreProjectFlow:window.okestreAgentStudio;
    await wait(()=>{try{editorSnapshot=adapter?.snapshot();return !!editorSnapshot&&editorSnapshot.project===project;}catch{return false;}});
    result.editor=editorSnapshot.context;result.dirty=!!editorSnapshot.dirty;
   }else if(expectedPage==='tab-files'){
    codeSnapshot=window.okestreCodeEditor?.aiSnapshot();
    if(codeSnapshot&&codeSnapshot.project===project){result.filepath=codeSnapshot.path;result.content=codeSnapshot.content;result.dirty=codeSnapshot.dirty;}
    else{codeSnapshot=null;result.message='Abra um arquivo existente com ui_open_file.';}
   }
   readForms(result);
   return {ok:true,message:'Estado visual consultado.',state:result};
  }
  async function apply(item){
   guard();
   if(entry.page&&item.tool==='ui_navigate')fail('A IA contextual não navega para outras páginas.');
   const a=item.args||{};status.textContent='IA · '+({ui_navigate:'Navegando',ui_state:'Consultando editor',ui_open_file:'Abrindo arquivo',ui_code_replace:'Editando no Monaco',ui_document:'Editando documento',ui_flowchart:'Editando fluxograma',ui_workflow_edit:'Editando workflow',ui_agent_edit:'Editando definição',ui_builder_panel:'Abrindo painel do Builder'}[item.tool]||'Ação indisponível');
   switch(item.tool){
    case 'ui_navigate':
     if(!Object.hasOwn(pages,a.page))fail('Página sem adaptador visual.');
     if(a.page!==expectedPage){
      if(expectedPage==='tab-files'&&window.okestreCodeEditor?.dirty())fail('Revise e salve o rascunho do Monaco antes de navegar.');
      if(expectedPage==='tab-flowcharts'&&window.okestreFlowcharts?.snapshot?.()?.context?.dirty)fail('Revise e salve o rascunho do fluxograma antes de navegar.');
      if(expectedPage==='tab-documents'&&documentSnapshot===null)fail('Consulte o estado do documento antes de navegar.');
      if(expectedPage==='tab-diagrams'&&window.okestreDiagramUI?.snapshot().dirty)fail('Revise e salve o rascunho ER antes de navegar.');
      if(expectedPage==='tab-project-flow'||expectedPage==='tab-agent-studio'){
       const adapter=expectedPage==='tab-project-flow'?window.okestreProjectFlow:window.okestreAgentStudio;
       if(adapter?.snapshot().dirty)fail('Revise e salve o rascunho atual antes de navegar.');
      }
      expectedPage=a.page;clearSnapshots();
      const nav=document.querySelector('[data-tab="'+a.page+'"]');
      if(nav)nav.click();else switchTab(a.page);
      guard();await pause(300);guard();
     }
     return {ok:true,message:'Página aberta: '+pages[a.page]};
    case 'ui_state':return await readState();
    case 'ui_open_file':
     if(expectedPage!=='tab-files')fail('Navegue para Arquivos primeiro.');
     if(typeof a.filepath!=='string'||!a.filepath||a.filepath.includes('..'))fail('Arquivo inválido.');
     if(window.okestreCodeEditor?.dirty())fail('Revise e salve o rascunho atual antes de abrir outro arquivo.');
     await openFile(a.filepath,0,Date.now());guard();clearSnapshots();
     if(!window.okestreCodeEditor?.matches(a.filepath,project))fail('Arquivo não foi aberto.');
     return {ok:true,message:'Arquivo aberto no Monaco. Consulte o estado antes de editar.'};
    case 'ui_code_replace':
     if(expectedPage!=='tab-files'||!codeSnapshot)fail('Consulte o estado do Monaco antes de editar.');
     if(!window.confirm('Alterar '+codeSnapshot.path+' no Monaco como rascunho? A operação pode ser desfeita no editor.'))fail('Alteração rejeitada.');
     guard();const code=window.okestreCodeEditor.aiReplace(a.filepath,a.content,codeSnapshot,signal);clearSnapshots();return code;
    case 'ui_document':
     if(expectedPage!=='tab-documents'||!documentSnapshot)fail('Consulte o documento aberto antes de editar.');
     if(!window.confirm('Aplicar e salvar a alteração no documento '+documentSnapshot.context.title+' pelo editor nativo?'))fail('Alteração rejeitada.');
     guard();const doc=await window.okestreDocuments.aiApply(a,documentSnapshot,signal);clearSnapshots();return {ok:doc.ok,message:doc.message};
    case 'ui_flowchart':
     if(expectedPage!=='tab-flowcharts'||!canvasSnapshot)fail('Consulte o canvas antes de editar.');
     if(!window.confirm('Aplicar fluxograma '+a.title+' no canvas como rascunho?'))fail('Alteração rejeitada.');
     guard();const graph=await window.okestreFlowcharts.apply(a,canvasSnapshot,signal);clearSnapshots();return {ok:graph.ok,message:graph.message+' '+graph.nodes+' nós; '+graph.edges+' conexões.'};
    case 'ui_er_open':{
     if(expectedPage!=='tab-diagrams'||!editorSnapshot)fail('Consulte a biblioteca ER antes de abrir.');
     const result=await window.okestreDiagramUI.openVisual(a.filepath,editorSnapshot,signal);clearSnapshots();guard();return result;
    }
    case 'ui_er_apply':{
     if(expectedPage!=='tab-diagrams'||!editorSnapshot)fail('Consulte o editor ER antes de editar.');
     if(!window.confirm('Aplicar o diagrama ao editor visual? O arquivo não será salvo.'))fail('Alteração rejeitada.');
     guard();const result=await window.okestreDiagramUI.applyVisual(a,editorSnapshot,signal);clearSnapshots();guard();return result;
    }
    case 'ui_open_agent':{
     if(expectedPage!=='tab-agent-studio'||!editorSnapshot)fail('Consulte o catálogo do Agent Studio antes de abrir um agente.');
     const result=await window.okestreAgentStudio.openAgent(a,editorSnapshot,signal);clearSnapshots();guard();return result;
    }
    case 'ui_workflow_edit':
    case 'ui_agent_edit':{
     const page=item.tool==='ui_workflow_edit'?'tab-project-flow':'tab-agent-studio';
     if(expectedPage!==page||!editorSnapshot)fail('Consulte o editor antes de alterar.');
     if(!window.confirm('Aplicar esta alteração ao rascunho de '+pages[page]+'? Nenhuma revisão será salva ou ativada.'))fail('Alteração rejeitada.');
     guard();const adapter=page==='tab-project-flow'?window.okestreProjectFlow:window.okestreAgentStudio;
     const result=adapter.apply(a,editorSnapshot,signal);clearSnapshots();return result;
    }
    case 'ui_form_fill':{
     const spec=formRegistry[a.field],snap=formSnapshot.get(a.field);
     if(!spec||spec.page!==expectedPage||!snap||typeof a.value!=='string'||a.value.length>spec.limit)fail('Consulte o campo cadastrado antes de editar.');
     if(!window.confirm('Preencher '+a.field+' com '+a.value+'? O formulário não será enviado.'))fail('Alteração rejeitada.');
     guard();const el=document.querySelector(spec.selector);
     if(el!==snap.element||el.value!==snap.value||el.disabled||el.readOnly||!el.getClientRects().length)fail('O formulário mudou.');
     Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,a.value);
     el.dispatchEvent(new Event('input',{bubbles:true}));await pause(60);guard();
     if(document.querySelector(spec.selector)?.value!==a.value)fail('Valor não confirmado.');
     clearSnapshots();return {ok:true,message:'Campo preenchido na interface, sem envio ou salvamento.'};
    }
    case 'ui_builder_select':{
     if(expectedPage!=='tab-builder-visual'||!editorSnapshot||!editorSnapshot.context.layers?.some(row=>row.id===a.layer_id))fail('Consulte a lista de camadas antes de selecionar.');
     const result=await window.okestreBuilderUI.visualEdit('select',a,editorSnapshot,signal);clearSnapshots();guard();return result;
    }
    case 'ui_builder_layout':{
     if(expectedPage!=='tab-builder-visual'||!editorSnapshot?.context.selection||!editorSnapshot.context.can_add_layout)fail('Consulte um componente com Add Layout disponível.');
     if(!window.confirm('Habilitar layout de '+editorSnapshot.context.selection.name+'? O Builder mantém seu salvamento automático.'))fail('Alteração rejeitada.');
     guard();const result=await window.okestreBuilderUI.visualEdit('layout',{},editorSnapshot,signal);clearSnapshots();guard();return result;
    }
    case 'ui_builder_padding':{
     if(expectedPage!=='tab-builder-visual'||!editorSnapshot||!editorSnapshot.context.selection)fail('Selecione um componente em Camadas e consulte o inspetor.');
     if(!window.confirm('Alterar '+editorSnapshot.context.selection.name+' · '+a.field+' para '+a.value+' px? O Builder salva alterações normalmente.'))fail('Alteração rejeitada.');
     guard();const result=await window.okestreBuilderUI.visualEdit('padding',a,editorSnapshot,signal);clearSnapshots();guard();return result;
    }
    case 'ui_builder_panel':{
     if(expectedPage!=='tab-builder-visual'||!editorSnapshot)fail('Consulte o Builder antes de navegar pelos painéis.');
     const result=await window.okestreBuilderUI.visualPanel(a.panel,editorSnapshot,signal);clearSnapshots();guard();return result;
    }
    default:fail('Ação visual desconhecida.');
   }
  }
  function finish(){closed=true;observer.disconnect();window.removeEventListener('gitide:active-project-changed',checkProject);panel.remove();if(active===run)active=null;}
  const run={apply,finish};active=run;return run;
 }
 window.okestreFrontendAgent={resolve,begin,supports};
})();
