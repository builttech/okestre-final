import fs from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const workspace=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const stage=fs.realpathSync(process.argv[2]);
if(!stage.startsWith(fs.realpathSync(path.join(workspace,'outputs'))+path.sep)||!path.basename(stage).startsWith('builder-source-'))throw Error('Invalid Builder stage');
const patches=JSON.parse(fs.readFileSync(path.join(workspace,'builder/dimension-presets-patches.json'),'utf8'));
const hashes=JSON.parse(fs.readFileSync(path.join(workspace,'builder/dimension-presets-final-hashes.json'),'utf8'));
const done=new Set(Object.entries(hashes).filter(([file,hash])=>createHash('sha256').update(fs.readFileSync(path.join(stage,'src',file),'utf8').replace(/\r\n/g,'\n')).digest('hex')===hash).map(([file])=>file));
for(const {file,before,after} of patches){if(done.has(file))continue;const target=path.join(stage,'src',file);let src=fs.readFileSync(target,'utf8').replace(/\r\n/g,'\n').replace(/\r/g,'');if(after && src.includes(after))continue;if(src.split(before).length!==2)throw Error('Dimensions source contract changed: '+file);fs.writeFileSync(target,src.replace(before,()=>after));}
for(const name of ['dimension-presets.ts','DimensionPresetControl.tsx','dimension-presets.test.ts','BorderSidePreset.tsx'])fs.copyFileSync(path.join(workspace,'builder',name),path.join(stage,'src/editor/tools',name));
