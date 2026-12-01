// Adapt the four existing button templates without changing their public prop names.
import * as previous from './ButtonElement.previous';
import * as v1 from './ButtonElement.v1';
import * as v2 from './ButtonElement.v2';
export const PREVIOUS_SEMANTIC_BUTTONS = { ButtonElement:v2.BUTTON_ELEMENT_COMPONENT, ButtonOutline:v2.BUTTON_OUTLINE_COMPONENT, ButtonGhost:v2.BUTTON_GHOST_COMPONENT, ButtonSoft:v2.BUTTON_SOFT_COMPONENT };
export const PREVIOUS_PARAMETRIC_BUTTONS = { ButtonElement:v1.BUTTON_ELEMENT_COMPONENT, ButtonOutline:v1.BUTTON_OUTLINE_COMPONENT, ButtonGhost:v1.BUTTON_GHOST_COMPONENT, ButtonSoft:v1.BUTTON_SOFT_COMPONENT };

export const PREVIOUS_BUTTON_ELEMENT_COMPONENT = previous.PREVIOUS_BUTTON_ELEMENT_COMPONENT;
export const PREVIOUS_EXTERNAL_BUTTON_ELEMENT_COMPONENT = previous.PREVIOUS_EXTERNAL_BUTTON_ELEMENT_COMPONENT;
export const PREVIOUS_OKESTRE_BUTTONS = {
 ButtonElement: previous.BUTTON_ELEMENT_COMPONENT,
 ButtonOutline: previous.BUTTON_OUTLINE_COMPONENT,
 ButtonGhost: previous.BUTTON_GHOST_COMPONENT,
 ButtonSoft: previous.BUTTON_SOFT_COMPONENT,
};
function replace(source:string, needle:string|RegExp, replacement:string):string {
 if(typeof needle==='string'?!source.includes(needle):!needle.test(source))throw Error('Button template contract changed: '+String(needle));
 return source.replace(needle,()=>replacement);
}
function upgrade(source:string, appearance:'solid'|'outline'|'ghost'|'soft'):string {
 let s=source;
 const start=s.indexOf('const PALETTES ='),end=s.indexOf('function safeHref',start);
 if(start<0||end<0)throw Error('Button palette contract changed');
 s=s.slice(0,start)+`/* @revyme:native-presets */
const PALETTES = {
 neutral: 'var(--color-text)',
 brand: 'var(--color-primary)',
 info: 'var(--color-info, var(--color-primary))',
 success: 'var(--color-success, var(--color-primary))',
 warning: 'var(--color-warning, var(--color-primary))',
 danger: 'var(--color-error, var(--color-primary))',
 error: 'var(--color-error, var(--color-primary))',
};
const SIZES = {
 sm: { height:'var(--space-8)', typography:'caption', icon:'var(--space-4)', padding:'var(--space-3)', vertical:'var(--space-1-5)' },
 md: { height:'var(--space-10)', typography:'button', icon:'var(--space-4)', padding:'var(--space-4)', vertical:'var(--space-2)' },
 lg: { height:'var(--space-12)', typography:'body', icon:'var(--space-5)', padding:'var(--space-5)', vertical:'var(--space-3)' },
};
const choose=(value:any,fallback:string)=>value==null||value===''||value==='auto'?fallback:typeof value==='number'?Math.max(0,value)+'px':String(value);
const intrinsic=(value:any)=>['auto','fit-content','min-content','max-content'].includes(String(value));
const TYPE=['caption','label','button','body-sm','body','body-lg','h6'];
const BORDER=['hairline','subtle','default','strong','control','dashed','dotted','none'];
function typeStyle(preset:string,fallback:string):React.CSSProperties {
 const key=TYPE.includes(preset)?preset:fallback, ref='--typo-'+key+'-';
 return {fontFamily:'var('+ref+'font)',fontSize:'var('+ref+'size)',fontWeight:'var('+ref+'weight)',
 lineHeight:'var('+ref+'line-height)',letterSpacing:'var('+ref+'spacing)',textTransform:('var('+ref+'transform)') as React.CSSProperties['textTransform']};
}
`+s.slice(end);
 s=replace(s,'function ActionIcon({ name, size }: { name: string; size: number })','function ActionIcon({ name, size, strokeWidth }: { name: string; size: string; strokeWidth: number })');
 s=replace(s,'strokeWidth="1.85"','strokeWidth={strokeWidth}');
 s=replace(s,'function Spinner({ size }: { size: number })','function Spinner({ size }: { size: string })');
 // CSS variables are valid CSS sizing, not SVG presentation attribute lengths in all renderers.
 s=s.replaceAll('width={size} height={size}', 'width="24" height="24"');
 s=s.replaceAll("style={{ display: 'block', flexShrink: 0 }}","style={{ display: 'block', flexShrink: 0, width:size, height:size }}");
 // Never animate the outer SVG viewport: the canvas also uses SVG transforms.
 const spinnerStart=s.indexOf('function Spinner('),spinnerEnd=s.indexOf('\nfunction ',spinnerStart+1);
 if(spinnerStart<0||spinnerEnd<0)throw Error('Button spinner contract changed');
 s=s.slice(0,spinnerStart)+`function Spinner({ size }: { size: string }) {
  return (
    <span data-button-spinner="" aria-hidden="true" style={{
      display:'inline-flex', position:'relative', alignItems:'center', justifyContent:'center',
      flex:'0 0 auto', flexShrink:0, width:size, height:size, minWidth:size, minHeight:size,
      lineHeight:0, overflow:'hidden', boxSizing:'border-box',
    }}>
      <svg viewBox="0 0 24 24" width="24" height="24" fill="none" aria-hidden="true" style={{
        position:'absolute', inset:0, width:'100%', height:'100%', display:'block',
        margin:0, padding:0, overflow:'hidden', transform:'none', pointerEvents:'none',
      }}>
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" opacity=".25"/>
        <g data-button-spinner-rotation="">
          <path d="M12 3a9 9 0 0 1 9 9" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
          <animateTransform attributeName="transform" type="rotate" from="0 12 12" to="360 12 12" dur="0.8s" repeatCount="indefinite"/>
        </g>
      </svg>
    </span>
  );
}
`+s.slice(spinnerEnd);
 s=replace(s,"  radius = 9,","  radius,");
 s=replace(s,"  horizontalPadding = 18,","  horizontalPadding,");
 s=replace(s,"  gap = 8,","  gap,");
 const defaults=appearance==='solid'?'color-primary':'color-surface-muted';
 s=replace(s,/  backgroundColor = [^\n]+,/, "  backgroundColor = 'var(--"+defaults+")',");
 s=replace(s,/  hoverBackground = [^\n]+,/, "  hoverBackground = 'var(--"+(appearance==='solid'?'color-primary':'color-surface-muted')+")',");
 s=replace(s,/  textColor = [^\n]+,/, "  textColor = 'var(--"+(appearance==='solid'?'color-text-inverse':'color-text')+")',");
 s=replace(s,/  borderColor = [^\n]+,/, "  borderColor = 'var(--color-primary)',");
 s=replace(s,/  focusColor = [^\n]+,/, "  focusColor = 'var(--color-focus)',");
 s=replace(s,"  showShadow = false,",
 `  showShadow = false,
  showLabel = true, typography = 'auto', paddingX = 'auto', paddingY = 'auto',
  minButtonHeight = 'auto', contentGap = 'auto', radiusPreset = 'auto', borderPreset = 'control',
  shadowPreset = 'auto', alignment = 'center', wrapLabel = false,
  iconSize = 'auto', iconStroke = '2', useIconColor = false, iconColor = 'var(--color-text)',
  useCustomStates = false, pressedBackground = 'var(--color-surface-muted)',
  hoverTextColor = 'var(--color-text)', pressedTextColor = 'var(--color-text)',
  hoverBorderColor = 'var(--color-primary)', pressedBorderColor = 'var(--color-primary)',
  disabledBackground = 'var(--color-surface-muted)', disabledTextColor = 'var(--color-text-muted)',
  disabledBorderColor = 'var(--color-border)', focusOffset = 'var(--space-0-5)',
  name, value,`);
 const a=s.indexOf('  const '+(appearance==='solid'?'palette':'basePalette')+' = PALETTES'),b=s.indexOf('  const activate =',a);
 if(a<0||b<0)throw Error('Button state contract changed: '+appearance);
 s=s.slice(0,a)+`  const main = PALETTES[variant as keyof typeof PALETTES] || PALETTES.brand;
  const metrics = SIZES[size as keyof typeof SIZES] || SIZES.md;
  const disabledOrLoading = Boolean(disabled || loading);
  const solid = appearance === 'solid', soft = appearance === 'soft', outline = appearance === 'outline';
  const useLink = Boolean(htmlType === 'button' && safeHref(href));
  const destination = useLink ? safeHref(href) : null;
  const softBase = 'color-mix(in srgb, '+main+' 8%, var(--color-surface))';
  const softHover = 'color-mix(in srgb, '+main+' 14%, var(--color-surface))';
  const solidHover = 'color-mix(in srgb, '+main+' 86%, var(--color-surface))';
  const baseBg = solid ? (useCustomColors?backgroundColor:main) : soft ? (useCustomColors?backgroundColor:softBase) : 'transparent';
  const semantic = ['info','success','warning','danger','error'].includes(variant);
  const baseInk = useCustomColors?textColor:solid?(semantic?'var(--color-on-status, var(--color-text-inverse))':'var(--color-text-inverse)'):main;
  const baseBorder = outline?(useCustomColors?borderColor:main):'transparent';
  const focus = useCustomColors?focusColor:'var(--color-focus)';
  const corner = shape==='pill'?'var(--radius-full)':shape==='square'?'var(--radius-none)':choose(radiusPreset,choose(radius,'var(--radius-button)'));
  const padding = choose(paddingX,choose(horizontalPadding,metrics.padding));
  const spacing = choose(contentGap,choose(gap,'var(--space-2)'));
  const labelText = String(loading ? loadingLabel || label : label || '');
  const displayLabel = showLabel ? labelText : '';
  const accessibleName = String(ariaLabel || labelText || 'Botão de ação');
  const caption = String(title || '') || undefined;
  const hoveredActive = hovered && !disabledOrLoading && !isCanvas;
  const pressedActive = pressed && !disabledOrLoading && !isCanvas;
  const fill = disabled ? (useCustomStates?disabledBackground:baseBg)
    : pressedActive ? (useCustomStates?pressedBackground:solid?solidHover:softHover)
    : hoveredActive ? (useCustomColors?hoverBackground:solid?solidHover:softHover) : baseBg;
  const ink = disabled&&useCustomStates?disabledTextColor:pressedActive&&useCustomStates?pressedTextColor:hoveredActive&&useCustomStates?hoverTextColor:baseInk;
  const border = outline?(disabled&&useCustomStates?disabledBorderColor:pressedActive&&useCustomStates?pressedBorderColor:hoveredActive&&useCustomStates?hoverBorderColor:baseBorder):'transparent';
  const borderKey=BORDER.includes(borderPreset)?borderPreset:'control';
  const actionType = htmlType === 'submit' || htmlType === 'reset' ? htmlType : 'button';
  const glyphSize=choose(iconSize,metrics.icon);
  const glyph=loading ? <Spinner size={glyphSize}/> : showIcon ? <ActionIcon name={icon} size={glyphSize} strokeWidth={Number(iconStroke)||2}/> : null;
  const actionIcon=glyph && (!loading&&useIconColor?<span aria-hidden="true" style={{display:'inline-flex',flexShrink:0,color:iconColor}}>{glyph}</span>:glyph);

`+s.slice(b);
 const st=s.indexOf('  const actionStyle: React.CSSProperties = {'),en=s.indexOf('  const children =',st);
 if(st<0||en<0)throw Error('Button style contract changed');
 s=s.slice(0,st)+`  const actionStyle: React.CSSProperties = {
    boxSizing:'border-box', WebkitAppearance:'none', appearance:'none',
    display:'inline-flex', flexDirection:'row', alignItems:'center',
    justifyContent:alignment==='left'?'flex-start':alignment==='right'?'flex-end':'center',
    gap:spacing, padding:choose(paddingY,metrics.vertical)+' '+padding,
    width:fullWidth&&!intrinsic(props.style?.width)?'100%':'auto', maxWidth:'100%',
    height:props.style?.height&&!intrinsic(props.style.height)?'100%':'auto',
    minHeight:props.style?.height&&!intrinsic(props.style.height)?0:choose(minButtonHeight,metrics.height), minWidth:0,
    margin:'var(--margin-0)',flexShrink:1,
    borderStyle:('var(--border-'+borderKey+'-style)') as React.CSSProperties['borderStyle'],
    borderWidth:'var(--border-'+borderKey+'-width)',borderColor:border,
    borderRadius:corner,backgroundColor:fill,color:ink,
    ...typeStyle(typography,metrics.typography),
    whiteSpace:wrapLabel?'normal':'nowrap',textAlign:alignment==='left'?'left':alignment==='right'?'right':'center',textDecoration:'none',
    boxShadow:choose(shadowPreset,showShadow?'var(--shadow-sm)':'var(--shadow-none)'),
    cursor:loading?'progress':disabled?'not-allowed':'pointer',
    opacity:disabled&&!loading&&!useCustomStates?0.55:1,
    outline:focusVisible&&!disabledOrLoading?'var(--border-focus-width) solid '+focus:'none',
    outlineOffset:focusOffset,userSelect:'none',
    transition:'background-color 140ms ease, color 140ms ease, border-color 140ms ease',
  };

`+s.slice(en);
 s=replace(s,"textOverflow: 'ellipsis', whiteSpace: 'nowrap',","textOverflow: wrapLabel ? 'clip' : 'ellipsis', whiteSpace: wrapLabel ? 'normal' : 'nowrap', overflowWrap:'anywhere',");
 s=replace(s,"width: '100%', height: '100%', minWidth: 0, minHeight: 0,","width: fullWidth ? '100%' : 'fit-content', height: 'auto', minWidth: 0, minHeight: 0,");
 s=replace(s,'<button type={actionType}','<button type={actionType} name={name||undefined} value={value}');
 return s;
}
export const BUTTON_ELEMENT_COMPONENT=upgrade(previous.BUTTON_ELEMENT_COMPONENT,'solid');
export const BUTTON_OUTLINE_COMPONENT=upgrade(previous.BUTTON_OUTLINE_COMPONENT,'outline');
export const BUTTON_GHOST_COMPONENT=upgrade(previous.BUTTON_GHOST_COMPONENT,'ghost');
export const BUTTON_SOFT_COMPONENT=upgrade(previous.BUTTON_SOFT_COMPONENT,'soft');
