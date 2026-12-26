const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

// --url=... (file path or http/https URL). Defaults to local KOMOREBI.html.
function getArg(name) {
  const a = process.argv.find((x) => x.startsWith(`--${name}=`));
  return a ? a.slice(name.length + 3) : null;
}

function resolveUrl() {
  const raw = getArg('url') || process.env.KOMOREBI_URL || '../KOMOREBI.html';
  if (/^https?:\/\//i.test(raw)) return raw;
  const file = path.resolve(app.getAppPath(), raw);
  return fs.existsSync(file) ? `file://${file}` : raw;
}

function vsyncEnabled() {
  const a = getArg('vsync');
  if (a === '0' || a === 'false' || a === 'off') return false;
  if (a === '1' || a === 'true' || a === 'on') return true;
  return true; // default on
}

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
if (!vsyncEnabled()) {
  app.commandLine.appendSwitch('disable-frame-rate-limit');
  app.commandLine.appendSwitch('disable-gpu-vsync');
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    backgroundColor: '#0b0c0a',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });

  win.loadURL(resolveUrl());
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
