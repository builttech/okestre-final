(() => {
  if (!window.okestreUpdates || document.getElementById('desktop-update-button')) return;
  const header = document.querySelector('.topbar');
  if (!header) return;
  const style = document.createElement('style');
  style.textContent = `
    #desktop-update-wrap { position:relative; display:flex; align-items:center; flex-shrink:0; -webkit-app-region:no-drag; }
    #desktop-update-button { display:flex!important; align-items:center!important; gap:7px!important; min-width:32px!important; padding:6px 9px!important; min-height:30px!important; border:1px solid var(--shell-border,#444)!important; border-radius:7px!important; color:var(--shell-text,#eee)!important; background:var(--shell-panel,#222)!important; font:11px/1.4 'Segoe UI',sans-serif!important; letter-spacing:0!important; text-transform:none!important; }
    #desktop-update-button[data-attention="true"] { border-color:#6d9d83!important; }
    #desktop-update-panel { position:fixed; top:52px; right:16px; width:min(340px,calc(100vw - 32px)); z-index:20000; padding:18px; border:1px solid var(--shell-border,#444); border-radius:12px; background:var(--shell-panel,#222); color:var(--shell-text,#eee); box-shadow:0 12px 40px #0005; font:12px/1.6 'Segoe UI',sans-serif; }
    #desktop-update-panel[hidden], #desktop-update-wrap [hidden] { display:none!important; }
    #desktop-update-panel h3 { margin:0 0 4px; font-size:14px; color:inherit; }
    #desktop-update-panel p { margin:10px 0; color:inherit; }
    #desktop-update-version { opacity:.65; font-size:11px; }
    #desktop-update-progress { display:block; width:100%; height:7px; accent-color:#69a987; margin:14px 0; }
    #desktop-update-action { width:100%; padding:9px 12px!important; min-height:36px!important; border:1px solid var(--shell-border,#444)!important; border-radius:7px!important; background:var(--shell-hover,#333)!important; color:var(--shell-text,#eee)!important; font:12px 'Segoe UI',sans-serif!important; letter-spacing:0!important; text-transform:none!important; cursor:pointer; }
    #desktop-update-action:disabled { opacity:.5; cursor:default; }
    #desktop-update-panel button:focus-visible, #desktop-update-button:focus-visible { outline:2px solid #69a987; outline-offset:3px; }
  `;
  document.head.append(style);
  const wrap = document.createElement('div'); wrap.id = 'desktop-update-wrap';
  wrap.innerHTML = `<button id="desktop-update-button" type="button" aria-label="Atualizações do aplicativo" aria-expanded="false" aria-controls="desktop-update-panel"><span aria-hidden="true">↓</span><span id="desktop-update-label">Atualizações</span></button><section id="desktop-update-panel" aria-label="Atualizações do aplicativo" hidden><h3>Atualizações do Okestre</h3><span id="desktop-update-version"></span><p id="desktop-update-message" role="status" aria-live="polite"></p><progress id="desktop-update-progress" max="100" value="0" aria-label="Download da atualização" hidden></progress><button id="desktop-update-action" type="button">Verificar atualizações</button></section>`;
  header.insertBefore(wrap, document.getElementById('desktop-window-controls'));
  const button = wrap.querySelector('#desktop-update-button');
  const panel = wrap.querySelector('#desktop-update-panel');
  const action = wrap.querySelector('#desktop-update-action');
  const progress = wrap.querySelector('progress');
  let state, announced = '';
  function open(value) { panel.hidden = !value; button.setAttribute('aria-expanded', String(value)); }
  function render(next) {
    if (!next) return;
    state = next;
    const busy = ['checking', 'downloading', 'installing'].includes(state.status);
    button.dataset.attention = String(['downloading', 'ready'].includes(state.status));
    wrap.querySelector('#desktop-update-label').textContent = state.status === 'ready' ? 'Atualização pronta' : state.status === 'downloading' ? `Baixando ${Math.floor(state.percent)}%` : state.status === 'installing' ? 'Atualizando…' : 'Atualizações';
    wrap.querySelector('#desktop-update-version').textContent = `Versão instalada: ${state.currentVersion}${state.version ? ' · Nova versão: ' + state.version : ''}`;
    wrap.querySelector('#desktop-update-message').textContent = state.message;
    progress.hidden = state.status !== 'downloading'; progress.value = Number.isFinite(state.percent) ? Math.max(0, Math.min(100, state.percent)) : 0;
    action.disabled = busy || state.status === 'disabled';
    action.textContent = state.status === 'ready' ? 'Reiniciar e atualizar' : state.status === 'downloading' ? 'Download em segundo plano' : state.status === 'checking' ? 'Verificando…' : state.status === 'installing' ? 'Preparando instalação…' : state.status === 'error' ? 'Tentar novamente' : 'Verificar atualizações';
    if (state.status === 'ready' && announced !== state.version) { announced = state.version; open(true); }
  }
  button.addEventListener('click', () => open(panel.hidden));
  document.addEventListener('click', event => { if (!wrap.contains(event.target)) open(false); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !panel.hidden) { open(false); button.focus(); } });
  action.addEventListener('click', async () => {
    action.disabled = true;
    try { render(await (state?.status === 'ready' ? window.okestreUpdates.install() : window.okestreUpdates.check())); }
    catch { wrap.querySelector('#desktop-update-message').textContent = 'Não foi possível concluir. Tente novamente.'; action.disabled = false; }
  });
  window.okestreUpdates.subscribe(render);
  window.okestreUpdates.getState().then(render).catch(() => {});
})();
