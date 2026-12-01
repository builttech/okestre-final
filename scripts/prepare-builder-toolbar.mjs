// Okestre canvas toolbar: preserve the controller and replace presentation.
import fs from 'node:fs';
import path from 'node:path';
const workspace=fs.realpathSync(path.join(import.meta.dirname,'..'));
const stage=fs.realpathSync(process.argv[2]);
if(!stage.startsWith(path.join(workspace,'outputs','builder-source-')))throw Error('Invalid staging directory');
const src=path.join(stage,'src');
const data=JSON.parse(fs.readFileSync(path.join(stage,'node_modules/@iconify-json/lucide/icons.json'),'utf8'));
const icons={
 CursorIcon:'mouse-pointer-2',FrameToolbarIcon:'frame',TextToolbarIcon:'type',HandToolbarIcon:'hand',
 ShapeSquareIcon:'square',ShapeCircleIcon:'circle',ShapeTriangleIcon:'triangle',ShapePathIcon:'spline',
 LayoutRowsIcon:'rows-2',LayoutColumnsIcon:'columns-2',LayoutGridIcon:'layout-grid',
 ThemeSunIcon:'sun',ThemeMoonIcon:'moon',SearchIcon:'search',CommentBubbleIcon:'message-circle',
 SketchPencilIcon:'pencil',ChevronDownSvg:'chevron-down',CheckSvg:'check'
};
const lines=['// Generated from the installed Lucide collection.','import React from "react";'];
for(const [key,name] of Object.entries(icons)){
 const icon=data.icons[name];
 if(!icon||icon.left||icon.top||(icon.width??data.width??24)!==24||(icon.height??data.height??24)!==24)throw Error('Unexpected Lucide icon '+name);
 const jsx=icon.body.replace(/stroke-width="2"/g,'stroke-width="1.5"').replace(/([a-z]+)-([a-z]+)(?==")/g,(_,a,b)=>a+b[0].toUpperCase()+b.slice(1));
 lines.push('export function '+key+'({size=18,className}: {size?:number;className?:string} = {}) { return <svg data-okestre-toolbar-icon="'+name+'" aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className} style={{flexShrink:0}}>'+jsx+'</svg>; }');
}
fs.writeFileSync(path.join(src,'editor/okestre-toolbar-icons.tsx'),lines.join('\n')+'\n');
function replace(s,a,b){if(s.split(a).length!==2)throw Error('Toolbar contract changed: '+a.slice(0,100));return s.replace(a,()=>b);}
const file=path.join(src,'editor/BottomToolbar.tsx');
let s=fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');
if(s.includes('data-okestre-top-toolbar'))throw Error('Toolbar already prepared');
s=replace(s,"} from '@/shared/icons';","  ChevronDownSvg, CheckSvg,\n} from './okestre-toolbar-icons';");
const start=s.indexOf('const ChevronDownSvg ='),end=s.indexOf('// ─── Shared sub-components',start);
if(start<0||end<start)throw Error('Toolbar glyph contract changed');
s=s.slice(0,start)+s.slice(end);
s=replace(s,'className="fixed left-1/2 -translate-x-1/2 z-[9998] flex justify-center select-none"','data-okestre-top-toolbar=""\n      role="toolbar" aria-label="Ferramentas do Builder"\n      className="fixed z-[9998] flex justify-center select-none pointer-events-none"');
s=replace(s,"style={{ bottom: 0, willChange: 'transform', isolation: 'isolate' }}","style={{ isolation: 'isolate' }}");
s=replace(s,'className="relative flex items-center px-2 p-1.5 gap-0.5"','className="relative flex items-center gap-0.5 pointer-events-auto"');
s=replace(s,'className="absolute inset-0 -z-10 cut-corners cut-lg cut-border border border-[var(--border-light)] [--cut-border-color:var(--border-light)]"','data-okestre-toolbar-surface=""\n          className="absolute inset-0 -z-10"');
s=replace(s,"background: 'color-mix(in srgb, var(--bg-surface) 93%, transparent)',\n            backdropFilter: 'blur(18px) saturate(1.15)',\n            WebkitBackdropFilter: 'blur(18px) saturate(1.15)',","background: 'var(--bg-surface)',");
s=s.replaceAll('absolute bottom-full mb-2','absolute top-full mt-2');
s=s.replaceAll('w-[22px] h-[22px] translate-y-0.5','w-[18px] h-[18px]').replaceAll('w-[22px] h-[22px]','w-[18px] h-[18px]').replaceAll('size={22}','size={18}');
s=s.replaceAll('hover:brightness-110','hover:bg-[var(--bg-active)]');
s=s.replaceAll("'bg-[var(--accent)] text-[var(--accent-fg)]","'bg-[var(--bg-active)] text-[var(--text-primary)]");
s=s.replaceAll('border-[var(--accent)] [--cut-border-color:var(--accent)]','border-[var(--border-light)] [--cut-border-color:var(--border-light)]');
s=replace(s,'onClick={onClick}\n        title={title}','onClick={onClick}\n        aria-pressed={active}\n        title={title}');
s=replace(s,'onClick={onClick}\n      title={title}','onClick={onClick}\n      aria-pressed={active}\n      title={title}');
s=replace(s,'onClick={onChevronClick}\n        className=','onClick={onChevronClick}\n        aria-label={title + " — opções"}\n        className=');
s=replace(s,'<ChevronDownSvg />','<ChevronDownSvg size={12} />');
s=replace(s,'title="Search (⌘K)"','title="Pesquisar (Ctrl+K)"');
s=replace(s,'>⌘K</span>','>Ctrl+K</span>');
fs.writeFileSync(file,s);
// The separate search portal follows the live toolbar rect.
const palette=path.join(src,'editor/command-palette/CommandPalette.tsx');
let p=fs.readFileSync(palette,'utf8').replace(/\r\n/g,'\n');
p=replace(p,'const [toolbarWidth, setToolbarWidth] = React.useState<number>(500);','const [toolbarRect, setToolbarRect] = React.useState({width:500,left:window.innerWidth/2,top:52});');
p=replace(p,'if (toolbar) setToolbarWidth(toolbar.offsetWidth);','if (toolbar) { const r=toolbar.getBoundingClientRect(); setToolbarRect({width:r.width,left:r.left+r.width/2,top:r.bottom+8}); }');
p=replace(p,'<div className="fixed bottom-[76px] left-0 right-0 z-[99999] flex justify-center pointer-events-none">','<div data-okestre-toolbar-palette className="fixed z-[99999] flex justify-center pointer-events-none" style={{top:toolbarRect.top,left:toolbarRect.left,transform:"translateX(-50%)"}}>');
const width=p.match(/style=\{\{ width: [^\n]*toolbarWidth[^\n]* \}\}/);
if(!width)throw Error('Palette width contract changed');
p=replace(p,width[0],'style={{ width: toolbarRect.width, maxWidth: "calc(100vw - 16px)", maxHeight: Math.min(400,window.innerHeight-toolbarRect.top-8) }}');
fs.writeFileSync(palette,p);
console.log('Okestre top toolbar and '+Object.keys(icons).length+' Lucide glyphs prepared.');
