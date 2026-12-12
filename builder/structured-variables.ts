import * as t from '@babel/types';
import generate from '@babel/generator';
import { parseExpression } from '@babel/parser';
import { parseJSX, traverse, findAttribute } from '@/code/parsing/ast-utils';
import { parsePropMeta, setPropTypeInCode } from '@/code/components/prop-meta';

export type StructuredKind = 'group' | 'repeater';
export interface StructuredField { name: string; label: string; type: string; default: any; options?: string[]; min?: number; max?: number; step?: number }
export interface StructuredSchema { kind: StructuredKind; fields: StructuredField[]; targets: string[]; variants?: {name:string;label:string;interactionType?:string}[] }
/** Read the authored variant catalog without evaluating project code. */
export function structuredVariants(code:string): NonNullable<StructuredSchema['variants']> {
  const match=code.match(/const\s+variantConfig\s*=\s*(\[[\s\S]*?\]);/);
  if(!match)return [];
  try { const rows=readStaticData(match[1]); return Array.isArray(rows)?rows.filter(v=>v&&typeof v.name==='string').map(v=>({name:v.name,label:typeof v.label==='string'?v.label:v.name,interactionType:v.interactionType})):[]; } catch { return []; }
}
const marker = /\/\*\*\s*@structuredVariables\s*(\{[\s\S]*?\})\s*\*\//;
export function readStructuredSchemas(code: string): Record<string, StructuredSchema> {
  try {
    const all:Record<string,StructuredSchema>=JSON.parse(code.match(marker)?.[1] ?? '{}');
    const variants=structuredVariants(code);
    for(const schema of Object.values(all)) if(schema.kind==='repeater') schema.variants=variants;
    return all;
  } catch { return {}; }
}
export function writeStructuredSchema(code: string, name: string, schema: StructuredSchema | null): string {
  const all = { ...readStructuredSchemas(code) };
  if (schema) all[name] = schema; else delete all[name];
  if (!Object.keys(all).length) return code.replace(marker, '');
  const persisted=Object.fromEntries(Object.entries(all).map(([key,{variants,...schema}])=>[key,schema]));
  const comment = '/** @structuredVariables ' + JSON.stringify(persisted).replace(/\*/g, '\\u002a') + ' */';
  return marker.test(code) ? code.replace(marker, () => comment) : comment + '\n' + code;
}
/** Read data, never execute expressions from a project. */
export function readStaticData(source: string): any {
  function read(n: any): any {
    if (t.isStringLiteral(n) || t.isNumericLiteral(n) || t.isBooleanLiteral(n)) return n.value;
    if (t.isNullLiteral(n)) return null;
    if (t.isUnaryExpression(n, { operator: '-' }) && t.isNumericLiteral(n.argument)) return -n.argument.value;
    if (t.isArrayExpression(n)) return n.elements.map(read);
    if (t.isObjectExpression(n)) return Object.fromEntries(n.properties.map((p: any) => {
      if (!t.isObjectProperty(p) || p.computed || p.shorthand || !(t.isIdentifier(p.key) || t.isStringLiteral(p.key))) throw Error('Valor dinâmico');
      return [t.isIdentifier(p.key) ? p.key.name : p.key.value, read(p.value)];
    }));
    throw Error('O valor precisa ser um objeto ou uma lista de dados estáticos.');
  }
  return read(parseExpression(source));
}
export function structuredValue(source: string, kind: StructuredKind): any {
  const value = readStaticData(source || (kind === 'group' ? '{}' : '[]'));
  if (kind === 'repeater' ? !Array.isArray(value) || value.some(v => !v || typeof v !== 'object' || Array.isArray(v)) : !value || typeof value !== 'object' || Array.isArray(value)) throw Error('Formato inválido para ' + kind);
  return value;
}
export function newStructuredItem(schema: StructuredSchema, source?: Record<string, any>): Record<string, any> {
  const values = source ?? Object.fromEntries(schema.fields.map(f => [f.name, f.default]));
  return { ...JSON.parse(JSON.stringify(values)), __itemKey: crypto.randomUUID() };
}
export function moveStructuredItem<T>(items: T[], from: number, to: number): T[] {
  if (from < 0 || to < 0 || from >= items.length || to >= items.length) return items;
  const next = [...items]; const [item] = next.splice(from, 1); next.splice(to, 0, item); return next;
}
export function parseStructuredConditional(source: string): Record<string, string> | null {
  try {
    const result: Record<string, string> = {};
    let expression: t.Expression = parseExpression(source);
    if (!t.isConditionalExpression(expression)) return null;
    while (t.isConditionalExpression(expression)) {
      const test = expression.test;
      if (!t.isBinaryExpression(test, { operator: '===' }) || !t.isIdentifier(test.left) || !['initialVariant', 'variant'].includes(test.left.name) || !t.isStringLiteral(test.right)) return null;
      const data = readStaticData(generate(expression.consequent).code);
      if (!data || typeof data !== 'object') return null;
      result[test.right.value] = JSON.stringify(data);
      expression = expression.alternate;
    }
    const fallback = readStaticData(generate(expression).code);
    if (!fallback || typeof fallback !== 'object') return null;
    result.default = JSON.stringify(fallback);
    return result;
  } catch { return null; }
}
/** Structured instance edits retain other parent-variant branches. */
export function setStructuredInstanceProp(code: string, nodeId: string, name: string, value: string, parentVariant: string | null, defaultValue: string): string {
  const ast = parseJSX(code); if (!ast) return code;
  const data = readStaticData(value);
  let changed = false;
  traverse(ast, { JSXElement(path) {
    if (changed || !t.isStringLiteral(findAttribute(path.node.openingElement, 'data-id')?.value, { value: nodeId })) return;
    const opening = path.node.openingElement;
    const attribute = findAttribute(opening, name);
    const current = attribute?.value;
    let expression: t.Expression = t.valueToNode(data);
    if (parentVariant !== null) {
      const old = t.isJSXExpressionContainer(current) && t.isExpression(current.expression) ? current.expression : t.valueToNode(readStaticData(defaultValue));
      const branches = parseStructuredConditional(generate(old).code) ?? { default: generate(old).code };
      branches[parentVariant] = JSON.stringify(data);
      expression = t.valueToNode(readStaticData(branches.default));
      for (const [variant, branch] of Object.entries(branches).filter(([k]) => k !== 'default').reverse()) {
        expression = t.conditionalExpression(t.binaryExpression('===', t.identifier(code.includes('useState(initialVariant)') ? 'variant' : 'initialVariant'), t.stringLiteral(variant)), t.valueToNode(readStaticData(branch)), expression);
      }
    }
    if (attribute) attribute.value = t.jsxExpressionContainer(expression);
    else opening.attributes.push(t.jsxAttribute(t.jsxIdentifier(name), t.jsxExpressionContainer(expression)));
    changed = true; path.stop();
  }});
  return changed ? generate(ast, { retainLines: true }, code).code : code;
}
export function structuredTargets(code: string): { id: string; label: string }[] {
  const ast = parseJSX(code); if (!ast) return [];
  const out: { id: string; label: string }[] = [];
  traverse(ast, { JSXElement(path) {
    const id = findAttribute(path.node.openingElement, 'data-id')?.value;
    if (!t.isStringLiteral(id) || !path.parentPath.isJSXElement() && !path.parentPath.isJSXFragment()) return;
    const name = findAttribute(path.node.openingElement, 'data-name')?.value;
    const tag = generate(path.node.openingElement.name).code;
    out.push({ id: id.value, label: (t.isStringLiteral(name) ? name.value : tag) + ' · ' + id.value });
  }});
  return out;
}
/** Read-only master-canvas projection. Persisted source always keeps the real map and bindings. */
export function materializeStructuredForCanvas(code: string, overrides: Record<string, string> = {}): string {
  const schemas = readStructuredSchemas(code);
  if (!Object.keys(schemas).length) return code;
  try { code=repairStructuredBindings(code); } catch { /* invalid legacy models stay untouched */ }
  const ast = parseJSX(code); if (!ast) return code;
  try {
    const values: Record<string, any> = {};
    traverse(ast, { Function(path) {
      if (path.getFunctionParent()) return;
      const first = path.node.params[0]; const pattern = t.isAssignmentPattern(first) ? first.left : first;
      if (!t.isObjectPattern(pattern)) return;
      for (const prop of pattern.properties) if (t.isObjectProperty(prop) && t.isIdentifier(prop.key) && schemas[prop.key.name] && t.isAssignmentPattern(prop.value)) {
        const name = prop.key.name;
        values[name] = structuredValue(overrides[name] ?? generate(prop.value.right).code, schemas[name].kind);
        if (schemas[name].kind === 'group') values[name] = { ...Object.fromEntries(schemas[name].fields.map(f => [f.name, f.default])), ...values[name] };
      }
    }});
    traverse(ast, { CallExpression(path) {
      const callee = path.node.callee;
      if (!t.isMemberExpression(callee) || !t.isIdentifier(callee.object) || !t.isIdentifier(callee.property, { name: 'map' }) || schemas[callee.object.name]?.kind !== 'repeater') return;
      const rows = values[callee.object.name]; const callback = path.node.arguments[0];
      if (!Array.isArray(rows) || !t.isArrowFunctionExpression(callback) || !t.isIdentifier(callback.params[0]) || !modelElement(callback) || !path.parentPath.isJSXExpressionContainer()) return;
      const itemName = callback.params[0].name;
      const template = modelElement(callback)!;
      const elements = rows.map((original, index) => {
        const row = { ...Object.fromEntries(schemas[callee.object.name].fields.map(f => [f.name, f.default])), ...original };
        const element = t.cloneNode(template, true);
        const temp = t.file(t.program([t.expressionStatement(element)]));
        traverse(temp, {
          MemberExpression(member) {
            if (t.isIdentifier(member.node.object, { name: itemName }) && !member.node.computed && t.isIdentifier(member.node.property) && Object.prototype.hasOwnProperty.call(row, member.node.property.name)) replaceStructuredAccess(member, t.valueToNode(row[member.node.property.name]) as t.Expression);
          },
          JSXAttribute(attribute) {
            if (attribute.node.name.name === 'data-id' && t.isStringLiteral(attribute.node.value) && index) attribute.node.value.value += '__repeat_' + String(row.__itemKey || index).replace(/[^a-zA-Z0-9_-]/g, '_');
          },
        });
        return element;
      });
      path.parentPath.replaceWithMultiple(elements);
    }});
    traverse(ast, { MemberExpression(path) {
      const node = path.node;
      if (t.isIdentifier(node.object) && schemas[node.object.name]?.kind === 'group' && !node.computed && t.isIdentifier(node.property) && Object.prototype.hasOwnProperty.call(values[node.object.name] ?? {}, node.property.name)) replaceStructuredAccess(path, t.valueToNode(values[node.object.name][node.property.name]) as t.Expression);
    }});
    return generate(ast, { retainLines: true }, code).code;
  } catch { return code; }
}
/** Bind existing variables to a record, or to each item of a template. Atomic on validation failure. */
export function configureStructuredVariable(code: string, name: string, kind: StructuredKind, fields: string[], targetIds: string[]): string {
  const ast = parseJSX(code); if (!ast) throw Error('Não foi possível ler o componente.');
  if (!fields.length) throw Error('Selecione pelo menos uma variável.');
  const existing = readStructuredSchemas(code)[name];
  if (existing) return editStructuredFields(code, name, fields);
  if (new Set(fields).size !== fields.length) throw Error('Campos duplicados.');
  const occupied = new Set(Object.values(readStructuredSchemas(code)).flatMap(s => s.fields.map(f => f.name)));
  if (fields.some(f => occupied.has(f))) throw Error('Uma variável já pertence a outro grupo ou repetidor.');
  const meta = parsePropMeta(code);
  let owner: any;
  traverse(ast, { Function(path) {
    if (path.getFunctionParent()) return;
    const first = path.node.params[0];
    const pattern = t.isAssignmentPattern(first) ? first.left : first;
    if (t.isObjectPattern(pattern) && pattern.properties.some(p => t.isObjectProperty(p) && t.isIdentifier(p.key, { name }))) owner = path;
  }});
  if (!owner) throw Error('Crie a variável no componente antes de configurar.');
  const first = owner.node.params[0]; const pattern = t.isAssignmentPattern(first) ? first.left : first;
  const schema: StructuredSchema = { kind, fields: [], targets: kind === 'repeater' ? targetIds : [] };
  const bindings = new Map<string, any>();
  for (const field of fields) {
    const prop = pattern.properties.find((p: any) => t.isObjectProperty(p) && t.isIdentifier(p.key, { name: field }));
    if (!prop || !t.isAssignmentPattern(prop.value) || !t.isIdentifier(prop.value.left, { name: field }) || field === name || ['__itemKey','__variant'].includes(field) || ['group', 'repeater', 'event', 'componentCursor'].includes(meta[field]?.type ?? '')) throw Error('A variável ' + field + ' não tem um valor de dados compatível.');
    const value = readStaticData(generate(prop.value.right).code);
    schema.fields.push({ name: field, label: meta[field]?.label || field, type: meta[field]?.type || (typeof value === 'boolean' ? 'toggle' : typeof value === 'number' ? 'number' : 'plainText'), default: value, options: meta[field]?.options, min: meta[field]?.min, max: meta[field]?.max, step: meta[field]?.step });
    bindings.set(field, owner.scope.getBinding(field));
  }
  const item = Object.fromEntries(schema.fields.map(f => [f.name, f.default]));
  let defaultData: any = item;
  if (kind === 'group') {
    for (const [field, binding] of bindings) for (const ref of binding?.referencePaths ?? []) {
      if (!ref.findParent((p: any) => p === owner.get('body'))) throw Error('Uma variável é usada em outro valor padrão.');
      ref.replaceWith(t.memberExpression(t.identifier(name), t.identifier(field)));
    }
  } else {
    if (!targetIds.length) throw Error('Selecione o elemento modelo que será repetido.');
    const targets: any[] = [];
    traverse(ast, { JSXElement(path) {
      const id = findAttribute(path.node.openingElement, 'data-id')?.value;
      if (t.isStringLiteral(id) && targetIds.includes(id.value)) targets.push(path);
    }});
    if (targets.length !== new Set(targetIds).size) throw Error('Um elemento modelo não foi encontrado.');
    if (targets.some(p => !p.parentPath.isJSXElement() && !p.parentPath.isJSXFragment() || p.getFunctionParent() !== owner || targets.some(q => q !== p && p.findParent((a: any) => a === q)))) throw Error('Escolha elementos dentro do componente, sem sobreposição ou repetição existente.');
    defaultData = [{ ...item, __itemKey: crypto.randomUUID() }];
    for (const target of targets) {
      const row = owner.scope.generateUidIdentifier('repeatItem');
      for (const [field, binding] of bindings) for (const ref of [...binding?.referencePaths ?? []]) {
        if (ref.findParent((p: any) => p === target)) ref.replaceWith(t.memberExpression(row, t.identifier(field)));
      }
      target.node.openingElement.attributes = target.node.openingElement.attributes.filter((a: any) => !t.isJSXAttribute(a) || a.name.name !== 'key');
      target.node.openingElement.attributes.push(t.jsxAttribute(t.jsxIdentifier('key'), t.jsxExpressionContainer(t.memberExpression(row, t.identifier('__itemKey')))));
      const expr = t.callExpression(t.memberExpression(t.identifier(name), t.identifier('map')), [t.arrowFunctionExpression([row], target.node)]);
      target.replaceWith(t.jsxExpressionContainer(expr));
    }
  }
  const prop = pattern.properties.find((p: any) => t.isObjectProperty(p) && t.isIdentifier(p.key, { name }));
  // Reconfiguring a detached collection must not discard its previous master data.
  if (t.isAssignmentPattern(prop.value)) {
    const previous = structuredValue(generate(prop.value.right).code, kind);
    if (kind === 'group') defaultData = { ...item, ...previous };
    else if (previous.length) defaultData = previous.map((row: any) => ({ ...item, ...row, __itemKey: row.__itemKey || crypto.randomUUID() }));
  }
  prop.value = t.assignmentPattern(t.identifier(name), t.valueToNode(defaultData));
  // Keep the public type annotation in step with the generated object/array.
  if (pattern.typeAnnotation && t.isTSTypeAnnotation(pattern.typeAnnotation) && t.isTSTypeLiteral(pattern.typeAnnotation.typeAnnotation)) {
    for (const member of pattern.typeAnnotation.typeAnnotation.members) if (t.isTSPropertySignature(member) && t.isIdentifier(member.key, { name })) member.typeAnnotation = t.tsTypeAnnotation(t.tsAnyKeyword());
  }
  let result = generate(ast, { retainLines: true }, code).code;
  result = writeStructuredSchema(result, name, schema);
  result = setPropTypeInCode(result, name, kind);
  if (!parseJSX(result)) throw Error('A transformação não gerou um componente válido.');
  return scopeRepeaterVariants(result);
}


/** Return the actual model, not generated bookkeeping statements. */
function modelElement(callback: t.ArrowFunctionExpression): t.JSXElement | undefined {
  if (t.isJSXElement(callback.body)) return callback.body;
  if (t.isBlockStatement(callback.body)) {
    const returns = callback.body.body.filter(s => t.isReturnStatement(s));
    if (returns.length === 1 && t.isJSXElement(returns[0].argument)) return returns[0].argument;
  }
}
function replaceStructuredAccess(path: any, value: t.Expression) {
  const parent = path.parentPath;
  if (parent.isLogicalExpression({ operator: '??' }) && parent.node.left === path.node) parent.replaceWith(value);
  else path.replaceWith(value);
}
function structuredOwner(ast: any, name: string): any {
  let owner: any;
  traverse(ast, { Function(path) {
    if (path.getFunctionParent()) return;
    const first = path.node.params[0];
    const pattern = t.isAssignmentPattern(first) ? first.left : first;
    if (t.isObjectPattern(pattern) && pattern.properties.some(p => t.isObjectProperty(p) && t.isIdentifier(p.key, { name }))) {
      if (owner) throw Error('Identidade ambígua do componente.');
      owner = path;
    }
  }});
  if (!owner) throw Error('Variável estruturada não encontrada.');
  return owner;
}
function modelPaths(owner: any, name: string, schema: StructuredSchema): any[] {
  const maps: any[] = [];
  const binding = owner.scope.getBinding(name);
  owner.traverse({ CallExpression(path: any) {
    const c = path.node.callee;
    if (!t.isMemberExpression(c) || c.computed || !t.isIdentifier(c.object, { name }) || !t.isIdentifier(c.property, { name: 'map' }) || path.scope.getBinding(name) !== binding) return;
    const callback = path.get('arguments.0');
    if (!callback.isArrowFunctionExpression() || !t.isIdentifier(callback.node.params[0]) || !path.parentPath.isJSXExpressionContainer()) return;
    const model = modelElement(callback.node);
    const id = model && findAttribute(model.openingElement, 'data-id')?.value;
    if (t.isStringLiteral(id) && schema.targets.includes(id.value)) maps.push(callback);
  }});
  if (maps.length !== new Set(schema.targets).size || !maps.length) throw Error('O modelo foi alterado. Não foi possível identificar todos os elementos com segurança.');
  return maps;
}
function checkedField(owner: any, name: string, code: string): StructuredField {
  const first = owner.node.params[0];
  const pattern = t.isAssignmentPattern(first) ? first.left : first;
  const prop = pattern.properties.find((p: any) => t.isObjectProperty(p) && t.isIdentifier(p.key, { name }));
  const meta = parsePropMeta(code)[name];
  if (!prop || !t.isAssignmentPattern(prop.value) || !t.isIdentifier(prop.value.left, { name }) || ['group','repeater','event','componentCursor'].includes(meta?.type ?? '') || name === '__itemKey') throw Error('Campo incompatível: ' + name);
  const value = readStaticData(generate(prop.value.right).code);
  return {name, label: meta?.label || name, type: meta?.type || (typeof value === 'boolean' ? 'toggle' : typeof value === 'number' ? 'number' : 'plainText'), default: value, options: meta?.options, min: meta?.min, max: meta?.max, step: meta?.step};
}

/** Existing instance payloads are never destructively rewritten. Removed data
 * stays dormant; adding a field supplies its default to earlier rows. */
export function editStructuredFields(code: string, name: string, fields: string[], unlink = false): string {
  const schemas = readStructuredSchemas(code), schema = schemas[name];
  if (!schema) throw Error('Configure a variável antes de editar.');
  if ((!unlink && !fields.length) || new Set(fields).size !== fields.length) throw Error('Selecione campos únicos ou use Desvincular.');
  const occupied = new Set(Object.entries(schemas).filter(([n]) => n !== name).flatMap(([, s]) => s.fields.map(f => f.name)));
  if (fields.some(f => f === name || occupied.has(f))) throw Error('Uma variável já pertence a outro grupo ou repetidor.');
  const ast = parseJSX(code); if (!ast) throw Error('Componente inválido.');
  const owner = structuredOwner(ast, name);
  const old = new Map(schema.fields.map(f => [f.name, f]));
  const next = fields.map(f => { const field = checkedField(owner, f, code); return old.get(f) ?? field; });
  const removed = new Set(schema.fields.filter(f => !fields.includes(f.name)).map(f => f.name));
  const added = next.filter(f => !old.has(f.name));
  const maps = schema.kind === 'repeater' ? modelPaths(owner, name, schema) : [];
  function restore(scope: any, object: string, binding: any) {
    scope.traverse({ MemberExpression(path: any) {
      const n = path.node;
      if (!n.computed && t.isIdentifier(n.object, {name: object}) && path.scope.getBinding(object) === binding && t.isIdentifier(n.property) && removed.has(n.property.name)) {
        const field = n.property.name;
        if (path.scope.getBinding(field) !== owner.scope.getBinding(field)) throw Error('Conflito de escopo ao desvincular ' + field);
        replaceStructuredAccess(path, t.identifier(field));
      }
    }});
  }
  if (schema.kind === 'group') restore(owner, name, owner.scope.getBinding(name));
  else for (const cb of maps) { const row = cb.node.params[0].name; restore(cb, row, cb.scope.getBinding(row)); }
  for (const field of added) {
    const binding = owner.scope.getBinding(field.name);
    let count = 0;
    for (const ref of [...binding?.referencePaths ?? []]) {
      if (!ref.findParent((p: any) => p === owner.get('body'))) throw Error('Campo usado em outro valor padrão: ' + field.name);
      const cb = maps.find(p => ref.findParent((a: any) => a === p));
      if (schema.kind === 'repeater' && !cb) continue;
      const object = schema.kind === 'group' ? name : cb.node.params[0].name;
      if (ref.scope.getBinding(object) !== (cb ?? owner).scope.getBinding(object)) throw Error('Conflito de escopo: ' + object);
      ref.replaceWith(t.logicalExpression('??', t.memberExpression(t.identifier(object), t.identifier(field.name)), t.valueToNode(field.default) as t.Expression));
      count++;
    }
    if (schema.kind === 'repeater' && !count) throw Error('O campo ' + field.label + ' precisa estar vinculado ao elemento modelo.');
  }
  if (unlink && schema.kind === 'repeater') {
    for (const cb of maps) {
      const model = modelElement(cb.node)!;
      const row = cb.node.params[0].name;
      if (t.isBlockStatement(cb.node.body) && cb.node.body.body.some((s: t.Statement) => !t.isReturnStatement(s) && !isRepeatVariantDeclaration(s))) throw Error('O modelo contém lógica personalizada; remova-a antes de desvincular.');
      model.openingElement.attributes = model.openingElement.attributes.filter(a => {
        if(!t.isJSXAttribute(a)||!t.isJSXIdentifier(a.name,{name:'key'})||!t.isJSXExpressionContainer(a.value))return true;
        const expr=a.value.expression, key=t.isLogicalExpression(expr,{operator:'??'})?expr.left:expr;
        return !(t.isMemberExpression(key)&&!key.computed&&t.isIdentifier(key.object,{name:row})&&t.isIdentifier(key.property,{name:'__itemKey'}));
      });
      let remaining = false;
      const isolated = t.file(t.program([t.expressionStatement(t.cloneNode(model,true))]));
      traverse(isolated,{ ReferencedIdentifier(p) { if (p.node.name === row && !p.scope.getBinding(row)) remaining=true; } });
      if (remaining) throw Error('Há referências personalizadas ao item; desvincule-as antes de remover o repetidor.');
      cb.parentPath.parentPath.replaceWith(model);
    }
  }
  let result = generate(ast, {retainLines:true}, code).code;
  result = writeStructuredSchema(result,name,unlink ? null : {...schema,fields:next});
  if (!parseJSX(result)) throw Error('Configuração inválida.');
  return scopeRepeaterVariants(result);
}
export function unlinkStructuredVariable(code:string,name:string):string {
  return editStructuredFields(code,name,[],true);
}
function isRepeatVariantDeclaration(node:t.Statement):boolean {
  return t.isVariableDeclaration(node) && node.declarations.length === 1 && t.isIdentifier(node.declarations[0].id) &&
    ['variant','setVariant','initialVariant','__okestreItemBase','__okestreGo'].includes(node.declarations[0].id.name) && !!node.declarations[0].init &&
    generate(node.declarations[0].init).code.includes('__okestreRepeat');
}

/** Repair scalar bindings reintroduced by the normal property/variant editor.
 * Never guess a binding from matching text literals or touch other models. */
export function repairStructuredBindings(code:string):string {
  const schemas=readStructuredSchemas(code);
  if(!Object.keys(schemas).length)return code;
  const ast=parseJSX(code);if(!ast)return code;
  let changed=false;
  for(const [name,schema] of Object.entries(schemas)){
    const owner=structuredOwner(ast,name);
    const scopes=schema.kind==='group'?[owner]:modelPaths(owner,name,schema);
    for(const scope of scopes){
      const object=schema.kind==='group'?name:scope.node.params[0].name;
      const targetBinding=scope.scope.getBinding(object);
      for(const field of schema.fields){
        const binding=owner.scope.getBinding(field.name);
        if(!binding)continue;
        for(const ref of [...binding.referencePaths]){
          if(!ref.findParent((a:any)=>a===scope) || !ref.findParent((a:any)=>a===owner.get('body')))continue;
          if(ref.scope.getBinding(object)!==targetBinding)continue;
          ref.replaceWith(t.logicalExpression('??',t.memberExpression(t.identifier(object),t.identifier(field.name)),t.valueToNode(field.default) as t.Expression));
          changed=true;
        }
      }
    }
  }
  return changed?generate(ast,{retainLines:true},code).code:code;
}

/** Only show a scalar in the instance inspector if it still has a real
 * independent use outside the collection. Member names are not bindings. */
export function structuredHiddenScalarProps(code:string):Set<string> {
  const result=new Set<string>();
  if(!code.includes('@structuredVariables'))return result;
  try {
    const schemas=readStructuredSchemas(code);
    const repaired=repairStructuredBindings(code),ast=parseJSX(repaired);
    if(!ast)return result;
    for(const [name,schema] of Object.entries(schemas)){
      const owner=structuredOwner(ast,name);
      for(const field of schema.fields){
        const binding=owner.scope.getBinding(field.name);
        if(binding&&!binding.referencePaths.some((p:any)=>p.findParent((a:any)=>a===owner.get('body'))))result.add(field.name);
      }
    }
  }catch{/* keep legacy inspector available for unsupported sources */}
  return result;
}

/** Per-item initial variant and interaction state, shared by paired models.
 * Ordinary motion transitions stay local, including generated edge handlers. */
export function scopeRepeaterVariants(code:string):string {
  code=repairStructuredBindings(code);
  const schemas=readStructuredSchemas(code);
  const ast=parseJSX(code); if(!ast) return code;
  let changed=false, required=false;
  const stateName='__okestreRepeatVariants', setter='__okestreSetRepeatVariants', hook='__okestreRepeatUseState';
  const owners=new Set<any>();
  const generatedOwner=(node:t.Statement)=>{
    if(!t.isVariableDeclaration(node)||node.declarations.length!==1)return false;
    const d=node.declarations[0],src=generate(d).code;
    return t.isArrayPattern(d.id)&&t.isIdentifier(d.id.elements[0],{name:stateName})&&src.includes(hook) ||
      t.isIdentifier(d.id)&&['__okestreRepeatVariantFor','__okestreRepeatVariantSet','__okestreRepeatBase'].includes(d.id.name)&&
      (src.includes(stateName)||src.includes(setter)||d.id.name==='__okestreRepeatBase');
  };
  for(const [name,schema] of Object.entries(schemas)){
    if(schema.kind!=='repeater')continue;
    const owner=structuredOwner(ast,name);
    if(!t.isBlockStatement(owner.node.body))continue;
    const hasInitial=!!owner.scope.getBinding('initialVariant');
    const hasEdge=!!owner.scope.getBinding('__okestreGo');
    const hasVariant=!!owner.scope.getBinding('variant');
    for(const cb of modelPaths(owner,name,schema)){
      const body=t.isBlockStatement(cb.node.body)?cb.node.body.body:[t.returnStatement(cb.node.body)];
      const generated=body.filter(isRepeatVariantDeclaration);
      if(!hasInitial&&!hasVariant&&!generated.length)continue;
      if(['variant','setVariant','initialVariant','__okestreGo','__okestreItemBase'].some(n=>cb.scope.hasOwnBinding(n)&&!generated.some(s=>t.isVariableDeclaration(s)&&t.isIdentifier(s.declarations[0].id,{name:n}))))continue;
      required=true;owners.add(owner);
      const row=cb.node.params[0].name;
      if(!cb.node.params[1]) {cb.node.params.push(cb.scope.generateUidIdentifier('repeatIndex'));changed=true;}
      const index=cb.node.params[1];
      if(!t.isIdentifier(index))throw Error('Índice de repetidor incompatível.');
      const key='JSON.stringify(['+JSON.stringify(name)+', '+row+'.__itemKey ?? ("index:"+ '+index.name+')])';
      const already=generated.some(s=>generate(s).code.includes('__okestreRepeatBase')) &&
        (!hasInitial||generated.some(s=>t.isVariableDeclaration(s)&&t.isIdentifier(s.declarations[0].id,{name:'initialVariant'}))) &&
        (!hasEdge||generated.some(s=>t.isVariableDeclaration(s)&&t.isIdentifier(s.declarations[0].id,{name:'__okestreGo'})));
      const model=modelElement(cb.node)!;
      const keyAttr=findAttribute(model.openingElement,'key');
      if(keyAttr&&t.isJSXExpressionContainer(keyAttr.value)&&!generate(keyAttr.value.expression).code.includes('??')){
        keyAttr.value=t.jsxExpressionContainer(parseExpression(row+'.__itemKey ?? '+index.name));changed=true;
      }
      if(already)continue;
      const get=(src:string)=>parseExpression(src,{plugins:['typescript']});
      const decl=(id:string,src:string)=>t.variableDeclaration('const',[t.variableDeclarator(t.identifier(id),get(src))]);
      const local=[
        decl('__okestreItemBase','__okestreRepeatBase('+row+'.__variant)'),
        decl('variant','__okestreRepeatVariantFor('+key+', __okestreItemBase)'),
        decl('setVariant','(next: any) => __okestreRepeatVariantSet('+key+', __okestreItemBase, next)'),
      ];
      if(hasInitial)local.push(decl('initialVariant','__okestreRepeatVariantFor('+key+', __okestreItemBase)'));
      if(hasEdge)local.push(decl('__okestreGo','(next: string, _spec: any, delay=0) => { const commit=()=>__okestreRepeatVariantSet('+key+', __okestreItemBase, (current:string)=>current===variant?next:current); if(delay>0)setTimeout(commit,delay);else commit(); }'));
      cb.node.body=t.blockStatement([...local,...body.filter(s=>!isRepeatVariantDeclaration(s))]);
      changed=true;
    }
  }
  for(const owner of owners){
    const body=owner.node.body.body as t.Statement[];
    if(body.some(s=>generatedOwner(s)&&generate(s).code.includes('__okestreRepeatBase')))continue;
    if(!body.some(generatedOwner)&&[stateName,setter,'__okestreRepeatVariantFor','__okestreRepeatVariantSet','__okestreRepeatBase'].some(n=>owner.scope.hasOwnBinding(n)))throw Error('Conflito com o estado interno do repetidor.');
    const fallback=owner.scope.getBinding('initialVariant')?'initialVariant':'"default"';
    const allowed=owner.scope.getBinding('variantConfig')?' && variantConfig.some((v:any)=>v.name===candidate)':'';
    const generated=parseJSX(`const [${stateName}, ${setter}] = ${hook}<Record<string, {base:string,value:string}>>({});
const __okestreRepeatBase = (candidate:unknown) => typeof candidate==="string" && candidate.length>0${allowed} ? candidate : ${fallback};
const __okestreRepeatVariantFor = (key:string,base:string) => ${stateName}[key]?.base === base ? ${stateName}[key].value : base;
const __okestreRepeatVariantSet = (key:string,base:string,next:any) => ${setter}(previous => ({...previous,[key]:{base,value:typeof next==="function"?next(previous[key]?.base===base?previous[key].value:base):next}}));`)!.program.body;
    owner.node.body.body=[...generated,...body.filter(s=>!generatedOwner(s))];changed=true;
  }
  if(required && !ast.program.body.some(n=>t.isImportDeclaration(n)&&n.specifiers.some(s=>s.local.name===hook))){
    ast.program.body.unshift(t.importDeclaration([t.importSpecifier(t.identifier(hook),t.identifier('useState'))],t.stringLiteral('react')));changed=true;
  }
  if(!required && code.includes(hook)){
    traverse(ast,{VariableDeclaration(p){if(generatedOwner(p.node)){p.remove();changed=true;}}});
    ast.program.body=ast.program.body.filter(n=>!(t.isImportDeclaration(n)&&n.source.value==='react'&&n.specifiers.length===1&&n.specifiers[0].local.name===hook));
  }
  return changed?generate(ast,{retainLines:true},code).code:code;
}

/** Safe upgrade for legacy files on normal editing paths and live canvas. */
export function normalizeStructuredComponent(code:string):string {
  if(!code.includes('@structuredVariables'))return code;
  try { return scopeRepeaterVariants(code); } catch { return code; }
}
