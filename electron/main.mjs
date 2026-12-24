// Montaz desktop shell. Two ways to run:
//   electron .                          → the editor window
//   electron . --montaz-render=job.json → headless render job (export or still frames), then quit
import { app, BrowserWindow, dialog, Menu, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from '../server/index.mjs';
import { isAppLink } from '../core/assistants.mjs';
import { stopLight } from '../core/light.mjs';
import { MEDIA_EXT } from '../core/media.mjs';
import { createUpdater } from './updater.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const renderArg = process.argv.find((a) => a.startsWith('--montaz-render='));

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// As on a computer without a graphics card, for trying things out there: MONTAZ_NO_GPU=1 node test/direct.mjs
if (process.env.MONTAZ_NO_GPU) app.commandLine.appendSwitch('disable-gpu');

const SAVE_KINDS = {
  montaz: { title: 'Save a copy of the project', name: 'Montaz project', ext: ['montaz'] },
  srt: { title: 'Export subtitles', name: 'SubRip subtitles', ext: ['srt'] },
  vtt: { title: 'Export subtitles', name: 'WebVTT subtitles', ext: ['vtt'] },
  txt: { title: 'Export transcript', name: 'Text', ext: ['txt'] },
};
const OPEN_KINDS = {
  project: { title: 'Open a project', name: 'Montaz project', ext: ['montaz', 'json'] },
  subtitles: { title: 'Import subtitles', name: 'Subtitles', ext: ['srt', 'vtt'] },
};

const OPENABLE =/\.(mp4|mov|m4v|webm|mkv|avi|mp3|wav|m4a|aac|ogg|flac|png|jpe?g|webp|gif|avif|srt|vtt|txt|json|zip|montaz)$/i;

// Every window: no camera, microphone, notifications or other permissions, no navigation away from Montaz's own
// local server, and no <webview>. Links to the web open in the normal browser instead.
app.on('web-contents-created', (_e, contents) => {
  const allowed = (p) => p === 'clipboard-sanitized-write' || p === 'fullscreen';
  contents.session.setPermissionRequestHandler((_wc, permission, done) => done(allowed(permission)));
  contents.session.setPermissionCheckHandler((_wc, permission) => allowed(permission));
  contents.on('will-attach-webview', (ev) => ev.preventDefault());
  contents.on('will-navigate', (ev, url) => {
    const here = contents.getURL();
    if (here && new URL(url).origin === new URL(here).origin) return;
    ev.preventDefault();
    if (/^https?:\/\//.test(url) && !/^https?:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url)) shell.openExternal(url);
  });
});

if (renderArg) {
  app.dock?.hide();
  app.whenReady().then(async () => {
    const jobFile = renderArg.slice('--montaz-render='.length);
    const job = JSON.parse(fs.readFileSync(jobFile, 'utf8'));
    let code = 0;
    try {
      const { runJob } = await import('./render.mjs');
      const shown = {}; // what the page of this job sees; runJob fills it in
      const server = await startServer({ job: shown });
      await runJob(job, server.origin, server.token, shown);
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
  const updater = createUpdater();

  const native = {
    ...updater.native,
    pickFiles: async () => {
      const r = await dialog.showOpenDialog(win, {
        title: 'Import media',
        properties: ['openFile', 'multiSelections'],
        filters: [
          { name: 'Media', extensions: MEDIA_EXT.map((x) => x.slice(1)) },
          { name: 'All files', extensions: ['*'] },
        ],
      });
      return r.canceled ? [] : r.filePaths;
    },
    pickSavePath: async ({ defaultPath } = {}) => {
      const r = await dialog.showSaveDialog(win, { title: 'Export video', defaultPath, filters: [{ name: 'MP4 video', extensions: ['mp4'] }] });
      return r.canceled ? '' : r.filePath;
    },
    // Generic save / open dialogs. `kind` picks the file type, so the page cannot ask for anything else.
    pickSave: async ({ kind = 'montaz', defaultPath, title } = {}) => {
      const f = SAVE_KINDS[kind];
      if (!f) return '';
      const r = await dialog.showSaveDialog(win, { title: title || f.title, defaultPath, filters: [{ name: f.name, extensions: f.ext }] });
      return r.canceled ? '' : r.filePath;
    },
    pickOpen: async ({ kind = 'project', title } = {}) => {
      if (kind === 'folder') {
        const r = await dialog.showOpenDialog(win, { title: title || 'Open a project folder', properties: ['openDirectory'] });
        return r.canceled ? '' : r.filePaths[0];
      }
      const f = OPEN_KINDS[kind];
      if (!f) return '';
      const r = await dialog.showOpenDialog(win, { title: title || f.title, properties: ['openFile'], filters: [{ name: f.name, extensions: f.ext }, { name: 'All files', extensions: ['*'] }] });
      return r.canceled ? '' : r.filePaths[0];
    },
    showItem: async ({ path: p }) => {
      if (p && fs.existsSync(p)) shell.showItemInFolder(p);
      return true;
    },
    // Is Claude or ChatGPT here? The system knows which program opens their links.
    assistants: async () => ({ claude: !!app.getApplicationNameForProtocol('claude://'), chatgpt: !!app.getApplicationNameForProtocol('codex://') }),
    // Opens one of them in a folder with a message written, not sent (core/assistants.mjs makes the link). No other links.
    openAssistant: async ({ link }) => {
      if (!isAppLink(link)) throw new Error('Montaz can open Claude or ChatGPT.');
      await shell.openExternal(link);
      return true;
    },
    // Opens an exported video, a picture or a folder with the system's own app; never a program or script.
    openPath: async ({ path: p }) => {
      if (!p || !fs.existsSync(p)) return '';
      const ok = fs.statSync(p).isDirectory() || OPENABLE.test(p);
      return ok ? shell.openPath(p) : 'Montaz opens only folders and media files.';
    },
  };

  // A .montaz file double-clicked in Explorer / Finder, or given on the command line, opens as a new project.
  let server = null;
  const pending = [];
  const projectFileIn = (argv) => argv.slice(1).find((a) => /\.montaz$/i.test(a) && fs.existsSync(a));
  const openFile = (file) => {
    if (!file) return;
    if (!server || !win) return void pending.push(file);
    server.openFile(file).catch((e) => dialog.showErrorBox('Montaz', `Could not open ${path.basename(file)}:\n${e.message}`));
  };
  app.on('open-file', (e, file) => (e.preventDefault(), openFile(file)));
  openFile(projectFileIn(process.argv));

  const createWindow = async () => {
    server = await startServer({ native });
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
    // Give the page a moment to connect to the event stream, then open what was waiting.
    if (pending.length) setTimeout(() => pending.splice(0).forEach(openFile), 1200);
    // Self-check for CI and packaging: `--montaz-screenshot=out.png` saves a picture of the window and quits.
    const shot = process.argv.find((a) => a.startsWith('--montaz-screenshot='));
    if (shot) {
      await new Promise((r) => setTimeout(r, 2500));
      fs.writeFileSync(shot.slice('--montaz-screenshot='.length), (await win.webContents.capturePage()).toPNG());
      app.quit();
    }
  };

  if (process.platform !== 'darwin') Menu.setApplicationMenu(null);
  app.on('second-instance', (_e, argv) => {
    openFile(projectFileIn(argv));
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  app.whenReady().then(createWindow).then(() => updater.start());
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', stopLight); // FFmpeg would go on by itself
}
