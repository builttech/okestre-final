// Extend the existing native inspector catalog, retaining independent button tags.
import fs from 'node:fs';
import path from 'node:path';
const root=process.argv[2];
const file=path.join(root,'src/editor/component-controls/native-controls.json');
const catalog=JSON.parse(fs.readFileSync(file,'utf8'));
const sel=(label,def,options)=>({type:'select',label,default:def,options:options.map(value=>({label:value==='auto'?'Auto':value.replace(/^var\(--|\)$/g,''),value}))});
const color=(label,token)=>({type:'color',label,default:'var(--'+token+')'});
const toggle=(label,def=false)=>({type:'toggle',label,default:def});
const group=(label,controls)=>({type:'group',label,controls});
const tokens=(prefix,names)=>names.map(x=>'var(--'+prefix+'-'+x+')');
const spaces=['auto',...tokens('space',['0','px','0-5','1','1-5','2','2-5','3','4','5','6','7','8','10','12','16'])];
const types=['auto','caption','label','button','body-sm','body','body-lg','h6'];
for(const [tag,mode] of Object.entries({ButtonElement:'solid',ButtonOutline:'outline',ButtonGhost:'ghost',ButtonSoft:'soft'})){
 const entry=catalog[tag]; if(!entry?.controls?.buttonStyle)throw Error('Missing native button metadata: '+tag);
 const c=entry.controls;
 const solid=mode==='solid',filled=solid||mode==='soft',outline=mode==='outline';
 c.showLabel=toggle('Exibir texto',true);
 c.layout=group('Layout e espaçamento',{
  paddingX:sel('Padding horizontal','auto',spaces),
  paddingY:sel('Padding vertical','auto',spaces),
  contentGap:sel('Distância texto / ícone','auto',spaces),
  minButtonHeight:sel('Altura mínima','auto',spaces),
  alignment:sel('Alinhamento','center',['left','center','right']),
  wrapLabel:toggle('Quebrar linha'),
 });
 c.typographyStyle=group('Tipografia',{typography:sel('Preset de texto','auto',types)});
 c.iconStyle=group('Estilo do ícone',{
  iconSize:sel('Tamanho','auto',spaces),
  iconStroke:sel('Traço','2',['1','1.5','2','2.5','3']),
  useIconColor:toggle('Cor independente'),
  iconColor:color('Cor','color-text'),
 });
 c.buttonStyle=group('Aparência e cores',{
  useCustomColors:toggle('Personalizar cores'),
  ...(filled?{backgroundColor:color('Fundo',solid?'color-primary':'color-surface-muted')}:{}),
  hoverBackground:color('Fundo hover',solid?'color-primary':'color-surface-muted'),
  textColor:color('Texto',solid?'color-text-inverse':'color-text'),
  ...(outline?{borderColor:color('Borda','color-primary')}:{}),
  focusColor:color('Foco','color-focus'),
  radiusPreset:sel('Raio','auto',['auto',...tokens('radius',['none','2xs','xs','sm','md','lg','xl','control','button','full'])]),
  borderPreset:sel('Preset de borda','control',['hairline','subtle','default','strong','control','dashed','dotted','none']),
  shadowPreset:sel('Sombra','auto',['auto',...tokens('shadow',['none','xs','sm','md','lg','xl','card','elevated'])]),
  focusOffset:sel('Distância do foco','var(--space-0-5)',spaces.filter(x=>x!=='auto')),
 });
 c.stateStyle=group('Estados interativos',{
  useCustomStates:toggle('Personalizar estados'),
  pressedBackground:color('Fundo pressionado','color-surface-muted'),
  hoverTextColor:color('Texto hover',solid?'color-text-inverse':'color-text'),
  pressedTextColor:color('Texto pressionado',solid?'color-text-inverse':'color-text'),
  ...(outline?{hoverBorderColor:color('Borda hover','color-primary'),pressedBorderColor:color('Borda pressionada','color-primary'),disabledBorderColor:color('Borda desabilitada','color-border')}:{}),
  disabledBackground:color('Fundo desabilitado','color-surface-muted'),
  disabledTextColor:color('Texto desabilitado','color-text-muted'),
 });
 c.formStyle=group('Formulário',{name:{type:'text',label:'Nome (name)',default:''},value:{type:'text',label:'Valor (value)',default:''}});
}
fs.writeFileSync(file,JSON.stringify(catalog,null,2)+'\n');
const project=path.join(root,'src/code/project/project-fs.ts');
let source=fs.readFileSync(project,'utf8');
const marker='export function syncBuiltInCodeComponents(fs: InMemoryProjectFS): void {';
if(source.split(marker).length!==2)throw Error('Button sync contract changed');
source="import { PREVIOUS_OKESTRE_BUTTONS } from './default-code-components/ButtonElement';\n"+source.replace(marker,marker+`
  for (const [tag, current] of Object.entries({ ButtonElement: BUTTON_ELEMENT_COMPONENT, ButtonOutline: BUTTON_OUTLINE_COMPONENT, ButtonGhost: BUTTON_GHOST_COMPONENT, ButtonSoft: BUTTON_SOFT_COMPONENT })) {
    const file = 'components/'+tag+'.tsx';
    if (fs.readFile(file) === PREVIOUS_OKESTRE_BUTTONS[tag as keyof typeof PREVIOUS_OKESTRE_BUTTONS]) fs.writeFile(file,current);
  }
`);
fs.writeFileSync(project,source);
