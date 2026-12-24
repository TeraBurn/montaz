// Starts a render job (export a video, or grab still frames) in a headless Electron process.
// The same path is used by the app's Export button and by the MCP tools, so what Claude sees is what you export.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { APP_ROOT, cacheDir } from './config.mjs';
import { uid } from '../shared/model.js';

const require = createRequire(import.meta.url);
const running = new Map();

function electronCommand() {
  if (process.versions.electron) {
    const dev = /[\\/]node_modules[\\/]electron[\\/]dist[\\/]/.test(process.execPath);
    return dev ? [process.execPath, [APP_ROOT]] : [process.execPath, []];
  }
  let bin;
  try {
    bin = require('electron');
  } catch {
    throw new Error('The Electron runtime was not found. Run "npm install" in the Montaz folder.');
  }
  return [bin, [APP_ROOT]];
}

const statusFileOf = (id) => {
  if (!/^[\w-]+$/.test(String(id))) throw new Error(`"${id}" is not a job id.`);
  return path.join(cacheDir('jobs'), id + '.status.json');
};

const FINAL = new Set(['done', 'error', 'cancelled', 'unknown']);
const pidFileOf = (id) => statusFileOf(id).replace(/\.status\.json$/, '.pid');

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
}

export function readStatus(id) {
  let st;
  try {
    st = JSON.parse(fs.readFileSync(statusFileOf(id), 'utf8'));
  } catch {
    return { id, state: 'unknown', error: 'No such job.' };
  }
  // A job started by a program that has since closed (e.g. Claude's MCP server) may have died with it:
  // say so instead of reporting "rendering" forever.
  if (!FINAL.has(st.state) && !running.has(id)) {
    let pid = 0;
    try {
      pid = Number(fs.readFileSync(pidFileOf(id), 'utf8'));
    } catch {
      /* started by an older version: no pid recorded */
    }
    if (pid && !alive(pid)) {
      st = { ...st, state: 'error', error: 'The export stopped before it finished (the program that started it was closed). Start it again.' };
      try {
        fs.writeFileSync(statusFileOf(id), JSON.stringify(st));
      } catch {
        /* read-only is fine */
      }
    }
  }
  return st;
}

/** The renders and exports going on now, whichever program started them: [{ id, type, progress, eta, output, name }]. */
export function runningJobs() {
  const dir = cacheDir('jobs');
  const out = [];
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.pid')) continue;
    const st = readStatus(f.slice(0, -4)); // looks whether the process is still there
    if (st.type === 'video' && !FINAL.has(st.state)) out.push({ id: st.id, type: st.type, progress: st.progress || 0, eta: st.eta ?? null, output: st.output, name: st.output ? path.basename(st.output, '.mp4') : '' });
  }
  return out;
}

export function startJob(job) {
  if (!fs.existsSync(path.join(APP_ROOT, 'dist', 'index.html'))) throw new Error('The Montaz interface is not built yet. Run "npm run build" in the Montaz folder first.');
  const id = uid('job');
  const dir = cacheDir('jobs');
  const jobFile = path.join(dir, id + '.json');
  const statusFile = statusFileOf(id);
  const logFile = path.join(dir, id + '.log');
  fs.writeFileSync(jobFile, JSON.stringify({ ...job, id, statusFile }));
  fs.writeFileSync(statusFile, JSON.stringify({ id, type: job.type, output: job.output, state: 'starting', progress: 0 }));
  const [cmd, args] = electronCommand();
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const log = fs.openSync(logFile, 'w');
  const child = spawn(cmd, [...args, `--montaz-render=${jobFile}`], { env, stdio: ['ignore', log, log], windowsHide: true });
  if (child.pid) fs.writeFileSync(pidFileOf(id), String(child.pid));
  const done = new Promise((resolve) => {
    const finish = (code, err) => {
      fs.closeSync(log);
      running.delete(id);
      fs.rmSync(pidFileOf(id), { force: true });
      let st = readStatus(id);
      if (st.state !== 'done' && st.state !== 'error' && st.state !== 'cancelled') {
        let tail = '';
        try {
          tail = fs.readFileSync(logFile, 'utf8').slice(-600);
        } catch {
          /* no log */
        }
        st = { ...st, state: 'error', error: err ? err.message : `The renderer stopped unexpectedly (code ${code}). ${tail}` };
        fs.writeFileSync(statusFile, JSON.stringify(st));
      }
      resolve(st);
    };
    child.on('error', (e) => finish(-1, e));
    child.on('close', (code) => finish(code));
  });
  running.set(id, child);
  return { id, done };
}

export function cancelJob(id) {
  const child = running.get(id);
  if (!child) return false;
  fs.writeFileSync(statusFileOf(id), JSON.stringify({ ...readStatus(id), state: 'cancelled' }));
  child.kill();
  return true;
}

/** Waits for a job, but not longer than `seconds`; returns the latest status either way. */
export async function waitJob(id, done, seconds) {
  if (done) await Promise.race([done, new Promise((r) => setTimeout(r, seconds * 1000))]);
  else {
    const until = Date.now() + seconds * 1000;
    while (Date.now() < until) {
      const s = readStatus(id).state;
      if (FINAL.has(s)) break;
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  return readStatus(id);
}

/** The boxes of everything visible at the given times: { width, height, samples: [{ t, items }] }. */
export async function layoutAt(projectId, times) {
  const output = path.join(cacheDir('frames'), `${Date.now()}-layout.json`);
  const { id, done } = startJob({ type: 'layout', projectId, times, output });
  const st = await done;
  if (st.state !== 'done') throw new Error(st.error || 'Measuring the layout failed.');
  const data = JSON.parse(fs.readFileSync(output, 'utf8'));
  fs.rmSync(output, { force: true });
  fs.rmSync(path.join(cacheDir('jobs'), id + '.json'), { force: true });
  return data;
}

/** Renders still frames of the edited timeline and returns them as JPEG buffers. */
export async function renderFrames(projectId, times, { maxSize = 720 } = {}) {
  const dir = cacheDir('frames');
  const stamp = Date.now();
  const outputs = times.map((_, i) => path.join(dir, `${stamp}-${i}.jpg`));
  const { id, done } = startJob({ type: 'frames', projectId, times, outputs, maxSize });
  const st = await done;
  if (st.state !== 'done') throw new Error(st.error || 'Rendering the frame failed.');
  const frames = outputs.map((f) => fs.readFileSync(f));
  for (const f of outputs) fs.rmSync(f, { force: true });
  fs.rmSync(path.join(dir, '..', 'jobs', id + '.json'), { force: true });
  return frames;
}
