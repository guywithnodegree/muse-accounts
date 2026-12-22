const { app, BrowserWindow, ipcMain, session, shell } = require('electron');
const path = require('path');

let mainWindow = null;

// Hosts allowed inside the app: Muse itself plus sign-in providers.
// Keep in sync with ALLOWED_HOSTS in app.js.
const AUTH_HOSTS = [
  'muse.ai', 'meta.ai', 'meta.com', 'github.com', 'facebook.com', 'instagram.com',
  'google.com', 'apple.com', 'microsoft.com', 'live.com',
  'microsoftonline.com',
];

function isAuthHost(url) {
  try {
    const host = new URL(url).hostname;
    return AUTH_HOSTS.some((h) => host === h || host.endsWith('.' + h));
  } catch {
    return false;
  }
}

// Some sign-in providers (notably Google) refuse embedded browsers when
// the user-agent advertises Electron. Present the plain Chromium
// user-agent instead, which is what the tab actually is.
function cleanUserAgent(contents) {
  const ua = contents.getUserAgent()
    .replace(/\sElectron\/[\d.]+/g, '')
    .replace(/\smuse-accounts\/[\d.]+/gi, '');
  contents.setUserAgent(ua);
}

// Keyboard shortcuts must work while an account tab has focus. The tab is a
// webview, so its keys never reach the shell page; catch them here instead
// and forward the action to the shell.
function attachShortcuts(contents) {
  contents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || !(input.control || input.meta)) return;
    const key = (input.key || '').toLowerCase();
    let action = null;
    if (key >= '1' && key <= '9') action = { type: 'select', index: Number(key) - 1 };
    else if (key === 't') action = { type: 'add' };
    else if (input.shift && key === 's') action = { type: 'split' };
    else if (key === 'r') action = { type: 'reload' };
    else if (key === 'tab') action = { type: input.shift ? 'prev' : 'next' };
    if (!action) return;
    event.preventDefault();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('shortcut', action);
    }
  });
}

function guardContents(contents, guardNavigation, ownerWindow = null) {
  cleanUserAgent(contents);

  contents.setWindowOpenHandler(({ url }) => {
    if (url === 'about:blank' || isAuthHost(url)) {
      // Allow the popup, but pin it to this tab's session partition so
      // the login cookie lands in the right account, nowhere else.
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 540,
          height: 740,
          autoHideMenuBar: true,
          title: 'Sign in',
          webPreferences: {
            session: contents.session,
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true,
          },
        },
      };
    }
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  // Apply the same rules inside any sign-in popup this tab opens.
  contents.on('did-create-window', (childWindow) => {
    guardContents(childWindow.webContents, true, childWindow);
  });

  if (guardNavigation) {
    contents.on('will-navigate', (event) => {
      if (event.url === 'about:blank' || isAuthHost(event.url)) return;
      event.preventDefault();
      if (/^https?:\/\//i.test(event.url)) shell.openExternal(event.url);
      if (ownerWindow && !ownerWindow.isDestroyed()) ownerWindow.close();
    });
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 900,
    minHeight: 600,
    frame: false,
    backgroundColor: '#1f2020',
    title: 'Muse Accounts',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      webviewTag: true,
    },
  });

  mainWindow.loadFile(path.join(__dirname, 'index.html'));

  // Debug helper: MUSE_ACCOUNTS_SCREENSHOT=/path/out.png npm start
  // captures the window after a few seconds, then quits.
  if (process.env.MUSE_ACCOUNTS_SCREENSHOT) {
    mainWindow.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        const image = await mainWindow.webContents.capturePage();
        require('fs').writeFileSync(process.env.MUSE_ACCOUNTS_SCREENSHOT, image.toPNG());
        app.quit();
      }, 5000);
    });
  }

  // Sign-in popups (Google, Facebook, Apple, ...) must stay inside the
  // app, in the SAME session partition as the tab that opened them.
  // If they were sent to the user's normal browser instead, the login
  // would complete there and the account tab would never get signed in.
  // Anything that is not Muse or a sign-in provider still opens in the
  // user's normal browser.
  attachShortcuts(mainWindow.webContents);
  mainWindow.webContents.on('did-attach-webview', (_event, contents) => {
    guardContents(contents, false);
    attachShortcuts(contents);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// --- IPC from the shell UI (preload exposes a narrow bridge) ---

ipcMain.on('window:minimize', () => mainWindow && mainWindow.minimize());
ipcMain.on('window:maximize', () => {
  if (!mainWindow) return;
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  else mainWindow.maximize();
});
ipcMain.on('window:close', () => mainWindow && mainWindow.close());

// Wipe one account's isolated session (cookies, storage, cache) when the
// account is removed. Only ever touches that account's own partition.
ipcMain.handle('account:clear-session', async (_event, accountId) => {
  if (!/^[a-z0-9-]+$/i.test(String(accountId))) return false;
  const ses = session.fromPartition(`persist:account-${accountId}`);
  await ses.clearStorageData();
  await ses.clearCache();
  return true;
});

ipcMain.on('open-external', (_event, url) => {
  if (/^https?:\/\//i.test(String(url))) shell.openExternal(url);
});
