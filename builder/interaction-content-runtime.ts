// This source is also embedded in generated components. Keep it self-contained.
export type ContentLayer = {
 id:string;parentId:string|null;name:string;tag:string;node:Element;
 content?:{kind:'text'|'image';value:string};
 box:{left:number;top:number;width:number;height:number};
 visual:string;
 appearance:Record<string,string>;
};
export function captureContentLayers(root:Element,rootId:string,allowedIds:string[]):ContentLayer[]{
 const allowed=new Set(allowedIds);
 const owned=Array.from(root.querySelectorAll('[data-id]')).filter(n=>allowed.has(n.getAttribute('data-id')||'')&&n.parentElement?.closest('[data-okestre-edge-root]')===root);
 const ownSet=new Set(owned);
 const getId=(n:Element)=>n===root?rootId:n.getAttribute('data-id')||'';
 const result:ContentLayer[]=[];
 const styleKeys=['color','background-color','background-image','border-top-color','border-right-color','border-bottom-color','border-left-color','border-top-width','border-radius','box-shadow','opacity','filter','transform','font-size','font-family','font-weight','line-height','letter-spacing','text-align','text-decoration-line','fill','stroke','stroke-width'];
 const appearanceKeys=['color','font-family','font-size','font-weight','font-style','font-stretch','line-height','letter-spacing','word-spacing','text-align','text-transform','text-decoration','text-shadow','white-space','overflow-wrap','word-break','direction','writing-mode','padding-top','padding-bottom','padding-left','padding-right','object-fit','object-position','border-radius','opacity','filter'];
 for(const node of [root,...owned]){
  const id=getId(node),b=node.getBoundingClientRect(),style=getComputedStyle(node);
  if(!id||!b.width||!b.height||style.display==='none'||style.visibility==='hidden'||!node.getClientRects().length)continue;
  let parent=node.parentElement;
  while(parent&&parent!==root&&!ownSet.has(parent))parent=parent.parentElement;
  const parentId=node===root?null:parent?getId(parent):rootId;
  const pb=node===root?b:parent?.getBoundingClientRect()??b;
  const box={left:b.left,top:b.top,width:b.width,height:b.height};
  const tag=node.tagName.toLowerCase();
  let content:ContentLayer['content'];
  // Capture only safe, non-interactive leaf content, not arbitrary component DOM.
  if(tag==='img'){
   const image=node as HTMLImageElement;
   if(image.currentSrc||image.src)content={kind:'image',value:image.currentSrc||image.src};
  }else if(!['input','textarea','select','option','button','video','audio','canvas','iframe','script','style','svg','path'].includes(tag)&&Array.from(node.children).every(child=>child.tagName.toLowerCase()==='br')){
   const value=node instanceof HTMLElement?node.innerText:node.textContent||'';
   if(value.length<=20000&&(value.length||/^(span|p|h[1-6]|label|strong|em|small|a)$/.test(tag)))content={kind:'text',value};
  }
  const visual=JSON.stringify([Math.round((b.left-pb.left)*10),Math.round((b.top-pb.top)*10),Math.round(b.width*10),Math.round(b.height*10),...styleKeys.map(k=>style.getPropertyValue(k))]);
  const appearance=Object.fromEntries(appearanceKeys.map(k=>[k,style.getPropertyValue(k)]));
  result.push({id,parentId,name:node.getAttribute('data-name')||'',tag,node,content,box,visual,appearance});
 }
 return result;
}
export function matchContentLayers<T extends {id:string;parentId:string|null;name:string;tag:string}>(before:T[],after:T[],mode:'automatic'|'id'|'name'='automatic'){
 const pairs:{before:T;after:T}[]=[];
 const usedBefore=new Set<T>(),usedAfter=new Set<T>();
 const add=(a:T,b:T)=>{pairs.push({before:a,after:b});usedBefore.add(a);usedAfter.add(b);};
 const unique=(list:T[],id:string)=>list.filter(l=>l.id===id);
 // Persistent identity takes precedence, but duplicate IDs are ambiguous.
 if(mode!=='name')for(const a of before){
  const old=unique(before,a.id),next=unique(after,a.id);
  if(old.length===1&&next.length===1&&a.tag===next[0].tag)add(a,next[0]);
 }
 if(mode!=='id'){
  const a=before.filter(l=>l.parentId===null),b=after.filter(l=>l.parentId===null);
  if(a.length===1&&b.length===1&&!usedBefore.has(a[0])&&!usedAfter.has(b[0])&&a[0].tag===b[0].tag)add(a[0],b[0]);
  // Only unique same-name/same-type siblings under an already matched parent.
  // Do not guess by ordinal position when two siblings have identical names.
  for(let i=0;i<pairs.length;i++){
   const p=pairs[i];if(unique(before,p.before.id).length!==1||unique(after,p.after.id).length!==1)continue;
   const left=before.filter(l=>l.parentId===p.before.id),right=after.filter(l=>l.parentId===p.after.id);
   for(const l of left){
    if(!l.name||usedBefore.has(l))continue;
    const equivalent=(n:T)=>n.name===l.name&&n.tag===l.tag;
    const old=left.filter(equivalent),next=right.filter(equivalent);
    if(old.length===1&&next.length===1&&!usedAfter.has(next[0]))add(l,next[0]);
   }
  }
 }
 return {pairs,entering:after.filter(n=>!usedAfter.has(n)),exiting:before.filter(n=>!usedBefore.has(n))};
}
export function diffContentLayers(before:ContentLayer[],after:ContentLayer[],mode:'automatic'|'id'|'name'='automatic'){
 const matched=matchContentLayers(before,after,mode);
 const changedContent=matched.pairs.filter(p=>p.before.content&&p.after.content&&(p.before.content.kind!==p.after.content.kind||p.before.content.value!==p.after.content.value));
 const changedStyles=matched.pairs.filter(p=>p.before.visual!==p.after.visual);
 const changedElements=matched.pairs.filter(p=>changedContent.includes(p)||changedStyles.includes(p));
 return {...matched,changedContent,changedStyles,changedElements};
}
export function makeContentGhost(layer:ContentLayer):HTMLElement|null{
 const content=layer.content;if(!content)return null;
 const {box,appearance}=layer;
 if(!box.width||!box.height)return null;
 const ghost=document.createElement(content.kind==='image'?'img':'div');
 ghost.dataset.okestreContentExit=layer.id;
 ghost.setAttribute('aria-hidden','true');ghost.setAttribute('inert','');
 if(content.kind==='image'){
  (ghost as HTMLImageElement).src=content.value;
  (ghost as HTMLImageElement).alt='';
 }else ghost.textContent=content.value;
 for(const [key,value] of Object.entries(appearance))ghost.style.setProperty(key,value);
 ghost.style.position='fixed';ghost.style.left=box.left+'px';ghost.style.top=box.top+'px';ghost.style.width=box.width+'px';ghost.style.height=box.height+'px';
 ghost.style.boxSizing='border-box';ghost.style.margin='0';ghost.style.pointerEvents='none';ghost.style.zIndex='2147483000';ghost.style.overflow='hidden';
 document.body.appendChild(ghost);
 return ghost;
}

// Temporary, non-interactive text units measured from the rendered text.
// The real text DOM remains mounted, accessible and in its original layout.
export function makeEdgeTextUnits(node:Element,spec:{split:string;mask:boolean}):{host:HTMLElement;units:HTMLElement[];hide:Animation}|null{
 if(!(node instanceof HTMLElement)||!node.innerText.trim()||node.innerText.length>4000||
    Array.from(node.children).some(n=>n.tagName!=='BR')||
    /^(INPUT|TEXTAREA|SELECT|BUTTON|VIDEO|AUDIO|CANVAS|IFRAME|SCRIPT|STYLE)$/.test(node.tagName))return null;
 const style=getComputedStyle(node);
 if(style.visibility==='hidden'||style.display==='none'||Number(style.opacity)===0)return null;
 const fragments:{text:string;left:number;top:number;right:number;bottom:number}[]=[];
 const walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT);
 let text:Node|null;
 while((text=walker.nextNode())){
  const value=text.textContent??'';
  const segments=typeof Intl.Segmenter==='function'
   ?Array.from(new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(value),s=>({text:s.segment,index:s.index}))
   :Array.from(value).reduce<{text:string;index:number}[]>((a,s)=>{a.push({text:s,index:a.length?a[a.length-1].index+a[a.length-1].text.length:0});return a;},[]);
  for(const segment of segments){
   const range=document.createRange();range.setStart(text,segment.index);range.setEnd(text,segment.index+segment.text.length);
   const rect=range.getBoundingClientRect();
   if(rect.width>0&&rect.height>0)fragments.push({text:segment.text,left:rect.left,top:rect.top,right:rect.right,bottom:rect.bottom});
  }
 }
 if(!fragments.length||fragments.length>600)return null;
 const groups:typeof fragments[]=[];
 for(const part of fragments){
  const prev=groups[groups.length-1],last=prev?.[prev.length-1];
  const sameLine=last&&Math.abs(last.top-part.top)<2;
  const join=spec.split==='line'||spec.split==='full'?sameLine:spec.split==='word'?sameLine&&!/\s/u.test(part.text)&&!/\s/u.test(last.text):false;
  if(join)prev.push(part);else groups.push([part]);
 }
 const host=document.createElement('div');
 host.dataset.okestreTextOverlay='';host.setAttribute('aria-hidden','true');host.setAttribute('inert','');
 host.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:2147483001;';
 const units:HTMLElement[]=[];
 const fontKeys=['font-family','font-size','font-weight','font-style','font-stretch','font-variant','font-feature-settings','font-kerning','letter-spacing','word-spacing','color','-webkit-text-fill-color','text-shadow','text-decoration','text-transform','direction'];
 for(const group of groups){
  const value=group.map(p=>p.text).join('');if(!value.trim())continue;
  const left=Math.min(...group.map(p=>p.left)),top=Math.min(...group.map(p=>p.top)),right=Math.max(...group.map(p=>p.right)),bottom=Math.max(...group.map(p=>p.bottom));
  const clip=document.createElement('div'),unit=document.createElement('span');
  clip.style.cssText='position:absolute;pointer-events:none;left:'+left+'px;top:'+top+'px;width:'+(right-left)+'px;height:'+(bottom-top)+'px;overflow:'+(spec.mask?'hidden':'visible')+';';
  unit.dataset.okestreTextUnit=spec.split;
  unit.style.cssText='display:block;white-space:pre;line-height:'+(bottom-top)+'px;transform-origin:center center;pointer-events:none;';
  for(const key of fontKeys)unit.style.setProperty(key,style.getPropertyValue(key));
  unit.style.opacity=style.opacity;unit.textContent=value;clip.appendChild(unit);host.appendChild(clip);units.push(unit);
 }
 if(!units.length||units.length>180)return null;
 if(spec.split==='full'){
  const left=Math.min(...fragments.map(p=>p.left)),top=Math.min(...fragments.map(p=>p.top));
  const right=Math.max(...fragments.map(p=>p.right)),bottom=Math.max(...fragments.map(p=>p.bottom));
  const clip=document.createElement('div'),whole=document.createElement('div');
  clip.style.cssText='position:absolute;left:'+left+'px;top:'+top+'px;width:'+(right-left)+'px;height:'+(bottom-top)+'px;overflow:'+(spec.mask?'hidden':'visible')+';';
  whole.dataset.okestreTextUnit='full';whole.style.cssText='position:relative;width:100%;height:100%;transform-origin:center center;';whole.style.opacity=style.opacity;
  for(const unit of units){
   const line=unit.parentElement!;line.style.left=(parseFloat(line.style.left)-left)+'px';line.style.top=(parseFloat(line.style.top)-top)+'px';line.style.overflow='visible';unit.removeAttribute('data-okestre-text-unit');unit.style.opacity='1';whole.appendChild(line);
  }
  clip.appendChild(whole);host.appendChild(clip);units.splice(0,units.length,whole);
 }
 document.body.appendChild(host);
 try{
  const hidden={color:'transparent',webkitTextFillColor:'transparent',textShadow:'none'};
  const hide=node.animate([hidden,hidden],{duration:1000,fill:'both'});hide.pause();hide.currentTime=0;
  return {host,units,hide};
 }catch{host.remove();return null;}
}
