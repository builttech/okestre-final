import fs from 'node:fs';
import path from 'node:path';
const workspace=fs.realpathSync(path.join(import.meta.dirname,'..')),root=fs.realpathSync(process.argv[2]);
if(!root.startsWith(path.join(workspace,'outputs','builder-source-')))throw Error('Invalid staging directory');
const src=path.join(root,'src/code/parsing');
function edit(file,replacements){
 const f=path.join(src,file);let s=fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n');
 for(const [a,b] of replacements){if(s.split(a).length!==2)throw Error('Choicebox canvas contract changed: '+file+' '+a.slice(0,70));s=s.replace(a,()=>b);}
 fs.writeFileSync(f,s);
}
const extract="        // Check pattern: variant === 'xxx' ? val : fallback";
const resolve="        if (value.startsWith('condvar:')) {";
edit('parser.ts',[
 [extract,`        // String option prop → literal style branches (not a motion variant).
        else if (cond.test?.type === 'BinaryExpression' && cond.test.operator === '===' &&
            cond.test.left?.type === 'Identifier' &&
            !['variant','initialVariant'].includes(cond.test.left.name) &&
            cond.test.right?.type === 'StringLiteral' &&
            cond.consequent?.type === 'StringLiteral' && cond.alternate?.type === 'StringLiteral') {
          value = 'eqvar:' + JSON.stringify([cond.test.left.name,cond.test.right.value,cond.consequent.value,cond.alternate.value]);
        }
`+extract],
 [resolve,`        if (value.startsWith('eqvar:')) {
          const [name, expected, yes, no] = JSON.parse(value.slice(6)) as string[];
          node.styles[styleProp] = propDefaults[name] === expected ? yes : no;
          resolvedStyleCount++;
          continue;
        }
`+resolve]
]);
const override="    // ── Style usage: CUSTOM PROPERTY binding";
edit('project-parser.ts',[
 [override,`    // Strict string option equality → literal style branches on expanded instances.
    const eqRegex = new RegExp(/(\\w+):\\s*__PROP__\\s*===\\s*['"]([^'"]*)['"]\\s*\\?\\s*['"]([^'"]*)['"]\\s*:\\s*['"]([^'"]*)['"]/.source.replace("__PROP__",propName), "g");
    let eqMatch;
    while ((eqMatch=eqRegex.exec(componentCode))!==null) {
      const nodeId=findEnclosingDataId(eqMatch.index);
      if(nodeId)result.set(propName+':'+nodeId,{kind:'style',nodeId,cssProp:eqMatch[1],value:propValue.replace(/^["'](.*)["']$/s,'$1')===eqMatch[2]?eqMatch[3]:eqMatch[4]});
    }

`+override]
]);
console.log('Choicebox: string option visibility resolved in canvas parser.');
