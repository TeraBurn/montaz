// The app's update state, read from the desktop shell (electron/updater.mjs) through the local server.
// Only present in the desktop app; in a plain browser `native` has no update functions and nothing shows.
import { api } from './api';
import { fail, getState, setState } from './store';
import type { UpdateStatus } from './types';

const has = () => getState().native.includes('updateStatus');
const busy = (s: UpdateStatus | null) => s?.state === 'checking' || s?.state === 'downloading';

let timer = 0;
async function poll() {
  clearTimeout(timer);
  if (!has()) return;
  const s = await api.native<UpdateStatus>('updateStatus').catch(() => null);
  if (s) setState({ update: s });
  // Fast while something is happening, slow otherwise (the shell checks GitHub on its own schedule).
  timer = window.setTimeout(poll, busy(s) ? 700 : 60_000);
}

export const startUpdatePolling = () => void poll();

export async function checkForUpdates() {
  if (!has()) return;
  setState({ update: { ...(getState().update as UpdateStatus), state: 'checking' } });
  try {
    setState({ update: await api.native<UpdateStatus>('updateCheck') });
  } catch (e) {
    fail(e);
  }
  poll();
}

export async function downloadUpdate() {
  await api.native('updateDownload').catch(fail);
  poll();
}

export const installUpdate = () => api.native('updateInstall').catch(fail);
export const openUpdatePage = () => api.native('updatePage').catch(fail);

/** True when there is something for the user to act on (shown as a pill in the top bars). */
export const updateWaiting = (s: UpdateStatus | null) => s?.state === 'available' || s?.state === 'downloading' || s?.state === 'ready';
