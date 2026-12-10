import * as t from '@babel/types';
import {parseJSX,findFirstElementByDataId,findAttribute,traverse} from '../parsing/ast-utils';
import {cursorControls,normalizeCursorSettings,parseSettingsJSON,CURSOR_SETTINGS_ATTR,CURSOR_OVERRIDE_ATTR,type CursorSettings} from './cursor-library-settings';
import {OKESTRE_CURSORS} from '../project/default-code-components/OkestreCursors';
export const CURSOR_LIBRARY_ATTR='data-okestre-library-cursor';
export const CURSOR_LIBRARY_HOST='lib/okestre-cursor-library.tsx';
export const CURSOR_LIBRARY_TAGS=['DesignCursor','BlobCursor','RibbonCursor','SplashCursor',...OKESTRE_CURSORS.map(([path])=>path.replace(/^components\//,'').replace(/\.tsx$/,''))];
export const isLibraryCursor=(tag:string)=>CURSOR_LIBRARY_TAGS.includes(tag);
export function readLibraryCursor(code:string,nodeId:string):string|null{
 const ast=parseJSX(code);if(!ast)return null;let value:string|null=null;
 findFirstElementByDataId(ast,nodeId,(_,el)=>{const a=findAttribute(el.openingElement,CURSOR_LIBRARY_ATTR);if(t.isStringLiteral(a?.value)&&isLibraryCursor(a.value.value))value=a.value.value;});
 return value;
}
function readSettingsAttr(value:t.JSXAttribute['value']):CursorSettings{
 const v=t.isStringLiteral(value)?value:t.isJSXExpressionContainer(value)&&t.isStringLiteral(value.expression)?value.expression:null;
 return (v?parseSettingsJSON(v.value):{}) as CursorSettings;
}
export function readCursorSettings(code:string,nodeId:string,tag:string):{base:CursorSettings;overrides:Record<string,CursorSettings>}{
 const result={base:{} as CursorSettings,overrides:{} as Record<string,CursorSettings>};
 const ast=parseJSX(code);if(!ast)return result;
 findFirstElementByDataId(ast,nodeId,(_,el)=>{
  const base=findAttribute(el.openingElement,CURSOR_SETTINGS_ATTR);
  result.base=normalizeCursorSettings(tag,readSettingsAttr(base?.value??null));
  const a=findAttribute(el.openingElement,CURSOR_OVERRIDE_ATTR);
  let e=t.isJSXExpressionContainer(a?.value)?a.value.expression:null;
  while(t.isConditionalExpression(e)&&t.isBinaryExpression(e.test,{operator:'==='})&&t.isIdentifier(e.test.left)&&['variant','initialVariant'].includes(e.test.left.name)&&t.isStringLiteral(e.test.right)&&t.isStringLiteral(e.consequent)){
   if(!['__proto__','constructor','prototype'].includes(e.test.right.value))result.overrides[e.test.right.value]=normalizeCursorSettings(tag,parseSettingsJSON(e.consequent.value));
   e=e.alternate;
  }
 });
 return result;
}
function writeCursorAttr(code:string,nodeId:string,key:string,expr:string|null):string{
 const ast=parseJSX(code);if(!ast)return code;
 let result=code;
 findFirstElementByDataId(ast,nodeId,(_,el)=>{
  const a=findAttribute(el.openingElement,key);
  if(a&&a.start!=null&&a.end!=null){
   let from=a.start;if(expr===null)while(from>0&&/[ \t]/.test(code[from-1]))from--;
   result=code.slice(0,from)+(expr===null?'':key+'={'+expr+'}')+code.slice(a.end);
  }else if(expr!==null&&el.openingElement.name.end!=null){
   const at=el.openingElement.name.end;
   result=code.slice(0,at)+' '+key+'={'+expr+'}'+code.slice(at);
  }
 });
 return result;
}
export function writeCursorSettings(code:string,nodeId:string,tag:string,variant:string|null,settings:CursorSettings|null):string{
 if(readLibraryCursor(code,nodeId)!==tag)return code;
 const {base,overrides}=readCursorSettings(code,nodeId,tag);
 const next=normalizeCursorSettings(tag,settings);
 if(variant){
  if(!settings||!Object.keys(next).length)delete overrides[variant];else overrides[variant]=next;
 }else return writeCursorAttr(code,nodeId,CURSOR_SETTINGS_ATTR,Object.keys(next).length?JSON.stringify(JSON.stringify(next)):null);
 let discriminator:string|undefined;
 const ast=parseJSX(code);
 if(ast)findFirstElementByDataId(ast,nodeId,p=>{discriminator=p.scope.hasBinding('variant')?'variant':p.scope.hasBinding('initialVariant')?'initialVariant':undefined;});
 if(!discriminator&&Object.keys(overrides).length)return code;
 const expr=Object.entries(overrides).reduceRight((tail,[k,v])=>discriminator+' === '+JSON.stringify(k)+' ? '+JSON.stringify(JSON.stringify(v))+' : '+tail,'""');
 return writeCursorAttr(code,nodeId,CURSOR_OVERRIDE_ATTR,Object.keys(overrides).length?expr:null);
}
export function setLibraryCursorInCode(code:string,nodeId:string,tag:string|null):string{
 if(tag!==null&&!isLibraryCursor(tag))return code;
 const old=readLibraryCursor(code,nodeId);
 if(old&&old!==tag){code=writeCursorAttr(code,nodeId,CURSOR_SETTINGS_ATTR,null);code=writeCursorAttr(code,nodeId,CURSOR_OVERRIDE_ATTR,null);}
 const ast=parseJSX(code);if(!ast)return code;
 let result=code;
 findFirstElementByDataId(ast,nodeId,(_,el)=>{
  const opening=el.openingElement,a=findAttribute(opening,CURSOR_LIBRARY_ATTR);
  if(a&&a.start!=null&&a.end!=null){
   if(tag!==null&&t.isStringLiteral(a.value,{value:tag}))return;
   const start=a.start;let from=start;if(tag===null)while(from>0&&/[ \t]/.test(code[from-1]))from--;
   result=code.slice(0,from)+(tag===null?'':CURSOR_LIBRARY_ATTR+'="'+tag+'"')+code.slice(a.end);
  }else if(tag!==null&&opening.name.end!=null){
   const at=opening.name.end;
   result=code.slice(0,at)+' '+CURSOR_LIBRARY_ATTR+'="'+tag+'"'+code.slice(at);
  }
 });
 return result;
}
export function ensureLibraryCursorHostInLayout(code:string):string{
 const ast=parseJSX(code);if(!ast)return code;
 let body:t.JSXElement|null=null,existing=false;
 traverse(ast,{JSXElement(p){if(t.isJSXIdentifier(p.node.openingElement.name,{name:'body'}))body=p.node;if(t.isJSXIdentifier(p.node.openingElement.name,{name:'OkestreCursorLibraryHost'}))existing=true;}});
 if(existing||!body)return code;
 const el=body as t.JSXElement;if(!el.closingElement||el.closingElement.start==null)return code;
 const at=el.closingElement.start;
 let next=code.slice(0,at)+'<OkestreCursorLibraryHost />\n'+code.slice(at);
 if(!ast.program.body.some(n=>t.isImportDeclaration(n)&&n.source.value==='@/lib/okestre-cursor-library')){
  const imports=ast.program.body.filter(t.isImportDeclaration);
  const pos=imports.length?imports[imports.length-1].end??0:ast.program.directives.at(-1)?.end??0;
  next=next.slice(0,pos)+'\nimport OkestreCursorLibraryHost from "@/lib/okestre-cursor-library";\n'+next.slice(pos);
 }
 return next;
}
const HOST_MARKER='// @okestre-managed-cursor-library';
export function buildLibraryCursorHost(previous:string|null|undefined,tag:string):string|null{
 if(!isLibraryCursor(tag)||previous&&!previous.includes(HOST_MARKER))return null;
 const tags=new Set<string>();
 if(previous)for(const m of previous.matchAll(/import (\w+) from ['"]@\/components\/\w+['"]/g))if(isLibraryCursor(m[1]))tags.add(m[1]);
 tags.add(tag);
 const modern=[...tags].filter(x=>x.startsWith('Okestre')),legacy=[...tags].filter(x=>!x.startsWith('Okestre'));
 return `'use client';
${HOST_MARKER}
import React,{useEffect,useRef,useState} from 'react';
${[...tags].map(t=>"import "+t+" from '@/components/"+t+"';").join('\n')}
const LEGACY:Record<string,React.ComponentType<any>>={${legacy.join(',')}};
const MODERN:Record<string,React.ComponentType<any>>={${modern.join(',')}};
const ATTR='${CURSOR_LIBRARY_ATTR}';
const ACTIVE='data-okestre-library-active';
const SCHEMAS:Record<string,Record<string,any>>=${JSON.stringify(Object.fromEntries([...tags].map(tag=>[tag,cursorControls(tag)])))};
function settingsFor(el:Element,tag:string){
 let raw:Record<string,any>={};
 for(const key of ['${CURSOR_SETTINGS_ATTR}','${CURSOR_OVERRIDE_ATTR}'])try{const value=JSON.parse(el.getAttribute(key)||'{}');if(value&&typeof value==='object'&&!Array.isArray(value))raw={...raw,...value};}catch{}
 const result:Record<string,any>={};
 for(const [key,d] of Object.entries(SCHEMAS[tag]||{})){
  let v=raw[key];if(v===undefined)continue;
  if(d.type==='toggle'&&typeof v==='boolean')result[key]=v;
  else if(['number','slider'].includes(d.type)&&typeof v==='number'&&Number.isFinite(v))result[key]=Math.min(d.max??100000,Math.max(d.min??-100000,v));
  else if(d.type==='select'&&typeof v==='string'&&d.options?.some((o:any)=>o.value===v))result[key]=v;
  else if(d.type==='color'&&typeof v==='string'){
   for(let i=0;i<4&&v.startsWith('var(--')&&v.endsWith(')');i++)v=getComputedStyle(el).getPropertyValue(v.slice(4,-1)).trim();
   if(typeof v==='string'&&!/["'<>;&]/.test(v)&&CSS.supports('color',v))result[key]=v;
  }else if(['text','upload'].includes(d.type)&&typeof v==='string'&&v.length<=4096)result[key]=tag==='DesignCursor'&&key==='labelText'?v.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'):v;
 }
 if(result.opacity===0)result.hideNative=false;
 return result;
}
function componentProps(settings:Record<string,any>){const {bindingScope,...props}=settings;return props;}
type Hover={tag:string;el:Element;x:number;y:number;pressed:boolean;settings:Record<string,any>};
export default function OkestreCursorLibraryHost(){
 const [allowed,setAllowed]=useState(false),[legacy,setLegacy]=useState<Hover|null>(null);
 const [configured,setConfigured]=useState<{tag:string;settings:Record<string,any>}|null>(null);
 const lastConfig=useRef('');
 const active=useRef<Hover|null>(null),legacyRoot=useRef<HTMLDivElement>(null),legacyTarget=useRef<Element|null>(null);
 useEffect(()=>{
  const reduce=window.matchMedia('(prefers-reduced-motion: reduce)'),fine=window.matchMedia('(any-pointer: fine)');
  let enabled=false;
  const clear=()=>{active.current?.el.removeAttribute(ACTIVE);active.current=null;setLegacy(null);};
  const updateMedia=()=>{enabled=!reduce.matches&&fine.matches;setAllowed(enabled);if(!enabled)clear();};
  const relay=(h:Hover,down=false)=>{
   const node=legacyRoot.current?.firstElementChild;if(!node)return;
   const init={clientX:h.x,clientY:h.y,bubbles:false,buttons:h.pressed?1:0};
   if(legacyTarget.current!==h.el||h.tag==='DesignCursor'){node.dispatchEvent(new MouseEvent('mouseenter',init));legacyTarget.current=h.el;}
   node.dispatchEvent(new MouseEvent('mousemove',init));
   if(down)node.dispatchEvent(new MouseEvent('mousedown',init));
  };
  const update=(x:number,y:number,target:Element|null,pressed=false,down=false)=>{
   if(!enabled){clear();return;}
   let el=target?.closest('['+ATTR+']')??null,tag='',settings:Record<string,any>={};
   while(el){
    tag=el.getAttribute(ATTR)??'';settings=settingsFor(el,tag);
    const scope=settings.bindingScope??'descendants';
    if((MODERN[tag]||LEGACY[tag])&&settings.enabled!==false&&(scope==='descendants'||scope==='element'&&target===el||scope==='children'&&target?.parentElement===el))break;
    el=el.parentElement?.closest('['+ATTR+']')??null;
   }
   if(!el){clear();return;}
   const signature=tag+JSON.stringify(settings);
   if(signature!==lastConfig.current){lastConfig.current=signature;setConfigured({tag,settings});}
   const b=el.getBoundingClientRect();
   if(!b.width||!b.height||x<b.left||x>b.right||y<b.top||y>b.bottom){clear();return;}
   const before=active.current;
   if(before?.el!==el||before.tag!==tag){before?.el.removeAttribute(ACTIVE);el.setAttribute(ACTIVE,tag);}
   const h={tag,el,x,y,pressed,settings};active.current=h;
   if(LEGACY[tag]){setLegacy(h);if(before?.el===el&&before.tag===tag)relay(h,down);}
   else if(before&&LEGACY[before.tag])setLegacy(null);
  };
  const move=(e:PointerEvent)=>{if(e.pointerType==='touch'){clear();return;}update(e.clientX,e.clientY,e.target instanceof Element?e.target:null,!!e.buttons,e.type==='pointerdown');};
  const scroll=()=>{const h=active.current;if(h)update(h.x,h.y,document.elementFromPoint(h.x,h.y),h.pressed);};
  const out=(e:PointerEvent)=>{if(!e.relatedTarget)clear();};
  const visibility=()=>{if(document.hidden)clear();};
  const observer=new MutationObserver(records=>{const h=active.current;if(h&&(!h.el.isConnected||records.some(r=>r.type==='attributes'&&r.target===h.el)))scroll();});
  observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:[ATTR,'${CURSOR_SETTINGS_ATTR}','${CURSOR_OVERRIDE_ATTR}']});
  updateMedia();reduce.addEventListener('change',updateMedia);fine.addEventListener('change',updateMedia);
  window.addEventListener('pointermove',move,true);window.addEventListener('pointerdown',move,true);window.addEventListener('pointerup',move,true);window.addEventListener('pointerout',out,true);
  window.addEventListener('pointercancel',clear,true);window.addEventListener('blur',clear);window.addEventListener('keydown',clear,true);window.addEventListener('scroll',scroll,true);window.addEventListener('resize',scroll);document.addEventListener('visibilitychange',visibility);
  return()=>{observer.disconnect();active.current?.el.removeAttribute(ACTIVE);active.current=null;reduce.removeEventListener('change',updateMedia);fine.removeEventListener('change',updateMedia);window.removeEventListener('pointermove',move,true);window.removeEventListener('pointerdown',move,true);window.removeEventListener('pointerup',move,true);window.removeEventListener('pointerout',out,true);window.removeEventListener('pointercancel',clear,true);window.removeEventListener('blur',clear);window.removeEventListener('keydown',clear,true);window.removeEventListener('scroll',scroll,true);window.removeEventListener('resize',scroll);document.removeEventListener('visibilitychange',visibility);};
 },[]);
 useEffect(()=>{
  // Keep the shared pointer state alive when a single modern preset restarts
  // its painter after switching target settings. Release on host teardown.
  if(!allowed)return;
  const bus=(window as any)[Symbol.for('okestre.cursor.pointer.v1')];
  if(!bus)return;
  const keep=()=>({active:false,hide:false});
  bus.listeners.add(keep);
  return()=>{bus.listeners.delete(keep);if(!bus.listeners.size)bus.dispose();else bus.wake();};
 },[allowed]);
 useEffect(()=>{
  if(!legacy||!legacyRoot.current)return;
  const node=legacyRoot.current.firstElementChild;if(!node)return;
  const init={clientX:legacy.x,clientY:legacy.y,bubbles:false,buttons:legacy.pressed?1:0};
  node.dispatchEvent(new MouseEvent('mouseenter',init));node.dispatchEvent(new MouseEvent('mousemove',init));legacyTarget.current=legacy.el;
 },[legacy]);
 if(!allowed)return null;
 const Legacy=legacy?LEGACY[legacy.tag]:null,b=legacy?.el.getBoundingClientRect();
 return <div data-okestre-cursor-library-host="" aria-hidden="true" style={{position:'fixed',left:0,top:0,width:1,height:1,pointerEvents:'none',zIndex:9999}}>
  {Object.entries(MODERN).map(([tag,Cursor])=><Cursor key={tag} {...(configured?.tag===tag?componentProps(configured.settings):{})} scope="target" targetSelector={'['+ACTIVE+'="'+tag+'"]'} hideNative={configured?.tag===tag&&configured.settings.hideNative===true} style={{position:'absolute',width:1,height:1,pointerEvents:'none'}} />)}
  {Legacy&&b&&<div key={legacy!.tag} ref={legacyRoot} data-okestre-legacy-cursor={legacy!.tag} style={{position:'fixed',left:b.left,top:b.top,width:b.width,height:b.height,pointerEvents:'none',overflow:'hidden'}}><Legacy {...componentProps(legacy!.settings)} style={{position:'absolute',inset:0,width:'100%',height:'100%',pointerEvents:'none'}}/></div>}
 </div>;
}
`;
}
