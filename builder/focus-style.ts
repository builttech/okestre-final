// One focus treatment for the native form components. Preserve project-level
// color tokens and keep keyboard focus visible; no global CSS reset.
const OUTLINE_WIDTH = 'var(--border-hairline-width)';
const OFFSET = 'var(--space-px)';
const FIELD_HALO = "'0 0 0 var(--border-hairline-width) color-mix(in srgb, var(--color-focus) 40%, transparent)'";

function change(source:string,from:string,to:string):string {
 if(!source.includes(from))throw Error('Native focus contract changed: '+from);
 return source.replaceAll(from,to);
}
export function refineNativeFocus(source:string,tag:string):string {
 let s=source;
 if(['ButtonElement','ButtonOutline','ButtonGhost','ButtonSoft'].includes(tag)){
  s=change(s,"outline:focusVisible&&!disabledOrLoading?'var(--border-focus-width) solid '+focus:'none'",
    "outline:focusVisible&&!disabledOrLoading&&!isCanvas?'"+OUTLINE_WIDTH+" solid '+focus:'none'");
  s=change(s,"focusOffset = 'var(--space-0-5)'","focusOffset = '"+OFFSET+"'");
 }else if(tag==='Checkbox'){
  s=change(s,"focusColor='var(--color-focus)',","externalFocus=false,focusColor='var(--color-focus)',");
  s=change(s,"onFocus={()=>setFocused(true)}","onFocus={event=>setFocused(event.currentTarget.matches(':focus-visible'))}");
  s=change(s,"outline:focused?'var(--border-focus-width) solid '+focusColor:'none',outlineOffset:'var(--space-0-5)'",
    "outline:focused&&!disabled&&!externalFocus?'"+OUTLINE_WIDTH+" solid '+focusColor:'none',outlineOffset:'"+OFFSET+"'");
 }else if(tag==='Radio'){
  s=change(s,"  controlled = false,","  controlled = false,\n  externalFocus = false,");
  s=change(s,"onFocus={() => setFocused(true)}","onFocus={event => setFocused(event.currentTarget.matches(':focus-visible'))}");
  s=change(s,"boxShadow: focused ? '0 0 0 3px ' + p.soft : 'none',",
    "outline: focused && !disabled && !externalFocus ? '"+OUTLINE_WIDTH+" solid var(--color-focus)' : 'none', outlineOffset: '"+OFFSET+"',");
 }else if(tag.startsWith('Choicebox')){
  s=change(s,"const indicatorProps={label:item.label,","const indicatorProps={externalFocus:true,label:item.label,");
  s=change(s,"onFocusCapture={()=>setFocused(item.key)}","onFocusCapture={event=>setFocused(!isCanvas&&event.target.matches(':focus-visible')?item.key:null)}");
  s=change(s,"outline:focused===item.key&&!blocked?'var(--border-focus-width) solid '+focusColor:'none',outlineOffset:'var(--space-0-5)'",
   "outline:focused===item.key&&!blocked&&!isCanvas?'"+OUTLINE_WIDTH+" solid '+focusColor:'none',outlineOffset:'"+OFFSET+"'");
 }else if(tag==='ButtonIcon'){
  s=change(s,"outline: focused ? '2px solid ' + focus : 'none'","outline: focused && !blocked ? '"+OUTLINE_WIDTH+" solid ' + focus : 'none'");
  s=change(s,"outlineOffset: 2,","outlineOffset: '"+OFFSET+"',");
 }else if(tag==='Switch'){
  s=change(s,"setFocused(true);","setFocused(event.currentTarget.matches(':focus-visible'));");
  s=change(s,"boxShadow: focused ? '0 0 0 3px ' + palette.soft : undefined,","outline: focused ? '"+OUTLINE_WIDTH+" solid var(--color-focus)' : 'none', outlineOffset: '"+OFFSET+"',");
 }else{
  // Text entry, date/time pickers, etc. retain visible focus even on pointer
  // activation; only the large decorative halo is reduced.
  s=s.replace(/'0 0 0 3px ' \+ (?:palette\.soft|activePalette\.soft|p\.soft|glow)/g,FIELD_HALO);
  if(s===source)throw Error('Native field focus contract changed: '+tag);
 }
 return s;
}
