const { app, BrowserWindow, ipcMain, globalShortcut, Menu } = require('electron');

const path = require('path');


Menu.setApplicationMenu(null);
let mainWindow = null;
let adminWindow = null;

// ─── Main Window ───────────────────────────────────────────────────────────────
function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1080,
    height: 1920,
    resizable: true,
    fullscreen: false,          // set true saat event
    backgroundColor: '#000000',
    title: 'ADU SUARA',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// ─── Admin Window ──────────────────────────────────────────────────────────────
function openAdminWindow() {
  if (adminWindow) {
    adminWindow.focus();
    return;
  }

  adminWindow = new BrowserWindow({
    width: 960,
    height: 720,
    minWidth: 860,
    minHeight: 600,
    title: 'Admin Panel — ADU SUARA',
    backgroundColor: '#0f0f1a',
    parent: mainWindow,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  adminWindow.loadFile(path.join(__dirname, 'renderer', 'admin.html'));
  adminWindow.setMenu(null);

  adminWindow.on('closed', () => {
    adminWindow = null;
  });
}

// ─── App Lifecycle ─────────────────────────────────────────────────────────────
app.whenReady().then(() => {
  createMainWindow();

  // Ctrl+Shift+A buka admin panel dari mana saja
  globalShortcut.register('CommandOrControl+Shift+A', () => {
    openAdminWindow();
  });

  globalShortcut.register('F11', () => {
    if (mainWindow) {
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
    }
  });

});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

// ─── IPC Handlers ──────────────────────────────────────────────────────────────
ipcMain.on('open-admin', () => {
  openAdminWindow();
});

ipcMain.on('close-admin', () => {
  if (adminWindow) adminWindow.close();
});

ipcMain.on('toggle-fullscreen', () => {
  if (mainWindow) {
    mainWindow.setFullScreen(!mainWindow.isFullScreen());
  }
});
