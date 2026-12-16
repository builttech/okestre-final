function __useOkStates(base:string,defs:{type:string,parent:string,name:string}[]){
 const id=__okReact.useId();
 const current=defs.find(d=>d.name===base);
 const parent=current?.parent??base;
 const family=defs.filter(d=>d.parent===parent);
 const key=family.map(d=>d.type).join(',');
 const [snapshot,setSnapshot]=__okReact.useState({parent,flags:''});
 __okReact.useEffect(()=>{
  const root=document.querySelector<HTMLElement>('[data-ok-state-scope="'+CSS.escape(id)+'"]');
  if(!root||!key)return;
  const types=new Set(key.split(','));
  const controller=new AbortController();
  const local=new Set<string>();
  if(root.matches(':hover'))local.add('hover');
  const find=(selector:string)=>root.matches(selector)?root:root.querySelector<HTMLElement>(selector);
  const trigger=root.closest('[data-overlay-trigger]')||find('[data-overlay-trigger]');
  let target='';
  try{target=JSON.parse(trigger?.getAttribute('data-overlay-trigger')||'{}').targetId||''}catch{}
  let frame=0;
  function refresh(){
   if(!root||controller.signal.aborted)return;
   const flags=new Set(local);
   const mark=(name:string,value:unknown)=>{if(value)flags.add(name)};
   mark('disabled',root.matches(':disabled,[aria-disabled=true],[inert]'));
   mark('focus',root.matches(':focus'));
   mark('focus-visible',find(':focus-visible'));
   mark('focus-within',root.matches(':focus-within'));
   mark('invalid',find(':invalid,[aria-invalid=true]'));
   mark('checked',find('input:checked,[aria-checked=true]'));
   mark('expanded',find('details[open],[aria-expanded=true]'));
   mark('selected',find('[aria-selected=true]'));
   mark('read-only',find('input[readonly],textarea[readonly],[aria-readonly=true]'));
   const field=find('input:not([type=checkbox],[type=radio],[type=hidden]),textarea,select,[contenteditable=true]');
   mark('filled',field&&('value' in field?field.value:field.textContent));
   // A repeated master can have several triggers with the same design id.
   const selector=target?'[data-id="'+CSS.escape(target)+'"][data-overlay]':'';
   let scope=trigger;
   let overlay:Element|null=null;
   while(scope&&selector){
    overlay=scope.querySelector(selector);
    if(overlay||scope.querySelectorAll('[data-overlay-trigger]').length>1)break;
    scope=scope.parentElement;
   }
   if(scope&&trigger&&target&&Array.from(scope.querySelectorAll('[data-overlay-trigger]')).filter(el=>el.getAttribute('data-overlay-trigger')===trigger.getAttribute('data-overlay-trigger')).length>1)overlay=null;
   mark('open',find('[open],[aria-expanded=true],[data-state=open]')||overlay&&overlay.getClientRects().length);
   const value=Array.from(flags).sort().join(',');
   setSnapshot(prev=>prev.parent===parent&&prev.flags===value?prev:{parent,flags:value});
  }
  function schedule(){
   cancelAnimationFrame(frame);
   frame=requestAnimationFrame(refresh);
  }
  function listen(node:EventTarget,events:string,handler:(e:Event)=>void=schedule){
   for(const event of events.split(' '))node.addEventListener(event,handler,{signal:controller.signal,capture:true});
  }
  listen(root,'focusin focusout input invalid toggle keyup');
  listen(root,'change');
  if(types.has('checked')||types.has('filled')||types.has('invalid')){
   listen(document,'reset');
   if(types.has('checked'))listen(document,'change',e=>{if(e.target instanceof HTMLInputElement&&e.target.type==='radio')schedule()});
  }
  listen(root,'pointerenter pointerleave pointerdown',e=>{
   if(e.type==='pointerdown')local.add('pressed');
   else if(e.target===root){
    if(e.type==='pointerenter')local.add('hover');else local.delete('hover');
   }
   refresh();
  });
  listen(window,'pointerup pointercancel blur',e=>{
   if(e.type==='blur'&&e.target!==window)return;
   if(local.delete('pressed'))refresh();
  });
  listen(root,'click',e=>{
   if(root.matches(':disabled,[aria-disabled=true],[inert]'))return;
   for(const [name,selector] of [['selected','[aria-selected]'],['checked','input[type=checkbox],input[type=radio],[aria-checked]'],['expanded','details,[aria-expanded]']]){
    if(!types.has(name)||find(selector))continue;
    if(local.has(name))local.delete(name);else local.add(name);
   }
   schedule();
  });
  listen(root,'keydown',e=>{
   const k=e as KeyboardEvent;
   if(k.target===root&&!k.repeat&&(k.key===' '||k.key==='Enter')&&
      !root.matches('button,input,textarea,select,a,[contenteditable=true]')&&!root.hasAttribute('role')&&
      ['selected','expanded','checked'].some(s=>types.has(s))){
     k.preventDefault();root.click();
   }
   schedule();
  });
  const observer=new MutationObserver(schedule);
  observer.observe(root,{subtree:true,childList:true,attributes:true,attributeFilter:['aria-expanded','aria-selected','aria-invalid','aria-disabled','aria-readonly','aria-checked','open','disabled','readonly','value','checked','required','data-state']});
  if(target&&types.has('open'))observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden','data-overlay','aria-hidden']});
  refresh();
  return ()=>{controller.abort();observer.disconnect();cancelAnimationFrame(frame)};
 },[id,parent,key]);
 const flags=new Set(snapshot.parent===parent?snapshot.flags.split(','):[]);
 if(current)for(const part of current.type.split('-and-'))flags.add(part);
 const order=['hover','focus-within','focus','focus-visible','read-only','filled','active','selected','checked','expanded','open','invalid','pressed','disabled'];
 const rank=(type:string)=>type.split('-and-').reduce((n,s)=>n+2**order.indexOf(s),0)+(type.includes('-and-')?65536:0);
 const best=family.filter(d=>d.type.split('-and-').every(s=>flags.has(s))&&(!flags.has('disabled')||d.type.split('-and-').includes('disabled')))
  .sort((a,b)=>rank(b.type)-rank(a.type))[0];
 return {id,name:best?.name??base,selected:flags.has('selected'),expanded:flags.has('expanded')};
}
