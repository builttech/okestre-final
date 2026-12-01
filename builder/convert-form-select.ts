import {parse} from '@babel/parser';
import traverse from '@babel/traverse';
import generate from '@babel/generator';
import * as t from '@babel/types';

function attribute(el:t.JSXOpeningElement,key:string){
 return el.attributes.find((a):a is t.JSXAttribute=>t.isJSXAttribute(a)&&t.isJSXIdentifier(a.name,{name:key}));
}
function literal(a:t.JSXAttribute|undefined):string|boolean|number|undefined{
 if(!a)return undefined;
 if(!a.value)return true;
 if(t.isStringLiteral(a.value))return a.value.value;
 if(t.isJSXExpressionContainer(a.value)){
  const e=a.value.expression;
  if(t.isStringLiteral(e)||t.isBooleanLiteral(e)||t.isNumericLiteral(e))return e.value;
 }
 throw Error('Este campo contém valores dinâmicos. Preserve o campo original ou remova as vinculações antes de converter.');
}
const prop=(key:string,value:t.Expression)=>t.jsxAttribute(t.jsxIdentifier(key),t.jsxExpressionContainer(value));
export function convertFormSelect(code:string,nodeId:string):string{
 const ast=parse(code,{sourceType:'module',plugins:['typescript','jsx']});let count=0;
 traverse(ast,{JSXElement(p){
  const el=p.node.openingElement;
  const id=attribute(el,'data-id')?.value;if(!(t.isStringLiteral(id)&&id.value===nodeId)&&!(t.isJSXExpressionContainer(id)&&t.isStringLiteral(id.expression)&&id.expression.value===nodeId))return;
  if(!t.isJSXIdentifier(el.name)||!['select','input','textarea'].includes(el.name.name))throw Error('Campo não suportado.');
  if(!p.findParent(q=>q.isJSXElement()&&((t.isJSXIdentifier(q.node.openingElement.name,{name:'form'}))||(t.isJSXMemberExpression(q.node.openingElement.name)&&t.isJSXIdentifier(q.node.openingElement.name.property,{name:'form'})))))throw Error('O campo deve estar dentro de um formulário.');
  const original=el.name.name;
  const value=literal(attribute(el,'value')),defaultValue=literal(attribute(el,'defaultValue'));
  const name=literal(attribute(el,'name')),required=literal(attribute(el,'required')),disabled=literal(attribute(el,'disabled'));
  const options:{label:string;value:string;disabled:boolean}[]=[];
  let placeholder=String(literal(attribute(el,'placeholder'))??'Selecione...'),selected:string|undefined;
  const bool=(v:unknown)=>v===true||v==='true'||v===1;
  if(original==='select'){
   for(const child of p.node.children){
    if(t.isJSXText(child)&&!child.value.trim())continue;
    if(!t.isJSXElement(child)||!t.isJSXIdentifier(child.openingElement.name,{name:'option'}))throw Error('Select com grupos ou opções dinâmicas: conversão automática não disponível.');
    const open=child.openingElement;
    if(open.attributes.some(a=>!t.isJSXAttribute(a)||!t.isJSXIdentifier(a.name)||!['value','disabled','selected','data-id','data-name','style'].includes(a.name.name)))throw Error('Opção com propriedades personalizadas: conversão não disponível.');
    const label=child.children.map(c=>{if(t.isJSXText(c))return c.value;if(t.isJSXExpressionContainer(c)&&t.isStringLiteral(c.expression))return c.expression.value;throw Error('Opção com conteúdo dinâmico: conversão não disponível.');}).join('').trim();
    const v=String(literal(attribute(open,'value'))??label);
    if(bool(literal(attribute(open,'selected'))))selected=v;
    const off=bool(literal(attribute(open,'disabled')));
    if(v===''){placeholder=label;continue;}
    if(options.some(o=>o.value===v))throw Error('Valores repetidos nas opções.');
    options.push({label,value:v,disabled:off});
   }
  }
  const keep:t.JSXAttribute[]=[];
  for(const a of el.attributes){
   if(!t.isJSXAttribute(a)||!t.isJSXIdentifier(a.name))throw Error('Campo com propriedades dinâmicas: conversão não disponível.');
   const k=a.name.name;
   if(['type','name','required','disabled','value','defaultValue','placeholder'].includes(k))continue;
   if(k==='multiple'&&bool(literal(a)))throw Error('Seleção múltipla não suportada nesta conversão.');
   if(k==='data-select-icon')throw Error('Remova o ícone personalizado antes da conversão.');
   if(k==='style'||k==='id'||k==='className'||k==='hidden'||k==='data-id'||k==='data-name'||k==='aria-label'||k==='data-revyme-logic-id')keep.push(a);
   else if(!['multiple','autoComplete','autoFocus','min','max','step','maxLength'].includes(k))throw Error('Propriedade não migrável: '+k);
  }
  const initial=String(value??defaultValue??selected??(original==='select'?options.find(o=>!o.disabled)?.value??'':''));
  if(original!=='select'&&initial)options.push({label:initial,value:initial,disabled:false});
  keep.push(prop('showLabel',t.booleanLiteral(false)),prop('inputName',t.stringLiteral(String(name??''))),prop('required',t.booleanLiteral(bool(required))),prop('disabled',t.booleanLiteral(bool(disabled))),prop('placeholder',t.stringLiteral(placeholder)),prop('defaultValue',t.stringLiteral(initial)));
  if(original==='select'||options.length)keep.push(prop('options',t.valueToNode(options) as t.Expression));
  const node=t.jsxElement(t.jsxOpeningElement(t.jsxIdentifier('InputSelect'),keep,true),null,[],true);
  p.replaceWith(node);count++;p.skip();
 }});
 if(count!==1)throw Error('Não foi possível identificar um campo único para converter.');
 return generate(ast,{comments:true}).code;
}
