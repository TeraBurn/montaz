// Montaz desktop shell. Two ways to run:
//   electron .                          → the editor window
//   electron . --montaz-render=job.json → headless render job (export or still frames), then quit
import { app, BrowserWindow, dialog, Menu, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from '../server/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const renderArg = process.argv.find((a) => a.startsWith('--montaz-render='));

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

if (renderArg) {
  app.dock?.hide();
  app.whenReady().then(async () => {
    const jobFile = renderArg.slice('--montaz-render='.length);
    const job = JSON.parse(fs.readFileSync(jobFile, 'utf8'));
    let code = 0;
    try {
      const { runJob } = await import('./render.mjs');
      const server = await startServer({});
      await runJob(job, server.origin, server.token);
      server.close();
    } catch (e) {
      code = 1;
      console.error(e);
      fs.writeFileSync(job.statusFile, JSON.stringify({ id: job.id, type: job.type, output: job.output, state: 'error', error: e.message || String(e) }));
    }
    app.exit(code);
  });
  app.on('window-all-closed', () => {});
} else if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  let win = null;

  const native = {
    pickFiles: async () => {
      const r = await dialog.showOpenDialog(win, {
        title: 'Import media',
        properties: ['openFile', 'multiSelections'],
        filters: [
          { name: 'Media', extensions: ['mp4', 'mov', 'm4v', 'webm', 'mkv', 'avi', 'mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'avif'] },
          { name: 'All files', extensions: ['*'] },
        ],
      });
      return r.canceled ? [] : r.filePaths;
    },
    pickSavePath: async ({ defaultPath } = {}) => {
      const r = await dialog.showSaveDialog(win, { title: 'Export video', defaultPath, filters: [{ name: 'MP4 video', extensions: ['mp4'] }] });
      return r.canceled ? '' : r.filePath;
    },
    showItem: async ({ path: p }) => {
      if (p && fs.existsSync(p)) shell.showItemInFolder(p);
      return true;
    },
    openPath: async ({ path: p }) => (p && fs.existsSync(p) ? shell.openPath(p) : ''),
  };

  const createWindow = async () => {
    const server = await startServer({ native });
    win = new BrowserWindow({
      width: 1500,
      height: 940,
      minWidth: 1100,
      minHeight: 680,
      backgroundColor: '#0d1014',
      title: 'Montaz',
      autoHideMenuBar: true,
      webPreferences: { preload: path.join(here, 'preload.cjs'), contextIsolation: true, sandbox: true, backgroundThrottling: false },
    });
    win.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//.test(url)) shell.openExternal(url);
      return { action: 'deny' };
    });
    await win.loadURL(server.url);
    win.on('closed', () => (win = null));
    // Self-check for CI and packaging: `--montaz-screenshot=out.png` saves a picture of the window and quits.
    const shot = process.argv.find((a) => a.startsWith('--montaz-screenshot='));
    if (shot) {
      await new Promise((r) => setTimeout(r, 2500));
      fs.writeFileSync(shot.slice('--montaz-screenshot='.length), (await win.webContents.capturePage()).toPNG());
      app.quit();
    }
  };

  if (process.platform !== 'darwin') Menu.setApplicationMenu(null);
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  app.whenReady().then(createWindow);
  app.on('window-all-closed', () => app.quit());
}
