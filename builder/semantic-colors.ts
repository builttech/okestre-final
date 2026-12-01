// Native editable semantic presets. Never overwrite a project's own colors.
export const STATUS_COLORS = {
 'color-info':'#1d4ed8',
 'color-success':'#166534',
 'color-warning':'#92400e',
 'color-danger':'#991b1b',
 'color-error':'#b91c1c',
 'color-on-status':'#ffffff',
} as const;
export const DARK_STATUS_COLORS: Record<keyof typeof STATUS_COLORS,string> = {
 'color-info':'#93c5fd',
 'color-success':'#86efac',
 'color-warning':'#fcd34d',
 'color-danger':'#fda4af',
 'color-error':'#fca5a5',
 'color-on-status':'#151515',
};
type StatusName=keyof typeof STATUS_COLORS;
const keys=Object.keys(STATUS_COLORS) as StatusName[];
const ROOT=/:root\s*\{([^}]*)\}/;
const DARK=/:root\.dark\s*\{([^}]*)\}/;
function value(body:string,name:string):string|undefined {
 return new RegExp('(?:^|;)\\s*--'+name+'\\s*:\\s*([^;{}]+)(?=;|$)','g').exec(body.replace(/\/\*[\s\S]*?\*\//g,''))?.[1].trim();
}
function append(css:string,match:RegExpMatchArray,entries:readonly (readonly [string,string])[]):string{
 if(!entries.length)return css;
 const lines=entries.map(([name,v])=>'  --'+name+': '+v+';').join('\n');
 return css.replace(match[0],()=>match[0].slice(0,-1).trimEnd()+(match[1].trim()&&!match[1].trim().endsWith(';')&&!match[1].trim().endsWith('*/')?';':'')+'\n  /* Colors */\n'+lines+'\n}');
}
export function ensureSemanticColors(css:string):string{
 // Heal the old header that caused semantic colors to inherit the Shadows
 // category in the line-based Library parser. No declaration is replaced.
 let next=css.replace(/\/\* Semantic status colors \*\//g,'/* Colors */');
 if(!ROOT.test(next))next+='\n:root {\n}\n';
 const root=next.match(ROOT)!;
 next=append(next,root,keys.filter(k=>value(root[1],k)===undefined).map(k=>[k,STATUS_COLORS[k]] as const));
 const current=next.match(ROOT)![1];
 // Add dark defaults only for unchanged light defaults, per token. A custom
 // color inherits into dark unless the project has its own override.
 const darkKeys=keys.filter(k=>value(current,k)===STATUS_COLORS[k]);
 if(darkKeys.length){
  if(!DARK.test(next))next+='\n:root.dark {\n}\n';
  const dark=next.match(DARK)!;
  next=append(next,dark,darkKeys.filter(k=>value(dark[1],k)===undefined).map(k=>[k,DARK_STATUS_COLORS[k]] as const));
 }
 return next;
}
