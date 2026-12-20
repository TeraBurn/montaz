// Steadies shaky footage (shared/repair.js) with FFmpeg's vidstab: one pass measures how the picture moves, a second one
// moves each picture back on to an even path and enlarges them all a little, so that the edges stay out of sight. The
// result is a copy of the part that the clip shows; the original file is not touched.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { registerMedia, run } from './media.mjs';
import { shakeOf, shakesMore } from './shake.mjs';
import { asOneJob, exactRate, wordsBetween } from './copies.mjs';
import { assetPath, loadProject, mediaFile, saveProject } from './project.mjs';
import { findClip, updateClip } from '../shared/model.js';
import { moveClipTo } from '../shared/smooth.js';
import { STEADY, onUntouched } from '../shared/repair.js';
import { sourceAt } from '../shared/speed.js';

const MARGIN = 0.5; // seconds kept on either side of the clip, for small trims later
const MOST = 300; // seconds of the file in one clip
const r3 = (x) => Math.round(x * 1000) / 1000;

/** A file name inside a filter: FFmpeg reads it twice, and ":" "'" "\" "," ";" "[" "]" mean something to it. */
const inFilter = (file) => file.replace(/\\/g, '/').replace(/[:']/g, '\\$&').replace(/[\\',;[\]]/g, '\\$&');

/** Writes `out`: seconds `start`–`end` of `file`, steady. Returns the exact start and end, the enlarging in
 * percent and the shake before and after; `out` is not kept (`worse`) when it shakes more than the original. */
export async function makeSteady(file, out, { fps, start, end, steady, hasAudio = true, signal = null, onProgress = null }) {
  const want = STEADY[steady];
  const [num, den] = exactRate(fps);
  const R = num / den;
  const rate = `${num}/${den}`;
  const first = Math.max(0, Math.round(start * R));
  const count = Math.max(2, Math.round(end * R) - first);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'montaz-steady-'));
  const moves = inFilter(path.join(tmp, 'moves.trf'));
  const source = ['-ss', Math.max(0, (first - 0.5) / R).toFixed(6), '-t', ((count + 1) / R).toFixed(6), '-i', file];
  const pictures = `setpts=PTS-STARTPTS,fps=${rate},trim=end_frame=${count},setsar=1,format=yuv420p`;
  const ff = async (args, from, to) => {
    const r = await run(['-y', '-hide_banner', '-nostdin', '-stats', ...args], {
      signal,
      onStderr: (s) => {
        const f = [...s.matchAll(/frame=\s*(\d+)/g)].pop();
        if (f) onProgress?.(from + (to - from) * Math.min(1, Number(f[1]) / count));
      },
    });
    if (/No such filter: 'vidstab/.test(r.stderr)) throw new Error('The FFmpeg on this computer cannot steady footage (it has no vidstab).');
    if (r.code !== 0) throw new Error(`The video could not be made steady: ${r.stderr.slice(-300)}`);
    return r.stderr;
  };
  // Moving a picture by parts of a pixel softens it a little; the mild sharpening gives that back.
  const move = (frames) => `vidstabtransform=input=${moves}:smoothing=${frames}:interpol=bilinear,unsharp=5:5:0.4:5:5:0`;
  try {
    await ff([...source, '-map', '0:v:0', '-vf', `${pictures},vidstabdetect=result=${moves}:shakiness=6:accuracy=15`, '-f', 'null', '-'], 0, 0.35);
    // The enlarging is worked out before the first picture is drawn, so one picture is enough to ask for it.
    let frames = Math.max(2, Math.round(want.seconds * R));
    let zoom = 0;
    for (;;) {
      const log = await ff([...source, '-map', '0:v:0', '-vf', `${pictures},${move(frames)}`, '-frames:v', '1', '-f', 'null', '-'], 0.35, 0.35);
      zoom = Number(/Final zoom: ([\d.]+)/.exec(log)?.[1] || 0);
      if (zoom <= want.most || frames <= 2) break;
      frames = Math.max(2, Math.floor(frames * 0.65));
    }
    await ff([
      ...source, ...(hasAudio ? ['-ss', (first / R).toFixed(6), '-t', (count / R).toFixed(6), '-i', file, '-map', '0:v:0', '-map', '1:a:0', '-c:a', 'aac', '-b:a', '192k'] : ['-map', '0:v:0']),
      '-vf', `${pictures},${move(frames)}`, '-r', rate, '-frames:v', String(count),
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-pix_fmt', 'yuv420p', '-video_track_timescale', String(num), '-movflags', '+faststart', out,
    ], 0.35, 0.95);
    // Where something large moves close to the camera, or all is a blur, the measuring can be misled and the moves do harm.
    const [before, after] = await Promise.all([shakeOf(file, first / R, (first + count) / R, { signal }), shakeOf(out, 0, count / R, { signal })]);
    const worse = shakesMore(before, after);
    if (worse) fs.rmSync(out, { force: true });
    return { before, after, worse, start: first / R, end: (first + count) / R, zoom: Math.round(zoom * 10) / 10 };
  } catch (e) {
    fs.rmSync(out, { force: true });
    throw e;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/**
 * Makes clips steady ('light', 'medium', 'strong'), or brings back the original picture ('off'). Each clip switches to a
 * copy of the part it shows; its place, length and speed stay the same. `lost` in a result: what was made from the file
 * it had before and has to be made again ('smooth' slow motion, 'clean' sound).
 */
export async function steadyClips(projectId, clipIds, steady = 'medium', { source = 'user', signal = null } = {}) {
  if (steady !== 'off' && !STEADY[steady]) throw new Error(`Unknown strength "${steady}". Choose one of: off, ${Object.keys(STEADY).join(', ')}.`);
  const ids = [...new Set(clipIds)];
  const look = (id) => {
    const p = loadProject(projectId);
    const c = findClip(p, id)?.clip;
    if (!c) throw new Error(`No clip with id "${id}".`);
    if (c.type !== 'video') throw new Error(`Clip "${id}" is ${c.type}; only video clips can be made steady.`);
    return { p, c, o: onUntouched(p, c) };
  };
  ids.forEach(look);
  const done = [];
  const skipped = [];
  const switchTo = (id, was, asset) => {
    const p = loadProject(projectId);
    const c = findClip(p, id)?.clip;
    if (!c) return null; // deleted while its copy was being made
    const now = onUntouched(p, c);
    if (now.asset.id !== was.asset.id) return null; // given another file meanwhile
    const had = p.assets[c.assetId];
    const lost = [had.smooth && 'smooth', had.cleanOf && had.id !== now.asset.id && 'clean'].filter(Boolean);
    moveClipTo(c, now, asset.id, asset.repair?.start || 0);
    updateClip(p, id, {});
    saveProject(p, { source, label: steady === 'off' ? 'original picture' : `steady picture: ${steady}` });
    return lost;
  };
  const finish = (id, o, asset, more = {}) => {
    const lost = switchTo(id, o, asset);
    if (lost) done.push({ id, lost, ...more });
    else skipped.push({ id, why: 'it was deleted or changed meanwhile' });
  };
  if (steady === 'off') {
    for (const id of ids) {
      const { o } = look(id);
      if (o.repair) finish(id, o, o.asset);
      else skipped.push({ id, why: 'it already shows the original picture' });
    }
    return { project: loadProject(projectId), done, skipped };
  }
  await asOneJob('steady', signal, async (job) => {
    for (const id of ids) {
      job.signal.throwIfAborted();
      const { p, c, o } = look(id);
      const root = o.asset;
      if (!(root?.fps > 0)) {
        skipped.push({ id, why: 'its frame rate is unknown' });
        continue;
      }
      const t0 = o.in;
      const t1 = sourceAt({ ...c, in: o.in, ramp: o.ramp }, c.duration);
      if (t1 - t0 > MOST) throw new Error(`Clip ${id} shows ${Math.round(t1 - t0)} s of its file; up to ${MOST} s can be made steady in one clip. Split it or trim it first.`);
      const fits = (a) => a.repair?.of === root.id && !a.cleanOf && !a.smooth && a.repair.steady === steady && a.repair.start <= t0 + 0.02 && a.repair.end >= Math.min(t1, root.duration) - 0.05;
      if (o.repair && o.repair.steady === steady && o.repair.start <= t0 + 0.02 && o.repair.end >= Math.min(t1, root.duration) - 0.05) {
        skipped.push({ id, why: `it is already steady (${steady})` });
        continue;
      }
      const started = Date.now();
      let copy = Object.values(p.assets).find((a) => fits(a) && fs.existsSync(assetPath(projectId, a)));
      if (!copy) {
        const file = assetPath(projectId, root);
        if (!fs.existsSync(file)) throw new Error(`The file of "${root.name}" is missing.`);
        job.show(root.name);
        const stem = path.parse(root.name).name;
        const out = mediaFile(projectId, `${stem}.steady-${steady}-${Math.round(t0 * 10) / 10}s.mp4`);
        const made = await makeSteady(file, out, {
          fps: root.fps, start: Math.max(0, t0 - MARGIN), end: Math.min(root.duration || Infinity, t1 + MARGIN), steady, hasAudio: !!root.hasAudio, signal: job.signal, onProgress: job.progress,
        });
        if (made.worse) {
          const still = made.before < 1.5;
          skipped.push({ id, worse: !still, still, why: still ? `it hardly shakes (${made.before}), so it keeps the original` : `it did not get steadier (shake ${made.before} → ${made.after}), so it keeps the original. Something large moves close to the camera, or the pictures are too blurred` });
          continue;
        }
        const [start, end] = [r3(made.start), r3(made.end)];
        copy = await registerMedia(projectId, out, { name: `${stem} (steady ${start}–${end}s).mp4`, repair: { of: root.id, start, end, steady, zoom: made.zoom, shake: [made.before, made.after] }, ...wordsBetween(root, start, end) });
      }
      finish(id, o, copy, { zoom: copy.repair.zoom, shake: copy.repair.shake, seconds: Math.round((copy.repair.end - copy.repair.start) * 10) / 10, took: Math.round((Date.now() - started) / 100) / 10 });
    }
  });
  return { project: loadProject(projectId), done, skipped };
}
