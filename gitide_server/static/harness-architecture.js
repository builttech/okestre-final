/* Live Harness architecture editor. All requests retain their captured project. */
(() => {
 const $=id=>document.getElementById(id);
 const select=$('harness-arc-select'),source=$('sdd-architecture-editor'),save=$('harness-arc-save'),status=$('harness-arc-status');
 if(!select||!source)return;
 let active=null,catalog=null,seq=0,busy=false;
 const current=()=>String(state.activeProjectId||'');
 const dirty=()=>!!active&&source.value!==active.content;
 function say(text,error=false){status.textContent=text;status.style.color=error?'var(--color-danger,#ef4444)':'var(--text-muted)';}
 function controls(){save.disabled=busy||!active||!dirty()&&active.sha256!=='missing';select.disabled=busy||!catalog;$('harness-arc-create').disabled=busy||!catalog;$('harness-arc-refresh').disabled=busy;window.okestreHarnessDocuments?.getEditor(source.id)?.setEditable(!busy&&!!active,false);}
 function reset(){seq++;active=null;catalog=null;busy=false;delete source.dataset.architectureKey;source.value='';select.replaceChildren();$('harness-arc-path').textContent='.documents/architecture/';say('Selecione um projeto.');controls();}
 function canLeaveProject(){return !busy&&(!dirty()||window.confirm('Descartar as alterações não salvas da arquitetura?'));}
 async function request(project,path,opts={}){
  const r=await fetch('/api/projects/'+encodeURIComponent(project)+'/sdd/architecture'+path,{...opts,headers:{...getHeaders(),'Content-Type':'application/json'}});
  const d=await r.json();if(!r.ok)throw Error(typeof d.detail==='string'?d.detail:'Falha na arquitetura.');
  if(String(d.project_id)!==project)throw Error('Resposta de outro projeto bloqueada.');
  return d;
 }
 function check(project,n,identity){if(n!==seq||current()!==project||identity&&catalog?.project_identity!==identity)throw Error('Projeto ou documento mudou durante a operação.');}
 async function load(identifier,force=false){
  const project=current();if(!project)return;
  if(busy)return;
  if(!force&&active?.project===project&&active.id===identifier)return;
  if(dirty()&&!window.confirm('Descartar alterações não salvas?')){select.value=active.id;return;}
  const n=++seq;busy=true;controls();say('Carregando arquitetura...');
  try{
   const rows=await request(project,'');check(project,n);
   if(!rows.items.some(row=>row.id===identifier))identifier='ARC-0000';
   const d=await request(project,'/'+identifier);check(project,n);
   if(d.project_identity!==rows.project_identity)throw Error('Vínculo do workspace mudou.');
   catalog=rows;select.replaceChildren(...rows.items.map(row=>new Option(row.title,row.id)));
   active={...d,project};select.value=d.id;source.dataset.architectureKey=d.filepath;source.value=d.content;
   $('harness-arc-path').textContent=d.filepath;say('Documento vivo · '+rows.project_name);
  }catch(e){if(n===seq&&current()===project){say(e.message,true);if(active)select.value=active.id;}}
  finally{if(n===seq){busy=false;controls();}}
 }
 async function create(){
  if(busy||!catalog)return;
  if(dirty()){say('Salve a arquitetura atual antes de criar um módulo.',true);return;}
  const title=window.prompt('Nome da funcionalidade ou módulo');if(!title?.trim())return;
  const project=current(),identity=catalog.project_identity,n=++seq;busy=true;controls();
  try{
   const d=await request(project,'',{method:'POST',body:JSON.stringify({title:title.trim(),project_identity:identity})});check(project,n,identity);
   if(d.project_identity!==identity)throw Error('Vínculo do workspace mudou.');
   busy=false;await load(d.id,true);
  }catch(e){if(n===seq)say(e.message,true);}
  finally{if(n===seq){busy=false;controls();}}
 }
 async function persist(){
  if(!active||busy||current()!==active.project)return;
  const ctx=active,n=++seq,content=source.value;busy=true;controls();
  try{
   await window.okestreHarnessDocuments?.persist(source.id);
   check(ctx.project,n,ctx.project_identity);
   const d=await request(ctx.project,'/'+ctx.id,{method:'PUT',body:JSON.stringify({content,sha256:ctx.sha256,project_identity:ctx.project_identity})});
   check(ctx.project,n,ctx.project_identity);if(d.project_identity!==ctx.project_identity||d.id!==ctx.id)throw Error('Resposta de gravação divergente.');
   active={...d,project:ctx.project};say('Arquitetura salva · '+d.id);
  }catch(e){if(n===seq)say(e.message,true);}
  finally{if(n===seq){busy=false;controls();}}
 }
 select.onchange=()=>load(select.value);source.addEventListener('input',controls);save.onclick=persist;
 $('harness-arc-refresh').onclick=()=>load(active?.id||'ARC-0000',true);
 $('harness-arc-create').onclick=create;
 window.addEventListener('gitide:active-project-changed',()=>{reset();if($('harness-architecture-panel').classList.contains('active')&&current())load('ARC-0000');});
 window.addEventListener('beforeunload',e=>{if(dirty()){e.preventDefault();e.returnValue='';}});
 window.okestreArchitecture={open:()=>active?.project===current()?controls():load('ARC-0000'),canLeaveProject};
 reset();
})();
