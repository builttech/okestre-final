import {parseComponentControlsMeta,type ComponentControlDef} from '../components/controls-parser';
import {OKESTRE_CURSORS} from '../project/default-code-components/OkestreCursors';
import {DESIGN_CURSOR_COMPONENT} from '../project/default-code-components/DesignCursor';
import {BLOB_CURSOR_COMPONENT} from '../project/default-code-components/BlobCursor';
import {RIBBON_CURSOR_COMPONENT} from '../project/default-code-components/RibbonCursor';
import {SPLASH_CURSOR_COMPONENT} from '../project/default-code-components/SplashCursor';

export type CursorSettings=Record<string,string|number|boolean>;
export const CURSOR_SETTINGS_ATTR='data-okestre-cursor-settings';
export const CURSOR_OVERRIDE_ATTR='data-okestre-cursor-override';
export const CURSOR_PRESETS_FILE='lib/okestre-cursor-presets.json';
export const cursorTemplates:Record<string,string>={DesignCursor:DESIGN_CURSOR_COMPONENT,BlobCursor:BLOB_CURSOR_COMPONENT,RibbonCursor:RIBBON_CURSOR_COMPONENT,SplashCursor:SPLASH_CURSOR_COMPONENT,...Object.fromEntries(OKESTRE_CURSORS.map(([p,s])=>[p.replace(/^components\//,'').replace(/\.tsx$/,''),s]))};
export function cursorControls(tag:string):Record<string,ComponentControlDef>{
 const schema=parseComponentControlsMeta(cursorTemplates[tag]??'')?.controls??{};
 const result=Object.fromEntries(Object.entries(schema).filter(([key,d])=>!['scope','targetSelector'].includes(key)&&['number','slider','text','color','toggle','select','upload'].includes(d.type)));
 if(!result.enabled)result.enabled={type:'toggle',label:'Enabled',default:true};
 result.bindingScope={type:'select',label:'Scope',default:'descendants',options:[{label:'Element + descendants',value:'descendants'},{label:'Element only',value:'element'},{label:'Direct children only',value:'children'}]};
 return result;
}
export function normalizeCursorSettings(tag:string,raw:unknown):CursorSettings{
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||!Object.hasOwn(cursorTemplates,tag))return {};
 const result:CursorSettings={};
 for(const [key,d] of Object.entries(cursorControls(tag))){
  if(!Object.hasOwn(raw,key))continue;
  const v=(raw as Record<string,unknown>)[key];
  if(d.type==='toggle'&&typeof v==='boolean')result[key]=v;
  else if((d.type==='number'||d.type==='slider')&&typeof v==='number'&&Number.isFinite(v))result[key]=Math.min(d.max??100000,Math.max(d.min??-100000,v));
  else if(d.type==='select'&&typeof v==='string'&&d.options?.some(o=>o.value===v))result[key]=v;
  else if(d.type==='color'&&typeof v==='string'&&/^(?:#[0-9a-fA-F]{3,8}|[a-zA-Z]+|(?:rgb|rgba|hsl|hsla|oklch|oklab)\([0-9a-zA-Z.,%+\- /]+\)|var\(--[a-zA-Z0-9_-]+\))$/.test(v))result[key]=v;
  else if((d.type==='text'||d.type==='upload')&&typeof v==='string'&&v.length<=4096)result[key]=v;
 }
 return result;
}
export function parseSettingsJSON(value:string|null|undefined):unknown{
 try{return JSON.parse(value??'{}');}catch{return {};}
}
export type SavedCursorPreset={id:string;name:string;tag:string;settings:CursorSettings};
export function readCursorPresets(raw:string|null|undefined):SavedCursorPreset[]{
 const parsed=parseSettingsJSON(raw);
 if(!Array.isArray(parsed))return [];
 return parsed.filter(p=>p&&typeof p.id==='string'&&typeof p.name==='string'&&Object.hasOwn(cursorTemplates,p.tag)).slice(0,200).map(p=>({id:p.id,name:p.name.slice(0,80),tag:p.tag,settings:normalizeCursorSettings(p.tag,p.settings)}));
}
