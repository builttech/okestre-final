const { Menu } = require('electron');

function installEditing(window, getOrigin) {
  const editors = new Set();
  const menu = Menu.buildFromTemplate([{ label: 'Editar', submenu: [
    { role: 'undo', label: 'Desfazer' }, { role: 'redo', label: 'Refazer' },
    { type: 'separator' }, { role: 'cut', label: 'Recortar' },
    { role: 'copy', label: 'Copiar' }, { role: 'paste', label: 'Colar' },
    { role: 'selectAll', label: 'Selecionar tudo' },
  ] }]);
  window.setMenu(menu);
  window.setMenuBarVisibility(false);
  function register(value) {
    const url = new URL(value);
    if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || !url.port || value !== url.origin) throw new Error('Invalid editor origin');
    editors.add(url.origin);
  }
  function allowed(contents, permission, url) {
    if (contents !== window.webContents || window.isDestroyed()) return false;
    if (!['clipboard-read', 'clipboard-sanitized-write'].includes(permission)) return false;
    try {
      if (new URL(contents.getURL()).origin !== getOrigin()) return false;
      const origin = new URL(url).origin;
      return origin === getOrigin() || editors.has(origin);
    } catch { return false; }
  }
  const session = window.webContents.session;
  session.setPermissionRequestHandler((contents, permission, callback, details) =>
    callback(allowed(contents, permission, details.requestingUrl)));
  session.setPermissionCheckHandler((contents, permission, requestingOrigin) =>
    allowed(contents, permission, requestingOrigin));
  return { register };
}
module.exports = { installEditing };
