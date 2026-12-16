import {parse} from '@babel/parser';
import traverse from '@babel/traverse';
import * as t from '@babel/types';
import {parseVariantConfig} from '../variants/variant-config';
import {findVariantRootId} from '@/shared/variant-root';
import {runtime} from './state-source';

export function projectVisualStates(code:string){
 if(!code.includes('interactionType')||code.includes('function __useOkStates('))return code;
 const defs=parseVariantConfig(code).filter(v=>v.interactionType&&v.parentVariant)
  .map(v=>({name:v.name,type:v.interactionType!,parent:v.parentVariant!}));
 if(!defs.some(d=>!['hover','pressed','focus','active','disabled'].includes(d.type)))return code;
 const root=findVariantRootId(code);
 
 const edits:{start:number,end:number,value:string}[]=[];
 const ast=parse(code,{sourceType:'module',plugins:['typescript','jsx']});
 traverse(ast,{JSXElement(p){
  const tag=p.node.openingElement;
  if(!tag.attributes.some(a=>t.isJSXAttribute(a)&&t.isJSXIdentifier(a.name,{name:'data-id'})&&t.isStringLiteral(a.value)&&(!root||a.value.value===root)))return;
  const fn=p.getFunctionParent();
  if(!fn)return;
  const base=fn.scope.hasBinding('variant')?'variant':'initialVariant';
  if(!fn.scope.hasBinding(base))return;
  const statement=p.findParent(q=>q.isReturnStatement());
  const hook='const __visual=__useOkStates('+base+', '+JSON.stringify(defs)+');\n';
  if(statement&&statement.parentPath===fn.get('body')){
    edits.push({start:statement.node.start!,end:statement.node.start!,value:hook});
  }else if(fn.isArrowFunctionExpression()&&fn.node.body===p.node){
    const start=code.lastIndexOf('=>',p.node.start!)+2;
    edits.push({start,end:start,value:'{'+hook+'return '},{start:fn.node.end!,end:fn.node.end!,value:'}'});
  }else return;
  const pos=tag.end!-(tag.selfClosing?2:1);
  let attrs=' data-ok-state-scope={__visual.id}';
  const has=(name:string)=>tag.attributes.some(a=>t.isJSXAttribute(a)&&t.isJSXIdentifier(a.name,{name}));
  if(defs.some(d=>d.type==='selected')&&!has('aria-pressed')&&!has('aria-selected')&&!defs.some(d=>d.type==='active'))attrs+=' aria-pressed={__visual.selected}';
  edits.push({start:pos,end:pos,value:attrs});
  p.traverse({
    JSXAttribute(a){if(t.isJSXIdentifier(a.node.name)&&/^(on[A-Z]|initial$|ref$|aria-|inert$|disabled$)/.test(a.node.name.name))a.skip()},
    ReferencedIdentifier(q){
      if(!t.isIdentifier(q.node)||!['variant','initialVariant'].includes(q.node.name)||q.scope.getBinding(q.node.name)!==fn.scope.getBinding(q.node.name))return;
      const shorthand=q.parentPath.isObjectProperty()&&q.parentPath.node.shorthand;
      edits.push({start:q.node.start!,end:q.node.end!,value:(shorthand?q.node.name+': ':'')+'__visual.name'});
    }
  });
  p.stop();
 }});
 if(!edits.length)return code;
 for(const e of edits.sort((a,b)=>b.start-a.start))code=code.slice(0,e.start)+e.value+code.slice(e.end);
 return (ast.program.directives.some(d=>d.value.value==='use client')?'':"'use client';\n")+code+'\nimport * as __okReact from "react";\n'+runtime;
}
