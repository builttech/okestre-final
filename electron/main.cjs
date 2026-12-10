const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
function argument(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}
const home = path.resolve(argument('--home') || path.join(process.env.LOCALAPPDATA || app.getPath('appData'), 'OkestreDesktop'));
app.setPath('userData', path.join(home, 'electron'));
const smoke = argument('--smoke-test');
let window, backend, origin, quitting = false, stopped = false;
let updates;
let editing;
ipcMain.handle('editor-clipboard-origin', (event, value) => {
  if (!trustedSender(event)) throw new Error('Untrusted editor request');
  editing.register(value);
});
async function saveBuilderBeforeClose() {
  if (!window || window.isDestroyed()) return;
  await window.webContents.executeJavaScript('window.okestreBuilderUI ? window.okestreBuilderUI.flushAll() : true');
}

function trustedSender(event) {
  if (!window || window.isDestroyed() || event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame) return false;
  try { return new URL(event.senderFrame.url).origin === origin; } catch { return false; }
}

function prepareUpdateInstall() {
  quitting = true;
  updates?.stop();
  if (!backend || stopped) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('backend_shutdown_timeout')), 20000);
    backend.once('exit', () => { clearTimeout(timeout); resolve(); });
    send({ type: 'shutdown' });
    backend.stdin.end();
  });
}

for (const [channel, method] of [['updates-state', 'snapshot'], ['updates-check', 'check'], ['updates-install', 'install']]) {
  ipcMain.handle(channel, event => {
    if (!trustedSender(event)) throw new Error('Untrusted update request');
    return updates?.[method]();
  });
}

function external(url) {
  try { if (['https:', 'http:', 'mailto:'].includes(new URL(url).protocol)) shell.openExternal(url).catch(() => {}); } catch {}
}
function send(message) {
  if (backend?.stdin.writable) backend.stdin.write(JSON.stringify(message) + '\n');
}
function startBackend() {
  fs.mkdirSync(home, { recursive: true });
  const log = fs.createWriteStream(path.join(home, 'electron-backend.log'), { flags: 'a' });
  const executable = app.isPackaged
    ? path.join(process.resourcesPath, 'backend', 'OkestreBackend.exe')
    : process.env.OKESTRE_PYTHON || path.join(root, '.venv-sdk', 'Scripts', 'python.exe');
  const args = app.isPackaged ? [] : [path.join(root, 'okestre-electron-backend.py')];
  args.push('--home', home);
  if (argument('--agent-home')) args.push('--agent-home', argument('--agent-home'));
  backend = spawn(executable, args, { cwd: app.isPackaged ? process.resourcesPath : root, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  backend.stdin.on('error', () => {});
  backend.stderr.pipe(log);
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('O backend não iniciou em 120 segundos.')), 120000);
    backend.once('error', error => { stopped = true; clearTimeout(timeout); log.end(); reject(error); });
    backend.once('exit', (code) => {
      stopped = true;
      clearTimeout(timeout);
      log.end();
      if (!quitting) {
        reject(new Error(`O backend encerrou (${code}). Consulte ${home}/electron-backend.log`));
        if (window) { dialog.showErrorBox('Okestre Desktop', 'O backend encerrou inesperadamente. Consulte electron-backend.log no perfil do aplicativo.'); app.quit(); }
      }
    });
    createInterface({ input: backend.stdout }).on('line', async line => {
      let message;
      try { message = JSON.parse(line); } catch { return; }
      if (message.type === 'ready') {
        try {
          const url = new URL(message.url);
          if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1') throw new Error('Endereço do backend inválido.');
          origin = url.origin;
          clearTimeout(timeout);
          resolve(message.url);
        } catch (error) { reject(error); }
      } else if (message.type === 'work-consent') {
        let choice = 'cancel';
        try {
          if (window && !window.isDestroyed() && typeof message.path === 'string' && typeof message.name === 'string') {
            const result = await dialog.showMessageBox(window, {
              type: 'question', title: 'Autorizar projeto para ChatGPT Work',
              message: 'Autorizar acesso ao projeto "' + message.name + '"?',
              detail: message.path + '\n\nA autorização permanece até ser revogada no Okestre Local. Escolha leitura ou edição. As permissões OAuth e aprovações de comandos continuam válidas.',
              buttons: ['Cancelar', 'Somente leitura', 'Permitir edição'], defaultId: 0, cancelId: 0, noLink: true,
            });
            choice = ['cancel', 'read', 'write'][result.response] || 'cancel';
          }
        } catch {}
        send({ type: 'work-consent-result', id: message.id, choice });
      } else if (message.type === 'ops-consent') {
        let approved = false;
        try {
          if (window && !window.isDestroyed() && typeof message.project === 'string'
              && typeof message.tool === 'string' && typeof message.preview === 'string') {
            const result = await dialog.showMessageBox(window, {
              type: 'warning', title: 'Autorizar operação Shard Cloud',
              message: 'Projeto: ' + message.project + '\nFerramenta: ' + message.tool,
              detail: 'Esta operação usa a chave Shard Cloud deste projeto e pode atingir recursos da conta.\nConfira os parâmetros (segredos ocultos):\n' + message.preview + '\n\nAutorizar somente esta operação?',
              buttons: ['Cancelar', 'Autorizar operação'], defaultId: 0, cancelId: 0, noLink: true,
            });
            approved = result.response === 1;
          }
        } catch {}
        send({ type: 'ops-consent-result', id: message.id, approved });
      } else if (message.type === 'choose-agent') {
        try {
          const result = await dialog.showOpenDialog(window, { title: 'Selecionar OkestreLocal.exe', properties: ['openFile'], filters: [{ name: 'Aplicativo Windows', extensions: ['exe'] }] });
          send({ type: 'dialog-result', paths: result.canceled ? [] : result.filePaths });
        } catch { send({ type: 'dialog-result', paths: [] }); }
      }
    });
  });
}

ipcMain.on('window-action', (event, action) => {
  if (!window || event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame) return;
  if (new URL(event.senderFrame.url).origin !== origin) return;
  if (action === 'minimize') window.minimize();
  if (action === 'toggle_maximize') window.isMaximized() ? window.unmaximize() : window.maximize();
  if (action === 'close') window.close();
});

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (window) { if (window.isMinimized()) window.restore(); window.show(); window.focus(); } });
  app.whenReady().then(async () => {
    const url = await startBackend();
    window = new BrowserWindow({
      title: 'Okestre Desktop', width: 1440, height: 950, minWidth: 1000, minHeight: 700,
      show: false, frame: false, backgroundColor: '#111111',
      icon: app.isPackaged ? path.join(process.resourcesPath, 'okestre.ico') : path.join(root, 'resources/brand/okestre.ico'),
      webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: !smoke },
    });
    editing = require('./editing.cjs').installEditing(window, () => origin);
    let closeApproved = false, closePending = false;
    window.on('close', event => {
      if (quitting || closeApproved) return;
      event.preventDefault();
      if (closePending) return;
      closePending = true;
      saveBuilderBeforeClose().then(() => { closeApproved = true; window.close(); }).catch(() => {
        closePending = false;
        dialog.showErrorBox('Builder Visual', 'O salvamento não foi confirmado. O aplicativo continuará aberto. Salve o projeto no Builder e tente fechar novamente.');
      });
    });
    const { autoUpdater } = require('electron-updater');
    const { createUpdateController } = require('./updater.cjs');
    updates = createUpdateController({
      // Automatic updates remain paused until a distribution endpoint is configured.
      updater: autoUpdater, version: app.getVersion(), enabled: false,
      publish: state => { if (!window.isDestroyed()) window.webContents.send('updates-changed', state); },
      prepareInstall: prepareUpdateInstall,
      recoverInstall: () => { quitting = false; app.relaunch(); app.quit(); },
      log: code => fs.appendFileSync(path.join(home, 'electron-updates.log'), `${new Date().toISOString()} ${String(code).replace(/[\r\n]/g, '')}\n`),
    });
    window.webContents.setWindowOpenHandler(({ url }) => { external(url); return { action: 'deny' }; });
    window.webContents.on('will-navigate', (event, url) => { if (new URL(url).origin !== origin) { event.preventDefault(); external(url); } });
    window.webContents.on('will-attach-webview', event => event.preventDefault());
    window.webContents.on('did-finish-load', async () => {
      if (new URL(window.webContents.getURL()).origin !== origin) return;
      await window.webContents.executeJavaScript(fs.readFileSync(path.join(__dirname, 'window-chrome.js'), 'utf8'));
      if (updates.snapshot().status !== 'disabled') {
        await window.webContents.executeJavaScript(fs.readFileSync(path.join(__dirname, 'update-ui.js'), 'utf8'));
      }
    });
    await window.loadURL(url);
    updates.start();
    if (!smoke) window.show();
    else {
      if (argument('--smoke-show') === 'true') window.showInactive();
      let result;
      for (let attempt = 0; attempt < 150; attempt++) {
        result = await window.webContents.executeJavaScript(`({ ready: typeof state !== 'undefined' && Boolean(state.apiKey), tabs: Array.from(document.querySelectorAll('.nav-item[data-tab]')).map(e => e.dataset.tab), controls: !!document.getElementById('desktop-window-controls'), isolated: typeof require === 'undefined' && typeof process === 'undefined', electron: !!window.okestreWindow })`);
        if (result.ready && result.controls) break;
        await new Promise(resolve => setTimeout(resolve, 200));
      }
      result.complete_ui = ['tab-sdd', 'tab-discovery', 'tab-git', 'tab-documents', 'tab-builder-visual', 'tab-agent', 'tab-qa'].every(tab => result.tabs.includes(tab)) && !['tab-frontend-preview','tab-ui-canvas'].some(tab => result.tabs.includes(tab));
      if (argument('--smoke-script')) {
        result.scenario = await window.webContents.executeJavaScript(fs.readFileSync(path.resolve(argument('--smoke-script')), 'utf8'));
      }
      await new Promise(resolve => setTimeout(resolve, 500));
      result.controls_visible = await window.webContents.executeJavaScript(`(() => { const r = document.getElementById('desktop-window-controls').getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.right <= innerWidth; })()`);
      const screenshot = await window.webContents.capturePage();
      fs.writeFileSync(path.resolve(smoke) + '.png', screenshot.toPNG());
      fs.writeFileSync(path.resolve(smoke), JSON.stringify(result, null, 2));
      process.exitCode = result.ready && result.complete_ui && result.controls_visible && result.isolated && (!result.scenario || result.scenario.ok === true) ? 0 : 1;
      app.quit();
    }
  }).catch(error => {
    fs.mkdirSync(home, { recursive: true });
    fs.writeFileSync(path.join(home, 'electron-startup-error.txt'), error.stack || String(error));
    if (!smoke) dialog.showErrorBox('Não foi possível abrir o Okestre', String(error));
    process.exitCode = 1;
    app.quit();
  });
}
app.on('window-all-closed', () => app.quit());
app.on('before-quit', event => {
  updates?.stop();
  if (!backend || stopped) return;
  event.preventDefault();
  if (quitting) return;
  quitting = true;
  saveBuilderBeforeClose().then(() => {
    send({ type: 'shutdown' });
    backend.stdin.end();
    const timer = setTimeout(() => {
      if (process.platform === 'win32') spawn('taskkill', ['/pid', String(backend.pid), '/T', '/F'], { windowsHide: true });
      else backend.kill();
    }, 20000);
    backend.once('exit', () => { clearTimeout(timer); app.quit(); });
  }).catch(() => {
    quitting = false;
    dialog.showErrorBox('Builder Visual', 'O projeto ainda não foi salvo. Salve no Builder antes de encerrar o Okestre.');
  });
});
