/* Bounded native Builder controls. No eval, arbitrary selectors or file writes. */
(() => {
 const origin=window.__OKESTRE_BUILDER__?.parentOrigin;
 if(!origin||parent===window)return;
 const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const allowed=new Set(['Padding Horizontal','Padding Vertical','Padding Superior','Padding Direita','Padding Inferior','Padding Esquerda']);
 const visible=el=>!!el&&el.getClientRects().length>0&&!el.disabled;
 let ticket=null,busy=false,epoch=0,currentId=null;
 for(const event of ['pointerdown','keydown','input'])document.addEventListener(event,e=>{if(e.isTrusted)epoch++;},true);
 function layerRows(){return [...document.querySelectorAll('[data-layer-id]')].filter(el=>visible(el)&&el.dataset.layerId);}
 function layers(){return layerRows().slice(0,100).map(row=>({id:row.dataset.layerId,name:row.innerText.trim().slice(0,200)}));}
 function layoutButton(){const matches=[...document.querySelectorAll('[data-properties-panel] button')].filter(el=>visible(el)&&(el.getAttribute('title')==='Add Layout'||el.getAttribute('aria-label')==='Add Layout'||el.textContent.trim()==='Add Layout'));return matches.length===1?matches[0]:null;}
 function selected(){
  const rows=layerRows().filter(el=>/var\(--accent(?:-secondary)?-fg\)/.test(el.style.color));
  if(rows.length!==1)return null;
  const row=rows[0];return {id:row.dataset.layerId,name:row.innerText.trim().slice(0,200)};
 }
 function controls(){
  return [...document.querySelectorAll('[data-properties-panel] [data-okestre-spacing="padding"] input')].filter(el=>visible(el)&&allowed.has(el.getAttribute('aria-label')));
 }
 function snapshot(){
  if(busy)throw Error('Builder ocupado.');
  const target=selected(),fields=target?controls().map(el=>({field:el.getAttribute('aria-label'),value:el.value})):[],revision=crypto.randomUUID();
  const list=layers(),canAddLayout=!!target&&!!layoutButton();
  ticket={revision,target,fields,list,canAddLayout,pathname:location.pathname,epoch};
  return {revision,context:{selection:target,layers:list,padding:fields,can_add_layout:canAddLayout,notice:'Abra Camadas, selecione uma camada visível, habilite layout quando disponível e edite seu padding.'}};
 }
 function check(expected,requireTarget=true){
  const target=selected();
  if(!ticket||ticket.revision!==expected||ticket.epoch!==epoch||(requireTarget&&!target)||ticket.target?.id!==target?.id||location.pathname!==ticket.pathname||JSON.stringify(layers())!==JSON.stringify(ticket.list)||JSON.stringify(controls().map(el=>({field:el.getAttribute('aria-label'),value:el.value})))!==JSON.stringify(ticket.fields))throw Error('Seleção ou propriedades do Builder mudaram. Consulte o estado novamente.');
  return target;
 }
 async function selectLayer(data){
  if(busy)throw Error('Builder ocupado.');
  check(data.revision,false);
  if(!ticket.list.some(row=>row.id===data.layer_id))throw Error('Camada não listada.');
  const matches=layerRows().filter(row=>row.dataset.layerId===data.layer_id);
  if(matches.length!==1)throw Error('Camada indisponível.');
  busy=true;
  try{
   matches[0].click();await pause(100);
   if(selected()?.id!==data.layer_id)throw Error('Seleção não confirmada.');
   ticket=null;return {message:'Camada selecionada no editor nativo.'};
  }finally{busy=false;}
 }
 async function addLayout(data){
  if(busy)throw Error('Builder ocupado.');
  const target=check(data.revision),button=layoutButton();
  if(!ticket.canAddLayout||!button)throw Error('A ação Add Layout não está disponível.');
  busy=true;
  try{
   button.click();await pause(200);
   if(selected()?.id!==target.id||!controls().length)throw Error('Layout não confirmado. Confira o editor.');
   ticket=null;return {message:'Layout habilitado pelo inspetor. O Builder mantém seu autosave.'};
  }finally{busy=false;}
 }
 async function apply(data){
  if(busy)throw Error('Builder ocupado.');
  if(!allowed.has(data.field)||typeof data.value!=='number'||!Number.isFinite(data.value)||data.value<0||data.value>999)throw Error('Padding inválido.');
  const target=check(data.revision),matches=controls().filter(el=>el.getAttribute('aria-label')===data.field);
  if(matches.length!==1)throw Error('Controle indisponível na seleção atual.');
  busy=true;
  try{
   const field=matches[0],version=epoch;field.focus();await pause(30);
   if(epoch!==version||selected()?.id!==target.id||!field.isConnected)throw Error('Seleção alterada.');
   Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field,String(data.value));
   field.dispatchEvent(new Event('input',{bubbles:true}));await pause(30);
   if(epoch!==version||selected()?.id!==target.id||!field.isConnected)throw Error('Seleção alterada.');
   field.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',bubbles:true,cancelable:true}));
   field.blur();
   await pause(180);
   const current=controls().find(el=>el.getAttribute('aria-label')===data.field);
   if(selected()?.id!==target.id||!current||Number(current.value)!==data.value)throw Error('Alteração não confirmada no controle nativo.');
   ticket=null;
   return {message:'Padding atualizado pelo inspetor nativo: '+data.field+' = '+data.value+' px. O Builder mantém seu salvamento automático normal.'};
  }finally{busy=false;}
 }
 addEventListener('message',async e=>{
  if(e.source!==parent||e.origin!==origin||e.data?.type!=='okestre:builder-visual-action'||typeof e.data.id!=='string')return;
  if(e.data.action==='cancel'){if(currentId===e.data.id){epoch++;ticket=null;}return;}
  if(busy){parent.postMessage({type:'okestre:builder-visual-result',id:e.data.id,ok:false,error:'Builder ocupado.'},origin);return;}
  currentId=e.data.id;
  try{
   const result=e.data.action==='snapshot'?snapshot():e.data.action==='select'?await selectLayer(e.data):e.data.action==='layout'?await addLayout(e.data):e.data.action==='padding'?await apply(e.data):null;
   if(!result)throw Error('Ação indisponível.');
   parent.postMessage({type:'okestre:builder-visual-result',id:e.data.id,ok:true,result},origin);
  }catch(error){parent.postMessage({type:'okestre:builder-visual-result',id:e.data.id,ok:false,error:String(error.message).slice(0,500)},origin);}
  finally{currentId=null;}
 });
})();
