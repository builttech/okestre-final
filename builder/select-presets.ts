import {parse} from '@babel/parser';
import traverse from '@babel/traverse';
import generate from '@babel/generator';
import * as t from '@babel/types';
const expr=(s:string)=>(parse('('+s+')',{sourceType:'module',plugins:['typescript','jsx']}).program.body[0] as t.ExpressionStatement).expression;
const stmts=(s:string)=>parse(s,{sourceType:'module',plugins:['typescript','jsx']}).program.body as t.Statement[];
const defaults={fieldTypography:'auto',labelTypography:'label',helperTypography:'caption',optionTypography:'auto',fieldBackground:'',fieldTextColor:'var(--color-text)',placeholderColor:'var(--color-text-muted)',labelColor:'var(--color-text)',helperColor:'var(--color-text-muted)',fieldBorderColor:'',fieldFocusColor:'',fieldErrorColor:'var(--color-error)',fieldRadiusPreset:'auto',fieldHeight:'auto',fieldPadding:'auto',fieldGap:'auto',fieldShadowPreset:'none',menuRadiusPreset:'auto',menuShadowPreset:'popover',menuPadding:'1',optionPadding:'2-5',optionRadiusPreset:'sm',iconSize:16,iconColor:'var(--color-text-muted)',showIcon:true,emptyText:'Nenhuma opção disponível',disabledOpacity:0.52,optionDisabledOpacity:0.44,optionHoverText:'',readOnly:false};
export function refineFormSelect(source:string):string{
 if(source.includes('__okestreSelectToken'))return source;
 const ast=parse(source,{sourceType:'module',plugins:['typescript','jsx']});let count=0,fields=0;
 traverse(ast,{FunctionDeclaration(p){
  if(p.node.id?.name!=='InputSelect')return;
  const params=p.node.params[0];if(!t.isObjectPattern(params))throw Error('Select parameters changed');
  const existing=new Set(params.properties.flatMap(v=>t.isObjectProperty(v)&&t.isIdentifier(v.key)?[v.key.name]:[]));
  const added=Object.entries(defaults).filter(([k])=>!existing.has(k)).map(([k,v])=>t.objectProperty(t.identifier(k),t.assignmentPattern(t.identifier(k),t.valueToNode(v) as t.Expression),false,true));
  const rest=params.properties.findIndex(v=>t.isRestElement(v));params.properties.splice(rest<0?params.properties.length:rest,0,...added);
  const body=p.node.body.body;
  const find=(name:string)=>body.findIndex(n=>t.isVariableDeclaration(n)&&n.declarations.some(d=>t.isIdentifier(d.id,{name})));
  const selected=find('selected');if(selected<0)throw Error('Select value contract changed');
  body.splice(selected+1,0,...stmts("const nativeSelectRef=useRef<HTMLSelectElement>(null);const lastNativeValue=useRef(selected);const emittingNative=useRef(false);"));
  const popup=find('popup');if(popup<0)throw Error('Select popup changed');
  body.splice(popup,0,...stmts("useEffect(()=>{const control=nativeSelectRef.current;if(!control||lastNativeValue.current===selected)return;lastNativeValue.current=selected;emittingNative.current=true;try{control.dispatchEvent(new Event('input',{bubbles:true}));control.dispatchEvent(new Event('change',{bubbles:true}));}finally{emittingNative.current=false;}},[selected]);useEffect(()=>{const form=nativeSelectRef.current?.form;if(!form)return;const reset=()=>{if(!controlled)setLocal(String(defaultValue??''));setValidationError(false);setOpen(false);};form.addEventListener('reset',reset);return()=>form.removeEventListener('reset',reset);},[controlled,defaultValue]);useEffect(()=>{if(disabled||readOnly)setOpen(false);},[disabled,readOnly]);"));
  p.traverse({JSXElement(q){
   const n=q.node,tag=n.openingElement.name;if(!t.isJSXIdentifier(tag))return;
   const attrs=n.openingElement.attributes;
   const attr=(key:string)=>attrs.find(a=>t.isJSXAttribute(a)&&t.isJSXIdentifier(a.name,{name:key})) as t.JSXAttribute|undefined;
   const role=attr('role')?.value,roleName=t.isStringLiteral(role)?role.value:'',style=attr('style');
   const extend=(code:string)=>{if(!style||!t.isJSXExpressionContainer(style.value)||!t.isExpression(style.value.expression))throw Error('Select style contract changed: '+tag.name+'/'+roleName);style.value.expression=t.objectExpression([t.spreadElement(style.value.expression),t.spreadElement(expr(code))]);count++;};
   if(roleName==='combobox'){
    extend("({...__okestreSelectTypography(fieldTypography),...fieldHeight!=='auto'?{height:__okestreSelectToken('space',fieldHeight,undefined)}:{},...fieldPadding!=='auto'?{paddingInline:__okestreSelectToken('space',fieldPadding,undefined)}:{},...fieldGap!=='auto'?{gap:__okestreSelectToken('space',fieldGap,undefined)}:{},...fieldRadiusPreset!=='auto'&&!underline?{borderRadius:__okestreSelectToken('radius',fieldRadiusPreset,boxRadius)}:{},borderColor:error||validationError?fieldErrorColor:focused?(fieldFocusColor||p.main):(fieldBorderColor||p.border),backgroundColor:fieldBackground||(soft?p.soft:'transparent'),color:isEmpty?placeholderColor:fieldTextColor,...(!focused?{boxShadow:__okestreSelectToken('shadow',fieldShadowPreset,'none')}:{})})");
    attrs.push(t.jsxAttribute(t.jsxIdentifier('aria-readonly'),t.jsxExpressionContainer(expr('readOnly||undefined'))));
    const click=attr('onClick'),keyboard=attr('onKeyDown');
    if(click)click.value=t.jsxExpressionContainer(expr('() => {if(readOnly)return;if(open)setOpen(false);else openDropdown();}'));
    if(keyboard)keyboard.value=t.jsxExpressionContainer(expr('(event:React.KeyboardEvent<HTMLButtonElement>)=>{if(!readOnly)handleKeyDown(event);}'));
    const icon=n.children.find(c=>t.isJSXElement(c)&&t.isJSXIdentifier(c.openingElement.name,{name:'svg'}));
    if(icon&&t.isJSXElement(icon)){for(const a of icon.openingElement.attributes)if(t.isJSXAttribute(a)&&t.isJSXIdentifier(a.name)&&['width','height'].includes(a.name.name))a.value=t.jsxExpressionContainer(t.identifier('iconSize'));const a=icon.openingElement.attributes.find(a=>t.isJSXAttribute(a)&&t.isJSXIdentifier(a.name,{name:'style'}));if(t.isJSXAttribute(a)&&t.isJSXExpressionContainer(a.value)&&t.isExpression(a.value.expression))a.value.expression=t.objectExpression([t.spreadElement(a.value.expression),t.objectProperty(t.identifier('color'),t.identifier('iconColor'))]);n.children[n.children.indexOf(icon)]=t.jsxExpressionContainer(t.logicalExpression('&&',t.identifier('showIcon'),icon));}
   }else if(roleName==='listbox')extend("({...__okestreSelectTypography(optionTypography),...menuRadiusPreset!=='auto'?{borderRadius:__okestreSelectToken('radius',menuRadiusPreset,menuRadius)}:{},padding:__okestreSelectToken('space',menuPadding,4),boxShadow:menuShadow?__okestreSelectToken('shadow',menuShadowPreset,'var(--shadow-popover)'):'none'})");
   else if(roleName==='option')extend("({...__okestreSelectTypography(optionTypography),paddingInline:__okestreSelectToken('space',optionPadding,10),borderRadius:__okestreSelectToken('radius',optionRadiusPreset,4),color:highlighted&&optionHoverText?optionHoverText:chosen?optionSelectedText:optionTextColor,opacity:item.disabled?optionDisabledOpacity:1})");
   else if(tag.name==='label'&&attr('htmlFor'))extend("({...__okestreSelectTypography(labelTypography),color:error||validationError?fieldErrorColor:labelColor})");
   else if(tag.name==='span'&&attr('id')&&style)extend("({...__okestreSelectTypography(helperTypography),color:error||validationError?fieldErrorColor:helperColor})");
   else if(tag.name==='div'&&attr('data-name'))extend("({opacity:disabled?disabledOpacity:1,...props.style})");
   else if(tag.name==='input'&&t.isStringLiteral(attr('type')?.value,{value:'hidden'})){
    const native=expr('<select ref={nativeSelectRef} name={fieldName} value={selected} required={required} disabled={disabled} tabIndex={-1} aria-hidden="true" style={{position:"absolute",width:1,height:1,opacity:0,pointerEvents:"none",clipPath:"inset(50%)"}} onInvalid={e=>{e.preventDefault();setValidationError(true);triggerRef.current?.focus();}} onChange={e=>{if(emittingNative.current||readOnly)return;const item=items.find(item=>item.value===e.currentTarget.value&&!item.disabled);if(item)choose(item);else if(!controlled)setLocal("");}}><option value=""/>{items.map(item=><option key={item.value} value={item.value} disabled={item.disabled}>{item.label}</option>)}</select>');
    if(q.parentPath.isLogicalExpression())q.parentPath.replaceWith(t.logicalExpression('&&',expr('(fieldName||required)'),native));else q.replaceWith(native);fields++;q.skip();
   }
  },JSXText(q){if(q.node.value.trim()==='Nenhuma opção disponível')q.replaceWith(t.jsxExpressionContainer(t.identifier('emptyText')));}});
  if(count<5||fields!==1)throw Error('Select style/native field contract changed: '+count+'/'+fields);p.skip();
 }});
 if(!count)throw Error('InputSelect not found');
 ast.program.body.push(...stmts("function __okestreSelectToken(group:string,name:unknown,fallback:any){const key=String(name??'');return key==='auto'||!key||!/^[a-z0-9-]+$/.test(key)?fallback:'var(--'+group+'-'+key+')';}function __okestreSelectTypography(name:string):React.CSSProperties{if(!name||name==='auto'||!/^[a-z0-9-]+$/.test(name))return {};const token='var(--typo-'+name+'-';return {fontFamily:token+'font)',fontSize:token+'size)',fontWeight:token+'weight)',lineHeight:token+'line-height)',letterSpacing:token+'spacing)'};}"));
 return generate(ast,{comments:true}).code;
}
