// Everything that touches media files goes through FFmpeg: probing, thumbnails, waveforms,
// silence detection and the contact sheets that let an AI look at footage.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { cacheDir } from './config.mjs';
import { assetPath, loadProject, mediaFile, projectDir, saveProject } from './project.mjs';
import { inPool } from './pool.mjs';
import { AUDIO_EXT, IMAGE_EXT, VIDEO_EXT } from './paths.mjs';
import { uid } from '../shared/model.js';
import { parseCube } from '../shared/colour.js';
import { LOTTIE_EXT, lottieInfo, readLottie } from './lottie.mjs';

const require = createRequire(import.meta.url);

let cachedFfmpeg = null;
export function ffmpegPath() {
  if (cachedFfmpeg) return cachedFfmpeg;
  if (process.env.MONTAZ_FFMPEG) return (cachedFfmpeg = process.env.MONTAZ_FFMPEG);
  try {
    const p = require('ffmpeg-static');
    if (p && fs.existsSync(p)) return (cachedFfmpeg = p);
  } catch {
    /* fall through to PATH */
  }
  return (cachedFfmpeg = 'ffmpeg');
}

/** Work in the background: the window, and the person's other programs, get the processor first. */
export function giveWay(child) {
  try {
    os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL);
  } catch {
    /* it has ended already, or the system does not allow it */
  }
}

/** Runs FFmpeg to its end: { code, stdout, stderr }. `gentle`: in the background, see giveWay. */
export function run(args, { input = null, binary = false, onStderr = null, onStdout = null, signal = null, gentle = false } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason || new Error('Stopped.'));
    const child = spawn(ffmpegPath(), args, { windowsHide: true });
    if (gentle) giveWay(child);
    // Stopped (a time limit, or the request was cancelled): FFmpeg is ended at once, not left writing.
    const stop = () => child.kill();
    signal?.addEventListener('abort', stop, { once: true });
    const out = [];
    let err = '';
    child.stdout.on('data', onStdout || ((d) => out.push(d))); // onStdout: taken as it comes, nothing is kept
    child.stderr.on('data', (d) => {
      const s = d.toString();
      if (err.length < 400000) err += s;
      if (onStderr) onStderr(s);
    });
    child.on('error', (e) => reject(new Error(`FFmpeg could not be started (${e.message}).`)));
    child.on('close', (code) => {
      signal?.removeEventListener('abort', stop);
      if (signal?.aborted) return reject(signal.reason || new Error('Stopped.'));
      const stdout = Buffer.concat(out);
      resolve({ code, stdout: binary ? stdout : stdout.toString(), stderr: err });
    });
    if (input) child.stdin.end(input);
  });
}

/** The kinds of files offered when choosing media, and found in a folder (Lottie .json files need a look inside). */
export const MEDIA_EXT = [...VIDEO_EXT, ...AUDIO_EXT, ...IMAGE_EXT, '.json', '.lottie', '.cube'];
/** Whether a file found in a folder is a video, a sound, a picture, an animation or a LUT, by its name. */
export const isMediaName = (name) => !/^\./.test(name) && MEDIA_EXT.includes(path.extname(name).toLowerCase()) && !/\.json$/i.test(name);

export function typeOfFile(file) {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.cube') return 'lut';
  if (LOTTIE_EXT.has(ext)) return 'lottie';
  if (IMAGE_EXT.includes(ext)) return 'image';
  if (AUDIO_EXT.includes(ext)) return 'audio';
  return 'video';
}

/** Reads duration, size, frame rate and streams from FFmpeg's own description of the file. */
export async function probe(file) {
  if (!fs.existsSync(file)) throw new Error(`File not found: ${file}`);
  const type = typeOfFile(file);
  const info = { type, duration: 0, width: 0, height: 0, fps: 0, hasAudio: false, hasVideo: false, videoCodec: '', audioCodec: '' };
  if (path.extname(file).toLowerCase() === '.svg') return info;
  if (type === 'lut') {
    if (fs.statSync(file).size > 64e6) throw new Error(`"${path.basename(file)}" is too big for a LUT.`);
    parseCube(fs.readFileSync(file, 'utf8'), path.basename(file));
    return info;
  }
  if (type === 'lottie') {
    const { anim } = await readLottie(file);
    const l = lottieInfo(anim, path.basename(file));
    return { ...info, duration: l.duration, width: l.width, height: l.height, fps: l.fps, hasVideo: true };
  }
  const { stderr } = await run(['-hide_banner', '-i', file]);
  const dur = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (dur) info.duration = +dur[1] * 3600 + +dur[2] * 60 + +dur[3];
  const v = stderr.match(/Stream #\d+:\d+[^\n]*?Video:\s*(\w+)[^\n]*?[ ,](\d{2,5})x(\d{2,5})[^\n]*/);
  if (v) {
    info.hasVideo = true;
    info.videoCodec = v[1];
    info.width = +v[2];
    info.height = +v[3];
    const fps = v[0].match(/([\d.]+)\s*fps/);
    if (fps) info.fps = +fps[1];
    const rot = stderr.match(/rotation of (-?[\d.]+) degrees/);
    if (rot && Math.abs(Math.round(+rot[1])) % 180 === 90) [info.width, info.height] = [info.height, info.width];
  }
  const a = stderr.match(/Stream #\d+:\d+[^\n]*?Audio:\s*(\w+)/);
  if (a) {
    info.hasAudio = true;
    info.audioCodec = a[1];
  }
  if (type === 'image') info.duration = 0;
  if (type !== 'image' && !info.hasVideo && !info.hasAudio) throw new Error(`"${path.basename(file)}" does not look like a video, audio or image file.`);
  if (type === 'video' && !info.hasVideo) info.type = 'audio';
  return info;
}

/**
 * The visible part of a cut-out picture (PNG/WebP with transparency): its opaque box as fractions of the picture,
 * { x, y, w, h }, or null when the picture has no transparent margin worth knowing about.
 */
export async function contentBox(file, width, height) {
  if (!/\.(png|webp)$/i.test(file) || !width || !height) return null;
  const { stderr } = await run(['-hide_banner', '-i', file, '-vf', 'format=rgba,alphaextract,cropdetect=limit=24:round=2:reset=0:skip=0', '-frames:v', '1', '-f', 'null', '-']);
  const all = [...stderr.matchAll(/crop=(\d+):(\d+):(\d+):(\d+)/g)];
  if (!all.length) return null;
  const [w, h, x, y] = all[all.length - 1].slice(1).map(Number);
  if (w <= 0 || h <= 0 || (w >= width - 4 && h >= height - 4)) return null;
  const r = (v) => Math.round(v * 10000) / 10000;
  return { x: r(x / width), y: r(y / height), w: r(w / width), h: r(h / height) };
}

/** A picture made small (width px) as a WebP data: URL, for graphics, which may not load files. */
export async function smallImage(file, width = 380) {
  const out = path.join(os.tmpdir(), `montaz-small-${process.pid}-${Date.now()}.webp`);
  const r = await run(['-y', '-i', file, '-vf', `scale=${Math.round(width)}:-2`, '-c:v', 'libwebp', '-quality', '88', '-frames:v', '1', out]);
  if (r.code !== 0 || !fs.existsSync(out)) throw new Error(`Could not make a small copy of "${path.basename(file)}": ${r.stderr.slice(-200)}`);
  const data = fs.readFileSync(out).toString('base64');
  fs.rmSync(out, { force: true });
  return 'data:image/webp;base64,' + data;
}

/** The same place on the disk (Windows does not tell capitals apart). */
const samePlace = (a, b) => a === b || (process.platform === 'win32' && a.toLowerCase() === b.toLowerCase());

/**
 * Adds files to a project, at once: files stay where they are and nothing is converted. What the window cannot play
 * itself gets a light copy when it is first shown (core/light.mjs); everything else reads the recording. With `copy`
 * the files are copied into the project. Returns one asset per path, in order; a file that cannot be read stops the
 * import, or with `skipBad` is left out and told in the list's `skipped` ([{ file, why }]).
 */
export async function importMedia(projectId, paths, { copy = false, skipBad = false } = {}) {
  const files = paths.map((x) => path.resolve(x));
  const find = (p, file) => Object.values(p.assets).find((a) => samePlace(path.resolve(assetPath(projectId, a, { original: true })), file));
  const before = loadProject(projectId);
  const skipped = [];
  const looked = new Map(); // file → what is known about it
  await inPool([...new Set(files)], 6, async (file) => {
    const existing = find(before, file);
    try {
      if (!existing) looked.set(file, await look(projectId, file, copy));
      // Pictures added before Montaz measured the visible part: measure them now.
      else if (existing.type === 'image' && existing.content === undefined) looked.set(file, { content: await contentBox(file, existing.width, existing.height).catch(() => null) });
    } catch (e) {
      if (!skipBad) throw e;
      skipped.push({ file, why: e.message });
    }
  });
  // Looking took a while: the project may have been edited meanwhile.
  const p = loadProject(projectId);
  const assets = new Map(); // file → its asset
  for (const [file, known] of looked) {
    const asset = find(p, file) || { id: uid('a'), ...known };
    if (known.content !== undefined) asset.content = known.content;
    p.assets[asset.id] = asset;
    assets.set(file, asset);
  }
  if (looked.size) saveProject(p);
  const added = files.map((file) => assets.get(file) || find(p, file)).filter(Boolean);
  return Object.assign(added, { skipped });
}

/** What a project keeps about a new file. */
async function look(projectId, file, copy) {
  const info = await probe(file);
  let stored = file;
  if (copy) {
    stored = mediaFile(projectId, path.basename(file));
    fs.copyFileSync(file, stored);
  }
  const inside = path.relative(projectDir(projectId), stored);
  const asset = {
    type: info.type,
    name: path.basename(file),
    path: inside.startsWith('..') || path.isAbsolute(inside) ? stored : inside.split(path.sep).join('/'),
    duration: info.duration,
    width: info.width,
    height: info.height,
    fps: info.fps,
    hasAudio: info.hasAudio,
  };
  if (info.type === 'image') asset.content = await contentBox(file, info.width, info.height).catch(() => null);
  if (info.type === 'lottie') {
    // A .lottie file, or a .json with its pictures beside it: Montaz keeps one .json with everything inside.
    const { anim, changed } = await readLottie(file);
    if (changed) {
      const out = mediaFile(projectId, path.basename(file, path.extname(file)) + '.anim.json');
      fs.writeFileSync(out, JSON.stringify(anim));
      asset.proxy = path.relative(projectDir(projectId), out).split(path.sep).join('/');
    }
  }
  return asset;
}

/** Registers a file that already sits in the project's media folder (voiceover, music, upload). */
export async function registerMedia(projectId, file, extra = {}) {
  const p = loadProject(projectId);
  const info = await probe(file);
  const asset = {
    id: uid('a'),
    type: info.type,
    name: path.basename(file),
    path: path.relative(projectDir(projectId), file).split(path.sep).join('/'),
    duration: info.duration,
    width: info.width,
    height: info.height,
    fps: info.fps,
    hasAudio: info.hasAudio,
    ...extra,
  };
  p.assets[asset.id] = asset;
  saveProject(p);
  return asset;
}

/** A name for something made from a file, which changes when the file does. */
export const keyOf = (file, extra = '') => {
  const st = fs.statSync(file);
  return crypto.createHash('sha1').update(`${file}|${st.size}|${st.mtimeMs}|${extra}`).digest('hex');
};

export async function thumbnail(file, type, t = 0) {
  if (type === 'image') return file;
  if (type === 'lottie' || type === 'lut') return null;
  const out = path.join(cacheDir('thumbs'), keyOf(file, 't' + t) + '.jpg');
  if (fs.existsSync(out)) return out;
  if (type === 'audio') return null;
  // Some recordings (camcorder .mts with few key pictures) cannot be opened in the middle: those are read from the start.
  for (const where of [['-ss', String(t), '-i', file], ['-i', file, '-ss', String(t)], ['-i', file]]) {
    await run(['-y', ...where, '-frames:v', '1', '-vf', 'scale=320:-2', '-q:v', '5', out]);
    if (fs.existsSync(out)) return out;
  }
  return null;
}

/** Loudness peaks (0..1), 50 per second, for drawing waveforms on the timeline. */
export async function waveform(file) {
  const out = path.join(cacheDir('waves'), keyOf(file) + '.json');
  if (fs.existsSync(out)) return JSON.parse(fs.readFileSync(out, 'utf8'));
  const rate = 4000;
  const per = 80;
  const { stdout } = await run(['-v', 'error', '-i', file, '-map', '0:a:0', '-ac', '1', '-ar', String(rate), '-f', 's16le', 'pipe:1'], { binary: true });
  const n = Math.floor(stdout.length / 2 / per);
  const peaks = new Array(n);
  for (let i = 0; i < n; i++) {
    let max = 0;
    for (let j = 0; j < per; j++) {
      const v = Math.abs(stdout.readInt16LE((i * per + j) * 2));
      if (v > max) max = v;
    }
    peaks[i] = Math.round((max / 32768) * 100) / 100;
  }
  const data = { perSecond: rate / per, peaks };
  fs.writeFileSync(out, JSON.stringify(data));
  return data;
}

/** Silent stretches of a file, in source seconds. */
export async function detectSilences(file, { thresholdDb = -35, minSilence = 0.5 } = {}) {
  const { stderr } = await run(['-hide_banner', '-i', file, '-map', '0:a:0', '-af', `silencedetect=noise=${thresholdDb}dB:d=${minSilence}`, '-f', 'null', '-']);
  const ranges = [];
  let start = null;
  for (const line of stderr.split(/\r?\n/)) {
    const s = line.match(/silence_start:\s*(-?[\d.]+)/);
    const e = line.match(/silence_end:\s*(-?[\d.]+)/);
    if (s) start = Math.max(0, +s[1]);
    if (e && start != null) {
      ranges.push({ start, end: +e[1] });
      start = null;
    }
  }
  if (start != null) ranges.push({ start, end: Infinity });
  return ranges;
}

const xstackLayout = (n, cols) => Array.from({ length: n }, (_, i) => `${i % cols === 0 ? '0' : Array.from({ length: i % cols }, (_, k) => `w${k}`).join('+')}_${Math.floor(i / cols) === 0 ? '0' : Array.from({ length: Math.floor(i / cols) }, (_, k) => `h${k * cols}`).join('+')}`).join('|');

/** Several JPEG pictures of the same size side by side in one JPEG (rows of up to `cols`). */
export async function gridImages(buffers, { width = 300, cols = null } = {}) {
  const n = buffers.length;
  const c = cols || (n <= 4 ? n : Math.ceil(n / 2));
  const dir = cacheDir('frames');
  const stamp = Date.now() + '-' + Math.random().toString(36).slice(2, 6);
  const files = buffers.map((b, i) => {
    const f = path.join(dir, `${stamp}-g${i}.jpg`);
    fs.writeFileSync(f, b);
    return f;
  });
  try {
    const args = ['-v', 'error'];
    for (const f of files) args.push('-i', f);
    const scaled = files.map((_, i) => `[${i}:v]scale=${width}:-2,setsar=1[s${i}]`).join(';');
    const filter = n === 1 ? `[0:v]scale=${width}:-2[out]` : `${scaled};${files.map((_, i) => `[s${i}]`).join('')}xstack=inputs=${n}:layout=${xstackLayout(n, c)}:fill=black[out]`;
    args.push('-filter_complex', filter, '-map', '[out]', '-frames:v', '1', '-f', 'image2pipe', '-vcodec', 'mjpeg', '-q:v', '4', 'pipe:1');
    const { stdout, stderr, code } = await run(args, { binary: true });
    if (code !== 0 || !stdout.length) throw new Error(`Could not put the frames together: ${stderr.slice(-300)}`);
    return { jpeg: stdout, columns: c, rows: Math.ceil(n / c) };
  } finally {
    for (const f of files) fs.rmSync(f, { force: true });
  }
}

/** A grid of evenly spaced frames from a video (or the image itself), as JPEG bytes, with the time of each frame. */
export async function contactSheet(file, type, duration, { frames = 6, from = 0, to = null, width = 320 } = {}) {
  if (type === 'image') {
    const { stdout, stderr, code } = await run(['-v', 'error', '-i', file, '-frames:v', '1', '-vf', 'scale=768:-2:force_original_aspect_ratio=decrease', '-f', 'image2pipe', '-vcodec', 'mjpeg', '-q:v', '5', 'pipe:1'], { binary: true });
    if (code !== 0) throw new Error(stderr.slice(-300));
    return { jpeg: stdout, times: [0], columns: 1 };
  }
  const end = to ?? duration;
  const span = Math.max(0.1, end - from);
  const n = Math.max(1, Math.min(16, frames));
  const times = Array.from({ length: n }, (_, i) => Math.round((from + (span * (i + 0.5)) / n) * 100) / 100);
  const cols = n <= 3 ? n : n <= 8 ? Math.ceil(n / 2) : 4;
  const rows = Math.ceil(n / cols);
  const args = ['-v', 'error'];
  for (const t of times) args.push('-ss', String(t), '-i', file);
  const scaled = times.map((_, i) => `[${i}:v]scale=${width}:-2,setsar=1[s${i}]`).join(';');
  const layout = times.map((_, i) => `${(i % cols) === 0 ? '0' : Array.from({ length: i % cols }, (_, k) => `w${k}`).join('+')}_${Math.floor(i / cols) === 0 ? '0' : Array.from({ length: Math.floor(i / cols) }, (_, k) => `h${k * cols}`).join('+')}`).join('|');
  const filter = n === 1 ? `[0:v]scale=${width * 2}:-2[out]` : `${scaled};${times.map((_, i) => `[s${i}]`).join('')}xstack=inputs=${n}:layout=${layout}:fill=black[out]`;
  args.push('-filter_complex', filter, '-map', '[out]', '-frames:v', '1', '-f', 'image2pipe', '-vcodec', 'mjpeg', '-q:v', '5', 'pipe:1');
  let { stdout, stderr, code } = await run(args, { binary: true });
  if (code !== 0 || !stdout.length) {
    // A recording that cannot be opened in the middle: read once from its start, one picture at each moment.
    const pick = `select='${times.map((t) => `gte(t,${t})*(isnan(prev_t)+lt(prev_t,${t}))`).join('+')}',scale=${n === 1 ? width * 2 : width}:-2,setsar=1,tile=${cols}x${rows}`;
    ({ stdout, stderr, code } = await run(['-v', 'error', '-t', String(end + 1), '-i', file, '-map', '0:v:0', '-vf', `setpts=PTS-STARTPTS,${pick}`, '-frames:v', '1', '-f', 'image2pipe', '-vcodec', 'mjpeg', '-q:v', '5', 'pipe:1'], { binary: true }));
  }
  if (code !== 0 || !stdout.length) throw new Error(`Could not read frames: ${stderr.slice(-300)}`);
  return { jpeg: stdout, times, columns: cols, rows };
}
