import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const workspace=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const root=fs.realpathSync(process.argv[2]);
if(!root.startsWith(path.join(workspace,'outputs')+path.sep))throw Error('Invalid stage');
function patch(file,before,after){
 const target=path.join(root,'src',file);
 const source=fs.readFileSync(target,'utf8').replace(/\r\n/g,'\n');
 if(source.includes(after))return;
 if(source.split(before).length!==2)throw Error('Unexpected stage 3 source: '+file+' / '+before);
 fs.writeFileSync(target,source.replace(before,()=>after));
}
for(const file of ['interactive-source.ts','stage3.test.ts']){
 fs.copyFileSync(path.join(workspace,'builder',file),path.join(root,'src/code/project',file));
}
const legacy='code/project/legacy-master-instance-props.ts';
patch('code/variants/variant-ops.ts',"        addConnection(filePath,newName,parentVariant,'click');",
  '        // Active stays selected until a sibling takes ownership.');
patch(legacy,"const body=ast.program.body;","const body=ast.program.body.map(n=>n.type==='ExportNamedDeclaration'&&n.declaration?n.declaration:n);");
patch(legacy,"if(opening.name.type!=='JSXMemberExpression'||opening.name.object.type!=='JSXIdentifier'||opening.name.object.name!=='motion')return;",
 "const motionRoot=opening.name.type==='JSXMemberExpression'&&opening.name.object.type==='JSXIdentifier'&&opening.name.object.name==='motion';\n  const nativeRoot=opening.name.type==='JSXIdentifier'&&/^[a-z]/.test(opening.name.name);\n  if(!motionRoot&&!nativeRoot)return;");
patch(legacy,"if(!rest&&/\\brest\\b/.test(code.slice(fn.body.start!,fn.body.end!)))return code;","if(!rest&&/\\brest\\b/.test(code.slice(param.start!,fn.body.end!)))return code;");
patch('preview-sandbox/main.tsx',"import { ensureExclusiveVariantSync } from '@/code/generation/component-logic';","import { projectInteractiveSource } from '@/code/project/interactive-source';");
patch('preview-sandbox/main.tsx',"const originalSource=storedSource?.includes('useRevymeLogicProps')&&storedSource.includes('setVariant')?ensureExclusiveVariantSync(storedSource):storedSource;","const originalSource=storedSource?projectInteractiveSource(filePath,storedSource):storedSource;");
patch('code/project/deployment-source.ts',"import {projectTextDisplay} from '../generation/text-display-projection';","import {projectInteractiveSource} from './interactive-source';\nimport {projectTextDisplay} from '../generation/text-display-projection';");
patch('code/project/deployment-source.ts',"source=typeLegacyGeneratedSource(original,path);","source=typeLegacyGeneratedSource(projectInteractiveSource(path,original),path);");
patch('code/generation/create-component-gen.ts','export function buildCreatedMaster(', "import {repairLegacyMasterInstanceProps} from '../project/legacy-master-instance-props';\nexport function buildCreatedMaster(");
patch('code/generation/create-component-gen.ts','return { masterCode, props: prepared.created, dataIds: built.dataIds, needsMotion: built.needsMotion };','return { masterCode: repairLegacyMasterInstanceProps(masterCode), props: prepared.created, dataIds: built.dataIds, needsMotion: built.needsMotion };');

patch('preview-sandbox/router.ts','      if (!isLocaleWrapper) continue;',String.raw`      // A standalone page can own its JSX. Ignore orphaned wrapper imports.
      const standalone = file.endsWith('/page.tsx') && !hasClientHalf &&
        !/['"]\.\/page\.client(?:\.tsx)?['"]/.test(files.get(file) ?? '');
      if (!isLocaleWrapper && !standalone) continue;`);
patch('preview-sandbox/main.tsx',"if (msg.path.startsWith('app/') && (msg.path.endsWith('/page.tsx') || msg.path.endsWith('/layout.tsx'))) {","if (msg.path.startsWith('app/') && (msg.path.endsWith('/page.tsx') || msg.path.endsWith('/page.client.tsx') || msg.path.endsWith('/layout.tsx'))) {");
patch(legacy,'const last=param.properties.at(-1);','const last=param.properties[param.properties.length-1];');
patch(legacy,'const type=param.typeAnnotation!.typeAnnotation;', "if(param.typeAnnotation?.type!=='TSTypeAnnotation')return;\n   const type=param.typeAnnotation.typeAnnotation;");
