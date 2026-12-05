// Updates from GitHub Releases (github.com/TeraBurn/montaz/releases).
//
// Windows installer builds update themselves: Montaz downloads the new installer in the background, checks its
// SHA-512 against latest.yml from the same release, and installs it when you press "Restart to update" (or when
// you next quit). Projects and settings live outside the app folder, so nothing of yours is touched.
//
// Everything else (the portable zip, macOS while it is not code-signed, running from source) is told that a new
// version exists and gets a button to the download page: those builds cannot replace themselves safely.
//
// Nothing is downloaded without the user pressing a button, and GitHub is not contacted at all until the user
// presses "Check now" or answers yes to automatic checks (asked once; changeable in Settings → Updates).
// For testing, MONTAZ_UPDATE_URL points the updater at another server with the same files (generic provider).
import { app, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { readConfig } from '../core/config.mjs';

const REPO = 'TeraBurn/montaz';
const RELEASES = `https://github.com/${REPO}/releases`;
const EVERY = 6 * 3600 * 1000;

const newer = (a, b) => {
  // true when version a is newer than b (x.y.z, a pre-release counts as older than the same x.y.z)
  const parse = (v) => {
    const [main, pre = ''] = String(v).replace(/^v/, '').split('-');
    return { n: main.split('.').map((x) => parseInt(x, 10) || 0), pre };
  };
  const A = parse(a), B = parse(b);
  for (let i = 0; i < 3; i++) if ((A.n[i] || 0) !== (B.n[i] || 0)) return (A.n[i] || 0) > (B.n[i] || 0);
  if (A.pre === B.pre) return false;
  return !A.pre || (!!B.pre && A.pre > B.pre);
};

export function createUpdater() {
  const current = app.getVersion();
  const testFeed = process.env.MONTAZ_UPDATE_URL || '';
  const installable = app.isPackaged && process.platform === 'win32' && (fs.existsSync(path.join(process.resourcesPath, 'app-update.yml')) || !!testFeed);
  let status = { state: 'idle', current, latest: '', percent: 0, notes: '', url: RELEASES, installable, error: '', checkedAt: 0 };
  const set = (patch) => (status = { ...status, ...patch });
  let au = null;

  const getAutoUpdater = async () => {
    if (au) return au;
    const mod = await import('electron-updater');
    au = (mod.default || mod).autoUpdater;
    au.autoDownload = false; // only when the user presses Download
    au.autoInstallOnAppQuit = true; // a finished download installs when Montaz quits
    au.allowPrerelease = false;
    au.allowDowngrade = false;
    au.logger = null;
    if (testFeed) au.setFeedURL({ provider: 'generic', url: testFeed });
    au.on('checking-for-update', () => set({ state: 'checking', error: '' }));
    au.on('update-available', (i) => set({ state: 'available', latest: i.version, notes: typeof i.releaseNotes === 'string' ? i.releaseNotes : '', url: `${RELEASES}/tag/v${i.version}` }));
    au.on('update-not-available', () => set({ state: 'none' }));
    au.on('download-progress', (p) => set({ state: 'downloading', percent: Math.round(p.percent || 0) }));
    au.on('update-downloaded', (i) => set({ state: 'ready', latest: i.version, percent: 100 }));
    au.on('error', (e) => set({ state: 'error', error: friendly(e) }));
    return au;
  };

  const friendly = (e) => {
    const m = String(e?.message || e || '');
    if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|net::ERR_/i.test(m)) return 'No connection to GitHub. Check the internet connection and try again.';
    if (/sha512 checksum mismatch/i.test(m)) return 'The downloaded file did not match its checksum, so it was thrown away. Try again later.';
    if (/404|No published versions/i.test(m)) return 'No published release was found yet.';
    return m.split('\n')[0].slice(0, 300);
  };

  // Builds that cannot install by themselves ask GitHub's public API for the latest release.
  const checkByApi = async () => {
    set({ state: 'checking', error: '' });
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'Montaz-updater' } });
    if (r.status === 404) return set({ state: 'none' });
    if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
    const rel = await r.json();
    const latest = String(rel.tag_name || '').replace(/^v/, '');
    const url = /^https:\/\/github\.com\//.test(rel.html_url) ? rel.html_url : RELEASES;
    return set(latest && newer(latest, current) ? { state: 'available', latest, notes: String(rel.body || '').slice(0, 4000), url } : { state: 'none', latest });
  };

  const check = async () => {
    if (status.state === 'downloading' || status.state === 'ready') return status;
    try {
      if (installable) await (await getAutoUpdater()).checkForUpdates();
      else await checkByApi();
    } catch (e) {
      set({ state: 'error', error: friendly(e) });
    }
    set({ checkedAt: Date.now() });
    return status;
  };

  // Automatic checks only after the user said yes (Settings → Updates, or the question on the home screen).
  const automatic = () => readConfig().autoUpdate === true;
  let timer = null;
  const start = () => {
    if (!app.isPackaged && !testFeed) return; // no nagging while developing
    setTimeout(() => automatic() && check(), 8000);
    timer = setInterval(() => automatic() && check(), EVERY);
    timer.unref?.();
  };

  return {
    start,
    // Functions the page may call through the local server (see `native` in main.mjs).
    native: {
      updateStatus: async () => ({ ...status, automatic: automatic() }),
      updateCheck: async () => ({ ...(await check()), automatic: automatic() }),
      updateDownload: async () => {
        if (!installable || status.state !== 'available') return status;
        set({ state: 'downloading', percent: 0 });
        (await getAutoUpdater()).downloadUpdate().catch((e) => set({ state: 'error', error: friendly(e) }));
        return status;
      },
      updateInstall: async () => {
        if (status.state !== 'ready') return status;
        // Silent install into the same folder, then Montaz opens again by itself.
        setTimeout(() => au.quitAndInstall(true, true), 300);
        return status;
      },
      updatePage: async () => {
        shell.openExternal(/^https:\/\/github\.com\//.test(status.url) ? status.url : RELEASES);
        return true;
      },
    },
  };
}

export { newer };
