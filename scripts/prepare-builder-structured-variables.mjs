import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(process.argv[2]);
const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function patch(file, transform) {
  const full = path.join(root, 'src', file);
  const source = fs.readFileSync(full, 'utf8').replace(/\r\n/g, '\n');
  const next = transform(source);
  if (next === source) throw Error('Structured variables: no change in ' + file);
  fs.writeFileSync(full, next);
}
function replace(s, a, b) {
  if (s.split(a).length !== 2) throw Error('Structured variables: expected unique anchor: ' + a);
  return s.replace(a, () => b);
}
for (const [source, target] of [
  ['structured-variables.ts', 'code/features/structured-variables.ts'],
  ['structured-instance-sizing.ts', 'canvas/structured-instance-sizing.ts'],
  ['structured-instance-sizing.test.ts', 'canvas/structured-instance-sizing.test.ts'],
  ['structured-variables.test.tsx', 'code/features/structured-variables.test.tsx'],
  ['StructuredVariableEditor.tsx', 'editor/controls/StructuredVariableEditor.tsx'],
  ['StructuredVariableConfig.tsx', 'editor/controls/StructuredVariableConfig.tsx'],
]) fs.copyFileSync(path.join(workspace, 'builder', source), path.join(root, 'src', target));

patch('editor/controls/variable-types.ts', s => {
  s = replace(s, "| 'componentCursor' | 'icon' | 'nativeIcon';", "| 'componentCursor' | 'icon' | 'nativeIcon' | 'group' | 'repeater';");
  s = replace(s, "type LiteralKind = 'string' | 'number' | 'boolean';", "type LiteralKind = 'string' | 'number' | 'boolean' | 'json';");
  return replace(s, 'export const VARIABLE_TYPES: VariableTypeDef[] = [', `export const VARIABLE_TYPES: VariableTypeDef[] = [
  { id: 'group', label: 'Grupo', iconKey: 'option', literalKind: 'json', defaultValue: '{}', editor: 'text' },
  { id: 'repeater', label: 'Repetidor', iconKey: 'option', literalKind: 'json', defaultValue: '[]', editor: 'text' },`);
});
patch('code/features/variable-ops.ts', s => {
  s = "import { readStaticData } from './structured-variables';\n" + s;
  s = replace(s, "  literalKind: 'string' | 'number' | 'boolean',\n  defaultValue: string,", "  literalKind: 'string' | 'number' | 'boolean' | 'json',\n  defaultValue: string,");
  s = replace(s, "  let defaultExpr: t.Expression;\n  if (literalKind === 'number')", "  let defaultExpr: t.Expression;\n  if (literalKind === 'json') { defaultExpr = t.valueToNode(readStaticData(defaultValue)); }\n  else if (literalKind === 'number')");
  s = replace(s, "literalKind: 'string' | 'number' | 'boolean' | 'identifier' = 'string',", "literalKind: 'string' | 'number' | 'boolean' | 'identifier' | 'json' = 'string',");
  return replace(s, "  const makeLit = (): t.Expression => {", "  const makeLit = (): t.Expression => {\n    if (literalKind === 'json') return t.valueToNode(readStaticData(newDefault));");
});
patch('code/mutation/mutation-queue.ts', s => {
  s = replace(s, "type: 'createTypedVariable'; name: string; varType: string; literalKind: 'string' | 'number' | 'boolean';", "type: 'createTypedVariable'; name: string; varType: string; literalKind: 'string' | 'number' | 'boolean' | 'json';");
  return replace(s, "type: 'setComponentPropDefault'; propName: string; newDefault: string; literalKind?: 'string' | 'number' | 'boolean'", "type: 'setComponentPropDefault'; propName: string; newDefault: string; literalKind?: 'string' | 'number' | 'boolean' | 'json'");
});
patch('code/components/component-registry.ts', s => {
  s = "import { readStaticData } from '../features/structured-variables';\n" + s;
  return replace(s, '    props.push({ name, defaultValue });', `    if (defaultValue === null && /^[\\[{]/.test(valueStr)) {
      try { defaultValue = JSON.stringify(readStaticData(valueStr)); } catch { /* dynamic defaults stay unresolved */ }
    }
    props.push({ name, defaultValue });`);
});
patch('editor/ui/VariableModal.tsx', s => {
  s = "import StructuredVariableConfig from '@/editor/controls/StructuredVariableConfig';\n" + s;
  s = replace(s, '  const renderDefaultValueControl = (value: string, onChange: (v: string) => void) => {', `  const renderDefaultValueControl = (value: string, onChange: (v: string) => void) => {
    if ((activeTypeDef?.id === 'group' || activeTypeDef?.id === 'repeater') && selectedVar && isComponent) return <StructuredVariableConfig key={selectedVar} code={componentCode} file={activeFile} name={selectedVar} kind={activeTypeDef.id} value={value} onChange={onChange} />;`);
  // Structured values are component contracts, not page scalar variables.
  s = replace(s, '    setPickerOpen(false);\n    // Prop IDENTIFIER:', "    if ((type.id === 'group' || type.id === 'repeater') && !isComponent) return;\n    setPickerOpen(false);\n    // Prop IDENTIFIER:");
  s = replace(s, '  }, [existingVars]);\n\n  // ─── Per-row', '  }, [existingVars, isComponent]);\n\n  // ─── Per-row');
  return s;
});
patch('editor/tools/ComponentPropsTool.tsx', s => {
  s = "import StructuredVariableEditor from '@/editor/controls/StructuredVariableEditor';\nimport { readStructuredSchemas, structuredHiddenScalarProps, structuredValue, setStructuredInstanceProp } from '@/code/features/structured-variables';\n" + s;
  s = replace(s, '  const visibleProps = componentInfo.props.filter(', '  const hiddenStructuredScalars = structuredHiddenScalarProps(masterCode);\n  const visibleProps = componentInfo.props.filter(');
  s = replace(s, '      && isVariableAppliedInCode(p.name, masterCode),', '      && !hiddenStructuredScalars.has(p.name) && (readStructuredSchemas(masterCode)[p.name] || isVariableAppliedInCode(p.name, masterCode)),');
  s = replace(s, '    const coercedValue = useExpression', "    const coercedValue = propVarType === 'group' || propVarType === 'repeater' ? structuredValue(value, propVarType) : useExpression");
  s = replace(s, '            {Object.entries(componentControls).map(([propName, controlDef]) => {', `            {Object.entries(readStructuredSchemas(masterCode)).map(([name, schema]) => {
              const prop = componentInfo.props.find(p => p.name === name);
              if (!prop) return null;
              const value = pendingProps[name] ?? previewValues[name] ?? (isReplica ? responsiveOverrides.get(name) : undefined) ?? resolveVariantBranchDisplay(currentValues.get(name)) ?? prop.defaultValue ?? (schema.kind === 'group' ? '{}' : '[]');
              return <div key={selectedId + ':' + name} className="flex flex-col gap-2"><span className="text-xs">{prop.label || name}</span><StructuredVariableEditor schema={schema} value={value} onChange={next => handlePropChange(name, next, prop.defaultValue)} /></div>;
            })}
            {Object.entries(componentControls).map(([propName, controlDef]) => {`);
  s = replace(s, "    if (controlDef?.type === 'objectList') {", "    if (propVarType === 'group' || propVarType === 'repeater') {\n      try { writeValue = JSON.stringify(structuredValue(value, propVarType)); writeUseExpr = true; } catch { return; }\n    }\n    if (controlDef?.type === 'objectList') {");
  s = replace(s, '    pendingCommitsRef.current.set(propName, () => {', `    pendingCommitsRef.current.set(propName, () => {
      if (propVarType === 'group' || propVarType === 'repeater') {
        modifyProjectFile(activeFile, current => isReplica
          ? setResponsiveBindingOverride(current, selectedId, componentInfo.name, vpWidth, propName, { kind: 'literal', value: structuredValue(writeValue, propVarType) })
          : setStructuredInstanceProp(current, selectedId, propName, writeValue, isComponentFilePath(activeFile) ? activeComponentVariant || 'default' : null, defaultValue || (propVarType === 'group' ? '{}' : '[]')));
        return;
      }`);
  s = replace(s, '              if (prop.varType === \'section\') {', `              if (prop.varType === 'group' || prop.varType === 'repeater') {
                const schema = readStructuredSchemas(masterCode)[prop.name];
                return schema ? <div key={selectedId + ':' + prop.name} className="px-3 py-2 flex flex-col gap-2"><span className="text-xs">{prop.label || prop.name}</span><StructuredVariableEditor schema={schema} value={propValue || prop.defaultValue || (prop.varType === 'group' ? '{}' : '[]')} onChange={value => handlePropChange(prop.name, value, prop.defaultValue)} /></div> : null;
              }
              if (prop.varType === 'section') {`);
  return s;
});
patch('code/components/instance-conditional-prop.ts', s => {
  s = "import { parseStructuredConditional } from '../features/structured-variables';\n" + s;
  return replace(s, 'export function parseConditionalPropExpression(expr: string): ConditionalPropMap | null {', 'export function parseConditionalPropExpression(expr: string): ConditionalPropMap | null {\n  const structured = parseStructuredConditional(expr);\n  if (structured) return structured;');
});
patch('code/components/instance-prop-overrides.ts', s => {
  s = replace(s, "| { kind: 'literal'; value: string | number | boolean }", "| { kind: 'literal'; value: string | number | boolean | Record<string, unknown> | unknown[] }");
  return replace(s, "result.set(prop, v.kind === 'field' ? v.expr : String(v.value));", "result.set(prop, v.kind === 'field' ? v.expr : typeof v.value === 'object' ? JSON.stringify(v.value) : String(v.value));");
});
patch('code/parsing/project-parser.ts', s => {
  s = "import { readStructuredSchemas } from '../features/structured-variables';\n" + s;
  return replace(s, 'const isLiveCodeComponent = componentCode ? hasComponentControls(componentCode) : false;', 'const isStructured = !!componentCode && Object.keys(readStructuredSchemas(componentCode)).length > 0;\n          const isLiveCodeComponent = componentCode ? hasComponentControls(componentCode) || isStructured : false;\n          if (isStructured) node.isStructuredComponent = true;');
});
patch('code/parsing/parser.ts', s => {
  s = "import { materializeStructuredForCanvas } from '../features/structured-variables';\n" + s;
  s = replace(s, '  isCodeComponent?: boolean;', '  isStructuredComponent?: boolean;\n  isCodeComponent?: boolean;');
  return replace(s, 'export function parseJSXToNodes(code: string, propOverrides?: Record<string, string>): Map<string, CanvasNode> {', 'export function parseJSXToNodes(code: string, propOverrides?: Record<string, string>): Map<string, CanvasNode> {\n  code = materializeStructuredForCanvas(code, propOverrides);');
});
patch('canvas/CodeComponentHost.tsx', s => {
  s = "import { readStructuredSchemas } from '@/code/features/structured-variables';\n" + s;
  s = replace(s, '  return props;', `  const structured = Object.keys(readStructuredSchemas(node.componentFile ? projectFS.readFile(node.componentFile) ?? '' : ''));
  if (structured.length) {
    props.__structuredProps = structured;
    for (const name of structured) if (typeof props[name] === 'string') { try { props[name] = JSON.parse(props[name]); } catch { /* retain dynamic expressions */ } }
  }
  return props;`);
  return replace(s, '[targetVariant]: String(v)', "[targetVariant]: typeof v === 'object' ? JSON.stringify(v) : String(v)");
});
patch('canvas-sandbox/sandbox-code-host.ts', s => {
  s = replace(s, '  if (!vs && !vp) return props;', '  if (!vs && !vp && !props.__structuredProps) return props;');
  s = replace(s, 'const { __variantStyles, __variantProps, __parentVariant, __parentVariantMap, __parentVariantBp, ...rest } = props;', 'const { __variantStyles, __variantProps, __parentVariant, __parentVariantMap, __parentVariantBp, __structuredProps, ...rest } = props;');
  return replace(s, '  return rest;', `  if (Array.isArray(__structuredProps)) for (const name of __structuredProps) {
    if (typeof rest[name] === 'string') { try { rest[name] = JSON.parse(rest[name]); } catch { /* unresolved binding */ } }
  }
  return rest;`);
});
// Re-apply bindings after ordinary property/variant edits, and normalize
// existing authored components when rendered without changing stored files.
patch('code/mutation/mutation-queue.ts', s => {
  s = "import { normalizeStructuredComponent } from '../features/structured-variables';\n" + s;
  s = replace(s, 'export function syncImports(code: string): string {', 'export function syncImports(code: string): string {\n  code = normalizeStructuredComponent(code);');
  s = replace(s, 'return pruneUnusedProjectImports(code);', 'return normalizeStructuredComponent(pruneUnusedProjectImports(code));');
  return replace(s, 'return pruneUnusedProjectImports(newImportBlock + body);', 'return normalizeStructuredComponent(pruneUnusedProjectImports(newImportBlock + body));');
});
patch('canvas/code-component-runtime.ts', s => {
  s = "import { normalizeStructuredComponent } from '@/code/features/structured-variables';\n" + s;
  return replace(s, '    code=unpacked.code;', '    code=normalizeStructuredComponent(unpacked.code);');
});
// Structured instances use a live React root rather than the expanded design
// tree. Keep their canvas wrapper intrinsic when the authored width is Auto.
patch('canvas/Renderer.ts', s => {
  s = "import { structuredInstanceContainerStyles } from './structured-instance-sizing';\n" + s;
  s = replace(s, '    const resolvedContainerStyles = {', '    let resolvedContainerStyles = {');
  s = replace(s, '    for (const [key, value] of Object.entries(resolvedContainerStyles)) {', '    if (node.isStructuredComponent) resolvedContainerStyles = structuredInstanceContainerStyles(el, resolvedContainerStyles);\n    for (const [key, value] of Object.entries(resolvedContainerStyles)) {');
  s = replace(s, '    const containerStyles = {', '    let containerStyles = {');
  return replace(s, '    for (const [key, value] of Object.entries(containerStyles)) {', '    if (node.isStructuredComponent) containerStyles = structuredInstanceContainerStyles(el, containerStyles);\n    for (const [key, value] of Object.entries(containerStyles)) {');
});
patch('canvas-sandbox/sandbox-code-host.ts', s => {
  s = replace(s, 'export function reconcileCodeDimensions(props: Record<string, any>, style: CSSStyleDeclaration): Record<string, any> {', 'export function reconcileCodeDimensions(props: Record<string, any>, style: CSSStyleDeclaration, inheritWidth = false): Record<string, any> {');
  s = replace(s, "    const actual = style[axis];", "    if (axis === 'width' && inheritWidth) { if (next.width != null) { delete next.width; changed = true; } continue; }\n    const actual = style[axis];");
  s = replace(s, 'containerVpWidth), container.style);', "containerVpWidth), container.style, container.getAttribute('data-structured-width') === 'inherit');");
  return replace(s, 'entry.vpWidth), entry.container.style);', "entry.vpWidth), entry.container.style, entry.container.getAttribute('data-structured-width') === 'inherit');");
});
console.log('Grupo e Repetidor preparados.');
