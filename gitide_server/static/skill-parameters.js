(() => {
 const token=/\{\{\s*([a-z][a-z0-9_]{0,39})\s*\}\}/g;
 const types=[['text','Texto'],['textarea','Texto longo'],['number','Número'],['boolean','Booleano'],['select','Seleção']];
 const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!=null)node.textContent=text;if(cls)node.className=cls;return node;};
 const button=(text,fn)=>{const b=el('button',text,'btn btn-secondary');b.type='button';b.onclick=fn;return b;};
 function field(label,input){const wrapper=el('label',label);input.setAttribute('aria-label',label);if(input.type==='checkbox'){wrapper.classList.add('ok-checkbox-field');wrapper.prepend(input);}else wrapper.append(input);return wrapper;}
 function input(type,value=''){const node=el('input',null,'text-input');node.type=type;node.value=value??'';return node;}
 function select(options,value){const s=el('select',null,'text-input');for(const [v,l] of options)s.append(new Option(l,v));s.value=value;return s;}
 function valueInput(p,value,required=p.required){
  let node;
  if(p.type==='boolean')node=select([['','Não definido'],['true','Verdadeiro'],['false','Falso']],value==null?'':String(value));
  else if(p.type==='select')node=select([['','Selecione…'],...(p.options||[]).map(x=>[x,x])],value??'');
  else if(p.type==='textarea'){node=el('textarea',null,'text-input');node.rows=3;node.maxLength=2000;node.value=value??'';}
  else{node=input(p.type==='number'?'number':'text',value);if(p.type==='number'){node.step='any';node.min=-1e15;node.max=1e15;}else node.maxLength=2000;}
  node.required=!!required;
  return node;
 }
 function readValue(p,node){
  const v=node.value;
  if(v===''||(p.type!=='select'&&!v.trim()))return null;
  if(p.type==='boolean')return v==='true';
  if(p.type==='number'){const n=Number(v);if(!Number.isFinite(n)||Math.abs(n)>1e15)throw Error('Número inválido.');return n;}
  return v;
 }
 function preview(skill,values={}){
  const entries=new Map((skill.parameters||[]).map(p=>[p.name,p]));
  if(!entries.size)return skill.content;
  return skill.content.replace(token,(match,name)=>{
   const p=entries.get(name);if(!p)return match;
   const v=Object.prototype.hasOwnProperty.call(values,name)?values[name]:p.default;
   return v==null?'':String(v);
  });
 }
 function mount(container,{content,insert}){
  let params=[],locked=false;
  const list=container.querySelector('[data-param-list]'),add=container.querySelector('[data-param-add]'),scan=container.querySelector('[data-param-scan]'),out=container.querySelector('[data-param-preview]');
  function drawPreview(){out.textContent=preview({content:content(),parameters:params});}
  function draw(){
   list.replaceChildren();
   params.forEach((p,index)=>{
    const row=el('div',null,'ok-param-row');row.dataset.parameterRow=String(index);
    const name=input('text',p.name);name.maxLength=40;name.pattern='[a-z][a-z0-9_]{0,39}';name.required=true;
    const label=input('text',p.label);label.maxLength=100;
    const type=select(types,p.type);
    const required=input('checkbox');required.checked=p.required;
    const options=el('textarea',null,'text-input');options.rows=3;options.value=(p.options||[]).join('\n');options.placeholder='Uma opção por linha';
    const opts=field('Opções',options);opts.hidden=p.type!=='select';
    let def=valueInput(p,p.default,false);const defaultField=field('Valor padrão (opcional)',def);
    function read(){p.name=name.value;p.label=label.value;p.required=required.checked;p.default=readValue(p,def);drawPreview();}
    for(const n of [name,label,required,def])n.addEventListener('input',read);
    function resetDefault(){defaultField.lastElementChild.remove();def=valueInput(p,p.default,false);defaultField.append(def);def.addEventListener('input',read);}
    type.onchange=()=>{p.type=type.value;p.options=p.type==='select'?options.value.split('\n').map(x=>x.trim()).filter(Boolean):[];p.default=null;opts.hidden=p.type!=='select';resetDefault();drawPreview();};
    options.oninput=()=>{p.options=options.value.split('\n').map(x=>x.trim()).filter(Boolean);if(!p.options.includes(p.default))p.default=null;resetDefault();drawPreview();};
    const actions=el('div',null,'ok-param-actions');
    actions.append(button('Inserir variável',()=>{if(!/^[a-z][a-z0-9_]{0,39}$/.test(p.name)){name.reportValidity();return;}insert('{{'+p.name+'}}');drawPreview();}),button('Remover',()=>{params.splice(index,1);draw();}));
    row.append(field('Identificador',name),field('Rótulo',label),field('Tipo',type),field('Obrigatório',required),opts,defaultField,actions);list.append(row);
   });
   if(!params.length)list.append(el('p','Nenhum parâmetro cadastrado. Use {{variavel}} nas instruções.'));
   add.disabled=locked||params.length>=20;scan.disabled=locked||params.length>=20;
   list.querySelectorAll('input,textarea,select,button').forEach(x=>x.disabled=locked);
   drawPreview();
  }
  function nextName(){let i=params.length+1;while(params.some(p=>p.name==='parametro_'+i))i++;return 'parametro_'+i;}
  function create(name){return {name,label:'',type:'text',required:false,default:null,options:[]};}
  add.onclick=()=>{if(params.length<20){params.push(create(nextName()));draw();}};
  scan.onclick=()=>{for(const match of content().matchAll(token)){if(params.length>=20)break;if(!params.some(p=>p.name===match[1]))params.push(create(match[1]));}draw();};
  draw();
  return {reset(rows=[]){params=JSON.parse(JSON.stringify(rows));locked=false;draw();},value:()=>JSON.parse(JSON.stringify(params)),refresh:drawPreview,setLocked(v){locked=v;draw();}};
 }
 // Prompt only for explicitly invoked parameterized skills. Permanent skills
 // use their configured defaults unless the user explicitly invokes them.
 async function collect(skills,prompt,signal){
  const names=new Set([...prompt.matchAll(/(?:^|\s)\/([a-z0-9][a-z0-9-]*)/g)].map(m=>m[1]));
  const selected=skills.filter(s=>names.has(s.name)&&s.parameters?.length);
  if(!selected.length)return {};
  if(signal.aborted)throw new DOMException('Cancelado','AbortError');
  const dialog=el('dialog',null,'ok-skill-param-dialog');dialog.setAttribute('aria-label','Parâmetros da skill');
  const form=el('form');form.append(el('h2','Parâmetros da skill'),el('p','Preencha os valores desta execução. Os valores não alteram a configuração salva.'));
  const inputs=[];
  for(const skill of selected){
   const section=el('fieldset');section.append(el('legend','/'+skill.name));
   const fields=[];
   for(const p of skill.parameters){const node=valueInput(p,p.default);node.name=skill.name+'.'+p.name;const label=field((p.label||p.name)+(p.required?' *':''),node);section.append(label);fields.push([p,node]);}
   const details=el('details');details.append(el('summary','Prévia das instruções'));const pre=el('pre');details.append(pre);section.append(details);
   const values=()=>Object.fromEntries(fields.map(([p,node])=>[p.name,readValue(p,node)]));
   const update=()=>{try{pre.textContent=preview(skill,values());}catch(error){pre.textContent=error.message;}};
   section.addEventListener('input',update);update();inputs.push([skill,values]);form.append(section);
  }
  const error=el('p');error.setAttribute('role','alert');form.append(error);
  const actions=el('div',null,'ok-param-actions');
  const submit=el('button','Executar','btn btn-primary');submit.type='submit';
  actions.append(button('Cancelar',()=>dialog.close()),submit);form.append(actions);dialog.append(form);document.body.append(dialog);
  return new Promise((resolve,reject)=>{
   let settled=false;
   const finish=(value,err)=>{if(settled)return;settled=true;signal.removeEventListener('abort',abort);dialog.remove();err?reject(err):resolve(value);};
   const abort=()=>finish(null,new DOMException('Cancelado','AbortError'));
   signal.addEventListener('abort',abort,{once:true});
   dialog.addEventListener('close',abort,{once:true});
   form.onsubmit=e=>{e.preventDefault();try{finish(Object.fromEntries(inputs.map(([skill,values])=>[skill.name,values()])));}catch(err){error.textContent=err.message;}};
   try{dialog.showModal();}catch(err){finish(null,err);}
  });
 }
 window.okestreSkillParameters={mount,collect};
})();
