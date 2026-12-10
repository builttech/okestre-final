// Ship license, pinned upstream source and local integration source without archives.
import {mkdir,cp,writeFile} from 'node:fs/promises';
const dest='gitide_server/static/docmost-source';
await mkdir(dest,{recursive:true});
await cp('node_modules/katex/dist/katex.min.css','gitide_server/static/katex.min.css');
await cp('node_modules/katex/dist/fonts','gitide_server/static/fonts',{recursive:true});
await cp('vendor/docmost',dest+'/upstream',{recursive:true});
for(const file of ['scripts/docmost-uploads.ts','scripts/docmost-emoji.tsx','scripts/docmost-clipboard.ts','scripts/docmost-toolbar.tsx','scripts/docmost-toolbar-exports.ts','scripts/build-documents.mjs','scripts/docmost-editor.mjs','scripts/document-extensions.mjs','scripts/documents-editor.mjs','scripts/prepare-docmost-source.mjs','gitide_server/rich_documents.py','gitide_server/static/documents-studio.css','package.json','package-lock.json']){
 const path=dest+'/okestre/'+file;await mkdir(path.slice(0,path.lastIndexOf('/')),{recursive:true});await cp(file,path);
}
await writeFile(dest+'/index.html',`<!doctype html><meta charset="utf-8"><title>Editor Docmost no Okestre</title><h1>Editor Docmost no Okestre</h1><p>Extensões de escrita do Docmost adaptadas ao armazenamento, IA e visual do Okestre. Os arquivos originais permanecem identificados pelo manifesto.</p><ul><li><a href="upstream/LICENSE">Licença AGPL-3.0</a></li><li><a href="upstream/UPSTREAM.json">Origem e hashes dos arquivos</a></li><li><a href="upstream/packages/editor-ext/src/index.ts">Código-fonte das extensões</a></li><li><a href="okestre/scripts/docmost-editor.mjs">Adaptador do Okestre</a></li><li><a href="okestre/scripts/documents-editor.mjs">Integração do editor</a></li><li><a href="okestre/gitide_server/rich_documents.py">Persistência e arquivos</a></li><li><a href="okestre/package.json">Dependências e compilação</a></li></ul><p>O editor não inclui os módulos Enterprise do Docmost. Os avisos específicos de terceiros permanecem nos arquivos de origem.</p>`);
console.log('Docmost: licença e fontes preparados.');
