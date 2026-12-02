import {build, loadConfigFromFile, mergeConfig} from 'vite';
import path from 'node:path';
const output = path.resolve(process.argv[2]);
process.env.VITE_REVYME_CLOUD = 'false';
process.env.VITE_LOCAL_PROJECT_STORAGE = 'sqlite';
process.env.VITE_AI_SERVICE_URL = '';
function desktop() {
  return {
    name:'okestre-desktop', enforce:'pre',
    transformIndexHtml: {order:'pre', handler:html=>html.replace('<head>', '<head><script src="/okestre-runtime.js"></script>')},
    transform(code, id) {
      if(id.endsWith('/ai/agent/agent-client.ts'))return "import {nativeAgentTurn} from '../../okestre-native-agent-client';\n"+code.replace("  const res = await fetch(`${AI_SERVICE_URL}/api/agent/turn`, {","  if((window as any).__OKESTRE_NATIVE__){yield* nativeAgentTurn(opts);return;}\n  const res = await fetch(`${AI_SERVICE_URL}/api/agent/turn`, {");
      if(id.endsWith('/code/stores/agent-chat-store.ts'))return code.replace('export function effectiveAgentConfig(c: AgentProviderConfig): AgentProviderConfig {',"export function effectiveAgentConfig(c: AgentProviderConfig): AgentProviderConfig {\n return {provider:((window as any).__OKESTRE_NATIVE__&&!new URLSearchParams(location.search).has('context')&&String(c.provider)==='chatgpt-work'?'chatgpt-work':c.provider==='openai'?'openai':'codex-cli') as AgentProviderConfig['provider'],model:c.provider==='openai'?(c.model||'gpt-4.1-mini'):'',apiKey:''};").replace('export const isAgentConfiguredAtom = atom((get) => {', "export const isAgentConfiguredAtom = atom((get) => {\n if(String(effectiveAgentConfig(get(agentConfigAtom)).provider)==='chatgpt-work') return true;");
      if(id.endsWith('/code/stores/project-skills-store.ts')) {
        const anchor='function read(): ProjectSkill[] {';
        if (!code.includes(anchor)) throw new Error('Skills store adapter no longer matches');
        return code.replace(anchor, 'let nativeSkills: ProjectSkill[] = [];\nexport function replaceNativeSkills(rows: ProjectSkill[]): void { nativeSkills = rows.slice(0,80).flatMap(row => parseSkills(JSON.stringify({version:1,skills:[row]})).skills.map(skill => ({...skill, scope: (row as any).scope, category: (row as any).category}))); bumpProjectVersion(); }\n'+anchor+'\n  if ((window as any).__OKESTRE_NATIVE__) return nativeSkills;')
          .replace('function write(skills: ProjectSkill[]): void {', 'function write(skills: ProjectSkill[]): void {\n  if ((window as any).__OKESTRE_NATIVE__) throw new Error("Gerencie as skills nas Configurações do Okestre.");');
      }
      if(id.endsWith('/editor/agent/SkillMenu.tsx')) {
        return code.replace('No skill matches.','Nenhuma skill encontrada.').replace('Manage skills…','Gerenciar skills…').replace('>always</span>','>Sempre</span>')
          .replace('{s.description}</span>', '{s.description}</span>{(s as any).scope && <span className="shrink-0 text-[10px]" title={(s as any).category}>{(s as any).scope === "global" ? "Global" : "Projeto"}</span>}')
          .replace('s.description.toLowerCase().includes(q)', 's.description.toLowerCase().includes(q) || String((s as any).category || "").toLowerCase().includes(q)');
      }
      if(id.endsWith('/editor/agent/AgentChat.tsx'))return code.replace("    setSettingsSection('skills');", "    if ((window as any).__OKESTRE_NATIVE__) { parent.postMessage({type:'okestre:skills-manage'}, (window as any).__OKESTRE_BUILDER__.parentOrigin); return; }\n    setSettingsSection('skills');").replace(/<ChatSwitcher[\s\S]*?\/>/, match=>'{!(window as any).__OKESTRE_NATIVE__ && ('+match+')}').replace('copy.empty', "((window as any).__OKESTRE_NATIVE__?'Peça uma alteração, uma análise ou ajuda no seu projeto.':copy.empty)").replace('copy.placeholder', "((window as any).__OKESTRE_NATIVE__?'Descreva o que deseja fazer no projeto…':copy.placeholder)").replace('<BranchSelector disabled={status === \'running\'} onRequestCreate={() => setCreatingBranch(true)} />',"{!(window as any).__OKESTRE_NATIVE__ && <BranchSelector disabled={status === 'running'} onRequestCreate={() => setCreatingBranch(true)} />}");
      // The host already owns startup feedback. Never draw a simulated editor
      // or block the mounted editor waiting for the first canvas paint.
      if (id.endsWith('/src/ProjectLoader.tsx')) {
        const loading = 'return <BuilderLoadingShell />;';
        const overlay = '<CanvasReadyShellOverlay />';
        const tail = code.indexOf('function CanvasReadyShellOverlay() {');
        if (code.split(loading).length !== 2 || code.split(overlay).length !== 2 ||
            tail < 0 || !code.slice(tail).includes('function BuilderLoadingShell() {')) {
          throw new Error('Builder startup adapter no longer matches');
        }
        return code.slice(0, tail).replace(loading, 'return null;').replace(overlay, '');
      }
      if (id.endsWith('/src/App.tsx')) {
        return code.replace('<LeftMenu />','<div hidden data-okestre-hidden-rail><LeftMenu /></div>')
          .replace('<LeftHeader />','<div hidden data-okestre-hidden-header><LeftHeader /></div>');
      }
      // Identify the three actual docked backdrops (left, right header, right body).
      // The right inspector itself is transparent when nothing is selected.
      if (id.endsWith('/editor/ChromeIslands.tsx')) {
        const markers = code.match(/\baria-hidden\s*\n\s*className=/g) || [];
        if (markers.length !== 3) throw new Error('Docked chrome adapter no longer matches');
        return code.replace(/\baria-hidden(?=\s*\n\s*className=)/g, 'aria-hidden data-okestre-chrome-island=""');
      }
      // Separate the website's preview mode from the embedded editor's host theme.
      if (id.endsWith('/canvas/canvas-theme.ts') || id.endsWith('/editor/ui/usePresetColorResolver.ts') || id.endsWith('/editor/ui/EditBorderPresetPanel.tsx')) {
        const needle = "document.documentElement.classList.contains('dark')";
        if (!code.includes(needle)) throw new Error('Canvas theme adapter no longer matches: '+id);
        return code.replace(needle, "(document.documentElement.dataset.okestreCanvasTheme ? document.documentElement.dataset.okestreCanvasTheme === 'dark' : document.documentElement.classList.contains('dark'))");
      }
      if (id.endsWith('/editor/BottomToolbar.tsx')) {
        const initial = "document.documentElement.classList.contains('dark')";
        const start = code.indexOf("    root.classList.add('theme-transition');");
        const end = code.indexOf("    // The canvas shows", start);
        if (!code.includes(initial) || start < 0 || end < 0) throw new Error('Canvas preview toggle adapter no longer matches');
        return (code.slice(0,start)+"    setIsDark(next);\n    root.dataset.okestreCanvasTheme = next ? 'dark' : 'light';\n"+code.slice(end))
          .replace(initial, "document.documentElement.dataset.okestreCanvasTheme === 'dark'")
          .replace("title={isDark ? 'Theme: Dark' : 'Theme: Light'}","title={isDark ? 'Página: tema escuro' : 'Página: tema claro'}");
      }
      if (id.endsWith('/editor/header/ProjectChip.tsx')) {
        return code.replace('const isViewer = useIsViewer();','const isViewer = true;')
          .replace("const displayName = name || 'Untitled';",'const displayName = window.__OKESTRE_BUILDER__.projectName;');
      }
      if (id.endsWith('/editor/header/LeftHeader.tsx')) {
        return code.replace('items={items}', "items={items.filter(item => !['logo-dashboard','logo-account'].includes(item.id))}");
      }
      if (id.endsWith('/editor/header/menu-builders.tsx')) {
        return code.split('\n').filter(line=>!line.includes("id: 'file-local-projects'") && !line.includes("id: 'file-new-project'")).join('\n');
      }
      if (id.endsWith('/canvas-sandbox/protocol.ts')) {
        const updated = code.replace(/export const SANDBOX_ORIGIN =[\s\S]*?http:\/\/localhost:5174';/, 'export const SANDBOX_ORIGIN = window.__OKESTRE_BUILDER__.canvas;');
        if(updated===code) throw new Error('Canvas origin adapter no longer matches');
        return updated;
      }
      if (id.endsWith('/editor/header/PreviewOverlay.tsx')) {
        const updated = code.replace(/const PREVIEW_ORIGIN =[\s\S]*?http:\/\/localhost:5175';/, 'const PREVIEW_ORIGIN = window.__OKESTRE_BUILDER__.preview;');
        if(updated===code) throw new Error('Preview origin adapter no longer matches');
        return updated;
      }
      if (id.endsWith('/backend/local-store-client.ts')) {
        return code.replace(/const ORIGIN = .*?;/, 'const ORIGIN = window.location.origin;');
      }
    },
  };
}
for (const [configFile, folder] of [['vite.config.ts','editor'],['vite.sandbox.config.ts','canvas'],['vite.preview.config.ts','preview']]) {
  const loaded = await loadConfigFromFile({command:'build',mode:'production'},path.resolve(configFile));
  if(!loaded) throw new Error('Builder config unavailable');
  await build(mergeConfig(loaded.config, {configFile:false,plugins:[desktop()],
    define:{'import.meta.env.VITE_REVYME_CLOUD':JSON.stringify('false'),'import.meta.env.VITE_AI_SERVICE_URL':'window.location.origin',
      'import.meta.env.VITE_LOCAL_PROJECT_STORAGE':JSON.stringify('sqlite')},
    build:{outDir:path.join(output,folder),emptyOutDir:true,sourcemap:false,...(folder==='editor'?{rollupOptions:{input:{main:path.resolve('index.html'),assistant:path.resolve('assistant.html')}}}:{})},
  }));
}
