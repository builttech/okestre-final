/* ER editor: structured model, validated Mermaid import, local draft and SVG preview. */
(() => {
'use strict';
const $ = id => document.getElementById(id);
const key = 'okestre.er-diagram.v1';
const embedded=new URLSearchParams(location.search).get('embedded')==='1'&&parent!==window;
const embeddedProject=embedded?new URLSearchParams(location.search).get('project'):null;
const ident = /^[A-Za-z_\u00c0-\u024f][\w\u00c0-\u024f-]*$/u;
const typePattern = /^[A-Za-z_][\w\[\]()-]*$/;
const cards = ['one', 'zeroOne', 'many', 'zeroMany'];
const cardLabels = ['Exatamente um', 'Zero ou um', 'Um ou mais', 'Zero ou mais'];
const left = ['||', '|o', '}|', '}o'], right = ['||', 'o|', '|{', 'o{'];
const example = `erDiagram
  direction TB
  CUSTOMER {
  }
  DELIVERY-ADDRESS {
  }
  ORDER {
  }
  ORDER-ITEM {
  }
  PRODUCT-CATEGORY {
  }
  PRODUCT {
  }
  Untitled-Entity {
  }
  INVOICE {
    Nome Nome FK "tetre"
  }
  CUSTOMER }|..|{ DELIVERY-ADDRESS : "has"
  CUSTOMER ||--o{ ORDER : "places"
  CUSTOMER ||--o{ INVOICE : "liable for"
  DELIVERY-ADDRESS ||--o{ ORDER : "receives"
  INVOICE ||--|{ ORDER : "covers"
  ORDER ||--|{ ORDER-ITEM : "includes"
  PRODUCT-CATEGORY ||--|{ PRODUCT : "contains"
  PRODUCT ||--o{ ORDER-ITEM : "ordered in"
  PRODUCT-CATEGORY }|--|{ Untitled-Entity : "  "`;
let model, selected = 0, revision = 0, scale = 1, svg = '', dirtyCode = false;
function message(text, error = false) { $('message').textContent = text; $('message').classList.toggle('error', error); }
function parse(source) {
  if(source.length > 100000) throw Error('O diagrama deve ter no máximo 100 KB.');
  const doc = {direction:'TB', entities:[], relations:[]};
  let entity = null, header = false;
  for(const [n, raw] of source.replace(/\r/g,'').split('\n').entries()) {
    const line = raw.trim();
    if(!line || line.startsWith('%%')) continue;
    const fail = () => { throw Error(`Linha ${n+1}: sintaxe não suportada pelo editor visual.`); };
    if(!header) { if(line !== 'erDiagram') fail(); header = true; continue; }
    if(entity) {
      if(line === '}') {entity = null; continue;}
      const a = line.match(/^(\S+)\s+(\S+)(?:\s+((?:PK|FK|UK)(?:\s*,\s*(?:PK|FK|UK))*))?(?:\s+"([^"\r\n]*)")?$/);
      if(!a || !typePattern.test(a[1]) || !ident.test(a[2])) fail();
      entity.attributes.push({type:a[1], name:a[2], key:(a[3]||'').replace(/\s/g,''), comment:a[4]||''}); continue;
    }
    const direction = line.match(/^direction (TB|BT|LR|RL)$/);
    if(direction) { doc.direction = direction[1]; continue; }
    const ent = line.match(/^(\S+)\s*\{\s*(\})?$/);
    if(ent) { if(!ident.test(ent[1]) || doc.entities.some(e=>e.name===ent[1])) fail(); const e={name:ent[1],attributes:[]}; doc.entities.push(e); entity=ent[2]?null:e; continue; }
    const rel = line.match(/^(\S+?)\s*(\|\||\|o|}\||}o)(--|\.\.)(\|\||o\||\|{|o{)\s*(\S+)\s*:\s*"([^"\r\n]*)"$/);
    if(rel) {doc.relations.push({from:rel[1],to:rel[5],left:cards[left.indexOf(rel[2])],right:cards[right.indexOf(rel[4])],identifying:rel[3]==='--',label:rel[6]});continue;}
    fail();
  }
  if(!header || entity) throw Error('Confira erDiagram e o fechamento das chaves.');
  for(const r of doc.relations) for(const name of [r.from,r.to]) { if(!ident.test(name)) throw Error('Nome de entidade inválido.'); if(!doc.entities.some(e=>e.name===name)) doc.entities.push({name,attributes:[]}); }
  if(doc.entities.length>100 || doc.relations.length>200) throw Error('Limite de 100 entidades e 200 relações.');
  return doc;
}
function serialize() {
  const lines=['erDiagram',`  direction ${model.direction}`];
  for(const e of model.entities) {
    if(!ident.test(e.name)) throw Error('Use nomes de entidade sem espaços: letras, números, _ e hífen.');
    lines.push(`  ${e.name} {`);
    for(const a of e.attributes) {
      if(!typePattern.test(a.type)||!ident.test(a.name)||/["\r\n]/.test(a.comment)) throw Error('Confira tipo, nome e comentário do atributo. Comentários não podem conter aspas ou quebras de linha.');
      lines.push(`    ${a.type} ${a.name}${a.key?' '+a.key:''}${a.comment?' "'+a.comment+'"':''}`);
    }
    lines.push('  }');
  }
  for(const r of model.relations) {
    if(/["\r\n]/.test(r.label)) throw Error('O rótulo da relação não pode conter aspas ou quebras de linha.');
    lines.push(`  ${r.from} ${left[cards.indexOf(r.left)]}${r.identifying?'--':'..'}${right[cards.indexOf(r.right)]} ${r.to} : "${r.label}"`);
  }
  return lines.join('\n')+'\n';
}
function save() { if(embedded){$('saved').textContent='Rascunho na interface. Salve no projeto para persistir.';return;} try {localStorage.setItem(key,JSON.stringify({title:$('title').value,source:serialize()})); $('saved').textContent='Rascunho salvo neste navegador';} catch { $('saved').textContent='Não foi possível salvar neste navegador. Exporte o arquivo.'; } }
let panX=0,panY=0;
function zoom(){
 const el=$('preview').querySelector('svg');if(!el)return;
 const b=el.viewBox.baseVal;el.style.width=b.width+'px';el.style.height=b.height+'px';
 $('preview').style.transform=`translate(${panX}px, ${panY}px) scale(${scale})`;
 $('zoom-reset').textContent=Math.round(scale*100)+'%';
}
function fit(){const el=$('preview').querySelector('svg');if(!el)return;const b=el.viewBox.baseVal,v=$('viewport');scale=Math.min(1,Math.max(.01,Math.min((v.clientWidth-60)/b.width,(v.clientHeight-60)/b.height)));panX=(v.clientWidth-b.width*scale)/2;panY=(v.clientHeight-b.height*scale)/2;zoom();}
function zoomAt(next,x=$('viewport').clientWidth/2,y=$('viewport').clientHeight/2){next=Math.max(.01,Math.min(8,next));const ratio=next/scale;panX=x-(x-panX)*ratio;panY=y-(y-panY)*ratio;scale=next;zoom();}
const viewport=$('viewport');
viewport.addEventListener('wheel',e=>{e.preventDefault();const unit=e.deltaMode===1?16:e.deltaMode===2?viewport.clientHeight:1;if(e.ctrlKey||e.metaKey){const r=viewport.getBoundingClientRect();zoomAt(scale*Math.exp(-e.deltaY*unit*.002),e.clientX-r.left,e.clientY-r.top);}else{panX-=(e.shiftKey?e.deltaY:e.deltaX)*unit;panY-=(e.shiftKey?0:e.deltaY)*unit;zoom();}},{passive:false});
let drag=null;
viewport.addEventListener('pointerdown',e=>{if(e.button!==0&&e.button!==1)return;e.preventDefault();drag={id:e.pointerId,x:e.clientX,y:e.clientY};viewport.setPointerCapture(e.pointerId);viewport.classList.add('is-panning');});
viewport.addEventListener('pointermove',e=>{if(!drag||drag.id!==e.pointerId)return;panX+=e.clientX-drag.x;panY+=e.clientY-drag.y;drag.x=e.clientX;drag.y=e.clientY;zoom();});
function stopPan(){drag=null;viewport.classList.remove('is-panning');}
viewport.addEventListener('pointerup',stopPan);viewport.addEventListener('pointercancel',stopPan);viewport.addEventListener('lostpointercapture',stopPan);
viewport.addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();panX+=e.key==='ArrowLeft'?60:e.key==='ArrowRight'?-60:0;panY+=e.key==='ArrowUp'?60:e.key==='ArrowDown'?-60:0;zoom();}else if(e.key==='+'||e.key==='='){e.preventDefault();zoomAt(scale*1.2);}else if(e.key==='-'){e.preventDefault();zoomAt(scale/1.2);}else if(e.key==='0'){e.preventDefault();fit();}});

async function render() {
  const seq=++revision;
  $('svg-export').disabled=true;
  let source;
  try {source=serialize();} catch(e) {message(e.message,true);return;}
  if(!dirtyCode) $('source').value=source;
  $('counts').textContent=`${model.entities.length} entidades · ${model.relations.length} relações`;
  $('direction').value=model.direction;
  save();
  if(!model.entities.length) {svg='';$('preview').replaceChildren();$('empty').hidden=false;return;}
  $('empty').hidden=true;
  try {
    const result=await mermaid.render('er-preview-'+seq,source);
    if(seq!==revision)return;
    svg=result.svg; $('preview').innerHTML=svg; fit(); $('svg-export').disabled=false; message('Diagrama atualizado.');
  } catch(e) {if(seq===revision) {svg='';$('preview').replaceChildren();message('Não foi possível renderizar. Confira o código e os atributos.',true);}}
}
function el(tag, text, cls) {const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;}
function button(text, fn, cls) {const e=el('button',text,cls);e.type='button';e.onclick=fn;return e;}
function input(label,value,fn,options) {
  const box=el('label',label), control=el(options?'select':'input');
  if(options) options.forEach(([v,t])=>{const o=el('option',t);o.value=v;control.append(o);});
  control.setAttribute('aria-label',label);
  control.value=value; if(!options)control.maxLength=150;
  control.onchange=()=> { if(dirtyCode) {message('Aplique o código antes de editar visualmente.',true);control.value=value;return;} fn(control.value,control); };
  box.append(control);return box;
}
function editable(fn) {return ()=> {if(dirtyCode){message('Aplique o código antes de editar visualmente.',true);return;}fn();};}
function rebuild() {
  const select=$('entity-select');select.replaceChildren();model.entities.forEach((e,i)=>{const o=el('option',e.name);o.value=i;select.append(o);});
  selected=Math.max(0,Math.min(selected,model.entities.length-1));select.value=selected;
  const panel=$('entity-editor');panel.replaceChildren();const entity=model.entities[selected];
  if(entity) {
    panel.append(input('Nome da entidade',entity.name,(v,c)=>{if(!ident.test(v)||model.entities.some(e=>e!==entity&&e.name===v)){message('Nome inválido ou já utilizado.',true);c.value=entity.name;return;}model.relations.forEach(r=>{if(r.from===entity.name)r.from=v;if(r.to===entity.name)r.to=v;});entity.name=v;rebuild();render();}));
    panel.append(button('Excluir entidade',editable(()=>{if(!confirm('Excluir esta entidade e suas relações?'))return;model.relations=model.relations.filter(r=>r.from!==entity.name&&r.to!==entity.name);model.entities.splice(selected,1);rebuild();render();}),'danger'));
    entity.attributes.forEach((a,i)=>{
      const card=el('div',undefined,'card');card.append(button('×',editable(()=>{entity.attributes.splice(i,1);rebuild();render();}),'remove danger'));card.lastChild.setAttribute('aria-label','Excluir atributo '+a.name);
      const types=['string','text','char','varchar','int','bigint','float','double','decimal','boolean','date','time','datetime','timestamp','uuid','json','binary'];
      if(!types.includes(a.type))types.push(a.type);
      const row=el('div',undefined,'row');row.append(input('Tipo',a.type,v=>{a.type=v;render();},types.map(t=>[t,t])), input('Atributo',a.name,v=>{a.name=v;render();}));card.append(row);
      card.append(input('Chave',a.key,v=>{a.key=v;render();},['','PK','FK','UK','PK,FK','PK,UK','FK,UK','PK,FK,UK'].map(k=>[k,k||'Nenhuma'])),input('Comentário',a.comment,v=>{a.comment=v;render();}));panel.append(card);
    });
    panel.append(button('+ Atributo',editable(()=>{entity.attributes.push({type:'string',name:'campo_'+(entity.attributes.length+1),key:'',comment:''});rebuild();render();})));
  } else panel.append(el('p','Crie uma entidade para adicionar atributos.'));
  const rp=$('relation-editor');rp.replaceChildren();const names=model.entities.map(e=>[e.name,e.name]);
  model.relations.forEach((r,i)=>{
    const card=el('div',undefined,'card');card.append(button('Excluir relação',editable(()=>{model.relations.splice(i,1);rebuild();render();}),'remove danger'));
    card.append(input('Origem',r.from,v=>{r.from=v;render();},names),input('Cardinalidade da origem',r.left,v=>{r.left=v;render();},cards.map((v,i)=>[v,cardLabels[i]])),input('Destino',r.to,v=>{r.to=v;render();},names),input('Cardinalidade do destino',r.right,v=>{r.right=v;render();},cards.map((v,i)=>[v,cardLabels[i]])),input('Linha',r.identifying?'yes':'no',v=>{r.identifying=v==='yes';render();},[['yes','Identificadora — contínua'],['no','Não identificadora — pontilhada']]),input('Rótulo',r.label,v=>{r.label=v;render();}));rp.append(card);
  });
  if(!model.relations.length)rp.append(el('p','Conecte duas entidades e escolha suas cardinalidades.'));
  $('add-relation').disabled=!model.entities.length;
}
function download(name,data,type) {const url=URL.createObjectURL(new Blob([data],{type}));const a=el('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function filename() {return ($('title').value.trim()||'diagrama').replace(/[^\p{L}\p{N}_-]+/gu,'-');}
function apply(source) {try {const next=parse(source);model=next;dirtyCode=false;selected=0;rebuild();render();}catch(e){message(e.message,true);}}
const diagramFolder='.documents/diagramas/';
let projectHeaders,visualSaved=()=>{};
async function loadProjects(){
  if(!projectHeaders){const response=await fetch('/api/info');if(!response.ok)throw Error('Entre na Okestre para acessar os projetos.');const info=await response.json();projectHeaders={'Content-Type':'application/json','Authorization':'Bearer '+info.api_key,'x-gitide-source':'dashboard'};}
  return (await projectRequest('/api/projects')).filter(p=>p.storage_kind!=='device');
}
const editorParams=new URLSearchParams(location.search);
async function openProjectDiagram(){
 const project=editorParams.get('project'),file=editorParams.get('file');
 if(editorParams.has('new')){editorParams.delete('file');$('title').value='Novo diagrama';apply('erDiagram\n  direction TB\n');return;}
 if(!project||!file)return;
 try{if(!file.startsWith(diagramFolder)||!file.endsWith('.mmd')||file.split('/').includes('..'))throw Error('Caminho de diagrama inválido.');await loadProjects();const data=await projectRequest('/api/projects/'+encodeURIComponent(project)+'/files/read?filepath='+encodeURIComponent(file));parse(data.content);$('title').value=file.slice(diagramFolder.length,-4);apply(data.content);message('Aberto do projeto: '+file);}catch(e){message(e.message,true);}
}
async function projectRequest(url,options={}) {
  const response=await fetch(url,{...options,headers:projectHeaders});
  if(!response.ok) {const error=new Error('Não foi possível acessar o projeto ('+response.status+').');error.status=response.status;throw error;}
  return response.json();
}
$('save-project').onclick=async()=>{
  if(dirtyCode){message('Aplique o código antes de salvar no projeto.',true);return;}
  const dialog=$('project-dialog'),status=$('project-save-status'),select=$('save-project-id');
  dialog.showModal();status.textContent='Carregando projetos…';$('project-save-confirm').disabled=true;select.replaceChildren();
  $('save-project-path').value=filename()+'.mmd';
  try {
    const projects=await loadProjects();
    for(const project of projects.filter(p=>p.storage_kind!=='device'&&(!embedded||String(p.id)===embeddedProject))){const option=el('option',project.name);option.value=project.id;select.append(option);}
    const active=editorParams.get('project')||localStorage.getItem('gitide_active_project_id');if([...select.options].some(o=>o.value===active))select.value=active;
    status.textContent=select.options.length?'':'Nenhum projeto disponível neste computador. Cadastre uma pasta na Okestre.';
    $('project-save-confirm').disabled=!select.options.length;
  }catch(e){status.textContent=e.message;}
};
$('project-save-cancel').onclick=()=>$('project-dialog').close();
$('project-save-form').onsubmit=async event=>{
  event.preventDefault();const status=$('project-save-status'),button=$('project-save-confirm');
  const name=$('save-project-path').value.trim();
  const filepath=diagramFolder+name;
  if(!name.endsWith('.mmd')||/[\\/:]/.test(name)||name==='..'||name==='.'||!name.slice(0,-4).trim()){status.textContent='Informe apenas o nome com extensão .mmd, como modelo.mmd.';return;}
  button.disabled=true;
  try{
    if(dirtyCode)throw Error('Aplique o código antes de salvar.');
    const base='/api/projects/'+encodeURIComponent($('save-project-id').value)+'/files';
    let exists=false;
    try{await projectRequest(base+'/read?filepath='+encodeURIComponent(filepath));exists=true;}catch(e){if(e.status!==404)throw e;}
    const previousProject=editorParams.get('project'),previousFile=editorParams.get('file');
    const sameProject=previousProject===$('save-project-id').value;
    const renaming=sameProject&&previousFile&&previousFile!==filepath;
    if(renaming&&exists)throw Error('Já existe outro diagrama com esse nome. Escolha um nome diferente.');
    if(exists&&!(sameProject&&previousFile===filepath)&&!confirm('O arquivo '+filepath+' já existe. Substituir?'))return;
    await projectRequest(base+'/write',{method:'POST',body:JSON.stringify({filepath,content:serialize()})});
    if(renaming){try{await projectRequest(base+'/delete?filepath='+encodeURIComponent(previousFile),{method:'DELETE'});}catch(e){throw Error('O novo arquivo foi salvo, mas não foi possível remover o anterior. Confira os dois arquivos na lista antes de continuar.');}}
    editorParams.set('project',$('save-project-id').value);editorParams.set('file',filepath);editorParams.delete('new');history.replaceState(null,'','/diagrams?'+editorParams.toString());
    $('project-dialog').close();message('Salvo no projeto: '+filepath);$('saved').textContent='Arquivo salvo no projeto: '+filepath;visualSaved();
  }catch(e){status.textContent=e.message;}finally{button.disabled=false;}
};
$('entity-select').onchange=()=>{selected=Number($('entity-select').value);rebuild();};
$('add-entity').onclick=editable(()=>{if(model.entities.length>=100){message('Limite de 100 entidades.',true);return;}let i=1;while(model.entities.some(e=>e.name==='ENTIDADE-'+i))i++;model.entities.push({name:'ENTIDADE-'+i,attributes:[]});selected=model.entities.length-1;rebuild();render();});
$('add-relation').onclick=editable(()=>{if(model.relations.length>=200)return;model.relations.push({from:model.entities[0].name,to:model.entities[1]?.name||model.entities[0].name,left:'one',right:'zeroMany',identifying:true,label:'relaciona'});rebuild();render();});
$('direction').onchange=editable(()=>{model.direction=$('direction').value;render();});
$('source').oninput=()=>{dirtyCode=true;message('Código alterado. Clique em Aplicar código para atualizar.');};
$('apply').onclick=()=>apply($('source').value);
$('export').onclick=()=>{try{if(dirtyCode)throw Error('Aplique o código antes de exportar.');download(filename()+'.mmd',serialize(),'text/plain;charset=utf-8');}catch(e){message(e.message,true);}};
$('svg-export').onclick=()=>{if(dirtyCode){message('Aplique o código antes de exportar.',true);return;}if(svg)download(filename()+'.svg',svg,'image/svg+xml');};
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('source').value);message('Código copiado.');}catch{$('source').focus();$('source').select();message('Selecione Copiar no navegador ou pressione Ctrl+C.');}};
$('import').onclick=()=>$('file').click();
$('file').onchange=async()=>{const f=$('file').files[0];if(!f)return;if(f.size>100000){message('Arquivo maior que 100 KB.',true);return;}if(confirm('Substituir o rascunho atual pelo arquivo?'))apply(await f.text());$('file').value='';};
$('new').onclick=()=>{if(confirm('Criar um novo diagrama? Exporte o atual para preservá-lo.')){editorParams.delete('file');$('title').value='Novo diagrama';apply('erDiagram\n  direction TB\n');}};
$('example').onclick=()=>{if(confirm('Substituir o rascunho pelo exemplo de pedidos?')){$('title').value='Modelo de pedidos';apply(example);}};
$('title').onchange=save;
window.addEventListener('resize',fit);
window.addEventListener('beforeunload',e=>{if(dirtyCode){e.preventDefault();e.returnValue='';}});
$('zoom-in').onclick=()=>zoomAt(scale*1.2);$('zoom-out').onclick=()=>zoomAt(scale/1.2);$('zoom-reset').onclick=()=>zoomAt(1);$('fit').onclick=fit;
for(const b of document.querySelectorAll('[data-tab]')) b.onclick=()=>{for(const other of document.querySelectorAll('[data-tab]')) {const active=other===b;other.setAttribute('aria-pressed',String(active));$(other.dataset.tab).hidden=!active;}};
mermaid.initialize({startOnLoad:false,securityLevel:'strict',theme:'base',themeVariables:{primaryColor:'#eeebff',primaryBorderColor:'#9d88e6',primaryTextColor:'#243c48',lineColor:'#66808a',fontFamily:'Segoe UI, sans-serif'},er:{useMaxWidth:false},suppressErrorRendering:true});
try{const stored=embedded?null:JSON.parse(localStorage.getItem(key));model=parse(embedded?'erDiagram\n  direction TB\n':stored?.source||example);if(stored?.title)$('title').value=stored.title;}catch{model=parse(example);}
rebuild();render();
const opened=openProjectDiagram();
if(embedded){
 document.querySelector('.brand').hidden=true;
 let ready=false,baseline=null,applying=false;
 const identity=()=>JSON.stringify([$('title').value,serialize(),$('source').value,dirtyCode,editorParams.get('file')]);
 opened.then(()=>{if(!$('message').classList.contains('error')){ready=true;baseline=identity();}});
 visualSaved=()=>{baseline=identity();};
 window.okestreERVisual={
  snapshot(){
   if(!ready||applying)throw Error('Aguarde o editor de diagramas.');
   return {project:embeddedProject,revision:identity(),dirty:identity()!==baseline,context:{title:$('title').value,source:serialize(),file:editorParams.get('file'),dirtyCode}};
  },
  async apply(action,expected,signal){
   if(!ready||applying||signal?.aborted||expected.project!==embeddedProject||identity()!==expected.revision||dirtyCode)throw Error('Diagrama alterado. Consulte novamente.');
   if(typeof action.title!=='string'||!action.title.trim()||action.title.length>100||typeof action.source!=='string'||action.source.length>60000)throw Error('Diagrama inválido.');
   if(editorParams.get('file')&&action.title!==$('title').value)throw Error('Renomeie o diagrama manualmente.');
   const next=parse(action.source);if(!next.entities.length)throw Error('Informe pelo menos uma entidade.');
   const previous=model,oldTitle=$('title').value;
   applying=true;
   try{
    model=next;$('title').value=action.title;dirtyCode=false;selected=0;rebuild();const drawing=render(),applied=identity();await drawing;
    if(signal?.aborted||identity()!==applied||!svg||$('message').classList.contains('error')){
     if(identity()===applied){model=previous;$('title').value=oldTitle;rebuild();await render();}
     throw Error('Diagrama não confirmado. Confira o editor.');
    }
    message('Diagrama aplicado pela IA. Salve no projeto para persistir.');
    return {ok:true,message:'Diagrama atualizado como rascunho; '+model.entities.length+' entidades e '+model.relations.length+' relações.'};
   }finally{applying=false;}
  }
 };
}
})();
