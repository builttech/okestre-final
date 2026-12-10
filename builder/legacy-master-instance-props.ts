import {parseJSX,findFirstElementByDataId,findAttribute} from '../parsing/ast-utils';
import {findVariantRootId} from '@/shared/variant-root';

/** Older generated variant masters discarded instance DOM props. Restore the
 * same root rest forwarding contract used by the current component generator.
 * Deliberately restricted to generated, typed, responsive variant masters. */
export function repairLegacyMasterInstanceProps(code:string):string {
 if(!code.includes('withResponsiveProps')||!code.includes('variantConfig')||!code.includes('initialVariant'))return code;
 const ast=parseJSX(code);if(!ast)return code;
 const body=ast.program.body;
 const imported=body.some(n=>n.type==='ImportDeclaration'&&n.source.value==='@revyme/runtime'&&n.specifiers.some(s=>s.type==='ImportSpecifier'&&s.local.name==='withResponsiveProps'&&s.imported.type==='Identifier'&&s.imported.name==='withResponsiveProps'));
 if(!imported||!body.some(n=>n.type==='VariableDeclaration'&&n.declarations.some(d=>d.id.type==='Identifier'&&d.id.name==='variantConfig'&&d.init?.type==='ArrayExpression')))return code;
 const exp=body.find(n=>n.type==='ExportDefaultDeclaration');
 if(exp?.type!=='ExportDefaultDeclaration'||exp.declaration.type!=='CallExpression'||exp.declaration.callee.type!=='Identifier'||exp.declaration.callee.name!=='withResponsiveProps')return code;
 const arg=exp.declaration.arguments[0];if(arg?.type!=='Identifier')return code;
 const fn=body.find(n=>n.type==='FunctionDeclaration'&&n.id?.name===arg.name);
 if(fn?.type!=='FunctionDeclaration')return code;
 const param=fn.params[0];
 if(param?.type!=='ObjectPattern'||param.typeAnnotation?.type!=='TSTypeAnnotation'||param.typeAnnotation.typeAnnotation.type!=='TSTypeLiteral')return code;
 if(!param.properties.some(p=>p.type==='ObjectProperty'&&p.key.type==='Identifier'&&p.key.name==='style'))return code;
 const rest=param.properties.find(p=>p.type==='RestElement');
 if(rest&&!(rest.type==='RestElement'&&rest.argument.type==='Identifier'&&rest.argument.name==='rest'))return code;
 if(!rest&&/\brest\b/.test(code.slice(fn.body.start!,fn.body.end!)))return code;
 const rootId=findVariantRootId(code);if(!rootId)return code;
 const edits:{start:number;end:number;text:string}[]=[];
 findFirstElementByDataId(ast,rootId,(path,el)=>{
  if(path.getFunctionParent()?.node!==fn)return;
  const opening=el.openingElement;
  if(opening.name.type!=='JSXMemberExpression'||opening.name.object.type!=='JSXIdentifier'||opening.name.object.name!=='motion')return;
  if(opening.attributes.some(a=>a.type==='JSXSpreadAttribute'))return;
  const style=findAttribute(opening,'style'),id=findAttribute(opening,'data-id');
  if(style?.value?.type!=='JSXExpressionContainer'||style.value.expression.type!=='ObjectExpression'||!style.value.expression.properties.some(p=>p.type==='SpreadElement'&&p.argument.type==='Identifier'&&['style','__instStyle'].includes(p.argument.name)))return;
  if(id?.end==null)return;
  const marker=findAttribute(opening,'data-mroot')?'':' data-mroot='+JSON.stringify(rootId);
  edits.push({start:id.end,end:id.end,text:' {...rest}'+marker});
  if(!rest){
   const last=param.properties.at(-1);
   if(last?.end==null||param.typeAnnotation!.start==null){edits.length=0;return;}
   const tail=code.slice(last.end,param.typeAnnotation!.start);
   if(!/^\s*,?\s*}\s*$/.test(tail)){edits.length=0;return;}
   edits.push({start:last.end,end:param.typeAnnotation!.start,text:', ...rest }'});
   const type=param.typeAnnotation!.typeAnnotation;
   if(type.type==='TSTypeLiteral'&&!type.members.some(m=>m.type==='TSIndexSignature')&&type.start!=null)edits.push({start:type.start+1,end:type.start+1,text:' [key: string]: any; '});
  }
 });
 let result=code;
 for(const e of edits.sort((a,b)=>b.start-a.start))result=result.slice(0,e.start)+e.text+result.slice(e.end);
 return result!==code&&parseJSX(result)?result:code;
}
export function repairLegacyMasterInstances(files:Map<string,string>):string[]{
 const changed:string[]=[];
 for(const [path,code] of files){
  if(!path.startsWith('components/')||!path.endsWith('.tsx'))continue;
  const repaired=repairLegacyMasterInstanceProps(code);
  if(repaired!==code){files.set(path,repaired);changed.push(path);}
 }
 return changed;
}
