import fs from 'node:fs';
import path from 'node:path';
const root=fs.realpathSync(process.argv[2]),workspace=fs.realpathSync(path.join(import.meta.dirname,'..'));
if(!root.startsWith(path.join(workspace,'outputs','builder-source-')))throw Error('Invalid staging directory');
const src=path.join(root,'src');
function edit(file,fn){const f=path.join(src,file),old=fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n'),next=fn(old);if(next===old)throw Error('Select contract changed: '+file);fs.writeFileSync(f,next);}
fs.copyFileSync(path.join(workspace,'builder/select-presets.ts'),path.join(src,'code/project/select-presets.ts'));
edit('code/project/default-code-components/InputSelect.ts',s=>{
 const a='export const INPUT_SELECT_COMPONENT=refineNativeInput(BEFORE_INPUT_INPUT_SELECT_COMPONENT);';
 if(!s.includes(a))throw Error(a);
 return "import {refineFormSelect} from '../select-presets';\n"+s.replace(a,'export const BEFORE_FORM_INPUT_SELECT_COMPONENT=refineNativeInput(BEFORE_INPUT_INPUT_SELECT_COMPONENT);\nexport const INPUT_SELECT_COMPONENT=refineFormSelect(BEFORE_FORM_INPUT_SELECT_COMPONENT);');
});
edit('code/project/project-fs.ts',s=>{
 const a='export function syncBuiltInCodeComponents(fs: InMemoryProjectFS): void {';
 if(!s.includes(a))throw Error(a);
 return "import {BEFORE_FORM_INPUT_SELECT_COMPONENT} from './default-code-components/InputSelect';\n"+s.replace(a,a+"\n if(fs.readFile('components/InputSelect.tsx')===BEFORE_FORM_INPUT_SELECT_COMPONENT)fs.writeFile('components/InputSelect.tsx',INPUT_SELECT_COMPONENT);");
});
edit('code/generation/form-fields.ts',s=>{
 const start=s.indexOf("  if (kind === 'select') {"),end=s.indexOf("  const inputId = id('input');",start);
 if(start<0||end<0)throw Error('Select insertion changed');
 return s.slice(0,start)+
 "  if (kind === 'select') {\n    const selectId=id('select');\n    return {node:{id:selectId,type:'InputSelect',name:'Select',styles:{position:'relative',width:'100%',height:'auto'},attrs:{inputName:'select_'+selectId.replace(/[^a-zA-Z0-9_]/g,'_')}},rules:[]};\n  }\n"+s.slice(end);
});
edit('editor/component-controls/native-controls.json',s=>{
 const all=JSON.parse(s),c=all.InputSelect.controls;
 const select=(label,values,def)=>({type:'select',label,default:def,options:values.map(value=>({value,label:value==='auto'?'Automático':value}))});
 const color=(label,def)=>({type:'color',label,default:def});
 const number=(label,def,min,max,step=1)=>({type:'number',label,default:def,min,max,step,displayStepper:true});
 const toggle=(label,def)=>({type:'toggle',label,default:def});
 const text=(label,def)=>({type:'text',label,default:def});
 const types=['auto','caption','label','body-sm','body','body-lg','button','h6'];
 const radii=['auto','2xs','xs','sm','control','card','xl','2xl','3xl','4xl','full'];
 const spacing=['auto','0','0-5','1','1-5','2','2-5','3','4','5','6','8','10','12','16'];
 const shadow=['none','xs','sm','md','lg','xl','2xl','card','popover','elevated'];
 c.fieldStyle={type:'group',label:'Campo · presets nativos',controls:{
 fieldTypography:select('Tipografia',types,'auto'),fieldHeight:select('Altura',spacing,'auto'),fieldPadding:select('Padding horizontal',spacing,'auto'),fieldGap:select('Espaço do ícone',spacing,'auto'),fieldRadiusPreset:select('Raio',radii,'auto'),fieldShadowPreset:select('Sombra',shadow,'none'),
 fieldBackground:color('Fundo personalizado',''),fieldTextColor:color('Texto','var(--color-text)'),placeholderColor:color('Placeholder','var(--color-text-muted)'),fieldBorderColor:color('Borda personalizada',''),fieldFocusColor:color('Borda em foco',''),fieldErrorColor:color('Erro','var(--color-error)'),disabledOpacity:number('Opacidade desabilitado',0.52,0,1,0.01)}};
 c.labelStyle={type:'group',label:'Label e apoio',controls:{labelTypography:select('Tipografia do label',types,'label'),labelColor:color('Cor do label','var(--color-text)'),helperTypography:select('Tipografia de apoio',types,'caption'),helperColor:color('Cor de apoio','var(--color-text-muted)')}};
 c.iconStyle={type:'group',label:'Ícone',controls:{showIcon:toggle('Exibir seta',true),iconSize:number('Tamanho',16,8,48),iconColor:color('Cor','var(--color-text-muted)')}};
 Object.assign(c.dropdownStyle.controls,{menuRadiusPreset:select('Preset de raio',radii,'auto'),menuShadowPreset:select('Preset de sombra',shadow,'popover'),menuPadding:select('Padding do menu',spacing.filter(x=>x!=='auto'),'1'),optionTypography:select('Tipografia das opções',types,'auto'),optionPadding:select('Padding das opções',spacing.filter(x=>x!=='auto'),'2-5'),optionRadiusPreset:select('Raio das opções',radii,'sm'),optionHoverText:color('Texto no hover',''),optionDisabledOpacity:number('Opacidade desabilitada',0.44,0,1,0.01),emptyText:text('Mensagem sem opções','Nenhuma opção disponível'),menuWidth:number('Largura (0 = automática)',0,0,1000)});
 c.readOnly=toggle('Somente leitura',false);c.value=text('Valor controlado','');
 // Controlled value is optional: do not seed an empty string on all instances.
 delete c.value.default;
 return JSON.stringify(all,null,2)+'\n';
});

fs.copyFileSync(path.join(workspace,'builder/convert-form-select.ts'),path.join(src,'code/generation/convert-form-select.ts'));
edit('code/mutation/mutation-queue.ts',s=>{
 const anchor="      case 'changeTag':\n        return changeTagInCode(code, mutation.nodeId, mutation.newTag);";
 if(s.split(anchor).length!==2)throw Error('changeTag contract changed');
 return "import {convertFormSelect} from '@/code/generation/convert-form-select';\n"+s.replace(anchor,"      case 'changeTag':\n        if(mutation.newTag==='InputSelect')return convertFormSelect(code,mutation.nodeId);\n        return changeTagInCode(code, mutation.nodeId, mutation.newTag);");
});
edit('editor/tools/InputTool/index.tsx',s=>{
 const rep=(a,b)=>{if(s.split(a).length!==2)throw Error('InputTool contract changed: '+a);s=s.replace(a,b);};
 rep("  const [shown, setShown] = useState<Set<ExtraKind>>(new Set());","  const [shown, setShown] = useState<Set<ExtraKind>>(new Set());\n  const [conversionError,setConversionError]=useState('');\n  useEffect(()=>setConversionError(''),[nodeId]);");
 rep("  const setType = (val: string) => {","  const inForm=(()=>{const nodes=getNodesSnapshot();let parent=node.parentId?nodes.get(node.parentId):undefined;const seen=new Set<string>();while(parent&&!seen.has(parent.id)){if(parent.type==='form'||parent.type==='motion.form')return true;seen.add(parent.id);parent=parent.parentId?nodes.get(parent.parentId):undefined;}return false;})();\n  const upgradeSelect=()=>{try{convertFormSelect(code,nodeId);setConversionError('');queueMutation({type:'changeTag',nodeId,newTag:'InputSelect'});commitNow();}catch(error){setConversionError(error instanceof Error?error.message:String(error));}};\n  const setType = (val: string) => {");
 rep("    if (!def || !nodeId) return;","    if (!def || !nodeId) return;\n    if(def.tag==='select'&&inForm){upgradeSelect();return;}");
 rep('      <ToolRow label="Type" {...ov(\'type\')}>\n        <ToolSelect value={curType} onChange={setType}', '      {inForm&&isSelect&&<button type="button" className="w-full rounded-md border border-[var(--border-light)] px-2 py-2 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)]" onClick={upgradeSelect}>Converter para Select nativo</button>}\n      {conversionError&&<p role="alert" className="text-xs text-[var(--text-secondary)]">{conversionError}</p>}\n      <ToolRow label="Type" {...ov(\'type\')}>\n        <ToolSelect value={curType} onChange={setType}');
 return "import {convertFormSelect} from '@/code/generation/convert-form-select';\n"+s;
});
