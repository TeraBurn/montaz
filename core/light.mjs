// Light copies: small files that the window plays in place of a recording it cannot play itself (HEVC on a computer
// whose graphics card does not know it, ProRes, old camcorders and phones), or one so heavy that its picture stutters.
// They are made in the background and kept in the cache folder, found again by the recording's path, size and date, so a
// project knows nothing of them. Exports, still frames and everything that measures read the recording itself.
import fs from 'node:fs';
import path from 'node:path';
import { cacheDir } from './config.mjs';
import { colourSpace, picturesOf, videoInfo } from './frames.mjs';
import { keyOf, run } from './media.mjs';

const LONG = 1280; // the longer side of the picture
const MOST_FPS = 60;
const KINDS = ['.mp4', '.webm', '.m4a'];
const KEEP_DAYS = 90; // not played for this long: it can be made again
const KEEP_BYTES = 30e9; // more than this in all: those not played for longest go
const DAY = 86400000;

const dir = () => cacheDir('light');

/** The light copy of a recording, or null. */
export function lightOf(file) {
  let stem;
  try {
    stem = path.join(dir(), keyOf(file, 'light1'));
  } catch {
    return null; // the recording is not there
  }
  const copy = KINDS.map((k) => stem + k).find((f) => fs.existsSync(f));
  if (!copy) return null;
  try {
    const now = Date.now();
    if (now - fs.statSync(copy).mtimeMs > DAY) fs.utimesSync(copy, now / 1000, now / 1000);
  } catch {
    /* only used to tell which ones nobody plays any more */
  }
  return copy;
}

/** FFmpeg's names for a colour space told in the browser's words (colourSpace in frames.mjs). */
function colourTags(space) {
  if (!space) return '';
  const matrix = { 'bt2020-ncl': 'bt2020nc' }[space.matrix] || space.matrix;
  const transfer = { pq: 'smpte2084', hlg: 'arib-std-b67' }[space.transfer] || space.transfer;
  return `setparams=colorspace=${matrix}:color_primaries=${space.primaries}:color_trc=${transfer}`;
}

/** What FFmpeg is told for a recording: { args, ext }. A see-through picture stays see-through (WebM). */
export function lightRecipe(info) {
  if (!info) return { ext: '.m4a', args: ['-map', '0:a:0', '-vn', '-c:a', 'aac', '-b:a', '160k'] };
  const { alpha, rgb } = picturesOf(info);
  const space = rgb ? { matrix: 'bt709', primaries: 'bt709', transfer: 'bt709' } : colourSpace(info);
  const [w, h] = [info.width * info.sar, info.height];
  const k = Math.min(1, LONG / Math.max(w, h));
  const size = [w, h].map((x) => Math.max(2, Math.round((x * k) / 2) * 2));
  const range = rgb ? ':out_color_matrix=bt709:out_range=tv' : space?.fullRange ? ':in_range=pc:out_range=tv' : '';
  const filters = [
    info.interlaced && 'yadif',
    info.fps > MOST_FPS + 1 && `fps=${MOST_FPS}`,
    `scale=${size.join(':')}:flags=fast_bilinear${range}`,
    'setsar=1',
    `format=${alpha ? 'yuva420p' : 'yuv420p'}`,
    colourTags(space),
  ];
  const video = alpha
    ? ['-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '8', '-row-mt', '1', '-crf', '32', '-b:v', '0', '-auto-alt-ref', '0', '-g', '15']
    : ['-c:v', 'libx264', '-preset', 'superfast', '-crf', '23', '-bf', '0', '-g', '15'];
  // A whole picture every half second: the window jumps to any moment at once.
  return {
    ext: alpha ? '.webm' : '.mp4',
    args: ['-map', '0:v:0', '-map', '0:a:0?', '-vf', filters.filter(Boolean).join(','), ...video, ...(alpha ? ['-c:a', 'libopus', '-b:a', '128k'] : ['-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart'])],
  };
}

/**
 * Reads in FFmpeg's text how far it has come: give it each piece as it arrives, it answers 0–1, or null when it cannot
 * tell. The pieces are cut anywhere, also in the middle of a number, so a number counts once something follows it.
 */
export function howFar() {
  let text = '';
  let length = 0;
  const seconds = (m) => m[1] * 3600 + m[2] * 60 + +m[3];
  return (piece) => {
    text = (text + piece).slice(length ? -400 : -50000);
    const told = length ? null : /Duration: (\d+):(\d+):([\d.]+),/.exec(text);
    if (told) length = seconds(told);
    const now = [...text.matchAll(/time=(\d+):(\d+):([\d.]+) /g)].pop();
    return now && length ? Math.min(0.99, seconds(now) / length) : null;
  };
}

/** Makes the light copy of a recording and returns its path; `onProgress` gets 0–1. */
export async function makeLight(file, { signal = null, onProgress = null } = {}) {
  const have = lightOf(file);
  if (have) return have;
  const info = await videoInfo(file);
  const { args, ext } = lightRecipe(info?.width ? info : null);
  tidy();
  const free = fs.statfsSync(dir());
  if (free.bavail * free.bsize < 2e9) throw new Error('There is less than 2 GB free on the disk: make some room first.');
  const out = path.join(dir(), keyOf(file, 'light1') + ext);
  const part = `${out}.${process.pid}.part${ext}`;
  try {
    const far = howFar();
    const r = await run(['-y', '-hide_banner', '-nostdin', '-i', file, ...args, '-ac', '2', part], {
      signal,
      gentle: true,
      onStderr: (s) => {
        const x = far(s);
        if (x != null) onProgress?.(x);
      },
    });
    if (r.code !== 0) throw new Error(r.stderr.trim().split('\n').slice(-3).join(' ').slice(-300));
    fs.renameSync(part, out);
    return out;
  } finally {
    fs.rmSync(part, { force: true });
  }
}

/** Removes half-made copies, those nobody has played for months, and the oldest when there are too many. */
function tidy() {
  const now = Date.now();
  let total = 0;
  const files = fs.readdirSync(dir()).flatMap((n) => {
    const f = path.join(dir(), n);
    try {
      const st = fs.statSync(f);
      return [{ f, at: st.mtimeMs, bytes: st.size, part: n.includes('.part.') || /\.part$/.test(path.parse(n).name) }];
    } catch {
      return [];
    }
  });
  for (const x of files.sort((a, b) => b.at - a.at)) {
    total += x.bytes;
    if (now - x.at <= (x.part ? DAY : KEEP_DAYS * DAY) && total <= KEEP_BYTES) continue;
    try {
      fs.rmSync(x.f, { force: true });
    } catch {
      /* a player or an antivirus holds it: next time */
    }
  }
}

// ---------- asked for by the window ----------

const asked = new Map(); // recording → { state: waiting | making | failed | stopped, progress, error, ctl }
let working = false;

/** { state: ready | waiting | making | failed | stopped, progress, error }, or null when nobody asked for a copy. */
export function lightState(file) {
  const job = asked.get(file);
  if (job) return { state: job.state, progress: job.progress, ...(job.error ? { error: job.error } : {}) };
  return lightOf(file) ? { state: 'ready', progress: 1 } : null;
}

/** Asks for the light copy of a recording; they are made one after another. `again`: also after it failed or was stopped. */
export function askLight(file, { again = false } = {}) {
  const was = lightState(file);
  if (was && !(again && (was.state === 'failed' || was.state === 'stopped'))) return was;
  asked.set(file, { state: 'waiting', progress: 0, error: '', ctl: new AbortController() });
  if (!working) work();
  return lightState(file);
}

async function work() {
  working = true;
  for (let next; (next = [...asked].find(([, j]) => j.state === 'waiting')); ) {
    const [file, job] = next;
    job.state = 'making';
    try {
      await makeLight(file, { signal: job.ctl.signal, onProgress: (x) => (job.progress = Math.max(job.progress, x)) });
      asked.delete(file);
    } catch (e) {
      job.state = job.ctl.signal.aborted ? 'stopped' : 'failed';
      job.error = job.ctl.signal.aborted ? '' : e.message;
    }
  }
  working = false;
}

/** Stops making a copy, or takes one away: the window plays the recording again. */
export function dropLight(file) {
  const job = asked.get(file);
  if (job && (job.state === 'waiting' || job.state === 'making')) {
    if (job.state === 'waiting') job.state = 'stopped';
    job.ctl.abort(new Error('Stopped.'));
    return;
  }
  const copy = lightOf(file);
  if (copy) fs.rmSync(copy, { force: true });
  asked.set(file, { state: 'stopped', progress: 0, error: '', ctl: new AbortController() });
}

/** When the program ends: nothing is left running. */
export function stopLight() {
  for (const j of asked.values()) if (j.state === 'waiting' || j.state === 'making') j.ctl.abort(new Error('Stopped.'));
}
