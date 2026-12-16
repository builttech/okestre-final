// Typing controls visibility only. The original overlay owns layout and actions.
function __okTyping(find:(id:string)=>Element|null,triggerId:string,overlayId:string,setOpen:(v:boolean)=>void,
 config:{chars:string}){
 const chars=new Set(Array.from(config.chars.replace(/\s/g,'')));
 if(!chars.size)return;
 let active:Element|null=null, frame=0;
 const controller=new AbortController();
 const opts={capture:true,signal:controller.signal};
 const toggle=(field:Element|null)=>{
  active=field;
  cancelAnimationFrame(frame);
  // Allow controlled fields to commit their own change before rendering the parent.
  frame=requestAnimationFrame(()=>setOpen(!!active));
 };
 const update=(event:Event)=>{
  const el=event.target;
  if(!(el instanceof HTMLElement)||(event as InputEvent).isComposing)return;
  if(!find(triggerId)?.contains(el)||find(overlayId)?.contains(el))return;
  let value:string;
  if(el instanceof HTMLTextAreaElement||el instanceof HTMLInputElement){
   if(el.disabled||el.readOnly||el instanceof HTMLInputElement&&!['text','search','url','tel','email'].includes(el.type))return;
   value=el.value;
  }else if(el.isContentEditable)value=el.textContent||'';
  else return;
  const matches=(text:string)=>Array.from(text).some(c=>chars.has(c));
  const inserted=(event as InputEvent).data;
  if(!matches(value)){
   if(active)toggle(null);
  }else if(active!==el&&(inserted==null||matches(inserted)))toggle(el);
 };
 document.addEventListener('input',update,opts);
 document.addEventListener('compositionend',update,opts);
 document.addEventListener('keydown',e=>{
  if(active&&e.key==='Escape')toggle(null);
 },opts);
 document.addEventListener('pointerdown',e=>{
  if(active&&e.target instanceof Node&&!active.contains(e.target)&&!find(overlayId)?.contains(e.target))toggle(null);
 },opts);
 document.addEventListener('reset',e=>{
  if(active&&e.target instanceof HTMLFormElement&&e.target.contains(active))toggle(null);
 },opts);
 return ()=>{controller.abort();cancelAnimationFrame(frame)};
}
