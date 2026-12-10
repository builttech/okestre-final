import fs from 'node:fs';
import path from 'node:path';
const workspace=fs.realpathSync(path.join(import.meta.dirname,'..'));
const root=fs.realpathSync(process.argv[2]);
if(!root.startsWith(path.join(workspace,'outputs','builder-source-')))throw Error('Invalid staging directory');
const replacements={
  "src/code/variants/connection-config.ts": [
    [
      "import { ensureExclusiveVariantSync }",
      "import { normalizeEdgeAnimation, type EdgeAnimation } from './interaction-animation';\nimport { installEdgeMotion, stripEdgeMotion, playbackLiteral } from './interaction-animation-codegen';\nimport { ensureExclusiveVariantSync }"
    ],
    [
      "  condition?: VariantCondition;",
      "  animation?: EdgeAnimation; // per-connection timing and entry effects\n  condition?: VariantCondition;"
    ],
    [
      "if (/\\bcondition\\s*:|\"condition\"\\s*:/.test(match[1]))",
      "if (/\\b(?:condition|animation)\\s*:|\"(?:condition|animation)\"\\s*:/.test(match[1]))"
    ],
    [
      "    if (c.delay) parts.push(`delay: ${c.delay}`);",
      "    if (c.delay) parts.push(`delay: ${c.delay}`);\n    if (c.animation) parts.push('animation: '+JSON.stringify(normalizeEdgeAnimation(c.animation)));"
    ],
    [
      "/** Atomic authoring operation for a typed If/Else edge. */",
      "/** Save a direct edge in one project mutation; failed validation never removes the old edge. */\nexport function saveDirectConnection(filePath:string,next:Connection,previous?:Connection):boolean{\n const identity=(a:Connection,b:Connection)=>a.from===b.from&&a.to===b.to&&a.trigger===b.trigger&&(a.sourceNode??null)===(b.sourceNode??null);\n const written=modifyProjectFile(filePath,code=>{\n  const variants=parseVariantConfig(code).map(v=>v.name);\n  if(next.condition||next.from===next.to||!variants.includes(next.from)||!variants.includes(next.to)||!['click','clickStart','mouseEnter','mouseLeave','inView','afterDelay','focus','blur'].includes(next.trigger)||!Number.isFinite(next.delay??0)||(next.delay??0)<0||(next.delay??0)>1000)throw Error('Invalid transition');\n  const all=parseConnections(code);\n  const index=previous?all.findIndex(c=>identity(c,previous)&&!c.condition):-1;\n  if(previous&&index<0)throw Error('Connection changed');\n  if(all.some((c,i)=>i!==index&&c.from===next.from&&c.trigger===next.trigger&&(c.sourceNode??null)===(next.sourceNode??null)))throw Error('Trigger already connected');\n  const updated={...next,animation:normalizeEdgeAnimation(next.animation)};\n  const list=[...all];if(index<0)list.push(updated);else list[index]=updated;\n  return rebuildConnections(code,list);\n });\n if(!written)return false;\n ensureChildComponentsForward(filePath,[next]);\n return parseConnections(projectFS.readFile(filePath)??'').some(c=>identity(c,next)&&!c.condition&&JSON.stringify(c.animation)===JSON.stringify(normalizeEdgeAnimation(next.animation)));\n}\n\n/** Atomic authoring operation for a typed If/Else edge. */"
    ],
    [
      "    return rebuildConnections(code,[...remaining.filter(c=>!ownsTrigger(c)),next]);",
      "    return rebuildConnections(code,[...remaining.filter(c=>!ownsTrigger(c)),{...next,animation:normalizeEdgeAnimation(next.animation)}]);"
    ],
    [
      "  code=stripLocalState(code).replace(",
      "  code=stripEdgeMotion(stripLocalState(code)).replace("
    ],
    [
      "  code=stripLocalState(code);\n  if (connections.length === 0)",
      "  code=stripEdgeMotion(stripLocalState(code));\n  const edgeMotion=connections.some(c=>!!c.animation);\n  if (connections.length === 0)"
    ],
    [
      "`    '${c.from}': { to: '${c.to}', delay: ${(c.delay ?? 0) * 1000} }`",
      "`    '${c.from}': { to: '${c.to}', delay: ${(c.delay ?? 0) * 1000}${edgeMotion?', spec: '+playbackLiteral(c.animation,c.sourceNode):''} }`"
    ],
    [
      "Record<string, { to: string; delay: number }> = {",
      "Record<string, { to: string; delay: number${edgeMotion?'; spec: any':''} }> = {"
    ],
    [
      "const timer = setTimeout(() => setVariant(next.to), next.delay);",
      "const timer = setTimeout(() => ${edgeMotion?'__okestreGo(next.to, next.spec)':'setVariant(next.to)'}, next.delay);"
    ],
    [
      "const handler = buildTriggerHandler(trigger, conns);",
      "const handler = buildTriggerHandler(trigger, conns, edgeMotion);"
    ],
    [
      "  return ensureExclusiveVariantSync(ensureInitialVariantParam(result));",
      "  if(edgeMotion)result=installEdgeMotion(result);\n  return ensureExclusiveVariantSync(ensureInitialVariantParam(result));"
    ],
    [
      "function buildTriggerHandler(trigger: ConnectionTrigger, conns: Connection[]): string {\n  if (trigger === 'inView') return '() => setIsInView(true)';",
      "function buildTriggerHandler(trigger: ConnectionTrigger, conns: Connection[], edgeMotion=false): string {\n  if (trigger === 'inView') return '() => setIsInView(true)';\n  if(edgeMotion){\n    const branches=conns.map(c=>{\n      const spec=playbackLiteral(c.animation,c.sourceNode);\n      const delay=Math.round((c.delay??0)*1000);\n      const body=c.condition?.actions?.length\n        ? statefulBranch(c.condition,c.to).replace('setVariant(__target)','__okestreGo(__target, '+spec+', '+delay+')')\n        : '{ const _n = '+(c.condition?'('+conditionExpression(c.condition)+') ? '+JSON.stringify(c.to)+' : '+(c.condition.elseTo?JSON.stringify(c.condition.elseTo):'null'):JSON.stringify(c.to))+'; if (_n) __okestreGo(_n, '+spec+', '+delay+'); return; }';\n      return 'if (variant === '+JSON.stringify(c.from)+') '+body;\n    }).join(' ');\n    return (trigger==='blur'?'(event: React.FocusEvent<HTMLElement>) => { if (event.currentTarget.contains(event.relatedTarget as Node)) return; ':'() => { ')+branches+' }';\n  }"
    ]
  ],
  "src/editor/tools/InteractionsTool.tsx": [
    [
      "import ConnectionTypeModal",
      "import InteractionAnimationEditor from './InteractionAnimationEditor';\nimport type { EdgeAnimation } from '@/code/variants/interaction-animation';\nimport ConnectionTypeModal"
    ],
    [
      "parseConnections, addConnection, removeConnection, type ConnectionTrigger",
      "parseConnections, addConnection, saveDirectConnection, removeConnection, type ConnectionTrigger"
    ],
    [
      "  const handleAdd = useCallback((trigger: ConnectionTrigger, from: string, to: string, delay: number) => { addConnection(activeFile, from, to, trigger, delay || undefined, selectedId); refresh(); setAddOpen(false); }, [activeFile, refresh, selectedId]);",
      "  const handleAdd = useCallback((trigger: ConnectionTrigger, from: string, to: string, delay: number, animation?:EdgeAnimation) => { try{if(!saveDirectConnection(activeFile,{from,to,trigger,delay:delay||undefined,sourceNode:selectedId,animation}))throw Error('Unable to save interaction'); refresh();setAddOpen(false);}catch(e){toast.error(String(e));} }, [activeFile, refresh, selectedId]);"
    ],
    [
      "  const handleUpdate = useCallback((oldConn: Connection, t: ConnectionTrigger, f: string, to: string, d: number) => { removeConnection(activeFile, oldConn.from, oldConn.to, { trigger: oldConn.trigger, sourceNode: oldConn.sourceNode ?? null }); addConnection(activeFile, f, to, t, d || undefined, oldConn.sourceNode ?? selectedId); refresh(); }, [activeFile, refresh, selectedId]);",
      "  const handleUpdate = useCallback((oldConn: Connection, t: ConnectionTrigger, f: string, to: string, d: number, animation?:EdgeAnimation) => {try{if(!saveDirectConnection(activeFile,{from:f,to,trigger:t,delay:d||undefined,sourceNode:oldConn.sourceNode,animation},oldConn))throw Error('Unable to update interaction');refresh();setEditIdx(null);}catch(e){toast.error(String(e));}}, [activeFile, refresh]);"
    ],
    [
      "anchorRef={{ current: connRefs.current.get(editIdx) ?? null } as React.RefObject<HTMLElement>} width={240}>",
      "anchorRef={{ current: connRefs.current.get(editIdx) ?? null } as React.RefObject<HTMLElement>} width={320}>"
    ],
    [
      "onUpdate={(t, f, to, d) => { handleUpdate(connections[editIdx!], t, f, to, d); setEditIdx(null); }}",
      "onUpdate={(t, f, to, d, animation) => handleUpdate(connections[editIdx!], t, f, to, d, animation)}"
    ],
    [
      "title=\"Add Interaction\" anchorRef={addBtnRef as React.RefObject<HTMLElement>} width={240}>\n        <AddInteractionForm",
      "title=\"Add Interaction\" anchorRef={addBtnRef as React.RefObject<HTMLElement>} width={320}>\n        <AddInteractionForm"
    ],
    [
      "onUpdate: (trigger: ConnectionTrigger, from: string, to: string, delay: number) => void;",
      "onUpdate: (trigger: ConnectionTrigger, from: string, to: string, delay: number, animation?:EdgeAnimation) => void;"
    ],
    [
      "const [delay, setDelay] = useState<number>(conn.delay ?? 0);",
      "const [delay, setDelay] = useState<number>(conn.delay ?? 0);\n  const [animation,setAnimation]=useState<EdgeAnimation|undefined>(conn.animation);"
    ],
    [
      "const connSig = `${conn.trigger}|${conn.from}|${conn.to}|${conn.delay ?? 0}`;",
      "const connSig = JSON.stringify(conn);"
    ],
    [
      "setTrigger(conn.trigger); setFrom(conn.from); setTo(conn.to); setDelay(conn.delay ?? 0);",
      "setTrigger(conn.trigger); setFrom(conn.from); setTo(conn.to); setDelay(conn.delay ?? 0);setAnimation(conn.animation);"
    ],
    [
      "      <div className=\"flex gap-2\">\n        <button\n          onClick={onRemove}",
      "      <InteractionAnimationEditor value={animation} onChange={setAnimation}/>\n      <div className=\"flex gap-2\">\n        <button\n          onClick={onRemove}"
    ],
    [
      "onClick={() => onUpdate(trigger, from, to, delay)}",
      "onClick={() => onUpdate(trigger, from, to, delay, animation)}"
    ],
    [
      "onAdd: (trigger: ConnectionTrigger, from: string, to: string, delay: number) => void;",
      "onAdd: (trigger: ConnectionTrigger, from: string, to: string, delay: number, animation?:EdgeAnimation) => void;"
    ],
    [
      "const [delay, setDelay] = useState<number>(0);",
      "const [delay, setDelay] = useState<number>(0);\n  const [animation,setAnimation]=useState<EdgeAnimation|undefined>();"
    ],
    [
      "      <button\n        onClick={() => onAdd(trigger, from, to, delay)}",
      "      <InteractionAnimationEditor value={animation} onChange={setAnimation}/>\n      <button\n        onClick={() => onAdd(trigger, from, to, delay, animation)}"
    ]
  ],
  "src/editor/ui/ConnectionTypeModal.tsx": [
    [
      "import { parseComponentInfoFromSource }",
      "import InteractionAnimationEditor from '@/editor/tools/InteractionAnimationEditor';\nimport type { EdgeAnimation } from '@/code/variants/interaction-animation';\nimport { parseComponentInfoFromSource }"
    ],
    [
      "addConnection, parseConnections, saveConditionalConnection",
      "addConnection, parseConnections, saveDirectConnection, saveConditionalConnection"
    ],
    [
      "const [delay, setDelay] = useState(existing?.delay??0);",
      "const [delay, setDelay] = useState(existing?.delay??0);\n  const [animation,setAnimation]=useState<EdgeAnimation|undefined>(existing?.animation);"
    ],
    [
      "{from,to:destination,trigger,sourceNode:sourceNodeId,condition}",
      "{from,to:destination,trigger,sourceNode:sourceNodeId,condition,animation:mode==='state'?undefined:animation}"
    ],
    [
      "      addConnection(activeFile, from, to, trigger, delay, sourceNodeId);",
      "      try{if(!saveDirectConnection(activeFile,{from,to,trigger,delay,sourceNode:sourceNodeId,animation},existing)){setError('Unable to save interaction.');return;}}catch(e){setError(String(e));return;}"
    ],
    [
      "destination, conditionalMode]);",
      "destination, conditionalMode,animation]);"
    ],
    [
      "const width=conditionalMode?340:244;",
      "const width=conditionalMode?360:320;"
    ],
    [
      "        {error&&<p role=\"alert\"",
      "        {!canvasSource&&mode!=='state'&&<InteractionAnimationEditor value={animation} onChange={setAnimation}/>}\n        {error&&<p role=\"alert\""
    ],
    [
      "const top = Math.max(8,Math.min(position.y, window.innerHeight - (conditionalMode?Math.min(720,creating?650:520+actions.length*90):300)));",
      "const top = Math.max(8,Math.min(position.y, window.innerHeight - (animation?Math.min(880,window.innerHeight-16):conditionalMode?Math.min(720,creating?650:520+actions.length*90):300)));"
    ],
    [
      "width, maxHeight: \"calc(100vh - 16px)\", overflowY:\"auto\",",
      "width, maxHeight: `calc(100vh - ${top+8}px)`, overflowY:\"auto\","
    ]
  ],
  "src/code/generation/generator-motion-transition.ts": [
    [
      "import { trace }",
      "import { hasEdgeMotionWrapper, unwrapEdgeMotion, wrapEdgeMotionRoot } from '../variants/interaction-animation-codegen';\nimport { trace }"
    ],
    [
      "  trace.fn('generator.updateMotionConfigTransition', { transition, varRef });",
      "  if(hasEdgeMotionWrapper(code))return wrapEdgeMotionRoot(updateMotionConfigTransition(unwrapEdgeMotion(code),transition,varRef));\n  trace.fn('generator.updateMotionConfigTransition', { transition, varRef });"
    ]
  ]
};
const changes=[];
for(const [rel,pairs] of Object.entries(replacements)){
 const file=path.join(root,rel);let s=fs.readFileSync(file,'utf8').replaceAll('\r\n','\n');
 for(const [a,b] of pairs){const count=s.split(a).length-1;if(!count||count>1&&!['`    \'${c.from}\':','Record<string, { to: string; delay: number }> = {','const timer = setTimeout(() => setVariant(next.to), next.delay);'].some(x=>a.startsWith(x)))throw Error('Interaction contract changed: '+rel+' '+a.slice(0,150)+' count='+count);s=s.replaceAll(a,()=>b);}
 changes.push([file,s]);
}
for(const [from,to] of [['interaction-content-runtime.ts','src/code/variants/interaction-content-runtime.ts'],['interaction-animation.ts','src/code/variants/interaction-animation.ts'],['interaction-animation-codegen.ts','src/code/variants/interaction-animation-codegen.ts'],['InteractionAnimationEditor.tsx','src/editor/tools/InteractionAnimationEditor.tsx']])changes.push([path.join(root,to),fs.readFileSync(path.join(workspace,'builder',from),'utf8')]);
for(const [file,s] of changes)fs.writeFileSync(file,s);
console.log('Okestre: per-edge animation prepared');
