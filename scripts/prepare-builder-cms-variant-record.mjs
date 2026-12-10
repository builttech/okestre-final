import fs from 'node:fs';
import path from 'node:path';
const workspace=fs.realpathSync(path.join(import.meta.dirname,'..'));
const root=fs.realpathSync(process.argv[2]);
if(!root.startsWith(path.join(workspace,'outputs','builder-source-')))throw Error('Invalid staging directory');
const initialPatches={
  "src/editor/tools/QueryLoopTool.tsx": [
    [
      "import { codeAtom, selectedIdsAtom }",
      "import { isComponentFileAtom, codeAtom, selectedIdsAtom }"
    ],
    [
      "import { useNodesComputed }",
      "import { activeComponentVariantAtom, getSortedBreakpointWidths } from '@/code/stores/viewport-store';\nimport { parseVariantConfig } from '@/code/variants/variant-config';\nimport { effectiveQueryFilter, recordFromFilter, planQueryRecord } from '@/code/generation/cms-variant-record';\nimport { useNodesComputed }"
    ],
    [
      "  const cl = context?.collectionList;",
      "  const isComponent = useAtomValue(isComponentFileAtom);\n  const activeVariant = useAtomValue(activeComponentVariantAtom);\n  const code = useAtomValue(codeAtom);\n  const primary = parseVariantConfig(code).find(v=>v.isPrimary)?.name ?? 'default';\n  const variant = isComponent && activeVariant && activeVariant !== primary ? activeVariant : null;\n  const cl = context?.collectionList;"
    ],
    [
      "  const itemId = cl?.filterGroup?.filters.find(filter => filter.field === '_id' && filter.operator === 'equals')?.value ?? '';",
      "  const itemId = cl ? recordFromFilter(effectiveQueryFilter(cl,variant)) : '';\n  const overridden = !!variant && !!cl?.variantConfigs?.[variant] && 'filterGroup' in cl.variantConfigs[variant];"
    ],
    [
      "  function updateQuery(nextSingle: boolean, nextRecord: string) {",
      "  function updateQuery(nextSingle: boolean, nextRecord: string, reset=false) {"
    ],
    [
      "    const filters = (cl.filterGroup?.filters ?? []).filter(filter => filter.field !== '_id');\n    if (nextSingle && nextRecord) filters.push({ field: '_id', operator: 'equals', value: nextRecord });\n    const filterGroup: FilterGroup | undefined = filters.length\n      ? { combinator: nextSingle && nextRecord ? 'and' : cl.filterGroup?.combinator ?? 'and', filters }\n      : undefined;",
      "    if(variant && !nextSingle) return;\n    const config = planQueryRecord(cl,variant,nextRecord,reset,nextSingle);\n    const filterGroup = config.base.filterGroup ?? undefined;"
    ],
    [
      "    if (cl.responsive || cl.variantConfigs) {",
      "    if (variant || cl.responsive || cl.variantConfigs) {"
    ],
    [
      "        config: { base: { filterGroup: filterGroup ?? null, sort: cl.sort ? (Array.isArray(cl.sort) ? cl.sort : [cl.sort]) : [] }, viewport: cl.responsive ?? {}, variants: cl.variantConfigs ?? {} },",
      "        config,\n        variantArg: isComponent ? 'initialVariant' : undefined,\n        vpWidths: getSortedBreakpointWidths(),"
    ],
    [
      "      <ToolRow label=\"Content\">",
      "      <ToolRow label=\"Content\">"
    ],
    [
      "          if (cl) updateQuery(next === 'single', activeRecord);",
      "          if (cl) updateQuery(next === 'single', activeRecord);"
    ],
    [
      "        }} options={[{ value: 'list', label: 'List of records' }, { value: 'single', label: 'Single record' }]} />",
      "        }} options={[{ value: 'list', label: 'List of records', disabled: !!cl && !!variant }, { value: 'single', label: 'Single record', disabled: !!cl && !!variant && !isSingle }]} />"
    ],
    [
      "      {isSingle && <ToolRow label=\"Record\">",
      "      {isSingle && cl && isComponent && <ToolRow label=\"Record Source\"><ToolSelect ariaLabel=\"CMS record source\" value={variant ? overridden ? 'variant' : 'inherit' : 'base'} options={variant ? [{value:'inherit',label:'Inherit from Primary'},{value:'variant',label:'Variant Record'}] : [{value:'base',label:'Component Record'}]} onChange={v=>{if(variant)updateQuery(true,activeRecord,v==='inherit');}}/></ToolRow>}\n      {isSingle && <ToolRow label=\"Record\">"
    ],
    [
      "<ToolSelect value={activeRecord} onChange={next => cl ? updateQuery(true, next) : setRecord(next)} options={recordOptions} />",
      "<ToolSelect ariaLabel=\"CMS single record\" value={activeRecord} onChange={next => cl ? updateQuery(true, next) : setRecord(next)} options={recordOptions} />"
    ],
    [
      "      {!cl && <ControlActionRow",
      "      {isSingle&&overridden&&<ControlActionRow center onClick={()=>updateQuery(true,activeRecord,true)}>Reset Record Override</ControlActionRow>}\n      {variant&&cl&&<div className=\"text-[11px] text-[var(--text-secondary)]\">Record selection affects this variant only. Collection and content mode are shared.</div>}\n      {!cl && <ControlActionRow"
    ]
  ],
  "src/code/generation/cms-responsive-gen.ts": [
    [
      "import { trace }",
      "import { parseJSX, findFirstElementByDataId } from '../parsing/ast-utils';\nimport { trace }"
    ],
    [
      "function serializeDims(dims: ListConfigDims): Record<string, unknown>",
      "function serializeDims(dims: ListConfigDims,override=false): Record<string, unknown>"
    ],
    [
      "if (dims.filterGroup && dims.filterGroup.filters.length > 0)",
      "if (dims.filterGroup && (override || dims.filterGroup.filters.length > 0))"
    ],
    [
      "const s = serializeDims(v);",
      "const s = serializeDims(v,true);"
    ],
    [
      "  return insertConstIntoEnclosingFn(code, parentId, decl);",
      "  // A live variant is a local state binding, not a parameter. Insert after its declaration.\n  if(variantTok==='variant'){\n    const ast=parseJSX(code);let at=-1;\n    if(ast)findFirstElementByDataId(ast,parentId,path=>{const binding=path.scope.getBinding('variant');const statement=binding?.path.getStatementParent();if(statement?.isVariableDeclaration())at=statement.node.end??-1;});\n    if(at>=0)return code.slice(0,at)+'\\n  '+decl+code.slice(at);\n  }\n  return insertConstIntoEnclosingFn(code, parentId, decl);"
    ],
    [
      "  let arrayExprStart: number;",
      "  let arrayExprStart: number;\n  let sourceExpr=slug;"
    ],
    [
      "    arrayExprStart = applyIdx;",
      "    arrayExprStart = applyIdx;\n    const open=applyIdx+'__applyListConfig'.length;\n    const close=findMatchingParen(content,open);\n    if(close<0)return code;\n    sourceExpr=splitTopLevelArgs(content.slice(open+1,close))[0].trim();"
    ],
    [
      "    arrayExprStart = head.slugStart;",
      "    arrayExprStart = head.slugStart;\n    sourceExpr=content.slice(head.slugStart,head.slugEnd);"
    ],
    [
      "`__applyListConfig(${slug}, ${cfgVar})${excluded}${sliceSuffix}`",
      "`__applyListConfig(${sourceExpr}, ${cfgVar})${excluded}${sliceSuffix}`"
    ],
    [
      "`${slug}${excluded}${buildInlineFilterSort(cfg.base)}${sliceSuffix}`",
      "`${sourceExpr}${excluded}${buildInlineFilterSort(cfg.base)}${sliceSuffix}`"
    ]
  ],
  "src/code/parsing/parser.ts": [
    [
      "          cursor = slugArg;  // slug identifier",
      "          cursor = slugArg;  // slug identifier or localized collection\n          if (cursor?.type === 'CallExpression' && cursor.callee?.type === 'Identifier' && cursor.callee.name === 'localizeRows') cursor = cursor.arguments?.[0];"
    ],
    [
      "          cur = cur.arguments?.[0];\n        }\n        if (!cur || cur.type !== 'Identifier') return;",
      "          cur = cur.arguments?.[0];\n          if (cur?.type === 'CallExpression' && cur.callee?.type === 'Identifier' && cur.callee.name === 'localizeRows') cur = cur.arguments?.[0];\n        }\n        if (!cur || cur.type !== 'Identifier') return;"
    ]
  ],
  "src/editor/tools/CollectionListTool.tsx": [
    [
      "if (d && 'filterGroup' in d && d.filterGroup && d.filterGroup.filters.length > 0)",
      "if (d && 'filterGroup' in d && d.filterGroup)"
    ]
  ],
  "src/code/generation/cms-gen.ts": [
    [
      "    let s = applyIdx + '__applyListConfig('.length;\n    while (s < content.length && /\\s/.test(content[s])) s++;",
      "    let s = applyIdx + '__applyListConfig('.length;\n    while (s < content.length && /\\s/.test(content[s])) s++;\n    const localized = /^localizeRows\\(\\s*/.exec(content.slice(s));\n    if(localized)s+=localized[0].length;"
    ]
  ]
};
const scopePatches={
  "src/code/generation/cms-responsive-gen.ts": [
    [
      "interface ListConfigDims {\n",
      "interface ListConfigDims {\n  /** Dedicated Single Record dimension; empty string means first matching record. */\n  recordId?: string;\n"
    ],
    [
      "  return Object.keys(serializeMap(cfg.viewport)).length > 0",
      "  return cfg.base.recordId !== undefined || Object.keys(serializeMap(cfg.viewport)).length > 0"
    ],
    [
      "  const out: Record<string, unknown> = {};\n  if (dims.filterGroup",
      "  const out: Record<string, unknown> = {};\n  if (dims.recordId !== undefined) out.recordId = dims.recordId;\n  if (dims.filterGroup"
    ],
    [
      "  let out = arr;\n  if (cfg && cfg.filter)",
      "  let out = arr;\n  if (cfg && typeof cfg.recordId === 'string' && cfg.recordId) out = out.filter(function (it) { return it._id === cfg.recordId; });\n  if (cfg && cfg.filter)"
    ],
    [
      "  if (used && !hasDef) {",
      "  if (used && code.includes(HOOK_BEGIN) && !code.includes('cfg.recordId') && /(?:[\"']recordId[\"']|\\brecordId)\\s*:/.test(stripped)) {\n    return code.replace(new RegExp(`${HOOK_BEGIN}[\\\\s\\\\S]*?${HOOK_END}`), () => `${HOOK_BEGIN}\\n${HOOK_DEFINITION}\\n${HOOK_END}`);\n  }\n  if (used && !hasDef) {"
    ]
  ],
  "src/code/parsing/parser.ts": [
    [
      "    filterGroup?: import('@/shared/types').FilterGroup | null;\n    /** Parsed from `slug.sort",
      "    filterGroup?: import('@/shared/types').FilterGroup | null;\n    recordId?: string;\n    /** Parsed from `slug.sort"
    ],
    [
      "responsive?: Record<string, { filterGroup?:",
      "responsive?: Record<string, { recordId?: string; filterGroup?:"
    ],
    [
      "variantConfigs?: Record<string, { filterGroup?:",
      "variantConfigs?: Record<string, { recordId?: string; filterGroup?:"
    ],
    [
      "type RespDims = { filterGroup?:",
      "type RespDims = { recordId?: string; filterGroup?:"
    ],
    [
      "const toBaseDims = (v: any): RespDims => ({ filterGroup: v?.filter ?? null, sort: v?.sort ?? null });",
      "const toBaseDims = (v: any): RespDims => ({ filterGroup: v?.filter ?? null, sort: v?.sort ?? null, ...(typeof v?.recordId === 'string' ? { recordId: v.recordId } : {}) });"
    ],
    [
      "      const d: RespDims = {};\n      if (v && 'filter' in v)",
      "      const d: RespDims = {};\n      if (typeof v?.recordId === 'string') d.recordId = v.recordId;\n      if (v && 'filter' in v)"
    ],
    [
      "                filterGroup: parsedFilter,\n                sort: parsedSort,",
      "                filterGroup: parsedFilter,\n                ...(responsiveCfg?.base.recordId !== undefined ? {recordId: responsiveCfg.base.recordId} : {}),\n                sort: parsedSort,"
    ]
  ],
  "src/canvas/Renderer.ts": [
    [
      "type ListOverride = { filterGroup?:",
      "type ListOverride = { recordId?: string; filterGroup?:"
    ],
    [
      "    filterGroup?: FilterGroup | null; sort?: SortConfig | SortConfig[] | null;\n    limit?: number",
      "    recordId?: string; filterGroup?: FilterGroup | null; sort?: SortConfig | SortConfig[] | null;\n    limit?: number"
    ],
    [
      "  let filterGroup = cfg.filterGroup ?? null;\n  let sort:",
      "  let filterGroup = cfg.filterGroup ?? null;\n  let recordId = cfg.recordId;\n  let sort:"
    ],
    [
      "if (ov) { if (ov.filterGroup !== undefined) filterGroup = ov.filterGroup; if (ov.sort !== undefined) sort = ov.sort; }",
      "if (ov) { if (ov.recordId !== undefined) recordId = ov.recordId; if (ov.filterGroup !== undefined) filterGroup = ov.filterGroup; if (ov.sort !== undefined) sort = ov.sort; }"
    ],
    [
      "    const ov = cfg.variantConfigs[variantName];\n    if (ov.filterGroup",
      "    const ov = cfg.variantConfigs[variantName];\n    if (ov.recordId !== undefined) recordId = ov.recordId;\n    if (ov.filterGroup"
    ],
    [
      "  if (filterGroup && filterGroup.filters.length > 0) {\n    const { combinator, filters } = filterGroup;",
      "  if (recordId) data = data.filter(item => item._id === recordId);\n  if (filterGroup && filterGroup.filters.length > 0) {\n    const { combinator, filters } = filterGroup;"
    ]
  ],
  "src/editor/tools/CollectionListTool.tsx": [
    [
      "type Dims = { filterGroup?:",
      "type Dims = { recordId?: string; filterGroup?:"
    ],
    [
      "      baseFilterGroup={baseFilterGroup}\n      baseSort",
      "      baseFilterGroup={baseFilterGroup}\n      baseRecordId={cl.recordId}\n      baseSort"
    ],
    [
      "  baseFilterGroup: FilterGroup | null;\n  baseSort:",
      "  baseFilterGroup: FilterGroup | null;\n  baseRecordId?: string;\n  baseSort:"
    ],
    [
      "vpWidths, baseFilterGroup, baseSort, responsive, variantConfigs, initialFilters",
      "vpWidths, baseFilterGroup, baseRecordId, baseSort, responsive, variantConfigs, initialFilters"
    ],
    [
      "    const out: Dims = {};\n    if (d && 'filterGroup'",
      "    const out: Dims = {};\n    if (d?.recordId !== undefined) out.recordId = d.recordId;\n    if (d && 'filterGroup'"
    ],
    [
      "const anyOverrides = Object.keys(resp).length > 0 || Object.keys(vars).length > 0;",
      "const anyOverrides = baseRecordId !== undefined || Object.keys(resp).length > 0 || Object.keys(vars).length > 0;"
    ],
    [
      "const wasUpgraded = (!!responsive",
      "const wasUpgraded = baseRecordId !== undefined || (!!responsive"
    ],
    [
      "base: { filterGroup: nextBaseFilter, sort: nextBaseSort },",
      "base: { filterGroup: nextBaseFilter, sort: nextBaseSort, ...(baseRecordId !== undefined ? { recordId: baseRecordId } : {}) },"
    ],
    [
      "variantArg, vpWidths, responsive, variantConfigs]);",
      "variantArg, vpWidths, responsive, variantConfigs, baseRecordId]);"
    ]
  ],
  "src/editor/tools/QueryLoopTool.tsx": [
    [
      "import { effectiveQueryFilter, recordFromFilter, planQueryRecord }",
      "import { effectiveQueryRecord, hasRecordOverride, planQueryRecord }"
    ],
    [
      "const itemId = cl ? recordFromFilter(effectiveQueryFilter(cl,variant)) : '';\n  const overridden = !!variant && !!cl?.variantConfigs?.[variant] && 'filterGroup' in cl.variantConfigs[variant];",
      "const itemId = cl ? effectiveQueryRecord(cl,variant) : '';\n  const overridden = !!cl && hasRecordOverride(cl,variant);"
    ],
    [
      "if(variant && !nextSingle) return;",
      "if(variant && (!nextSingle || !isSingle)) return;"
    ],
    [
      "if (variant || cl.responsive || cl.variantConfigs) {",
      "if (variant || cl.responsive || cl.variantConfigs || config.base.recordId !== undefined) {"
    ],
    [
      "{cl ? context?.id===node.id ? <ToolRow label=\"Collection\">",
      "{cl ? context?.id===node.id && !variant ? <ToolRow label=\"Collection\">"
    ]
  ]
};
const patches=process.argv.includes('--scope-only')?scopePatches:Object.fromEntries([...new Set([...Object.keys(initialPatches),...Object.keys(scopePatches)])].map(rel=>[rel,[...(initialPatches[rel]??[]),...(scopePatches[rel]??[])]]));
const pending=[];
for(const [rel,edits] of Object.entries(patches)){const f=path.join(root,rel);let s=fs.readFileSync(f,'utf8').replaceAll('\r\n','\n');for(const [a,b] of edits){if(a===b)continue;let at=s.indexOf(a);if(at<0)throw Error('Missing contract '+rel+' '+a.slice(0,100));s=s.slice(0,at)+b+s.slice(at+a.length);}pending.push([f,s]);}
for(const [f,s] of pending)fs.writeFileSync(f,s);
for(const file of ['cms-variant-record.ts','cms-variant-record.test.tsx'])fs.copyFileSync(path.join(workspace,'builder',file),path.join(root,'src/code/generation',file));
