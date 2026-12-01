import fs from 'node:fs';
import path from 'node:path';
const workspace=fs.realpathSync(path.join(import.meta.dirname,'..')),root=fs.realpathSync(process.argv[2]);
if(!root.startsWith(path.join(workspace,'outputs','builder-source-')))throw Error('Invalid staging directory');
const src=path.join(root,'src');
function edit(file,fn){const f=path.join(src,file),old=fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n'),next=fn(old);if(next===old)throw Error('Code capabilities contract changed: '+file);fs.writeFileSync(f,next);}
function replace(s,a,b){if(s.split(a).length!==2)throw Error('Code capabilities anchor changed: '+a.slice(0,120));return s.replace(a,()=>b);}
fs.copyFileSync(path.join(workspace,'builder/code-component-capabilities.ts'),path.join(src,'code/components/code-component-capabilities.ts'));
const otpCaps={version:1,variants:[
 {id:'default',label:'Default',props:{variant:'brand',error:false,disabled:false,readOnly:false}},
 {id:'validating',label:'Validating',props:{variant:'info',error:false,disabled:false,readOnly:true}},
 {id:'success',label:'Success',props:{variant:'success',error:false,disabled:false,readOnly:false}},
 {id:'error',label:'Error',props:{variant:'danger',error:true,disabled:false,readOnly:false}},
 {id:'disabled',label:'Disabled',props:{variant:'neutral',error:false,disabled:true,readOnly:false}},
]};
edit('code/project/default-code-components/InputOTP.ts',s=>{
 s=replace(s,'export const INPUT_OTP_COMPONENT=refineNativeInput(BEFORE_INPUT_INPUT_OTP_COMPONENT);',
 'export const BEFORE_CAPABILITIES_INPUT_OTP_COMPONENT=refineNativeInput(BEFORE_INPUT_INPUT_OTP_COMPONENT);\n'+
 'export const INPUT_OTP_COMPONENT='+JSON.stringify('/** @codeCapabilities '+JSON.stringify(otpCaps)+' */\n')+'+BEFORE_CAPABILITIES_INPUT_OTP_COMPONENT.replace(/<input type="hidden" name=\{resultName\}/,\'<input data-logic-field="primary" data-logic-valid={complete ? "true" : "false"} type="hidden" name={resultName}\');');
 return s;
});
edit('code/project/project-fs.ts',s=>{
 const a='export function syncBuiltInCodeComponents(fs: InMemoryProjectFS): void {';
 return "import {BEFORE_CAPABILITIES_INPUT_OTP_COMPONENT} from './default-code-components/InputOTP';\n"+replace(s,a,a+"\n if(fs.readFile('components/InputOTP.tsx')===BEFORE_CAPABILITIES_INPUT_OTP_COMPONENT)fs.writeFile('components/InputOTP.tsx',INPUT_INPUT_OTP_COMPONENT);");
});
edit('code/generation/component-logic.ts',s=>{
 const a='export function prepareLogicTarget(code:string):string{';
 return "import {bindCodeCapabilities} from '../components/code-component-capabilities';\n"+replace(s,a,"export function prepareLogicTarget(code:string):string{return bindCodeCapabilities(prepareLogicTargetBase(code));}\nfunction prepareLogicTargetBase(code:string):string{");
});
edit('editor/tools/ComponentLogicTool.tsx',s=>{
 const a="const componentVariants=(id:string)=>{const file=getNodesSnapshot().get(id)?.componentFile;const code=file?projectFS.readFile(file):null;return code?selectableVariants(parseVariantConfig(code)).map(v=>({value:v.name,label:v.label||v.name})):[];};";
 s=replace(s,a,"const componentSource=(id:string)=>{const file=getNodesSnapshot().get(id)?.componentFile;return file?projectFS.readFile(file):null;};\n const componentStates=(id:string)=>{const code=componentSource(id);return code?codeStateOptions(code):[];};\n const isStateAction=(a:LogicAction)=>a.kind==='setProp'&&componentStates(a.targetId).some(state=>state.value===a.prop);\n const componentVariants=(id:string,selected?:string)=>{const code=componentSource(id);return code?(codeVariantOptions(code,selected)??selectableVariants(parseVariantConfig(code)).map(v=>({value:v.name,label:v.label||v.name}))):[];};");
 s=replace(s,"onChange={targetId=>editAction(branch,i,{targetId})} options={nodeOptions}","onChange={targetId=>{const states=componentStates(targetId);editAction(branch,i,isStateAction(a)?{targetId,prop:states[0]?.value||'',value:states.length?'true':''}:{targetId});}} options={nodeOptions}");
 s=replace(s,"value={a.kind} onChange={kind=>editAction(branch,i,{kind:kind as LogicAction['kind'],...(kind==='calculate'?{math:a.math||{operation:'add',left:{nodeId:draft.sourceId},right:{constant:'0'},decimals:2}}:{})})} options={actions.filter(option=>draft.trigger!=='watch'||!['runAction','navigate','setValue'].includes(option.value))}","value={isStateAction(a)?'setState':a.kind} onChange={kind=>{if(kind==='setState'){const state=componentStates(a.targetId)[0];if(state)editAction(branch,i,{kind:'setProp',prop:state.value,value:'true'});return;}editAction(branch,i,{kind:kind as LogicAction['kind'],prop:kind==='setProp'&&!isStateAction(a)?a.prop:undefined,value:'',...(kind==='calculate'?{math:a.math||{operation:'add',left:{nodeId:draft.sourceId},right:{constant:'0'},decimals:2}}:{})});}} options={[...actions.filter(option=>draft.trigger!=='watch'||!['runAction','navigate','setValue'].includes(option.value)),...componentStates(a.targetId).length?[{value:'setState',label:'Alterar estado'}]:[]]}");
 s=replace(s,"{a.kind==='setProp'&&<ToolRow label=\"Propriedade\"","{isStateAction(a)&&<><ToolRow label=\"Estado\" hideCreateVariable><ToolSelect value={a.prop||''} onChange={prop=>editAction(branch,i,{prop})} options={componentStates(a.targetId)}/></ToolRow><ToolRow label=\"Valor\" hideCreateVariable><ToolSelect value={a.value} onChange={value=>editAction(branch,i,{value})} options={[{value:'true',label:'Ativado'},{value:'false',label:'Desativado'},...!['true','false'].includes(a.value)?[{value:a.value,label:a.value+' · expressão'}]:[]]}/></ToolRow></>}\n   {a.kind==='setProp'&&!isStateAction(a)&&<ToolRow label=\"Propriedade\"");
 s=replace(s,"...componentProps(a.targetId).map(p=>({value:p.name,label:p.label||p.name}))","...componentProps(a.targetId).filter(p=>!componentStates(a.targetId).some(state=>state.value===p.name)).map(p=>({value:p.name,label:p.label||p.name}))");
 s=replace(s,"...componentVariants(a.targetId)]","...componentVariants(a.targetId,a.value)]");
 s=replace(s,"{['navigate','setValue','setProp'].includes(a.kind)&&<ToolRow","{['navigate','setValue','setProp'].includes(a.kind)&&!isStateAction(a)&&<ToolRow");
 return "import {codeVariantOptions,codeStateOptions} from '@/code/components/code-component-capabilities';\n"+s;
});
edit('code/project/component-logic-ops.ts',s=>{
 const a="  desired.set(file,prepareRuleTextTarget(prepareLogicTarget(master),[...(animatedProps.get(name)??[])]));";
 return "import {validateCodeVariant} from '../components/code-component-capabilities';\n"+replace(s,a,"  for(const rule of rules)for(const action of [...rule.actions,...rule.otherwise])if(action.kind==='variant'&&byNode.get(action.targetId)===name)validateCodeVariant(master,action.value);\n"+a);
});
edit('code/generation/component-logic-runtime.ts',s=>{
 s=replace(s,'export function useRevymeLogicProps(allowed:string[],externalRef?:React.Ref<HTMLElement>){','export function useRevymeLogicProps(allowed:string[],externalRef?:React.Ref<HTMLElement>,codeVariants?:Array<{id:string;props:Record<string,string|number|boolean>}>){');
 s=replace(s,'const signature=JSON.stringify(allowed);','const signature=JSON.stringify([allowed,codeVariants]);');
 const a="if(!detail||!allowed.includes(detail.prop)||";
 s=replace(s,a,"if(!detail)return;if(detail.prop==='initialVariant'&&codeVariants){const variant=codeVariants.find(v=>v.id===detail.value);if(!variant)return;const entries=Object.entries(variant.props).filter(([key])=>allowed.includes(key));setOverrides(previous=>entries.every(([key,value])=>Object.is(previous[key],value))?previous:{...previous,...Object.fromEntries(entries)});return;}if(!allowed.includes(detail.prop)||");
 s=replace(s,"const matches=list.filter(input=>!name||input.name===name);return matches.length===1?matches[0]:undefined;","const matches=list.filter(input=>!name||input.name===name);const primary=matches.filter(input=>input.getAttribute('data-logic-field')==='primary');return primary.length===1?primary[0]:matches.length===1?matches[0]:undefined;");
 s=replace(s,"const valid=text!==''&&input.validity.valid&&(!('minLength' in input)||input.minLength<=0||input.value.length>=input.minLength);","const declaredValidity=input.getAttribute('data-logic-valid');const valid=declaredValidity===null?text!==''&&input.validity.valid&&(!('minLength' in input)||input.minLength<=0||input.value.length>=input.minLength):declaredValidity==='true';");
 s=replace(s,"attributeFilter:['disabled','hidden','aria-disabled','value']","attributeFilter:['disabled','hidden','aria-disabled','value','data-logic-valid']");
 return s;
});
console.log('Code Components: universal variant contract and Input OTP pilot prepared.');
