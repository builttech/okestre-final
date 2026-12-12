import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const stage=fs.realpathSync(process.argv[2]);
const outputs=fs.realpathSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../outputs'));
if(!stage.startsWith(outputs+path.sep)||!path.basename(stage).startsWith('builder-source-'))throw Error('Invalid stage');
const file=path.join(stage,'src/code/stores/store.ts');
let source=fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n').replace(/\r/g,'');
const needle='  _cachedNodes.set(nodeId, { ...existing, styles: merged });';
if(!source.includes('okestre: visual layer order')){
 if(source.split(needle).length!==2)throw Error('Node cache contract changed');
 source=source.replace(needle,needle+`
  // okestre: visual layer order is structural for Layers, unlike paint styles.
  if (['order', 'display', 'flexDirection'].some(key => existing.styles?.[key] !== merged[key])) {
    getDefaultStore().set(nodeTreeStructureVersionAtom, (v) => v + 1);
  }
`);
 fs.writeFileSync(file,source);
}
