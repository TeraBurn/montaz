// Everything that touches media files goes through FFmpeg: probing, proxies, thumbnails, waveforms,
// silence detection and the contact sheets that let an AI look at footage.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { cacheDir } from './config.mjs';
import { assetPath, loadProject, mediaFile, projectDir, saveProject } from './project.mjs';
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

export function run(args, { input = null, binary = false, onStderr = null, onStdout = null, signal = null } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason || new Error('Stopped.'));
    const child = spawn(ffmpegPath(), args, { windowsHide: true });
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

const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.avif', '.gif', '.svg']);
const AUDIO_EXT = new Set(['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.oga', '.flac', '.opus', '.wma', '.aiff']);
const WEB_VIDEO_CODECS = new Set(['h264', 'vp8', 'vp9', 'av1']);
const WEB_AUDIO_EXT = new Set(['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.oga', '.flac', '.opus']);

export function typeOfFile(file) {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.cube') return 'lut';
  if (LOTTIE_EXT.has(ext)) return 'lottie';
  if (IMAGE_EXT.has(ext)) return 'image';
  if (AUDIO_EXT.has(ext)) return 'audio';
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

const stamp = (t) => `${Math.floor(t / 60)}m${(t % 60).toFixed(1).padStart(4, '0')}s`;

/**
 * A signal that stops after `minutes` or when `signal` stops (the MCP request was cancelled). Its reason says which.
 */
function limit(minutes, signal, what) {
  const ctl = new AbortController();
  const timer = minutes > 0 ? setTimeout(() => ctl.abort(new Error(`Converting ${what} took more than ${minutes} minutes, so it was stopped and the half-made copy deleted. Import only the parts you need (ranges), they convert in a fraction of the time.`)), minutes * 60000) : null;
  const onStop = () => ctl.abort(new Error(`Converting ${what} was stopped (the request was cancelled); the half-made copy was deleted.`));
  if (signal) signal.aborted ? onStop() : signal.addEventListener('abort', onStop, { once: true });
  return { signal: ctl.signal, done: () => (clearTimeout(timer), signal?.removeEventListener('abort', onStop)) };
}

/** Runs one FFmpeg conversion into `out`; on failure or when stopped, nothing half-written is left behind. */
async function convert(args, out, { minutes, signal, what }) {
  const l = limit(minutes, signal, what);
  try {
    const r = await run(args, { signal: l.signal });
    if (r.code !== 0) throw new Error(`Could not convert ${what}: ${r.stderr.slice(-300)}`);
  } catch (e) {
    fs.rmSync(out, { force: true });
    throw e;
  } finally {
    l.done();
  }
}

const VIDEO_COPY = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart'];

/**
 * Parts of one long recording as their own assets: each range (source seconds) becomes a converted copy of just that
 * part, so a 30-minute 2.7K HEVC file is not converted whole when three minutes of it are used.
 */
async function importRanges(projectId, p, file, ranges, { minutes, signal }) {
  const info = await probe(file);
  if (info.type !== 'video' && info.type !== 'audio') throw new Error(`"${path.basename(file)}" is not a video or audio file; ranges are for recordings.`);
  const added = [];
  for (const r of ranges) {
    const start = Math.max(0, Number(r.start) || 0);
    const end = Math.min(info.duration || Infinity, Number(r.end));
    if (!(end - start >= 0.1)) throw new Error(`The range ${r.start}–${r.end} s is not inside "${path.basename(file)}" (${Math.round(info.duration * 100) / 100} s long).`);
    const existing = Object.values(p.assets).find((a) => a.source && path.resolve(a.source.path) === file && Math.abs(a.source.start - start) < 0.01 && Math.abs(a.source.end - end) < 0.01);
    if (existing) {
      added.push(existing);
      continue;
    }
    const ext = path.extname(file);
    const label = `${stamp(start)}-${stamp(end)}`;
    const out = mediaFile(projectId, `${path.basename(file, ext)}.${label}${info.type === 'video' ? '.mp4' : '.m4a'}`);
    const what = `${path.basename(file)} ${label}`;
    const args = ['-y', '-v', 'error', '-ss', String(start), '-i', file, '-t', String(end - start), '-map', '0:v:0?', '-map', '0:a:0?'];
    args.push(...(info.type === 'video' ? VIDEO_COPY : ['-vn', '-c:a', 'aac', '-b:a', '192k']), out);
    await convert(args, out, { minutes, signal, what });
    const got = await probe(out);
    const asset = {
      id: uid('a'),
      type: got.type,
      name: `${path.basename(file)} [${label}]`,
      path: path.relative(projectDir(projectId), out).split(path.sep).join('/'),
      duration: got.duration,
      width: got.width,
      height: got.height,
      fps: got.fps,
      hasAudio: got.hasAudio,
      source: { path: file, start: Math.round(start * 1000) / 1000, end: Math.round(end * 1000) / 1000 },
    };
    p.assets[asset.id] = asset;
    saveProject(p);
    added.push(asset);
  }
  return added;
}

/**
 * Adds files to a project. Files stay where they are (videos are big); only what Chromium can't play
 * (HEVC from phones, ProRes, …) gets an H.264 proxy inside the project. With `ranges` (one file only), just those
 * parts are converted, each as its own asset. `timeoutMinutes` stops a conversion that takes longer; `signal` stops it
 * when the request is cancelled. Either way FFmpeg is ended and the half-made file deleted.
 */
export async function importMedia(projectId, paths, { copy = false, ranges = null, timeoutMinutes = 0, signal = null } = {}) {
  const p = loadProject(projectId);
  if (ranges?.length) {
    if (paths.length !== 1) throw new Error('ranges are for one file at a time.');
    return importRanges(projectId, p, path.resolve(paths[0]), ranges, { minutes: timeoutMinutes, signal });
  }
  const added = [];
  for (const raw of paths) {
    const file = path.resolve(raw);
    const existing = Object.values(p.assets).find((a) => path.resolve(assetPath(projectId, a, { original: true })) === file);
    if (existing) {
      // Pictures added before Montaz measured the visible part: measure them now.
      if (existing.type === 'image' && existing.content === undefined) {
        existing.content = await contentBox(file, existing.width, existing.height).catch(() => null);
      }
      added.push(existing);
      continue;
    }
    const info = await probe(file);
    let stored = file;
    if (copy) {
      stored = mediaFile(projectId, path.basename(file));
      fs.copyFileSync(file, stored);
    }
    const inside = path.relative(projectDir(projectId), stored);
    const asset = {
      id: uid('a'),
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
    const ext = path.extname(file).toLowerCase();
    if (info.type === 'lottie') {
      // A .lottie file, or a .json with its pictures beside it: Montaz keeps one .json with everything inside.
      const { anim, changed } = await readLottie(file);
      if (changed) {
        const out = mediaFile(projectId, path.basename(file, ext) + '.anim.json');
        fs.writeFileSync(out, JSON.stringify(anim));
        asset.proxy = path.relative(projectDir(projectId), out).split(path.sep).join('/');
      }
    }
    const needsProxy = (info.type === 'video' && !WEB_VIDEO_CODECS.has(info.videoCodec)) || (info.type === 'audio' && !WEB_AUDIO_EXT.has(ext));
    if (needsProxy) {
      const out = mediaFile(projectId, path.basename(file, ext) + (info.type === 'video' ? '.proxy.mp4' : '.proxy.m4a'));
      const args = info.type === 'video' ? ['-y', '-v', 'error', '-i', file, ...VIDEO_COPY, out] : ['-y', '-v', 'error', '-i', file, '-c:a', 'aac', '-b:a', '192k', out];
      // Files converted before this one stay imported (saved below as each finishes).
      try {
        await convert(args, out, { minutes: timeoutMinutes, signal, what: `"${asset.name}"` });
      } catch (e) {
        if (added.length) saveProject(p);
        throw e;
      }
      asset.proxy = path.relative(projectDir(projectId), out).split(path.sep).join('/');
    }
    p.assets[asset.id] = asset;
    added.push(asset);
  }
  saveProject(p);
  return added;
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

const keyOf = (file, extra = '') => {
  const st = fs.statSync(file);
  return crypto.createHash('sha1').update(`${file}|${st.size}|${st.mtimeMs}|${extra}`).digest('hex');
};

export async function thumbnail(file, type, t = 0) {
  if (type === 'image') return file;
  if (type === 'lottie' || type === 'lut') return null;
  const out = path.join(cacheDir('thumbs'), keyOf(file, 't' + t) + '.jpg');
  if (fs.existsSync(out)) return out;
  if (type === 'audio') return null;
  await run(['-y', '-ss', String(t), '-i', file, '-frames:v', '1', '-vf', 'scale=320:-2', '-q:v', '5', out]);
  return fs.existsSync(out) ? out : null;
}

/** Loudness peaks (0..1), 50 per second, for drawing waveforms on the timeline. */
export async function waveform(file) {
  const out = path.join(cacheDir('waves'), keyOf(file) + '.json');
  if (fs.existsSync(out)) return JSON.parse(fs.readFileSync(out, 'utf8'));
  const rate = 4000;
  const per = 80;
  const { stdout } = await run(['-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', String(rate), '-f', 's16le', 'pipe:1'], { binary: true });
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
  const { stderr } = await run(['-hide_banner', '-i', file, '-vn', '-af', `silencedetect=noise=${thresholdDb}dB:d=${minSilence}`, '-f', 'null', '-']);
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
  const { stdout, stderr, code } = await run(args, { binary: true });
  if (code !== 0 || !stdout.length) throw new Error(`Could not read frames: ${stderr.slice(-300)}`);
  return { jpeg: stdout, times, columns: cols, rows };
}
