// Build-time only. Never install or execute a project's own dependencies here.
import {readFileSync,writeFileSync,mkdirSync,readdirSync,copyFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {gzipSync} from 'node:zlib';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const source=fileURLToPath(new URL('.',import.meta.url));
const out=resolve(process.argv[2]);
const work=resolve(process.argv[3]);
const lock=readFileSync(join(source,'runtime-lock.json'));
mkdirSync(work,{recursive:true});
mkdirSync(out,{recursive:true});
writeFileSync(join(work,'package-lock.json'),lock);
writeFileSync(join(work,'package.json'),JSON.stringify(JSON.parse(lock).packages['']));
const args=['ci','--ignore-scripts','--omit=optional','--no-audit','--no-fund'];
if(process.platform==='win32')execFileSync('cmd.exe',['/d','/c','npm.cmd',...args],{cwd:work,stdio:'inherit'});
else execFileSync('npm',args,{cwd:work,stdio:'inherit'});
const files={};
function collect(rel){
 for(const entry of readdirSync(join(work,rel),{withFileTypes:true})){
  const key=rel+'/'+entry.name;
  if(entry.isDirectory())collect(key);
  else if(entry.isFile()&&/(?:\.d\.[cm]?ts|\/package\.json)$/.test(key))files[key]=readFileSync(join(work,key),'utf8');
  else if(entry.isFile()&&/\/(?:licen[cs]e|notice)(?:\..*)?$/i.test(key))files[key]=readFileSync(join(work,key),'utf8');
 }
}
collect('node_modules');
writeFileSync(join(out,'types.json.gz'),gzipSync(JSON.stringify(files)));
copyFileSync(join(work,'node_modules/typescript/lib/typescript.js'),join(out,'typescript.cjs'));
for(const file of ['check.cjs','validate.mjs'])copyFileSync(join(source,file),join(out,file));
console.log('TypeScript declarations and notices:',Object.keys(files).length);
