// Adapt the staging copy only; preserve the original Builder checkout.
import fs from 'node:fs';
import path from 'node:path';
const root=process.argv[2];
const directory=path.join(root,'src/editor/controls');
const filename=path.join(directory,'SpacingControl.tsx');
let source=fs.readFileSync(filename,'utf8');
const needle='  return (\n    <div className="w-full">';
source=source.replace(/\r\n/g,'\n');
if(!source.includes(needle))throw new Error('SpacingControl contract changed');
source="import PaddingEditor from './PaddingEditor';\n"+source.replace(needle,"  if(presetProperty==='padding' && onChangeSides) return <PaddingEditor values={values} onChangeSides={onChangeSides} />;\n"+needle);
fs.writeFileSync(filename,source);
fs.copyFileSync(new URL('../builder/PaddingEditor.tsx',import.meta.url),path.join(directory,'PaddingEditor.tsx'));
fs.copyFileSync(new URL('../builder/padding-editor.test.tsx',import.meta.url),path.join(directory,'padding-editor.test.tsx'));
