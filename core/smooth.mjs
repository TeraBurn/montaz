// Makes the in-between pictures for slow motion (shared/smooth.js) with FFmpeg's motion interpolation: it follows how
// things move from one picture to the next and draws them half way. It is slow and runs on one core, so only the slow
// stretches get it, cut into pieces that are worked out side by side; the rest of the clip keeps its own pictures.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { registerMedia, run } from './media.mjs';
import { assetPath, loadProject, mediaFile, saveProject } from './project.mjs';
import { findClip, updateClip } from '../shared/model.js';
import { MAX_TIMES, moveClipTo, onOriginal, slowSpans } from '../shared/smooth.js';
import { sourceAt } from '../shared/speed.js';

const MARGIN = 0.5; // seconds kept on either side of the clip, for small trims later
const MOST = 60; // seconds of slow footage in one clip
const FILTER = 'mi_mode=mci:mc_mode=obmc:me_mode=bilat:me=epzs:vsbmc=0';

/** What is being made now, for the window: { name, progress 0–1 } or null. */
let current = null;
let stopper = null;
export const smoothProgress = () => current;
export const stopSmooth = () => stopper?.abort(new Error('Stopped.'));

/** A frame rate as a fraction, so that 29.97 stays exact: [30000, 1001]. */
export function exactRate(fps) {
  const whole = Math.round(fps);
  if (Math.abs(fps - whole) < 0.005) return [whole, 1];
  if (Math.abs(fps - (whole * 1000) / 1001) < 0.01) return [whole * 1000, 1001];
  return [Math.round(fps * 1000), 1000];
}

/** Runs FFmpeg jobs a few at a time; the first that fails stops the others. */
async function sideBySide(jobs, workers, signal) {
  const ctl = new AbortController();
  const stop = () => ctl.abort(signal.reason);
  if (signal?.aborted) stop();
  signal?.addEventListener('abort', stop, { once: true });
  const queue = [...jobs];
  let failed = null;
  await Promise.all(Array.from({ length: Math.min(workers, jobs.length) }, async () => {
    for (let job = queue.shift(); job && !ctl.signal.aborted; job = queue.shift()) {
      try {
        await job(ctl.signal);
      } catch (e) {
        failed ??= e;
        ctl.abort(e);
      }
    }
  }));
  signal?.removeEventListener('abort', stop);
  if (failed) throw failed;
  if (ctl.signal.aborted) throw ctl.signal.reason;
}

/**
 * Writes `out`: seconds `start`–`end` of `file` with `times` as many pictures, real in-between ones in the `slow`
 * stretches. Returns the exact start and end (on whole pictures).
 */
export async function makeSmooth(file, out, { fps, start, end, slow, times, size = null, hasAudio = true, signal = null, onProgress = null }) {
  const [num, den] = exactRate(fps);
  const R = num / den;
  const rate = `${num}/${den}`;
  const fast = `${num * times}/${den}`;
  const first = Math.max(0, Math.round(start * R));
  const count = Math.max(2, Math.round(end * R) - first);
  const cores = os.availableParallelism?.() || os.cpus().length || 2;
  const workers = Math.max(1, Math.min(4, Math.floor(cores / 2)));
  // The stretches on whole pictures, then the plain ones between them.
  const wanted = slow.map(([a, b]) => [Math.max(0, Math.floor(a * R) - first - 1), Math.min(count, Math.ceil(b * R) - first + 1)]).filter(([a, b]) => b > a);
  const total = wanted.reduce((s, [a, b]) => s + b - a, 0);
  const each = Math.max(8, Math.min(30, Math.ceil(total / workers)));
  const parts = [];
  let at = 0;
  for (const [from, b] of wanted) {
    let a = Math.max(at, from);
    if (a > at) parts.push({ a: at, b: a, plain: true });
    for (; a < b; a += each) parts.push({ a, b: Math.min(b, a + each) });
    at = Math.max(at, b);
  }
  if (at < count) parts.push({ a: at, b: count, plain: true });

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'montaz-smooth-'));
  const drawn = new Array(parts.length).fill(0);
  const all = parts.reduce((s, q) => s + (q.plain ? 0 : (q.b - q.a) * times), 0) || 1;
  const fit = size ? `scale=${size[0]}:${size[1]}:flags=lanczos,` : '';
  try {
    await sideBySide(parts.map((q, i) => async (sig) => {
      // Motion is judged from the neighbours, so a piece reads two pictures before it and three after it.
      const lead = q.plain ? 0 : Math.min(2, first + q.a);
      const from = first + q.a - lead;
      const read = q.b - q.a + lead + (q.plain ? 0 : 3);
      const pictures = (q.b - q.a) * times;
      const vf = [
        `setpts=PTS-STARTPTS,fps=${rate},${fit}setsar=1,format=yuv420p`,
        'tpad=stop_mode=clone:stop_duration=1',
        `trim=end_frame=${read}`,
        q.plain ? `fps=${fast}` : `minterpolate=fps=${fast}:${FILTER}`,
        // It can end a little early: the last picture is held, and the count below cuts it to length.
        'tpad=stop_mode=clone:stop_duration=1',
        `trim=start_frame=${lead * times}:end_frame=${lead * times + pictures}`,
        `setpts=N*${den}/(${num * times})/TB`,
      ].join(',');
      const r = await run([
        '-y', '-v', 'error', '-stats', '-threads', '2',
        '-ss', Math.max(0, (from - 0.5) / R).toFixed(6), '-t', ((read + 1) / R).toFixed(6), '-i', file,
        '-map', '0:v:0', '-vf', vf, '-r', fast, '-frames:v', String(pictures),
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-bf', '0', '-threads', '2', '-video_track_timescale', String(num * times),
        path.join(tmp, `${i}.mp4`),
      ], {
        signal: sig,
        onStderr: (s) => {
          const f = [...s.matchAll(/frame=\s*(\d+)/g)].pop();
          if (!f || q.plain) return;
          drawn[i] = Number(f[1]);
          onProgress?.(Math.min(0.99, drawn.reduce((x, y) => x + y, 0) / all));
        },
      });
      if (r.code !== 0) throw new Error(`The in-between pictures could not be made: ${r.stderr.slice(-300)}`);
    }), workers, signal);
    const list = path.join(tmp, 'list.txt');
    fs.writeFileSync(list, parts.map((_, i) => `file '${i}.mp4'`).join('\n'));
    const s = first / R;
    const len = count / R;
    const r = await run([
      '-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', list,
      ...(hasAudio ? ['-ss', s.toFixed(6), '-t', len.toFixed(6), '-i', file, '-map', '0:v:0', '-map', '1:a:0', '-c:a', 'aac', '-b:a', '192k'] : ['-map', '0:v:0']),
      '-c:v', 'copy', '-movflags', '+faststart', out,
    ], { signal });
    if (r.code !== 0) throw new Error(`The smooth copy could not be put together: ${r.stderr.slice(-300)}`);
    return { start: s, end: s + len, pieces: parts.length };
  } catch (e) {
    fs.rmSync(out, { force: true });
    throw e;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/**
 * Smooth slow motion for clips (mode 'smooth'), or back to the original file ('original'). Each clip switches to a copy
 * of the part it shows; where it starts, its length and its speed stay the same. Clips that have enough pictures are
 * left alone and listed in `skipped`.
 */
export async function smoothClips(projectId, clipIds, mode = 'smooth', { source = 'user', signal = null } = {}) {
  const get = (p, id) => {
    const c = findClip(p, id)?.clip;
    if (!c) throw new Error(`No clip with id "${id}".`);
    if (c.type !== 'video') throw new Error(`Clip "${id}" is ${c.type}; smooth slow motion is for video clips.`);
    return c;
  };
  const before = loadProject(projectId);
  const ids = [...new Set(clipIds)];
  for (const id of ids) get(before, id);
  const skipped = [];
  const done = [];
  const switchTo = (id, was, asset) => {
    const p = loadProject(projectId);
    const c = findClip(p, id)?.clip;
    if (!c) return false; // deleted while its copy was being made
    const now = onOriginal(p, c);
    if (now.asset.id !== was.asset.id) return false; // given another file meanwhile
    moveClipTo(c, now, asset.id, asset.smooth?.start || 0);
    updateClip(p, id, {});
    saveProject(p, { source, label: mode === 'original' ? 'original slow motion' : 'smooth slow motion' });
    return true;
  };
  if (mode === 'original') {
    for (const id of ids) {
      const p = loadProject(projectId);
      const c = get(p, id);
      const o = onOriginal(p, c);
      if (o.asset.id === c.assetId) skipped.push({ id, why: 'it already plays the original file' });
      else if (switchTo(id, o, o.asset)) done.push({ id });
    }
    return { project: loadProject(projectId), done, skipped };
  }
  if (current) throw new Error('In-between pictures are already being made for another clip. Wait for it to finish.');
  const ctl = new AbortController();
  const onStop = () => ctl.abort(new Error('Stopped (the request was cancelled).'));
  signal?.aborted ? onStop() : signal?.addEventListener('abort', onStop, { once: true });
  stopper = ctl;
  try {
    for (const [n, id] of ids.entries()) {
      ctl.signal.throwIfAborted();
      const p = loadProject(projectId);
      const c = get(p, id);
      const o = onOriginal(p, c);
      const root = o.asset;
      const view = { ...c, in: o.in, ramp: o.ramp };
      if (!(root.fps > 0)) {
        skipped.push({ id, why: 'its frame rate is unknown' });
        continue;
      }
      const { spans, slowest } = slowSpans(view, root.fps, p.fps);
      if (!spans.length) {
        skipped.push({ id, why: 'its file has enough pictures for its speed' });
        continue;
      }
      const seconds = spans.reduce((s, [a, b]) => s + b - a, 0);
      if (seconds > MOST) throw new Error(`Clip ${id} has ${Math.round(seconds)} s of slow footage; up to ${MOST} s can be made smooth in one clip. Split it or slow down a shorter part.`);
      const times = Math.max(2, Math.min(MAX_TIMES, Math.ceil(p.fps / (root.fps * slowest) - 0.05)));
      const t0 = o.in;
      const t1 = sourceAt(view, c.duration);
      let copy = Object.values(p.assets).find((a) => a.smooth?.of === root.id && a.smooth.times >= times && a.smooth.start <= t0 + 0.02 && a.smooth.end >= t1 - 0.02
        && spans.every(([a0, b0]) => a.smooth.slow.some(([x, y]) => a0 >= x - 0.03 && b0 <= y + 0.03)) && fs.existsSync(assetPath(projectId, a)));
      const started = Date.now();
      if (!copy) {
        const file = assetPath(projectId, root);
        if (!fs.existsSync(file)) throw new Error(`The file of "${root.name}" is missing.`);
        current = { name: root.name, clip: id, number: n + 1, of: ids.length, progress: 0 };
        // Nothing is gained above the size of the video that is being made, and the time grows with the size.
        const most = Math.max(1920, p.width, p.height);
        const k = Math.min(1, most / Math.max(root.width, root.height));
        const size = k < 1 ? [root.width, root.height].map((x) => 2 * Math.round((x * k) / 2)) : null;
        const stem = path.parse(root.name).name;
        const out = mediaFile(projectId, `${stem}.smooth-${Math.round(t0 * 10) / 10}s.mp4`);
        const made = await makeSmooth(file, out, {
          fps: root.fps, start: Math.max(0, t0 - MARGIN), end: Math.min(root.duration || Infinity, t1 + MARGIN), slow: spans, times, size, hasAudio: !!root.hasAudio, signal: ctl.signal,
          onProgress: (x) => current && (current.progress = x),
        });
        const r3 = (x) => Math.round(x * 1000) / 1000;
        const words = root.transcript?.words?.filter((w) => w.end > made.start && w.start < made.end).map((w) => ({ ...w, start: r3(Math.max(0, w.start - made.start)), end: r3(w.end - made.start) }));
        copy = await registerMedia(projectId, out, {
          name: `${stem} (smooth ${r3(made.start)}–${r3(made.end)}s).mp4`,
          smooth: { of: root.id, start: r3(made.start), end: r3(made.end), fps: root.fps, times, slow: spans },
          ...(words ? { transcript: { ...root.transcript, words } } : {}),
        });
      }
      if (switchTo(id, o, copy)) done.push({ id, seconds: Math.round(seconds * 10) / 10, times: copy.smooth.times, took: Math.round((Date.now() - started) / 100) / 10 });
    }
  } finally {
    current = null;
    stopper = null;
    signal?.removeEventListener('abort', onStop);
  }
  return { project: loadProject(projectId), done, skipped };
}
