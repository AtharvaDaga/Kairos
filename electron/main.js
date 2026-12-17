// Electron "shell" around Kairos. It does two things:
//  1. Starts the backend (server/index.js) as a background process,
//     using Electron's own bundled Node, so the person does NOT need Node.js
//     installed separately once this is packaged into an .exe.
//  2. Opens a normal app window (no browser, no address bar) showing the
//     app. The backend serves the built screens itself, so the window, the
//     links in reminder emails and a plain browser all open the same thing.
//
// Postgres itself is untouched by any of this — it keeps running as its own
// Windows service, the same way it already does.
import { app, BrowserWindow, dialog, session, Menu } from 'electron';
import { fork } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import http from 'http';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.join(__dirname, '..');

// Where the real files live. In dev, everything is just the project folder.
// Packaged, electron-builder splits things into two places under
// "resources": the app's own files (server/, dist/) land in
// resources/app/, while .env is copied as a loose "extraResource" straight
// into resources/ so it's easy to find and edit next to the installed app.
const appBase = app.isPackaged ? path.join(process.resourcesPath, 'app') : projectRoot;
const resourcesBase = app.isPackaged ? process.resourcesPath : projectRoot;

// Load the same .env the backend has always used.
const envPath = path.join(resourcesBase, '.env');
if (fs.existsSync(envPath)) {
  dotenv.config({ path: envPath });
} else if (!app.isPackaged) {
  console.warn('No .env found at', envPath, '— copy .env.example to .env first.');
}

const PORT = process.env.PORT || 8787;
const HEALTH_URL = `http://localhost:${PORT}/api/health`;

let serverProcess = null;
let mainWindow = null;

function startServer() {
  const serverPath = path.join(appBase, 'server', 'index.js');

  // Fork using Electron's own executable, told to behave like plain Node
  // (ELECTRON_RUN_AS_NODE=1). This is what lets the packaged .exe run the
  // backend without the user needing Node.js installed at all.
  serverProcess = fork(serverPath, [], {
    execPath: process.execPath,
    cwd: appBase,
    // KAIROS_DATA_DIR is where reminder emails are saved when no email account is connected.
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', KAIROS_DATA_DIR: process.env.KAIROS_DATA_DIR || app.getPath('userData') },
    silent: false,
  });

  serverProcess.on('error', (err) => {
    console.error('Failed to start backend:', err);
  });

  serverProcess.on('exit', (code) => {
    if (code !== null && code !== 0) {
      console.error('Backend exited unexpectedly with code', code);
    }
  });
}

function waitForServer(attempt = 0) {
  return new Promise((resolve, reject) => {
    const maxAttempts = 40; // ~20 seconds
    const tryOnce = () => {
      const req = http.get(HEALTH_URL, (res) => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        if (attempt >= maxAttempts) {
          reject(new Error('The local server did not start in time.'));
          return;
        }
        setTimeout(() => waitForServer(attempt + 1).then(resolve, reject), 500);
      });
    };
    tryOnce();
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 900,
    minHeight: 600,
    title: 'Kairos',
    autoHideMenuBar: true,
    show: false, // shown once painted, so there's no white flash in dark theme
    backgroundColor: '#0f141a',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  mainWindow.loadURL(`http://localhost:${PORT}/`);
  mainWindow.once('ready-to-show', () => mainWindow && mainWindow.show());

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

let testCount = 0;
// Extra window for testing. Each one has its own storage, so it keeps its own sign-in.
function openTestWindow() {
  testCount += 1;
  const w = new BrowserWindow({
    width: 1280,
    height: 820,
    title: `Kairos test window ${testCount}`,
    backgroundColor: '#0f141a',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      partition: `persist:kairos-test-${testCount}`,
    },
  });
  w.loadURL(`http://localhost:${PORT}/`);
}

// Only one copy at a time (two would fight over the same backend port).
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

app.whenReady().then(async () => {
  // Let Alber use the microphone if the page asks for it.
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    callback(permission === 'media' || permission === 'audioCapture');
  });
  startServer();
  try {
    await waitForServer();
  } catch (err) {
    dialog.showErrorBox(
      'Kairos',
      `Couldn't reach the local server. Make sure Postgres is running and the .env settings are right, then restart the app.\n\n${err.message}`,
    );
  }
  createWindow();

  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Kairos', submenu: [
      { label: 'New test window (separate sign-in)', accelerator: 'CmdOrCtrl+Shift+N', click: openTestWindow },
      { type: 'separator' },
      { role: 'quit' },
    ] },
    { role: 'editMenu' },
    { role: 'viewMenu' },
  ]));

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

function stopServer() {
  if (serverProcess && !serverProcess.killed) {
    serverProcess.kill();
    serverProcess = null;
  }
}

app.on('before-quit', stopServer);
app.on('will-quit', stopServer);
process.on('exit', stopServer);
