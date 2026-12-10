import fs from 'node:fs';
import path from 'node:path';
const workspace=fs.realpathSync(path.join(import.meta.dirname,'..'));
const root=fs.realpathSync(process.argv[2]);
if(!root.startsWith(path.join(workspace,'outputs','builder-source-')))throw Error('Invalid staging directory');
const pairs={
  "src/code/variants/connection-config.ts": [
    [
      "import { normalizeEdgeAnimation, type EdgeAnimation }",
      "import { ANY_VARIANT, MULTI_PREFIX, fromIds, fromMatches, effectiveConnections, connectionKey, remapAnimationReferences } from './interaction-reuse';\nimport { normalizeEdgeAnimation, type EdgeAnimation }"
    ],
    [
      "if(next.condition||next.from===next.to||!variants.includes(next.from)||!variants.includes(next.to)",
      "if(next.condition||next.from===next.to||!(next.from===ANY_VARIANT||fromIds(next.from).length>0&&fromIds(next.from).every(v=>variants.includes(v)&&v!==next.to))||!variants.includes(next.to)"
    ],
    [
      "  const list=[...all];if(index<0)list.push(updated);else list[index]=updated;\n  return rebuildConnections(code,list);",
      "  const list=[...all];if(index<0)list.push(updated);else list[index]=updated;\n  return rebuildConnections(code,previous?remapAnimationReferences(list,previous,updated):list);"
    ],
    [
      "  const edgeMotion=connections.some(c=>!!c.animation);",
      "  connections=effectiveConnections(connections,parseVariantConfig(code).map(v=>v.name));\n  const edgeMotion=connections.some(c=>!!c.animation||c.from===ANY_VARIANT);"
    ],
    [
      "const next = __afterDelayChain[variant];\n    if (!next) return;",
      "const next = __afterDelayChain[variant] ?? __afterDelayChain['*'];\n    if (!next || next.to===variant) return;"
    ],
    [
      "const next = chain[variant];\n    if (!next) return;",
      "const next = chain[variant] ?? chain['*'];\n    if (!next || next.to===variant) return;"
    ],
    [
      "return 'if (variant === '+JSON.stringify(c.from)+') '+body;",
      "return 'if ('+(c.from===ANY_VARIANT?'variant !== '+JSON.stringify(c.to):'variant === '+JSON.stringify(c.from))+') '+body;"
    ],
    [
      "  const remaining = all.filter(c => c.from !== variantName && c.to !== variantName && c.condition?.elseTo !== variantName);\n  if (remaining.length === all.length) return code;",
      "  const remaining = all.filter(c => c.from !== variantName && c.to !== variantName && c.condition?.elseTo !== variantName).flatMap(c=>{if(!c.from.startsWith(MULTI_PREFIX))return [c];const ids=fromIds(c.from).filter(v=>v!==variantName);return ids.length?[{...c,from:ids.length===1?ids[0]:MULTI_PREFIX+ids.map(encodeURIComponent).join(',')}]:[];});\n  if (JSON.stringify(remaining)===JSON.stringify(all)) return code;"
    ],
    [
      "  for (const c of conns) authorised.add",
      "  for (const c of effectiveConnections(conns,parseVariantConfig(code).map(v=>v.name))) authorised.add"
    ],
    [
      "/** Atomic authoring operation for a typed If/Else edge. */",
      "/** Reuse the primary variant's direct interactions atomically without replacing explicit rules. */\nexport function reusePrimaryInteractions(filePath:string,variantName?:string):boolean{\n let added=false;\n const result=modifyProjectFile(filePath,code=>{\n  const variants=parseVariantConfig(code),primary=variants.find(v=>v.isPrimary)?.name;\n  if(!primary||variantName===primary||variantName&&!variants.some(v=>v.name===variantName))return code;\n  const all=parseConnections(code),next=[...all];\n  const source=all.filter(c=>c.from===primary&&!c.condition);\n  for(const c of source){\n   const from=variantName??ANY_VARIANT;\n   if(from===c.to||next.some(x=>x.trigger===c.trigger&&(x.sourceNode??'')===(c.sourceNode??'')&&(x.from===from||variantName&&fromMatches(x.from,variantName,x.to))))continue;\n   const animation=c.animation&&!c.animation.reuse?{...c.animation,reuse:connectionKey(c)}:c.animation;\n   next.push({...c,from,animation});\n  }\n  added=next.length!==all.length;\n  return added?rebuildConnections(code,next):code;\n });\n return !!result&&added;\n}\n/** Atomic authoring operation for a typed If/Else edge. */"
    ]
  ],
  "src/editor/tools/InteractionsTool.tsx": [
    [
      "import InteractionAnimationEditor",
      "import {fromMatches,connectionKey} from '@/code/variants/interaction-reuse';\nimport {InteractionFromControl} from './InteractionAnimationEditor';\nimport InteractionAnimationEditor"
    ],
    [
      "&& c.from === currentVariant),",
      "&& fromMatches(c.from,currentVariant,c.to)),"
    ],
    [
      "<ToolSelect value={from} onChange={setFrom} options={variants} />",
      "<InteractionFromControl value={from} onChange={setFrom} variants={variants} to={to}/>"
    ],
    [
      "parseConnections, addConnection, saveDirectConnection, removeConnection, type ConnectionTrigger",
      "parseConnections, addConnection, saveDirectConnection, reusePrimaryInteractions, removeConnection, type ConnectionTrigger"
    ],
    [
      "          {connections.map((conn, i) => (",
      "          {isRoot&&allConnections.some(c=>c.from===(variants.find(v=>v.isPrimary)?.name??'default')&&!c.condition)&&<div className=\"flex flex-col gap-1 mb-2\"><button type=\"button\" className=\"text-xs text-left rounded border border-[var(--border-default)] p-2\" onClick={()=>{if(reusePrimaryInteractions(activeFile)){refresh();}else toast.error('No eligible primary interactions to reuse');}}>Reuse Primary Interactions · All Variants</button>{currentVariant!==(variants.find(v=>v.isPrimary)?.name??'default')&&<button type=\"button\" className=\"text-xs text-left rounded border border-[var(--border-default)] p-2\" onClick={()=>{if(reusePrimaryInteractions(activeFile,currentVariant)){refresh();}else toast.error('No eligible primary interactions to reuse');}}>Reuse Primary Interactions · This Variant</button>}</div>}\n          {connections.map((conn, i) => ("
    ],
    [
      "      <InteractionAnimationEditor value={animation} onChange={setAnimation}/>\n      <div className=\"flex gap-2\">",
      "      <InteractionAnimationEditor value={animation} onChange={setAnimation} excludeKey={connectionKey(conn)}/>\n      <div className=\"flex gap-2\">"
    ],
    [
      "{conn.condition?'If / Else · '+formatTrigger(conn.trigger):formatTrigger(conn.trigger)}",
      "{conn.condition?'If / Else · '+formatTrigger(conn.trigger):formatTrigger(conn.trigger)+(conn.from==='*'?' · Any Variant':conn.from.startsWith('@multi:')?' · Multiple Variants':'')}"
    ],
    [
      "  const hasRows = connections.length > 0 || eventFires.length > 0 || forwardedEvents.length > 0;",
      "  const hasRows = connections.length > 0 || eventFires.length > 0 || forwardedEvents.length > 0 || (isRoot&&allConnections.some(c=>c.from===(variants.find(v=>v.isPrimary)?.name??'default')&&!c.condition));"
    ]
  ],
  "src/editor/ui/ConnectionTypeModal.tsx": [
    [
      "import InteractionAnimationEditor from",
      "import {connectionKey} from '@/code/variants/interaction-reuse';\nimport {InteractionFromControl} from '@/editor/tools/InteractionAnimationEditor';\nimport InteractionAnimationEditor from"
    ],
    [
      "  const [target,setTarget]=useState(to);",
      "  const [target,setTarget]=useState(to);\n  const [origin,setOrigin]=useState(existing?.from??from);"
    ],
    [
      "saveDirectConnection(activeFile,{from,to,trigger,delay,sourceNode:sourceNodeId,animation},existing)",
      "saveDirectConnection(activeFile,{from:origin,to,trigger,delay,sourceNode:sourceNodeId,animation},existing)"
    ],
    [
      "conditionalMode,animation]);",
      "conditionalMode,animation,origin]);"
    ],
    [
      "        {/* Delay — plus/minus stepper",
      "        {!canvasSource&&mode==='transition'&&<ToolRow label=\"From\"><InteractionFromControl value={origin} onChange={setOrigin} variants={variants} to={to}/></ToolRow>}\n        {/* Delay — plus/minus stepper"
    ],
    [
      "<InteractionAnimationEditor value={animation} onChange={setAnimation}/>",
      "<InteractionAnimationEditor value={animation} onChange={setAnimation} excludeKey={existing?connectionKey(existing):undefined}/>"
    ]
  ]
};
const pending=[];
for(const [rel,edits] of Object.entries(pairs)){const f=path.join(root,rel);let s=fs.readFileSync(f,'utf8').replaceAll('\r\n','\n');for(const [a,b] of edits){if(!s.includes(a))throw Error('Missing contract '+rel+' '+a.slice(0,120));s=s.replaceAll(a,()=>b);}pending.push([f,s]);}
for(const [f,s] of pending)fs.writeFileSync(f,s);
fs.copyFileSync(path.join(workspace,'builder/interaction-reuse.ts'),path.join(root,'src/code/variants/interaction-reuse.ts'));
console.log('Okestre: shared animations and variant scopes');
