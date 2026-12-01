import fs from 'node:fs';
import path from 'node:path';
(function(root,fs,path){
function patch(file,edit){const f=path.join(root,'src',file),old=fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n'),next=edit(old);if(next===old)throw Error('Exclusive selection contract changed: '+file);fs.writeFileSync(f,next);}
function rep(s,a,b){if(s.split(a).length!==2)throw Error('Expected unique anchor: '+a);return s.replace(a,()=>b);}
patch('code/generation/component-logic.ts',s=>{
 s=rep(s,"otherwise:LogicAction[]}","otherwise:LogicAction[];exclusiveGroup?:string;exclusiveInitial?:boolean;exclusiveOff?:string}");
 s=rep(s," const ids=new Set<string>();"," const ids=new Set<string>();\n validateExclusiveGroups(rules);");
 s=rep(s,"/** Only adds a stable DOM address to the child; does not expose controls on the parent. */",`export type ExclusiveMember={id:string;on:string;off:string};
export function readExclusiveInstance(code:string,id:string):{initialVariant?:string;title?:string}|undefined{
 try{const ast=parse(code,{sourceType:'module',plugins:['typescript','jsx']});let result:{initialVariant?:string;title?:string}|undefined;
 traverse(ast,{JSXOpeningElement(p){if(nodeId(p.node)!==id)return;
 const props:Record<string,string>={};for(const a of p.node.attributes){if(t.isJSXAttribute(a)&&t.isJSXIdentifier(a.name)){const value=t.isStringLiteral(a.value)?a.value.value:t.isJSXExpressionContainer(a.value)&&t.isStringLiteral(a.value.expression)?a.value.expression.value:undefined;if(value!==undefined)props[a.name.name]=value;}}
 result={initialVariant:props.initialVariant,title:props.title||props.content||props.label};p.stop();}});return result;
 }catch{return undefined;}
}
export function buildExclusiveRules(group:string,members:ExclusiveMember[],initial:string):ComponentRule[]{
 if(!/^[\\w-]{1,80}$/.test(group)||members.length<2||members.length>12||new Set(members.map(m=>m.id)).size!==members.length||members.some(m=>!m.id||!m.on||!m.off||m.on===m.off)||initial&&!members.some(m=>m.id===initial))throw Error('Defina de 2 a 12 opções, com variantes selecionada e normal diferentes.');
 return members.map(m=>({id:group+'-'+m.id,sourceId:m.id,trigger:'click',match:'all',conditions:[],actions:members.map(target=>({targetId:target.id,kind:'variant',value:target.id===m.id?target.on:target.off})),otherwise:[],exclusiveGroup:group,exclusiveOff:m.off,exclusiveInitial:m.id===initial}));
}
function validateExclusiveGroups(rules:ComponentRule[]){
 const groups=new Map<string,ComponentRule[]>(),owners=new Map<string,string>();
 for(const r of rules){if(!r.exclusiveGroup)continue;const g=r.exclusiveGroup;if(!/^[\\w-]{1,80}$/.test(g)||r.trigger!=='click'||r.conditions.length||r.groups?.length||r.otherwise.length||!r.exclusiveOff)throw Error('Grupo de seleção inválido.');
 if(owners.has(r.sourceId))throw Error('Uma instância só pode pertencer a um grupo de seleção.');owners.set(r.sourceId,g);
 groups.set(g,[...(groups.get(g)||[]),r]);}
 for(const [g,rows] of groups){if(rows.length<2||rows.length>12||rows.filter(r=>r.exclusiveInitial).length>1)throw Error('Grupo de seleção incompleto.');
 for(const r of rows){if(r.actions.length!==rows.length||rows.some(t=>{const a=r.actions.filter(a=>a.targetId===t.sourceId);return a.length!==1||a[0].kind!=='variant'||!a[0].value||(t===r?a[0].value===t.exclusiveOff:a[0].value!==t.exclusiveOff);}))throw Error('Destinos do grupo de seleção inconsistentes.');}}
}
export function removeExclusiveMemberRules(rules:ComponentRule[],removed:Set<string>):ComponentRule[]{
 const groups=new Set(rules.filter(r=>removed.has(r.id)&&r.exclusiveGroup).map(r=>r.exclusiveGroup));
 return rules.filter(r=>!removed.has(r.id)&&!groups.has(r.exclusiveGroup));
}
/** Only adds a stable DOM address to the child; does not expose controls on the parent. */`);
 s=rep(s," return writeComponentRules(code,readComponentRules(code).filter(rule=>!impacts.has(rule.id))).code;"," return writeComponentRules(code,removeExclusiveMemberRules(readComponentRules(code),impacts)).code;");
 // Controlled groups use actual live variant even if internal events are also wired.
 s=rep(s," return generate(ast,{comments:true}).code;\n}\nexport function writeComponentRules",` return ensureExclusiveVariantSync(generate(ast,{comments:true}).code);
}
// Synchronize page-rule requests after the logic hook resolves initialVariant, without resetting local hover state on every render.
export function ensureExclusiveVariantSync(code:string):string{
 code=code.replace(/\\r?\\n?\\/\\* @okestre-exclusive:start \\*\\/[\\s\\S]*?\\/\\* @okestre-exclusive:end \\*\\/\\r?\\n?/g,'');
 if(!code.includes('useRevymeLogicProps'))return code;
 const ast=parse(code,{sourceType:'module',plugins:['typescript','jsx']});
 let hook:string|undefined,anchor:number|undefined;
 let oldSync:{start:number;end:number}|undefined;
 traverse(ast,{VariableDeclarator(p){
  if(!t.isCallExpression(p.node.init)||!t.isIdentifier(p.node.init.callee,{name:'useRevymeLogicProps'})||!t.isIdentifier(p.node.id))return;
  const body=p.getFunctionParent();if(!body||!t.isBlockStatement(body.node.body))return;
  const state=body.node.body.body.find(stmt=>t.isVariableDeclaration(stmt)&&stmt.declarations.some(d=>t.isArrayPattern(d.id)&&t.isIdentifier(d.id.elements[0],{name:'variant'})&&t.isIdentifier(d.id.elements[1],{name:'setVariant'})));
  if(state){
   hook=p.node.id.name;
   // The variant generator can move useState above the logic hook.
   // Place the effect after both declarations AND all initialVariant overrides.
   const statements=body.node.body.body;
   const binding=statements.find(stmt=>t.isVariableDeclaration(stmt)&&stmt.declarations.includes(p.node));
   const overrides=statements.filter(stmt=>t.isExpressionStatement(stmt)&&t.isAssignmentExpression(stmt.expression)&&t.isIdentifier(stmt.expression.left,{name:'initialVariant'}));
   anchor=Math.max(state.end??0,binding?.end??0,...overrides.map(stmt=>stmt.end??0));
   // Remove only the generator's original sync effect: its dependency may be
   // evaluated BEFORE the logic hook overrides initialVariant (hover added later).
   const sync=statements.find(stmt=>t.isExpressionStatement(stmt)&&stmt.start!=null&&stmt.end!=null&&/^useEffect\\s*\\(\\s*\\(\\)\\s*=>\\s*\\{\\s*setVariant\\(initialVariant\\);?\\s*\\},\\s*\\[initialVariant\\]\\s*\\);?$/.test(code.slice(stmt.start,stmt.end)));
   if(sync&&sync.start!=null&&sync.end!=null)oldSync={start:sync.start,end:sync.end};
  }
 }});
 if(hook===undefined||anchor===undefined)return code;
 // Use the same React import as the variant generator whenever possible.
 const effectImport=ast.program.body.filter(t.isImportDeclaration).filter(n=>n.source.value==='react').flatMap(n=>n.specifiers).find(n=>t.isImportSpecifier(n)&&t.isIdentifier(n.imported,{name:'useEffect'}));
 const effectName=effectImport?.local.name??'__okestreExclusiveEffect';
 const importAt=ast.program.directives.at(-1)?.end??0;
 if(oldSync){code=code.slice(0,oldSync.start)+code.slice(oldSync.end);if(oldSync.start<anchor)anchor-=oldSync.end-oldSync.start;}
 code=code.slice(0,anchor)+'\\n/* @okestre-exclusive:start */\\n'+effectName+'(() => { setVariant(initialVariant); }, [initialVariant]);\\n'+effectName+'(() => { if ('+hook+'.exclusive && variant !== initialVariant) setVariant(initialVariant); }, ['+hook+'.exclusive, variant, initialVariant]);\\n/* @okestre-exclusive:end */\\n'+code.slice(anchor);
 if(!effectImport)code=code.slice(0,importAt)+"\\nimport { useEffect as __okestreExclusiveEffect } from 'react';\\n"+code.slice(importAt);
 return code;
}
export function writeComponentRules`);
 // early return when previously prepared, ensure sync also on existing targets
 s=rep(s,"if(code.includes('data-revyme-logic-id={__revymeLogicId}'))return code;","if(code.includes('data-revyme-logic-id={__revymeLogicId}'))return ensureExclusiveVariantSync(code);");
 return s;
});
patch('code/generation/component-logic-runtime.ts',s=>{
 s=rep(s,"otherwise:Action[]};","otherwise:Action[];exclusiveGroup?:string;exclusiveInitial?:boolean;exclusiveOff?:string};");
 s=rep(s,"const [overrides,setOverrides]=useState<Record<string,unknown>>({});","const [overrides,setOverrides]=useState<Record<string,unknown>>({});const [exclusive,setExclusive]=useState(false);");
 s=rep(s,"detail=(event as CustomEvent<{prop:string;value:unknown}>).detail;","detail=(event as CustomEvent<{prop:string;value:unknown;exclusive?:boolean}>).detail;");
 s=rep(s,"setOverrides(previous=>previous[detail.prop]===detail.value?previous:{...previous,[detail.prop]:detail.value});","if(detail.exclusive&&detail.prop==='initialVariant')setExclusive(true);setOverrides(previous=>previous[detail.prop]===detail.value?previous:{...previous,[detail.prop]:detail.value});");
 s=rep(s,"return {ref,read};","return {ref,read,exclusive};");
 s=rep(s,"const applyAction=(a:Action,event:Event,ctx?:ResponseContext)=>{","const applyAction=(a:Action,event:Event,ctx?:ResponseContext,exclusive=false)=>{");
 s=rep(s,"value:content}}));return;}","value:content,exclusive}}));return;}");
 s=rep(s,"for(const action of pass?rule.actions:rule.otherwise)applyAction(action,event,ctx);","for(const action of pass?rule.actions:rule.otherwise)applyAction(action,event,ctx,!!rule.exclusiveGroup);");
 // initialize after child effects attach, once per mounted page scope.
 s=rep(s,"const observer=new MutationObserver(watch);","const initialTimer=setTimeout(()=>{if(!alive)return;addressCache=null;const groups=new Map<string,Rule[]>();for(const r of rules)if(r.exclusiveGroup)groups.set(r.exclusiveGroup,[...(groups.get(r.exclusiveGroup)||[]),r]);for(const members of groups.values()){const selected=members.find(r=>r.exclusiveInitial);const event=new Event('revyme:exclusive-init');if(selected)for(const a of selected.actions)applyAction(a,event,undefined,true);else for(const r of members)applyAction({targetId:r.sourceId,kind:'variant',value:r.exclusiveOff!},event,undefined,true);}},0);\n const observer=new MutationObserver(watch);");
 s=rep(s,"return()=>{alive=false;window.removeEventListener","return()=>{alive=false;clearTimeout(initialTimer);window.removeEventListener");
 return s;
});
patch('code/variants/connection-config.ts',s=>{
 s="import { ensureExclusiveVariantSync } from '@/code/generation/component-logic';\n"+s;
 s=rep(s,"function rebuildConnections(code: string, connections: Connection[]): string {\n  code=stripLocalState(code);","function rebuildConnections(code: string, connections: Connection[]): string {\n  code=stripLocalState(code).replace(/\\/\\* @okestre-exclusive:start \\*\\/[\\s\\S]*?\\/\\* @okestre-exclusive:end \\*\\//g,'');"); // rebuild path, also generate path separate spacing same? 
 s=rep(s,"  return ensureInitialVariantParam(result);","  return ensureExclusiveVariantSync(ensureInitialVariantParam(result));");
 return s;
});
})(process.argv[2],fs,path);

(function(root,fs,path){
 const f=path.join(root,'src','editor/tools/ComponentLogicTool.tsx');
 let s=fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n');
 // Use the single existing rules panel. Legacy grouped rules remain visible,
 // and can be removed atomically rather than leaving an invalid partial group.
 const a="if(window.confirm('Remover esta regra interrompe as conexões configuradas. Continuar?'))commit(rules.filter(r=>r.id!==rule.id));";
 const b="if(window.confirm(rule.exclusiveGroup?'Remover esta regra também remove as regras vinculadas do grupo anterior. Continuar?':'Remover esta regra interrompe as conexões configuradas. Continuar?'))commit(rules.filter(r=>rule.exclusiveGroup?r.exclusiveGroup!==rule.exclusiveGroup:r.id!==rule.id));";
 if(s.split(a).length!==2)throw Error('Rules panel removal contract changed');
 s=s.replace(a,b);
 // Remove auxiliary sections from the Okestre inspector, not the rules runtime.
 // Accept upstream versions where these sections have already been removed.
 for(const title of ['Integrações e ações do sistema','Diagnóstico de execução']){
  const matches=[...s.matchAll(/<details\b[^>]*>[\s\S]*?<\/details>/g)].filter(match=>match[0].includes(title));
  if(matches.length>1||(!matches.length&&s.includes(title)))throw Error('Rules panel section contract changed: '+title);
  if(matches.length===1)s=s.replace(matches[0][0],'');
 }
 s=s.replace("import {useSyncExternalStore} from 'react';\n",'')
    .replace("import {logicDiagnostics} from './logic-diagnostics';\n",'')
    .replace('import {saveComponentRules,registerLogicAction}','import {saveComponentRules}')
    .replace(' const traces=useSyncExternalStore(logicDiagnostics.subscribe,logicDiagnostics.snapshot);\n','')
    .replace(" const [newAction,setNewAction]=useState('');\n",'');
 if(/logicDiagnostics|newAction|registerLogicAction|useSyncExternalStore/.test(s))throw Error('Unused rules panel bindings remain');
 if(!s.includes('+ Criar regra')||!s.includes("a.kind==='runAction'"))throw Error('Rules editor contract changed');
 fs.writeFileSync(f,s);
})(process.argv[2],fs,path);

(function(root,fs,path){
function patch(file,edit){const f=path.join(root,'src',file),old=fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n');const next=edit(old);if(next===old)throw Error('Preview repair contract changed: '+file);fs.writeFileSync(f,next);}
patch('ProjectLoader.tsx',s=>{
 s="import { ensureExclusiveVariantSync } from './code/generation/component-logic';\n"+s;
 const a="      // 4b. Sync built-in code components to latest templates";
 if(!s.includes(a))throw Error(a);
 return s.replace(a,`      // Repair generated variant/logic synchronization from earlier versions.
      if(role!=='viewer')for(const path of projectFS.listFiles()){
        const source=projectFS.readFile(path);
        if(!source?.includes('useRevymeLogicProps')||!source.includes('setVariant'))continue;
        try{const next=ensureExclusiveVariantSync(source);if(next!==source)projectFS.writeFile(path,next);}
        catch(err){trace.error('exclusive-selection-repair-failed',{path,error:String(err)});}
      }

`+a);
});
patch('preview-sandbox/main.tsx',s=>{
 s="import { ensureExclusiveVariantSync } from '@/code/generation/component-logic';\n"+s;
 const a="  const originalSource = projectFiles.get(filePath);";
 if(!s.includes(a))throw Error(a);
 s=s.replace(a,`  const storedSource = projectFiles.get(filePath);
  const originalSource=storedSource?.includes('useRevymeLogicProps')&&storedSource.includes('setVariant')?ensureExclusiveVariantSync(storedSource):storedSource;`);
 const anchor="const root = createRoot(document.getElementById('root')!);";
 if(!s.includes(anchor))throw Error(anchor);
 s=s.replace(anchor,`class PreviewRuntimeBoundary extends React.Component<{children:React.ReactNode},{error:Error|null}>{
  state:{error:Error|null}={error:null};
  static getDerivedStateFromError(error:Error){return {error};}
  componentDidCatch(error:Error,info:React.ErrorInfo){console.error('[preview] render failed',error,info.componentStack);}
  render(){
   if(!this.state.error)return this.props.children;
   return <main role="alert" style={{maxWidth:640,margin:'48px auto',padding:24,fontFamily:'system-ui,sans-serif',color:'var(--color-text,#202020)',background:'var(--color-surface,#fff)',border:'1px solid var(--color-border,#ddd)',borderRadius:8}}>
    <h2 style={{fontSize:18,margin:'0 0 12px'}}>Não foi possível renderizar a página</h2>
    <p style={{fontSize:13}}>O Preview encontrou um erro no código. Revise o componente indicado e abra o Preview novamente.</p>
    <pre style={{fontSize:12,whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{this.state.error.message}</pre>
    <button type="button" onClick={()=>{this.setState({error:null});}} style={{padding:'8px 12px',cursor:'pointer'}}>Tentar novamente</button>
   </main>;
  }
}
`+anchor);
 return s.replaceAll('root.render(<PreviewApp />);','root.render(<PreviewRuntimeBoundary key={generation}><PreviewApp /></PreviewRuntimeBoundary>);');
});
})(process.argv[2],fs,path);
