// Electron main process: window, native menu, file dialogs.
const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const fs = require('fs/promises');
const path = require('path');

let win = null;
let allowClose = false;
let pendingFile = process.argv.slice(app.isPackaged ? 1 : 2).find(a => !a.startsWith('-') && /\.(spin2?|txt)$/i.test(a)) || null;

const FILTERS = [
  { name: 'Spin2 source', extensions: ['spin2', 'spin'] },
  { name: 'Text', extensions: ['txt'] },
  { name: 'Propeller Bench run (Share run)', extensions: ['benchrun'] },
  { name: 'All files', extensions: ['*'] },
];

async function readFileMeta(p) {
  const bytes = await fs.readFile(p);
  app.addRecentDocument(p);
  return { path: p, name: path.basename(p), bytes: new Uint8Array(bytes) };
}

function createWindow() {
  win = new BrowserWindow({
    width: 1200, height: 900,
    backgroundColor: '#121419',
    title: 'Propeller Bench',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  setupSerial(win);
  win.loadFile(path.join(__dirname, 'index.html'));
  win.on('close', e => {
    if (allowClose) return;
    e.preventDefault();
    win.webContents.send('menu', 'close');      // renderer asks about unsaved changes, then calls close-now
  });
  win.on('closed', () => { win = null; });
  // open external links in the browser, never inside the app
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
}

// Web Serial inside Electron: allow it, and pick the port (asking only when there is a choice)
function setupSerial(w) {
  const ses = w.webContents.session;
  ses.setPermissionCheckHandler((_wc, permission) => permission === 'serial' || permission === 'clipboard-sanitized-write');
  ses.setDevicePermissionHandler(details => details.deviceType === 'serial');
  ses.on('select-serial-port', async (event, ports, _wc, callback) => {
    event.preventDefault();
    if (!ports.length) {
      dialog.showMessageBox(w, { type: 'info', message: 'No serial ports found', detail: 'Plug in the Prop Plug (or other USB serial adapter) and try again.' });
      return callback('');
    }
    const usb = ports.filter(p => p.vendorId);
    const plugs = ports.filter(p => String(p.vendorId).toLowerCase() === '1027' || String(p.vendorId).toLowerCase() === '0403');
    if (plugs.length === 1) return callback(plugs[0].portId);
    if (ports.length === 1) return callback(ports[0].portId);
    const list = (plugs.length ? plugs : usb.length ? usb : ports).slice(0, 8);
    const r = await dialog.showMessageBox(w, {
      type: 'question', message: 'Which serial port is the P2 on?',
      buttons: [...list.map(p => `${p.portName}${p.displayName ? ' — ' + p.displayName : ''}`), 'Cancel'], cancelId: list.length,
    });
    callback(r.response < list.length ? list[r.response].portId : '');
  });
}

function send(cmd) { return () => win && win.webContents.send('menu', cmd); }

function buildMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    {
      label: '&File',
      submenu: [
        { label: 'New', accelerator: 'CmdOrCtrl+N', click: send('new') },
        { label: 'Open…', accelerator: 'CmdOrCtrl+O', click: send('open') },
        { type: 'separator' },
        { label: 'Save', accelerator: 'CmdOrCtrl+S', click: send('save') },
        { label: 'Save As…', accelerator: 'CmdOrCtrl+Shift+S', click: send('saveAs') },
        { type: 'separator' },
        { label: 'Show Demo File', click: send('loadDemo') },
        { type: 'separator' },
        isMac ? { label: 'Close Window', accelerator: 'Cmd+W', click: send('close') }
              : { label: 'Exit', accelerator: 'Alt+F4', click: send('close') },
      ],
    },
    {
      label: '&Edit',
      submenu: [
        { label: 'Undo', accelerator: 'CmdOrCtrl+Z', click: send('undo') },
        { label: 'Redo', accelerator: isMac ? 'Cmd+Shift+Z' : 'Ctrl+Y', click: send('redo') },
        { type: 'separator' },
        { role: 'cut' }, { role: 'copy' }, { role: 'paste' },
        { label: 'Select All', accelerator: 'CmdOrCtrl+A', click: send('selectAll') },
        { type: 'separator' },
        { label: 'Find…', accelerator: 'CmdOrCtrl+F', click: send('find') },
        { label: 'Replace…', accelerator: isMac ? 'Cmd+Alt+F' : 'Ctrl+H', click: send('replace') },
        { label: 'Find Next', accelerator: 'F3', click: send('findNext') },
        { label: 'Find Previous', accelerator: 'Shift+F3', click: send('findPrev') },
      ],
    },
    {
      label: '&Run',
      submenu: [
        { label: 'Compile', accelerator: 'F8', click: send('compile') },
        { label: 'Load RAM', accelerator: 'F10', click: send('loadRam') },
        { label: 'Load Flash', accelerator: 'F11', click: send('loadFlash') },
        { label: 'Run on Virtual P2', accelerator: 'F9', click: send('simulate') },
        { label: 'Show/Hide Build Panel', accelerator: 'CmdOrCtrl+J', click: send('toggleBuild') },
      ],
    },
    {
      label: '&View',
      submenu: [
        { label: 'Larger Text', accelerator: 'CmdOrCtrl+=', click: send('zoomIn') },
        { label: 'Smaller Text', accelerator: 'CmdOrCtrl+-', click: send('zoomOut') },
        { label: 'Reset Text Size', accelerator: 'CmdOrCtrl+0', click: send('zoomReset') },
        { type: 'separator' },
        { label: 'Show Flow Pipes', type: 'checkbox', checked: true, accelerator: 'CmdOrCtrl+Shift+P', click: send('togglePipes') },
        { label: 'Plain White-on-Black Text', type: 'checkbox', checked: false, accelerator: 'CmdOrCtrl+Shift+L', click: send('togglePlain') },
        { type: 'separator' },
        { label: 'Styles…', accelerator: 'CmdOrCtrl+,', click: send('styles') },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        { role: 'toggleDevTools' },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ── IPC ─────────────────────────────────────────────────────────────────────
ipcMain.handle('open-file', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections'], filters: FILTERS });
  if (r.canceled || !r.filePaths.length) return null;
  return Promise.all(r.filePaths.map(readFileMeta));                // (one or more: the app opens each in a tab)
});

ipcMain.handle('read-path', (_e, p) => readFileMeta(p));

// files a program pulls in (OBJ children, FILE data, #include), looked up next to the open file
ipcMain.handle('read-near', async (_e, basePath, name) => {
  const dir = path.dirname(basePath);
  const want = path.resolve(dir, name);
  try { return new Uint8Array(await fs.readFile(want)); } catch {}
  try {                                           // Windows users write names in any case: match case-insensitively
    const d = path.dirname(want), b = path.basename(want).toLowerCase();
    const hit = (await fs.readdir(d)).find(n => n.toLowerCase() === b);
    if (hit) return new Uint8Array(await fs.readFile(path.join(d, hit)));
  } catch {}
  return null;
});

ipcMain.handle('save-binary', async (_e, sourcePath, name, bytes) => {
  const r = await dialog.showSaveDialog(win, {
    defaultPath: sourcePath ? path.join(path.dirname(sourcePath), name) : name,
    filters: [{ name: 'P2 binary', extensions: ['bin', 'binary'] }, { name: 'All files', extensions: ['*'] }],
  });
  if (r.canceled || !r.filePath) return null;
  await fs.writeFile(r.filePath, Buffer.from(bytes));
  return { path: r.filePath, name: path.basename(r.filePath) };
});

ipcMain.handle('save-file', async (_e, p, bytes) => {
  await fs.writeFile(p, Buffer.from(bytes));
  return { path: p, name: path.basename(p) };
});

ipcMain.handle('save-file-as', async (_e, suggested, bytes) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: suggested, filters: FILTERS });
  if (r.canceled || !r.filePath) return null;
  await fs.writeFile(r.filePath, Buffer.from(bytes));
  app.addRecentDocument(r.filePath);
  return { path: r.filePath, name: path.basename(r.filePath) };
});

ipcMain.handle('confirm-discard', async (_e, name) => {
  const r = await dialog.showMessageBox(win, {
    type: 'warning', buttons: ['Save', "Don't Save", 'Cancel'], defaultId: 0, cancelId: 2,
    message: `Save changes to ${name}?`, detail: "Your changes will be lost if you don't save them.",
  });
  return ['save', 'discard', 'cancel'][r.response];
});

ipcMain.handle('initial-file', async () => {
  if (!pendingFile) return null;
  const p = pendingFile; pendingFile = null;
  try { return await readFileMeta(path.resolve(p)); } catch { return null; }
});

ipcMain.on('set-title', (_e, t) => win && win.setTitle(t));
ipcMain.on('set-dirty', (_e, d) => win && win.setDocumentEdited && win.setDocumentEdited(!!d));
ipcMain.on('close-now', () => { allowClose = true; if (win) win.close(); });

// macOS: file double-clicked in Finder
app.on('open-file', (e, p) => { e.preventDefault(); pendingFile = p; });

app.whenReady().then(() => {
  buildMenu();
  createWindow();
  app.on('activate', () => { if (!win) { allowClose = false; createWindow(); } });
});
app.on('window-all-closed', () => app.quit());
