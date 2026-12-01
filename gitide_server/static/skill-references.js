(() => {
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
 const button=(text,fn)=>{const b=el('button',text,'btn btn-secondary');b.type='button';b.onclick=fn;return b;};
 function field(label,node){const wrap=el('label',label);node.setAttribute('aria-label',label);if(node.type==='checkbox'){wrap.classList.add('ok-checkbox-field');wrap.prepend(node);}else wrap.append(node);return wrap;}
 function input(value='',type='text'){const n=el('input',null,'text-input');n.type=type;n.value=value;return n;}
 function mount(container,{project,headers}){
  const list=container.querySelector('[data-reference-list]'),add=container.querySelector('[data-reference-add]');
  let refs=[],locked=false,generation=0;
  function invalidate(){generation++;}
  const base=id=>'/api/projects/'+encodeURIComponent(id)+'/agent/skills/references';
  async function request(url,opts={}){
   const res=await fetch(url,{...opts,headers:headers(!!opts.method)});
   const data=await res.json();
   if(!res.ok)throw Error(typeof data.detail==='string'?data.detail:'Não foi possível acessar o documento.');
   return data;
  }
  function draw(){
   invalidate();list.replaceChildren();
   const seq=generation,id=project();
   let catalogPromise;
   const catalog=refresh=>{
    if(!catalogPromise||refresh)catalogPromise=request(base(id));
    return catalogPromise;
   };
   for(const [index,ref] of refs.entries()){
    const row=el('div',null,'ok-reference-row');row.dataset.referenceRow=String(index);
    const title=input(ref.title);title.required=true;title.maxLength=120;title.oninput=()=>{ref.title=title.value;};
    const kind=el('select',null,'text-input');kind.append(new Option('Texto de referência','inline'),new Option('Documento do projeto','document'));kind.value=ref.kind;
    kind.onchange=()=>{
     if((ref.path||ref.content)&&!window.confirm('Trocar a origem desta referência? O conteúdo atual será removido do rascunho.')){kind.value=ref.kind;return;}
     ref.kind=kind.value;ref.path='';ref.content='';draw();
    };
    const required=input('','checkbox');required.checked=ref.required;required.onchange=()=>{ref.required=required.checked;};
    row.append(field('Título da referência',title),field('Origem da referência',kind),field('Obrigatória',required));
    const actions=el('div',null,'ok-param-actions');
    const status=el('p');status.setAttribute('role','status');status.dataset.referenceStatus='';
    const preview=el('pre');preview.dataset.referencePreview='';preview.hidden=true;
    let initialize;
    if(ref.kind==='inline'){
     const text=el('textarea',null,'text-input');text.rows=5;text.maxLength=12000;text.required=true;text.value=ref.content;
     const count=el('small');const update=()=>{ref.content=text.value;count.textContent=Array.from(text.value).length+' / 12.000 caracteres';};text.oninput=update;update();
     row.append(field('Texto da referência',text),count);
    }else{
     const picker=el('select',null,'text-input');picker.required=true;
     const search=input();search.placeholder='Pesquisar por nome ou pasta…';search.autocomplete='off';
     const hint=el('p');hint.dataset.referenceSelection='';
     const catalogStatus=el('p');catalogStatus.dataset.referenceCatalogStatus='';catalogStatus.setAttribute('role','status');
     let documents=[],loaded=false,loading=false,previewSeq=0,loadSeq=0;
     const current=()=>seq===generation&&row.isConnected&&String(id)===String(project());
     const displayPath=path=>path.replace(/^\.documents\//,'');
     function populate(){
      const query=search.value.toLocaleLowerCase('pt-BR').trim();
      const found=documents.find(x=>x.path===ref.path);
      const filtered=documents.filter(x=>x.path.toLocaleLowerCase('pt-BR').includes(query));
      picker.replaceChildren(new Option(loading?'Carregando documentos…':'Selecione um documento…',''));
      // Preserve saved links, including optional links missing in this project.
      // Filtering or a failed catalog request must never change the stored path.
      if(ref.path&&!filtered.some(x=>x.path===ref.path)){
       const suffix=found?' · selecionado':loaded?' · indisponível neste projeto':' · referência salva';
       picker.append(new Option(displayPath(ref.path)+suffix,ref.path));
      }
      for(const item of filtered){
       const format=item.format==='visual'?'Visual':item.format.toUpperCase();
       picker.append(new Option(displayPath(item.path)+' · '+format,item.path));
      }
      picker.value=ref.path||'';
      hint.textContent=ref.path?(loaded&&!found?'Referência preservada, mas indisponível no projeto ativo. Selecione outro documento ou remova a referência.':ref.path):'Selecione um arquivo da biblioteca do projeto.';
      if(loaded)catalogStatus.textContent=documents.length?filtered.length+' de '+documents.length+' documentos disponíveis.':'Nenhum documento compatível encontrado.';
      picker.disabled=locked||loading;
      search.disabled=locked||loading||!loaded;
      see.disabled=locked||!id||!ref.path||loading;
      refresh.disabled=locked||!id||loading;
     }
     search.oninput=populate;
     picker.onchange=()=>{
      ref.path=picker.value;previewSeq++;preview.hidden=true;preview.textContent='';status.textContent='';
      if(ref.path&&!title.value.trim()){title.value=displayPath(ref.path).split('/').at(-1).replace(/\.(md|txt|json)$/i,'');title.dispatchEvent(new Event('input'));}
      populate();
     };
     async function load(refreshCatalog=false){
      if(!current()||locked)return;
      const run=++loadSeq;
      if(!id){catalogStatus.textContent='Selecione um projeto para consultar a biblioteca.';populate();return;}
      loading=true;loaded=false;documents=[];catalogStatus.textContent='Carregando documentos…';populate();
      try{
       const result=await catalog(refreshCatalog);
       if(!current()||run!==loadSeq)return;
       documents=Array.isArray(result.documents)?result.documents:[];loaded=true;
      }catch(error){if(current()&&run===loadSeq)catalogStatus.textContent=error.message;}
      finally{if(current()&&run===loadSeq){loading=false;populate();}}
     }
     const refresh=button('Atualizar lista',()=>load(true));
     const see=button('Visualizar documento',async()=>{
      const run=++previewSeq,rel=ref.path;
      if(!current()||!rel||locked)return;
      preview.hidden=true;status.textContent='Lendo documento…';
      try{
       const data=await request(base(id)+'/preview',{method:'POST',body:JSON.stringify({path:rel})});
       if(!current()||run!==previewSeq||rel!==ref.path)return;
       preview.textContent=data.content;preview.hidden=false;status.textContent=data.characters+' caracteres · SHA-256 '+data.sha256.slice(0,12);
      }catch(error){if(current()&&run===previewSeq)status.textContent=error.message;}
     });
     const selector=el('div',null,'ok-reference-selector');
     selector.append(field('Pesquisar documentos',search),field('Documentos disponíveis',picker),hint,catalogStatus);
     row.append(selector);actions.append(refresh,see);
     initialize=()=>{populate();if(!locked)load();};
    }
    actions.append(button('Remover referência',()=>{refs.splice(index,1);draw();}));
    row.append(actions,status,preview);list.append(row);
    row.querySelectorAll('input,select,textarea,button').forEach(n=>n.disabled=locked);
    initialize?.();
   }
   if(!refs.length)list.append(el('p','Nenhuma referência vinculada.'));
   add.disabled=locked||refs.length>=8;
  }
  add.onclick=()=>{if(!locked&&refs.length<8){refs.push({title:'',kind:'inline',path:'',content:'',required:true});draw();}};
  draw();
  return {reset(rows=[]){refs=JSON.parse(JSON.stringify(rows));locked=false;draw();},value:()=>JSON.parse(JSON.stringify(refs)),setLocked(value){locked=value;draw();},invalidate};
 }
 window.okestreSkillReferences={mount};
})();
