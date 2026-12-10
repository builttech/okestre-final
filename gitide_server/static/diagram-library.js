(()=>{
const folder='.documents/diagramas/';let revision=0;
const $=id=>document.getElementById(id);
async function refresh(){const current=++revision,project=state.activeProjectId,rows=$('diagram-rows');rows.replaceChildren();$('diagram-create').disabled=!project;
 if(!project){$('diagram-status').textContent='Selecione um projeto para visualizar seus diagramas.';return;}
 $('diagram-status').textContent='Carregando…';
 try{const response=await fetch('/api/projects/'+project+'/files',{headers:getHeaders()});if(!response.ok)throw Error('Não foi possível listar os diagramas ('+response.status+').');const data=await response.json();if(current!==revision)return;
 const files=data.files.filter(f=>f.path.startsWith(folder)&&f.path.endsWith('.mmd')).sort((a,b)=>a.path.localeCompare(b.path));$('diagram-status').textContent=files.length?files.length+' diagrama(s)':'Nenhum diagrama salvo neste projeto.';
 for(const file of files){const tr=document.createElement('tr');for(const text of [file.path.slice(folder.length),new Date(file.last_modified).toLocaleString('pt-BR')]){const td=document.createElement('td');td.textContent=text;tr.append(td);}const td=document.createElement('td'),link=document.createElement('a');td.className='diagram-actions';link.className='btn btn-secondary';link.textContent='Abrir no editor';link.href='/diagrams?project='+encodeURIComponent(project)+'&file='+encodeURIComponent(file.path);td.append(link);const remove=document.createElement('button');remove.className='btn btn-secondary';remove.textContent='Excluir';remove.classList.add('diagram-delete');remove.onclick=async()=>{if(!confirm('Excluir o diagrama '+file.path.slice(folder.length)+' do projeto?'))return;remove.disabled=true;try{const response=await fetch('/api/projects/'+project+'/files/delete?filepath='+encodeURIComponent(file.path),{method:'DELETE',headers:getHeaders()});if(!response.ok)throw Error('Não foi possível excluir ('+response.status+').');await refresh();}catch(e){$('diagram-status').textContent=e.message;remove.disabled=false;}};td.append(remove);tr.append(td);rows.append(tr);}
 }catch(e){if(current===revision)$('diagram-status').textContent=e.message;}
}
// Visual runtime embeds the same native editor, preserving normal standalone links.
let visual=null;
const tab=$('tab-diagrams');
const library=tab.querySelector('.diagrams-card'),heading=tab.querySelector('.diagrams-heading');
const surface=document.createElement('section');surface.className='diagram-visual-surface';surface.hidden=true;
const back=document.createElement('button');back.type='button';back.className='btn btn-secondary';back.textContent='← Diagramas do projeto';surface.append(back);tab.append(surface);
function current(){return String(state.activeProjectId);}
function guard(project,signal){if(signal?.aborted||current()!==project||state.activeTab!=='tab-diagrams')throw Error('Projeto ou página alterada.');}
const resume=document.createElement('button');resume.type='button';resume.className='btn btn-secondary';resume.textContent='Continuar editor ER';resume.hidden=true;library.querySelector('.diagrams-toolbar').append(resume);
function display(show){surface.hidden=!show;if(library)library.hidden=show;if(heading)heading.hidden=show;resume.hidden=show||!visual||visual.project!==current();}
resume.onclick=()=>{if(visual?.project===current())display(true);};
window.addEventListener('beforeunload',e=>{if(visual){try{if(!visual.frame.contentWindow.okestreERVisual||visual.frame.contentWindow.okestreERVisual.snapshot().dirty){e.preventDefault();e.returnValue='';}}catch{e.preventDefault();e.returnValue='';}}});
back.onclick=()=>{display(false);refresh();};
function snapshot(){
 const project=current();
 if(visual&&visual.project===project&&!surface.hidden){
  const editor=visual.frame.contentWindow.okestreERVisual;
  if(!editor)throw Error('Editor ER carregando.');
  return editor.snapshot();
 }
 return {project,revision:'library:'+revision,dirty:false,context:{view:'library',files:[...$('diagram-rows').querySelectorAll('a[href^="/diagrams?"]')].map(a=>new URL(a.href).searchParams.get('file')).filter(Boolean)}};
}
async function openVisual(file,expected,signal){
 const project=current();guard(project,signal);
 if(snapshot().revision!==expected.revision)throw Error('A biblioteca mudou.');
 if(file&&(!file.startsWith(folder)||!file.endsWith('.mmd')||file.slice(folder.length).includes('/')||!expected.context.files?.includes(file)))throw Error('Diagrama fora da biblioteca.');
 if(visual){
  let old;try{old=visual.frame.contentWindow.okestreERVisual?.snapshot();}catch{}
  if(!old||old.dirty)throw Error('Revise e salve o rascunho ER antes de abrir outro.');
  visual.frame.remove();visual=null;
 }
 const frame=document.createElement('iframe');frame.title='Editor visual de diagramas ER';
 const url=new URL('/diagrams',location.origin);url.searchParams.set('embedded','1');url.searchParams.set('project',project);
 if(file)url.searchParams.set('file',file);else url.searchParams.set('new','1');
 frame.src=url.href;surface.append(frame);visual={project,frame};display(true);
 for(let i=0;i<100;i++){
  guard(project,signal);
  if(visual?.frame!==frame)throw Error('Editor substituído.');
  try{const s=frame.contentWindow.okestreERVisual?.snapshot();if(s&&s.project===project)return {ok:true,message:'Editor ER aberto.'};}catch{}
  await new Promise(resolve=>setTimeout(resolve,100));
 }
 throw Error('Editor ER não confirmou abertura.');
}
async function applyVisual(action,expected,signal){
 const project=current();guard(project,signal);
 if(!visual||visual.project!==project||surface.hidden)throw Error('Abra um diagrama antes de editar.');
 const result=await visual.frame.contentWindow.okestreERVisual.apply(action,expected,signal);guard(project,signal);return result;
}
window.okestreDiagramUI={snapshot,openVisual,applyVisual};
window.addEventListener('gitide:active-project-changed',()=>display(!!visual&&visual.project===current()));
$('diagram-refresh').onclick=refresh;
$('diagram-create').onclick=()=>{if(state.activeProjectId)location.href='/diagrams?project='+encodeURIComponent(state.activeProjectId)+'&new=1';};
document.querySelector('[data-tab="tab-diagrams"]').addEventListener('click',refresh);
window.addEventListener('gitide:active-project-changed',()=>{if(state.activeProjectId&&location.hash==='#diagramas')switchTab('tab-diagrams');refresh();});
if(state.activeProjectId&&location.hash==='#diagramas'){switchTab('tab-diagrams');refresh();}
})();
