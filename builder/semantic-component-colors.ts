import {parse} from '@babel/parser';
import * as t from '@babel/types';

const tones=new Set(['info','success','warning','danger','error']);
const paletteNames=new Set(['PALETTES','PALETTE','TONES','COLORS']);
const propertyName=(p:t.ObjectProperty)=>t.isIdentifier(p.key)&&!p.computed?p.key.name:t.isStringLiteral(p.key)?p.key.value:'';
const token=(tone:string,role='main')=>{
 const main='var(--color-'+tone+')';
 if(/^(softHover|hoverSoft)$/i.test(role))return 'color-mix(in srgb, '+main+' 20%, var(--color-surface))';
 if(/^(soft|bg|track|subtle|background)$/i.test(role))return 'color-mix(in srgb, '+main+' 12%, var(--color-surface))';
 if(/border/i.test(role))return 'color-mix(in srgb, '+main+' 42%, var(--color-surface))';
 if(/^(hover|active|strong|dark)$/i.test(role))return main;
 return main;
};
const paletteValue=(node:t.Expression|t.PatternLike,tone:string):string|null=>{
 if(t.isStringLiteral(node))return JSON.stringify(token(tone));
 if(!t.isObjectExpression(node))return null;
 const props=node.properties;
 if(!props.length||!props.every(p=>t.isObjectProperty(p)&&propertyName(p)&&t.isStringLiteral(p.value)))return null;
 return '{ '+props.map(p=>{
  const prop=p as t.ObjectProperty,role=propertyName(prop);
  return JSON.stringify(role)+': '+JSON.stringify(token(tone,role));
 }).join(', ')+' }';
};
/** Update only explicit semantic palette entries of official component sources.
 * Never apply to user-authored sources; preserve their individual color props. */
export function bindSemanticComponentColors(source:string,tag:string):string{
 if(!/\b(?:PALETTES|PALETTE|TONES|COLORS)\b/.test(source))return source;
 const ast=parse(source,{sourceType:'module',plugins:['typescript','jsx']});
 const edits:{start:number;end:number;text:string}[]=[];
 const input=/^(?:Input|PhoneInput|Textarea|InlineEdit|FileUpload|Radio|Checkbox|Switch)/.test(tag);
 let inputErrorPalette=false;
 for(const statement of ast.program.body){
  if(!t.isVariableDeclaration(statement))continue;
  for(const declaration of statement.declarations){
   if(!t.isIdentifier(declaration.id)||!paletteNames.has(declaration.id.name)||!t.isObjectExpression(declaration.init))continue;
   const name=declaration.id.name,object=declaration.init;
   const rows=object.properties.filter((p):p is t.ObjectProperty=>t.isObjectProperty(p));
   const statuses=rows.filter(p=>tones.has(propertyName(p)));
   if(statuses.length<2)continue;
   for(const p of statuses){
    const replacement=paletteValue(p.value,propertyName(p));
    if(replacement!==null)edits.push({start:p.value.start!,end:p.value.end!,text:replacement});
   }
   if(input&&name==='PALETTES'){
    const danger=rows.find(p=>propertyName(p)==='danger'),error=rows.find(p=>propertyName(p)==='error');
    if(error)inputErrorPalette=true;
    else if(danger){
     const replacement=paletteValue(danger.value,'error');
     if(replacement!==null){
      edits.push({start:danger.end!,end:danger.end!,text:', error: '+replacement});
      inputErrorPalette=true;
     }
    }
   }
  }
 }
 let result=source;
 for(const edit of edits.sort((a,b)=>b.start-a.start||b.end-a.end))result=result.slice(0,edit.start)+edit.text+result.slice(edit.end);
 // In field components, direct palette references denote validation errors,
 // whereas the variant lookup above still maps Danger to its own preset.
 if(inputErrorPalette)result=result.replace(/\bPALETTES\.danger\b/g,'PALETTES.error');
 // The SDK's explicit Error variant must use Error, not Danger.
 result=result.replace(/\/\*\*\s*@codeCapabilities\s+([\s\S]*?)\*\//g,(block,json)=>{
  const meta=JSON.parse(json);let changed=false;
  for(const variant of [...(meta.variants??[]),...(meta.legacyVariants??[])]){
   if(['error','tone-error'].includes(variant.id)){
    for(const key of ['logicTone','variant'])if(variant.props?.[key]==='danger'){variant.props[key]='error';changed=true;}
   }
  }
  return changed?'/** @codeCapabilities '+JSON.stringify(meta)+' */':block;
 });
 return result;
}
