const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createUpdateController } = require('../electron/updater.cjs');

function fixture(options = {}) {
  const updater = new EventEmitter();
  const states = [], calls = [];
  updater.checkForUpdates = async () => { calls.push('check'); updater.emit('checking-for-update'); updater.emit('update-not-available'); };
  updater.quitAndInstall = (...args) => calls.push(['install', ...args]);
  const controller = createUpdateController({ updater, version: '1.2.0', enabled: true, publish: state => states.push(state), prepareInstall: async () => calls.push('backend-stopped'), ...options });
  return { updater, controller, states, calls };
}

test('background download completes and installation waits for backend shutdown', async () => {
  const { updater, controller, calls } = fixture();
  assert.equal(updater.autoDownload, true);
  assert.equal(updater.autoInstallOnAppQuit, false);
  assert.equal(updater.allowDowngrade, false);
  assert.equal(updater.allowPrerelease, false);
  await controller.install();
  assert.deepEqual(calls, []);
  updater.emit('update-available', { version: '1.3.0' });
  updater.emit('download-progress', { percent: 43.4 });
  assert.equal(controller.snapshot().percent, 43.4);
  await controller.check();
  assert.deepEqual(calls, []);
  updater.emit('update-downloaded', { version: '1.3.0' });
  await controller.check();
  assert.equal(controller.snapshot().status, 'ready');
  await Promise.all([controller.install(), controller.install()]);
  assert.deepEqual(calls, ['backend-stopped', ['install', true, true]]);
});

test('concurrent checks are coalesced and download rejections handled', async () => {
  const { updater, controller } = fixture();
  let checks = 0, rejectDownload;
  updater.checkForUpdates = async () => {
    checks++;
    updater.emit('update-available', { version: '1.3.0' });
    return { downloadPromise: new Promise((_resolve, reject) => { rejectDownload = reject; }) };
  };
  const pending = controller.check();
  await controller.check();
  rejectDownload(new Error('network interrupted'));
  await pending;
  assert.equal(checks, 1);
  assert.equal(controller.snapshot().status, 'error');
  updater.checkForUpdates = async () => updater.emit('update-not-available');
  await controller.check();
  assert.equal(controller.snapshot().status, 'current');
});

test('development mode never checks or installs', async () => {
  const { controller, calls } = fixture({ enabled: false });
  controller.start(); await controller.check(); await controller.install(); controller.stop();
  assert.deepEqual(calls, []);
  assert.equal(controller.snapshot().status, 'disabled');
});

test('failed backend shutdown prevents installer and requests recovery', async () => {
  let recovered = false;
  const { updater, controller, calls } = fixture({ prepareInstall: async () => { throw new Error('timeout'); }, recoverInstall: () => { recovered = true; } });
  updater.emit('update-downloaded', { version: '1.3.0' });
  await controller.install();
  assert.deepEqual(calls, []);
  assert.equal(recovered, true);
  assert.equal(controller.snapshot().status, 'error');
});

test('provider errors never expose transport URLs, credentials or paths to the UI', () => {
  const { updater, controller } = fixture();
  updater.emit('error', new Error('https://user:secret@example.com/private/setup.exe'));
  assert.equal(controller.snapshot().status, 'error');
  assert.ok(!JSON.stringify(controller.snapshot()).includes('secret'));
});
