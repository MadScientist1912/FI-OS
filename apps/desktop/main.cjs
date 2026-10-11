const { app, BrowserWindow, Menu, ipcMain, dialog, shell, protocol, safeStorage, session } = require('electron');
const { readFile, writeFile, rename, mkdir, stat } = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { randomUUID } = require('node:crypto');
const { validateConfig, trustedNavigation, leaseHeaders } = require('./policy.cjs');
const config = require('./desktop.config.json');
const setupUrl = 'fios://setup/index.html';
protocol.registerSchemesAsPrivileged([{ scheme: 'fios', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
app.setName('FIOS');
const profileDirectory = app.commandLine.getSwitchValue('user-data-dir');
if (profileDirectory && path.isAbsolute(profileDirectory)) app.setPath('userData', path.resolve(profileDirectory));
if (!app.requestSingleInstanceLock()) app.quit();

let setupWindow, productWindow, installationId, token, verifyLicense, licenseTimer;
const isolated = { nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true, allowRunningInsecureContent: false };
function credentialsPath() { return path.join(app.getPath('userData'), 'subscription.dat'); }
async function atomicWrite(file, data) {
  const temporary = `${file}.${randomUUID()}.tmp`;
  await writeFile(temporary, data, { mode: 0o600, flag: 'wx' });
  await rename(temporary, file);
}
function currentLease() {
  return verifyLicense(token, { publicKeys: config.licensePublicKeys, installationId });
}
function status() {
  let lease;
  try { lease = currentLease(); } catch { /* No token details leave the main process. */ }
  return { installationId, version: app.getVersion(), configured: validateConfig(config),
    licensed: Boolean(lease), expiresAt: lease?.expiresAt, organisationId: lease?.organisationId,
    portalConfigured: validateConfig(config), channel: config.channel };
}
function requireSetupSender(event) {
  if (!setupWindow || event.sender !== setupWindow.webContents || event.senderFrame !== setupWindow.webContents.mainFrame || event.senderFrame.url !== setupUrl) throw new Error('Unavailable');
}
function hardenContents(contents, auth = false) {
  contents.on('will-attach-webview', (event) => event.preventDefault());
  for (const name of ['will-navigate', 'will-redirect']) contents.on(name, (event, url) => {
    if (!trustedNavigation(url, config, auth)) event.preventDefault();
  });
  contents.setWindowOpenHandler(({ url }) => trustedNavigation(url, config, true)
    ? { action: 'allow', overrideBrowserWindowOptions: { webPreferences: { ...isolated, partition: 'persist:fios-product' } } }
    : { action: 'deny' });
  contents.on('did-create-window', (child) => hardenContents(child.webContents, true));
}
async function showSetup() {
  if (setupWindow && !setupWindow.isDestroyed()) { setupWindow.show(); setupWindow.focus(); return; }
  setupWindow = new BrowserWindow({ width: 1120, height: 800, minWidth: 720, minHeight: 650,
    title: 'FI/OS — Subscription & activation', backgroundColor: '#f6f8fa',
    webPreferences: { ...isolated, preload: path.join(__dirname, 'preload.cjs') } });
  setupWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  setupWindow.webContents.on('will-navigate', (event, url) => { if (url !== setupUrl) event.preventDefault(); });
  await setupWindow.loadURL(setupUrl);
}
async function openProduct() {
  if (!validateConfig(config)) return { ok: false, message: 'The secure FI/OS service is not connected yet.' };
  try { currentLease(); } catch { return { ok: false, message: 'Import a current licence for this computer to continue.' }; }
  if (productWindow && !productWindow.isDestroyed()) { productWindow.show(); productWindow.focus(); return { ok: true }; }
  productWindow = new BrowserWindow({ width: 1440, height: 960, title: 'FI/OS',
    webPreferences: { ...isolated, partition: 'persist:fios-product' } });
  hardenContents(productWindow.webContents);
  productWindow.webContents.on('did-fail-load', (_event, code, _description, _url, mainFrame) => {
    if (mainFrame && code !== -3) { productWindow?.close(); void showSetup(); }
  });
  try { await productWindow.loadURL(config.appUrl); return { ok: true }; }
  catch { return { ok: false, message: 'The secure service could not be reached. Check your connection and try again.' }; }
}

app.whenReady().then(async () => {
  app.setAppUserModelId('com.fios.desktop');
  ({ verifyLicense } = await import(pathToFileURL(path.resolve(__dirname, '../../packages/licensing/src/license.mjs')).href));
  await mkdir(app.getPath('userData'), { recursive: true });
  const identityPath = path.join(app.getPath('userData'), 'installation.json');
  try {
    installationId = JSON.parse(await readFile(identityPath, 'utf8')).installationId;
    if (!/^[a-f0-9-]{36}$/.test(installationId)) throw new Error('Invalid installation');
  } catch {
    installationId = randomUUID();
    await atomicWrite(identityPath, JSON.stringify({ installationId }));
  }
  if (safeStorage.isEncryptionAvailable()) {
    try { token = safeStorage.decryptString(await readFile(credentialsPath())); } catch { token = undefined; }
  }
  const productSession = session.fromPartition('persist:fios-product');
  for (const targetSession of [session.defaultSession, productSession]) {
    targetSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    targetSession.setPermissionCheckHandler(() => false);
  }
  productSession.webRequest.onBeforeSendHeaders((details, callback) => {
    const requestHeaders = { ...details.requestHeaders };
    for (const key of Object.keys(requestHeaders)) if (/^x-fios-(license|installation-id)$/i.test(key)) delete requestHeaders[key];
    let activeToken;
    try { currentLease(); activeToken = token; } catch { activeToken = undefined; }
    callback({ requestHeaders: { ...requestHeaders, ...leaseHeaders(details.url, config, activeToken, installationId) } });
  });
  // The local activation view can read only these three packaged assets.
  protocol.handle('fios', async (request) => {
    const url = new URL(request.url);
    const assets = { '/index.html': 'text/html', '/setup.css': 'text/css', '/setup.js': 'application/javascript' };
    if (url.hostname !== 'setup' || !Object.hasOwn(assets, url.pathname) || url.search) return new Response('Unavailable', { status: 404 });
    return new Response(await readFile(path.join(__dirname, 'renderer', path.basename(url.pathname))), {
      headers: { 'content-type': assets[url.pathname], 'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" },
    });
  });
  ipcMain.handle('fios:status', (event) => { requireSetupSender(event); return status(); });
  ipcMain.handle('fios:import-license', async (event) => {
    requireSetupSender(event);
    if (!validateConfig(config)) return { ok: false, message: 'Activation opens once the secure service is configured.' };
    if (!safeStorage.isEncryptionAvailable()) return { ok: false, message: 'Windows secure storage is unavailable. Contact your administrator.' };
    const selection = await dialog.showOpenDialog(setupWindow, { title: 'Import FI/OS licence', filters: [{ name: 'FI/OS licence', extensions: ['fios-license'] }], properties: ['openFile'] });
    if (selection.canceled || selection.filePaths.length !== 1) return { ok: false, message: 'No licence selected.' };
    try {
      if ((await stat(selection.filePaths[0])).size > 8192) throw new Error('Invalid licence');
      const candidate = (await readFile(selection.filePaths[0], 'utf8')).trim();
      verifyLicense(candidate, { publicKeys: config.licensePublicKeys, installationId });
      await atomicWrite(credentialsPath(), safeStorage.encryptString(candidate));
      token = candidate;
      return { ok: true, message: 'Licence activated. You can now sign in with Microsoft.' };
    } catch { return { ok: false, message: 'This licence is invalid, expired or belongs to another computer. Download a fresh licence from your subscriber portal.' }; }
  });
  ipcMain.handle('fios:open-product', (event) => { requireSetupSender(event); return openProduct(); });
  ipcMain.handle('fios:open-portal', async (event) => {
    requireSetupSender(event);
    if (!validateConfig(config)) return { ok: false, message: 'Subscriptions are not on sale yet. Pricing and the payment account are pending.' };
    await shell.openExternal(config.portalUrl);
    return { ok: true, message: 'The subscriber portal opened in your browser.' };
  });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'FI/OS', submenu: [{ label: 'Subscription & activation', click: () => void showSetup() }, { type: 'separator' }, { role: 'quit' }] },
    { role: 'editMenu' }, { label: 'View', submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'togglefullscreen' }] },
  ]));
  licenseTimer = setInterval(() => {
    try { currentLease(); } catch { if (productWindow && !productWindow.isDestroyed()) { productWindow.close(); void showSetup(); } }
  }, 30000);
  await showSetup();
}).catch(() => { dialog.showErrorBox('FI/OS could not start', 'Contact your administrator with the application version.'); app.quit(); });
app.on('second-instance', () => void showSetup());
app.on('activate', () => void showSetup());
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => clearInterval(licenseTimer));
