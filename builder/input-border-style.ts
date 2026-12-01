// Normalize only the native field templates, not project CSS or user-authored sources.
import {parse} from '@babel/parser';
import traverse from '@babel/traverse';
import * as t from '@babel/types';

export const FIELD_BORDER_HELPER = `
/* @okestre:uniform-field-border */
function __okestreFieldBorder(original: React.CSSProperties, nativeControl: boolean): React.CSSProperties {
 const style = {...original} as Record<string, any>;
 // Native browser bevels must never compete with the Design System border.
 if(nativeControl){
  if(style.appearance===undefined)style.appearance='none';
  if(style.WebkitAppearance===undefined)style.WebkitAppearance='none';
 }
 const sides=['Top','Right','Bottom','Left'];
 const hasSide=sides.some(side=>Object.prototype.hasOwnProperty.call(style,'border'+side));
 if(hasSide && style.border!==undefined){
  // Do not mix shorthand border with side shorthands. React can clear the
  // bottom side when switching appearances, exposing the UA inset border.
  const split=(value:any): [string,string,string]|null=>{
   if(value===0||value==='0'||value==='none')return ['0','none','currentColor'];
   if(typeof value!=='string')return null;
   const match=/^((?:var\\([^)]*\\)|[\\d.]+(?:px|em|rem)?|thin|medium|thick))\\s+(solid|dashed|dotted|double|none|hidden|groove|ridge|inset|outset)\\s+(.+)$/.exec(value.trim());
   return match?[match[1]==='1px'?'var(--border-hairline-width)':match[1],match[2],match[3]]:null;
  };
  const base=split(style.border);
  const resolved=sides.map(side=>style['border'+side]===undefined?base:split(style['border'+side]));
  if(base&&resolved.every(Boolean)){
   const values=resolved as [string,string,string][];
   const compact=(items:string[])=>items.every(v=>v===items[0])?items[0]:items.join(' ');
   delete style.border;
   for(const side of sides)delete style['border'+side];
   // Explicit field color overrides (e.g. Select's native color picker)
   // continue to take precedence over the default semantic border.
   if(style.borderWidth===undefined)style.borderWidth=compact(values.map(v=>v[0]));
   if(style.borderStyle===undefined)style.borderStyle=compact(values.map(v=>v[1]));
   if(style.borderColor===undefined)style.borderColor=compact(values.map(v=>v[2]));
  }
 }
 return style;
}
`;

export function refineInputBorders(source:string):string{
 if(source.includes('@okestre:uniform-field-border'))return source;
 const ast=parse(source,{sourceType:'module',plugins:['typescript','jsx']});
 const edits:{start:number;end:number;text:string}[]=[];
 traverse(ast,{JSXAttribute(p){
  if(!t.isJSXIdentifier(p.node.name,{name:'style'})||!t.isJSXExpressionContainer(p.node.value)||!t.isExpression(p.node.value.expression))return;
  const parent=p.parent;
  if(!t.isJSXOpeningElement(parent))return;
  const native=t.isJSXIdentifier(parent.name)&&['input','textarea','select','button'].includes(parent.name.name);
  // Scope the transformation to styles in the shipped component. Wrapping
  // the final expression also covers overrides applied by Select refinements.
  const expression=p.node.value.expression;
  if(expression.start==null||expression.end==null)throw Error('Native input expression range missing');
  edits.push({start:expression.start,end:expression.start,text:'__okestreFieldBorder('},{start:expression.end,end:expression.end,text:', '+native+')'});
 }});
 if(!edits.length)throw Error('Native input style contract missing');
 let result=source;
 for(const edit of edits.sort((a,b)=>b.start-a.start))result=result.slice(0,edit.start)+edit.text+result.slice(edit.end);
 return result+'\n'+FIELD_BORDER_HELPER;
}
