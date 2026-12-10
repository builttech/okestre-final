/* Workspace-only Monaco integration. Builder keeps its own editor and storage. */
(() => {
  'use strict';
  let editor, api, model, baseline = '', writable = false, path = '', project = '', loading = false;
  let host, status, save, toggle;
  const languages = {
    js:'javascript',jsx:'javascript',mjs:'javascript',cjs:'javascript',
    ts:'typescript',tsx:'typescript',mts:'typescript',cts:'typescript',
    json:'json',jsonc:'json',py:'python',pyw:'python',html:'html',htm:'html',xml:'xml',svg:'xml',
    css:'css',scss:'scss',less:'less',md:'markdown',mdx:'markdown',sql:'sql',yaml:'yaml',yml:'yaml',
    sh:'shell',bash:'shell',ps1:'powershell',bat:'bat',cmd:'bat',java:'java',cs:'csharp',
    cpp:'cpp',c:'c',h:'cpp',hpp:'cpp',go:'go',rs:'rust',rb:'ruby',php:'php',kt:'kotlin',
    swift:'swift',toml:'ini',ini:'ini',properties:'ini',vue:'html',svelte:'html',mmd:'plaintext'
  };
  function language(file) {
    if (/(^|\/)Dockerfile(?:\.|$)/i.test(file)) return 'dockerfile';
    return languages[file.split('.').pop().toLowerCase()] || 'plaintext';
  }
  function theme() { return document.documentElement.dataset.theme === 'light' ? 'vs' : 'vs-dark'; }
  function dirty() { return !!model && !!path && model.getValue() !== baseline; }
  function update() {
    if (!save) return;
    save.disabled = !editor || !path || !writable || loading || !dirty();
    toggle.disabled = !editor || !path || loading;
    toggle.setAttribute('aria-pressed', String(writable));
    toggle.textContent = writable ? 'Bloquear edição' : 'Habilitar edição';
    status.textContent = loading ? 'Carregando…' : !editor ? 'Inicializando Monaco…' : !path ? 'Selecione um arquivo' : dirty() ? 'Alterações não salvas' : writable ? 'Edição habilitada' : 'Somente leitura';
    if (editor) editor.updateOptions({readOnly: !writable || loading || !path, domReadOnly: !writable || loading || !path});
  }
  function replaceModel(value, file = '', id = '') {
    if (!editor) return;
    const old = model;
    const uri = api.Uri.from({scheme:'file',path:'/workspace/'+encodeURIComponent(String(id))+'/'+file});
    // Dispose the old model before creating the same URI (e.g. snapshot reload).
    editor.setModel(null);
    old?.dispose();
    model = api.editor.createModel(String(value ?? ''),language(file),uri);
    editor.setModel(model);
    baseline = model.getValue();
    editor.setPosition({lineNumber:1,column:1});
    editor.setScrollTop(0);
    update();
  }
  let ready;
  function mount() {
    if (ready) return ready;
    host = document.getElementById('workspace-monaco');
    status = document.getElementById('workspace-editor-status');
    save = document.getElementById('btn-save-file');
    toggle = document.getElementById('workspace-editor-toggle');
    toggle.addEventListener('click', () => {
      if (!path || loading) return;
      writable = !writable;
      update();
      if (writable) editor.focus();
    });
    update();
    ready = new Promise((resolve,reject) => {
      const script = document.createElement('script');
      script.src = '/static/vendor/monaco/vs/loader.js';
      script.onerror = () => reject(new Error('Não foi possível carregar o Monaco local.'));
      script.onload = () => {
        window.require.config({paths:{vs:'/static/vendor/monaco/vs'}});
        window.require(['vs/editor/editor.main'],() => {
          try {
            api = window.monaco;
            editor = api.editor.create(host,{
              theme:theme(),model:null,automaticLayout:true,readOnly:true,domReadOnly:true,
              scrollbar:{vertical:'hidden',horizontal:'hidden',verticalScrollbarSize:0,horizontalScrollbarSize:0,handleMouseWheel:true},
              fontSize:13,lineNumbers:'on',minimap:{enabled:false},scrollBeyondLastLine:false,
              wordWrap:'on',tabSize:2,padding:{top:8},bracketPairColorization:{enabled:true},
              folding:true,renderLineHighlight:'line',colorDecorators:true,
              accessibilitySupport:'auto',ariaLabel:'Editor de código do Workspace'
            });
            editor.onDidChangeModelContent(update);
            editor.addCommand(api.KeyMod.CtrlCmd | api.KeyCode.KeyS,()=>{if(!save.disabled)save.click();});
            replaceModel('');
            new MutationObserver(()=>api.editor.setTheme(theme())).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
            update();
            resolve();
          } catch(error) { reject(error); }
        },reject);
      };
      document.head.append(script);
    }).catch(error => {status.textContent='Falha ao iniciar o editor: '+error.message;save.disabled=true;toggle.disabled=true;throw error;});
    // Keep the initialization failure visible, without an unhandled rejection.
    ready.catch(()=>{});
    return ready;
  }
  window.okestreCodeEditor = {
    mount,
    async open(file,id,value) { await mount();path=file;project=String(id);writable=false;loading=false;replaceModel(value,file,id); },
    reset() {path='';project='';writable=false;loading=false;if(editor)replaceModel('');update();},
    busy(value) {loading=value;update();},
    dirty,
    canSave() {return !!editor && !!path && writable && !loading && dirty();},
    matches(file,id) {return !!path && path===file && project===String(id);},
    value() {return model?.getValue() ?? '';},
    aiSnapshot() {
      if(!model||!path||loading)return null;
      const content=model.getValue();
      if(content.length>60000)throw Error('Arquivo excede o limite visual.');
      return {project,path,revision:model.getVersionId(),content,dirty:dirty(),writable};
    },
    aiReplace(file,content,expected,signal) {
      if(signal?.aborted||loading||!model||!path||file!==path||project!==expected.project||path!==expected.path||model.getVersionId()!==expected.revision||model.getValue()!==expected.content||String(state.activeProjectId)!==project||state.activeTab!=='tab-files')throw Error('Arquivo ou editor mudou. Consulte o estado novamente.');
      if(typeof content!=='string'||content.length>60000)throw Error('Conteúdo inválido.');
      if(!writable)toggle.click();
      if(!writable)throw Error('Editor bloqueado.');
      editor.pushUndoStop();
      if(!editor.executeEdits('okestre-ai',[{range:model.getFullModelRange(),text:content,forceMoveMarkers:true}]))throw Error('Monaco recusou a alteração.');
      editor.pushUndoStop();update();
      return {ok:true,message:'Alteração aplicada ao Monaco como rascunho. Salve no projeto quando revisar.'};
    },
    saved(value) {baseline=value;update();},
    layout() {editor?.layout();},
    // Exposed for integration tests and the native workspace only.
    get editor() {return editor;}
  };
  window.addEventListener('beforeunload',event=>{if(dirty()){event.preventDefault();event.returnValue='';}});
})();
