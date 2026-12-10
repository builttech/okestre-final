import fs from 'node:fs';
import path from 'node:path';
const workspace=fs.realpathSync(path.join(import.meta.dirname,'..'));
const root=fs.realpathSync(process.argv[2]);
if(!root.startsWith(path.join(workspace,'outputs','builder-source-')))throw Error('Invalid staging directory');
const patches={
  "src/code/features/variable-ops.ts": [
    [
      "import { parseJSX, findFirstElementByDataId, findAttribute, traverse }",
      "import { textContentElement, parseJSX, findFirstElementByDataId, findAttribute, traverse }"
    ],
    [
      "    const el = path.node;\n    el.children = el.children.map((child: any) => {\n      if (!t.isJSXExpressionContainer(child) || !t.isExpression(child.expression)) return child;",
      "    const el = textContentElement(path.node);\n    el.children = el.children.map((child: any) => {\n      if (!t.isJSXExpressionContainer(child) || !t.isExpression(child.expression)) return child;"
    ],
    [
      "        return t.jsxText(def);\n      }\n      child.expression = inlineId(child.expression);",
      "        return /[<>{}&\\r\\n]/.test(def) || def.trim() !== def ? t.jsxExpressionContainer(t.stringLiteral(def)) : t.jsxText(def);\n      }\n      child.expression = inlineId(child.expression);"
    ]
  ],
  "src/code/parsing/ast-utils.ts": [
    [
      "// Re-export traverse and parse for convenience",
      "/** The runtime text animation wrapper owns the actual content, not a separate canvas layer. */\nexport function textContentElement(el: JSXElement): JSXElement {\n  const child = el.children.find(c => c.type === 'JSXElement');\n  if (child?.type === 'JSXElement' && child.openingElement.name.type === 'JSXIdentifier' && ['RevymeSplitText','RevymeHoverSplitText','RevymeVerticalTextRoll'].includes(child.openingElement.name.name) && !findAttribute(child.openingElement,'data-id')) return child;\n  return el;\n}\n\n// Re-export traverse and parse for convenience"
    ]
  ],
  "src/code/generation/generator-crud.ts": [
    [
      "import { parseJSX, findFirstElementByDataId, findAttribute, traverse }",
      "import { textContentElement, parseJSX, findFirstElementByDataId, findAttribute, traverse }"
    ],
    [
      "    // GENERAL read: each branch/fallback may be a string literal OR an identifier (variable), so detach",
      "    const content = textContentElement(path.node);\n    // GENERAL read: each branch/fallback may be a string literal OR an identifier (variable), so detach"
    ],
    [
      "    const significant = path.node.children.filter(\n      (c: t.Node) => c.type === 'JSXElement' || c.type === 'JSXExpressionContainer'\n        || (c.type === 'JSXText' && (c as t.JSXText).value.trim() !== ''),\n    );\n    const only = significant.length === 1 ? significant[0] : null;\n    if (only && only.type === 'JSXExpressionContainer' && (only as t.JSXExpressionContainer).expression.type === 'ConditionalExpression') {",
      "    const significant = content.children.filter(\n      (c: t.Node) => c.type === 'JSXElement' || c.type === 'JSXExpressionContainer'\n        || (c.type === 'JSXText' && (c as t.JSXText).value.trim() !== ''),\n    );\n    const only = significant.length === 1 ? significant[0] : null;\n    if (only && only.type === 'JSXExpressionContainer' && (only as t.JSXExpressionContainer).expression.type === 'ConditionalExpression') {"
    ],
    [
      "      path.node.children = t.isJSXFragment(collapsed)\n        ? [t.jsxText('\\n      '), ...collapsed.children, t.jsxText('\\n    ')]\n        : [t.jsxText(`\\n      ${def}\\n    `)];",
      "      content.children = t.isJSXFragment(collapsed)\n        ? [t.jsxText('\\n      '), ...collapsed.children, t.jsxText('\\n    ')]\n        : [t.jsxText(`\\n      ${def}\\n    `)];"
    ],
    [
      "    path.node.children = [t.jsxExpressionContainer(expr)];\n    path.stop();\n  });\n\n  try {\n    return generate(ast, { retainLines: false, concise: false }, code).code;\n  } catch (err) {\n    trace.error('generator:detachTextVariableForVariant-failed'",
      "    content.children = [t.jsxExpressionContainer(expr)];\n    path.stop();\n  });\n\n  try {\n    return generate(ast, { retainLines: false, concise: false }, code).code;\n  } catch (err) {\n    trace.error('generator:detachTextVariableForVariant-failed'"
    ]
  ]
};
const pending=[];
for(const [rel,edits] of Object.entries(patches)){const f=path.join(root,rel);let s=fs.readFileSync(f,'utf8').replaceAll('\r\n','\n');for(const [a,b] of edits){let at=s.indexOf(a);if(rel.endsWith('generator-crud.ts')&&a.startsWith('    const significant'))at=s.indexOf(a,s.indexOf('export function detachTextVariableForVariantInCode'));if(at<0)throw Error('Missing contract '+rel+' '+a.slice(0,100));s=s.slice(0,at)+b+s.slice(at+a.length);}pending.push([f,s]);}
for(const [f,s] of pending)fs.writeFileSync(f,s);
fs.copyFileSync(path.join(workspace,'builder/variable-disconnect.test.ts'),path.join(root,'src/code/features/variable-disconnect.test.ts'));
