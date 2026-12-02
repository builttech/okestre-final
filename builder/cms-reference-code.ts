import { parse } from '@babel/parser';
import traverseModule from '@babel/traverse';
import { cmsFieldExpression, parseCmsFieldPath } from '@/shared/cms-field-path';
const traverse = (traverseModule as any).default ?? traverseModule;

// Preserve original formatting and layout: change only simple bound text expressions.
export function repairCmsReferences(code: string, schema: (slug: string) => any): string {
  let ast: any;
  try { ast = parse(code, { sourceType: 'module', plugins: ['jsx', 'typescript'] }); } catch { return code; }
  const imports = new Map<string, string>();
  for (const stmt of ast.program.body) if (stmt.type === 'ImportDeclaration') {
    const match = stmt.source.value.match(/^@\/cms\/(.+)\.json$/);
    if (match && !match[1].endsWith('.schema')) for (const spec of stmt.specifiers)
      if (spec.type === 'ImportDefaultSpecifier') imports.set(spec.local.name, match[1]);
  }
  const edits: {start: number; end: number; text: string}[] = [];
  const added = new Map<string, string>();
  const aliasFor = (slug: string) => {
    for (const [alias, source] of imports) if (source === slug) return alias;
    if (added.has(slug)) return added.get(slug)!;
    let alias = '__cmsRelated' + added.size;
    while (code.includes(alias)) alias += '_';
    added.set(slug, alias); return alias;
  };
  const sourceOf = (node: any): string | undefined => {
    if (node?.type === 'Identifier') return imports.get(node.name);
    if (node?.type === 'CallExpression') return sourceOf(node.callee?.object);
    return undefined;
  };
  traverse(ast, { JSXExpressionContainer(p: any) {
    if (p.parent.type !== 'JSXElement') return;
    const element = p.parent;
    const attrs = element.openingElement.attributes;
    if (attrs.some((a: any) => a.name?.name === 'data-cms-reference-collection')) return;
    let context: {slug: string; variable: string} | undefined;
    for (let ancestor = p.parentPath; ancestor; ancestor = ancestor.parentPath) {
      if (ancestor.node.type !== 'ArrowFunctionExpression') continue;
      const call = ancestor.parentPath?.node;
      const variable = ancestor.node.params[0]?.name;
      const slug = call?.callee?.property?.name === 'map' ? sourceOf(call.callee.object) : undefined;
      if (slug && variable) { context = {slug, variable}; break; }
    }
    if (!context) return;
    const field = parseCmsFieldPath(p.node.expression, context.variable);
    if (!field) return;
    const ref = schema(context.slug)?.fields?.find((f: any) => f.referenceCollection && (field === f.id || field.startsWith(f.id + '.')));
    if (!ref) return;
    const target = ref.referenceCollection;
    const leaf = field.slice(ref.id.length + 1) || schema(target)?.fields?.find((f: any) => f.type === 'text')?.id;
    if (!leaf) return;
    const alias = aliasFor(target);
    const raw = cmsFieldExpression(context.variable, ref.id);
    const label = cmsFieldExpression('related', leaf);
    const lookup = `(id => { const related = ${alias}.find(row => String(row._id) === String(id)); return related ? (${label} ?? '') : ''; })`;
    const expression = ref.type === 'multi-reference' ? `(Array.isArray(${raw}) ? ${raw} : []).map(${lookup}).filter(Boolean).join(', ')` : `${lookup}(${raw})`;
    edits.push({start:p.node.start, end:p.node.end, text:'{' + expression + '}'});
    const position = element.openingElement.end - (element.openingElement.selfClosing ? 2 : 1);
    edits.push({start:position, end:position, text:` data-cms-reference-collection=${JSON.stringify(context.slug)} data-cms-reference-field=${JSON.stringify(field)}`});
  }});
  if (!edits.length) return code;
  for (const edit of edits.sort((a,b) => b.start-a.start)) code = code.slice(0,edit.start) + edit.text + code.slice(edit.end);
  return [...added].map(([slug, alias]) => `import ${alias} from ${JSON.stringify('@/cms/' + slug + '.json')};\n`).join('') + code;
}
