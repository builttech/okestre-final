// Apply only to the shipped native templates. User-written source is never transformed.
import {parse} from '@babel/parser';
import traverse from '@babel/traverse';
import generate from '@babel/generator';
import * as t from '@babel/types';

export const INPUT_STYLE_HELPER = `
/* @okestre:native-input-presets */
function __okestreInputStyle(original: React.CSSProperties): React.CSSProperties {
 const style = {...original} as Record<string, any>;
 const spaces: Record<number,string> = {1:'px',2:'0-5',4:'1',6:'1-5',8:'2',10:'2-5',12:'3',16:'4',20:'5',24:'6',28:'7',32:'8',40:'10',48:'12',64:'16',80:'20',96:'24',128:'32'};
 const space = (n:number):string => {
  if(n===0)return '0px';
  const sign=n<0?-1:1, absolute=Math.abs(n), token=spaces[absolute];
  if(token)return sign<0?'calc(-1 * var(--space-'+token+'))':'var(--space-'+token+')';
  return 'calc(var(--space-px) * '+n+')';
 };
 const types:Record<number,string>={10:'overline',11:'overline',12:'caption',13:'label',14:'body-sm',15:'body',16:'body',17:'h6',18:'body-lg',20:'lead',21:'lead',24:'h4',25:'h4'};
 const font=typeof style.fontSize==='number'?types[style.fontSize]:String(style.fontSize||'').match(/--typo-([a-z0-9-]+)-size/)?.[1];
 if(font){
  style.fontSize='var(--typo-'+font+'-size)';
  style.fontFamily='var(--typo-'+font+'-font)';
  if(style.lineHeight!==undefined)style.lineHeight='var(--typo-'+font+'-line-height)';
  if(style.fontWeight!==undefined)style.fontWeight='var(--typo-'+font+'-weight)';
  style.letterSpacing='var(--typo-'+font+'-spacing)';
 }else if(style.fontFamily==='inherit')style.fontFamily='var(--typo-body-sm-font)';
 for(const key of ['padding','paddingTop','paddingRight','paddingBottom','paddingLeft','gap','rowGap','columnGap','margin','marginTop','marginRight','marginBottom','marginLeft']){
  const value=style[key];
  if(typeof value==='number')style[key]=space(value);
  else if(typeof value==='string'&&!value.includes('var(')&&/^-?[\\d.]+(?:px)?(?:\\s+-?[\\d.]+(?:px)?)*$/.test(value))style[key]=value.split(/\\s+/).map(v=>space(parseFloat(v))).join(' ');
 }
 for(const key of ['height','minHeight','width','minWidth']){
  if(typeof style[key]==='number'&&style[key]>0)style[key]=space(style[key]);
 }
 const radii:Record<number,string>={2:'2xs',3:'xs',4:'xs',5:'sm',6:'sm',7:'sm',8:'control',9:'control',10:'control',12:'card',16:'xl',20:'2xl',24:'3xl',32:'4xl',999:'full',9999:'full'};
 if(typeof style.borderRadius==='number'&&style.borderRadius>0)style.borderRadius=radii[style.borderRadius]?'var(--radius-'+radii[style.borderRadius]+')':space(style.borderRadius);
 for(const key of ['border','borderTop','borderRight','borderBottom','borderLeft']){
  if(typeof style[key]==='string')style[key]=style[key].replace(/^1px solid /,'var(--border-hairline-width) solid ');
 }
 const colors:Record<string,string>={'#0f172a':'color-text','#334155':'color-text','#64748b':'color-text-muted','#94a3b8':'color-text-light','#cbd5e1':'color-border-strong','#e2e8f0':'color-border','#ffffff':'color-surface','#fff':'color-surface'};
 for(const key of ['color','backgroundColor','background','borderColor','caretColor']){
  if(typeof style[key]==='string'&&colors[style[key].toLowerCase()])style[key]='var(--'+colors[style[key].toLowerCase()]+')';
 }
 return style;
}
`;

export function refineNativeInput(source:string):string {
 if(source.includes('@okestre:native-input-presets'))return source;
 const ast=parse(source,{sourceType:'module',plugins:['typescript','jsx']});
 // The upstream binder also rewrites SIZES.padding to a CSS string. Keep
 // arithmetic tables numeric; bind only the resulting rendered CSS values.
 traverse(ast,{VariableDeclarator(path){
  if(!t.isIdentifier(path.node.id,{name:'SIZES'}))return;
  path.traverse({StringLiteral(value){
   const match=/^var\(--(?:space|margin)-[^,]+,\s*([\d.]+)px\)$/.exec(value.node.value);
   if(match)value.replaceWith(t.numericLiteral(Number(match[1])));
  }});
 }});
 let count=0;
 traverse(ast,{JSXAttribute(path){
  if(!t.isJSXIdentifier(path.node.name,{name:'style'})||!t.isJSXExpressionContainer(path.node.value))return;
  const expression=path.node.value.expression;
  if(t.isJSXEmptyExpression(expression))return;
  // Authored root overrides remain exact and take precedence over native defaults.
  const overrides=t.isObjectExpression(expression)?expression.properties.filter(p=>t.isSpreadElement(p)&&t.isMemberExpression(p.argument)&&t.isIdentifier(p.argument.object,{name:'props'})&&t.isIdentifier(p.argument.property,{name:'style'})):[];
  const base=overrides.length&&t.isObjectExpression(expression)?t.objectExpression(expression.properties.filter(p=>!overrides.includes(p))):expression;
  const call=t.callExpression(t.identifier('__okestreInputStyle'),[base]);
  path.node.value.expression=overrides.length?t.objectExpression([t.spreadElement(call),...overrides]):call;
  count++;
 }});
 if(!count)throw new Error('Native input template has no style contract');
 // Parse the helper separately to avoid processing its own implementation.
 ast.program.body.push(...parse(INPUT_STYLE_HELPER,{sourceType:'module',plugins:['typescript']}).program.body);
 return generate(ast,{comments:true}).code;
}
