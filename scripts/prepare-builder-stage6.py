"""Preserve instance placement and the canvas CSS baseline on delivery."""
import re
import shutil
import sys
from pathlib import Path

repo = Path(__file__).resolve().parents[1]
work = Path(sys.argv[1]).resolve()
if work == repo/'outputs' or not work.is_relative_to(repo/'outputs'):
    raise ValueError('Invalid stage')
project = work/'src/code/project'
templates = project/'default-code-components'
for name in ('InfiniteCanvas','CardStack','FanGallery','DragToExplore','PolaroidScatter',
             'ImageHotspots','HoverImagePreview','ImageRipple','Offcanvas'):
    path = templates/(name+'.ts')
    source = path.read_text(encoding='utf8')
    def reorder(match):
        defaults = match.group(1)
        # A closed offcanvas must stay absent from the document flow.
        if name == 'Offcanvas':
            return "style={editing?{display:'block',...props.style}:{display:'none'}}"
        return 'style={{'+defaults+',...props.style}}'
    updated,count = re.subn(r'style=\{\{\.\.\.props.style,([^}]+)\}\}',reorder,source)
    if not count:
        raise ValueError(name)
    path.write_text(updated,encoding='utf8')

target = project/'source-export.ts'
code = target.read_text(encoding='utf8')
anchor = ' const structure=analyzeExportStructure(files);'
if code.count(anchor)!=1:
    raise ValueError('Unexpected export projection')
code = """import {parse as parseLayout} from '@babel/parser';
import walkLayout from '@babel/traverse';
"""+code.replace(anchor,""" // Match the preview's universal reset before project styles, including CSS @imports.
 const layoutFile='app/layout.tsx';
 const layout=files[layoutFile];
 if(layout&&!layout.includes("import './okestre-canvas-base.css'")){
  const css='* { margin: 0; padding: 0; box-sizing: border-box; }\\n';
  const key='app/okestre-canvas-base.css';
  if(key in files&&files[key]!==css)throw Error('Arquivo reservado pelo Builder: '+key);
  const ast=parseLayout(layout,{sourceType:'module',plugins:['jsx','typescript']});
  const at=ast.program.directives.at(-1)?.end??0;
  files[key]=css;
  let content=layout;
  let imports="\\nimport './okestre-canvas-base.css';\\n";
  if(Object.keys(files).filter(p=>p.startsWith('app/')&&p.endsWith('/page.tsx')).length>1){
   // WebKit without Navigation API can dispatch Back before Next registers popstate.
   const offsets:number[]=[];
   walkLayout(ast,{JSXOpeningElement({node}){
    if(node.name.type==='JSXIdentifier'&&node.name.name==='body'&&!node.selfClosing&&node.end!=null)offsets.push(node.end);
   }});
   if(offsets.length){
    const guard='app/okestre-route-recovery.tsx';
    if(guard in files)throw Error('Arquivo reservado pelo Builder: '+guard);
    files[guard]=`'use client';
import {useEffect} from 'react';
export default function RouteRecovery(){
 useEffect(()=>{
  if('navigation' in window)return;
  const entry=performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming|undefined;
  if(entry?.type!=='reload')return;
  const initial=new URL(entry.name);
  if(initial.origin===location.origin&&(initial.pathname!==location.pathname||initial.search!==location.search)){
   location.reload();
  }
 },[]);
 return null;
}
`;
    imports+="import OkestreRouteRecovery from './okestre-route-recovery';\\n";
    for(const pos of offsets.reverse())content=content.slice(0,pos)+'<OkestreRouteRecovery />'+content.slice(pos);
   }
  }
  files[layoutFile]=content.slice(0,at)+imports+content.slice(at);
 }
"""+anchor)
target.write_text(code,encoding='utf8')
shutil.copyfile(repo/'tests/builder_stage6_catalogue.test.ts',work/'src/stage6.test.ts')
