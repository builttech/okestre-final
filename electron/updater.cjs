// Own the UI state independently of the updater transport; never expose release paths to the renderer.
function createUpdateController({ updater, version, enabled, publish, prepareInstall, recoverInstall = () => {}, log = () => {} }) {
  let state = { status: enabled ? 'idle' : 'disabled', currentVersion: version, version: null, percent: 0, message: enabled ? 'Verificação automática ativada.' : 'Atualizações disponíveis no aplicativo instalado.' };
  let checking = false;
  let installing = false;
  let timer, interval;
  const snapshot = () => ({ ...state });
  function set(patch) { state = { ...state, ...patch }; publish(snapshot()); }
  function fail(error) {
    log(error?.code || 'update_error');
    const wasInstalling = installing;
    installing = false;
    set({ status: 'error', message: wasInstalling ? 'Não foi possível iniciar a instalação. O aplicativo será reaberto.' : 'Não foi possível atualizar. Confira a conexão e tente novamente.' });
    if (wasInstalling) recoverInstall();
  }
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = false;
  updater.allowDowngrade = false;
  updater.allowPrerelease = false;
  updater.on('checking-for-update', () => set({ status: 'checking', message: 'Procurando uma nova versão…' }));
  updater.on('update-available', info => set({ status: 'downloading', version: String(info.version), percent: 0, message: `Versão ${info.version} disponível. Baixando em segundo plano…` }));
  updater.on('update-not-available', () => set({ status: 'current', version: null, percent: 0, message: 'Você está usando a versão mais recente.' }));
  updater.on('download-progress', progress => set({ status: 'downloading', percent: Math.max(0, Math.min(100, Number(progress.percent) || 0)), message: 'Baixando em segundo plano. Você pode continuar trabalhando.' }));
  updater.on('update-downloaded', info => set({ status: 'ready', version: String(info.version), percent: 100, message: 'Atualização pronta. Salve seus arquivos antes de reiniciar.' }));
  updater.on('error', fail);
  async function check() {
    if (!enabled || checking || ['downloading', 'ready', 'installing'].includes(state.status)) return snapshot();
    checking = true;
    try {
      const result = await updater.checkForUpdates();
      // checkForUpdates resolves before the automatic download finishes.
      if (result?.downloadPromise) await result.downloadPromise;
    } catch (error) { if (state.status !== 'error') fail(error); }
    finally { checking = false; }
    return snapshot();
  }
  async function install() {
    if (!enabled || installing || state.status !== 'ready') return snapshot();
    installing = true;
    set({ status: 'installing', message: 'Encerrando o backend para instalar a atualização…' });
    try {
      await prepareInstall();
      updater.quitAndInstall(true, true);
    } catch (error) { fail(error); }
    return snapshot();
  }
  return { snapshot, check, install,
    start() {
      if (!enabled || timer || interval) return;
      timer = setTimeout(check, 15000); timer.unref?.();
      interval = setInterval(check, 4 * 60 * 60 * 1000); interval.unref?.();
    },
    stop() { clearTimeout(timer); clearInterval(interval); timer = interval = null; },
  };
}

module.exports = { createUpdateController };
