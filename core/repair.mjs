// Puts right what is wrong with a picture (shared/repair.js), with FFmpeg and in one pass over the part that a clip
// shows: grain, haze, shake, softness. The result is a copy; the original file is not touched.
// - Shake: vidstab measures how the picture moves, then moves each picture back on to an even path and enlarges them all
//   a little, so that the edges stay out of sight. A result that shakes more than the original is thrown away.
// - Grain: pictures that hardly differ are averaged, then what is left is taken out inside each picture, as strongly as
//   the measured grain asks for.
// - Haze: the veil over each part of the picture is as bright as its darkest colour there; that much is taken away.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { registerMedia, run } from './media.mjs';
import { grainOf } from './grain.mjs';
import { CALM, shakeOf, shakesMore } from './shake.mjs';
import { asOneJob, exactRate, wordsBetween } from './copies.mjs';
import { sourceFile, loadProject, mediaFile, saveProject } from './project.mjs';
import { findClip, updateClip } from '../shared/model.js';
import { moveClipTo } from '../shared/smooth.js';
import { onUntouched, recipeOf, sameRecipe } from '../shared/repair.js';
import { sourceAt } from '../shared/speed.js';

const MARGIN = 0.5; // seconds kept on either side of the clip, for small trims later
const MOST = 300; // seconds of the file in one clip
const r3 = (x) => Math.round(x * 1000) / 1000;

// How steady: `seconds` over which the camera's path is evened out (either side), `most` percent of enlarging that it may
// cost (the path is evened out less when it would need more).
const STEADY = { light: { seconds: 0.25, most: 8 }, medium: { seconds: 0.7, most: 14 }, strong: { seconds: 1.6, most: 24 } };
// How much of the veil is taken away; how much crisper edges get.
const HAZE = { light: 0.35, medium: 0.6, strong: 0.85 };
const SHARP = { light: 0.3, medium: 0.55, strong: 0.85 };
const STILL = 1.5; // below this shake (core/shake.mjs), a steady copy that did not help was not needed either
const CLEAN = 0.6; // below this grain (core/grain.mjs) there is nothing to take out

/** A file name inside a filter: FFmpeg reads it twice, and ":" "'" "\" "," ";" "[" "]" mean something to it. */
const inFilter = (file) => file.replace(/\\/g, '/').replace(/[:']/g, '\\$&').replace(/[\\',;[\]]/g, '\\$&');

/** Filters that take out grain of this size. */
function grainFilters(level, grain) {
  const near = (k) => Math.min(0.3, (grain * k) / 255).toFixed(4);
  const alike = (k) => `atadenoise=0a=${near(k)}:0b=${near(2 * k)}:1a=${near(k)}:1b=${near(2 * k)}:2a=${near(k)}:2b=${near(2 * k)}:s=5`;
  if (level === 'strong') return `${alike(5)},vaguedenoiser=threshold=${(grain * 6).toFixed(2)}`;
  return level === 'light' ? `${alike(3)},fftdnoiz=sigma=${(grain * 3).toFixed(2)}` : `${alike(4)},fftdnoiz=sigma=${(grain * 4).toFixed(2)}`;
}

/**
 * Takes the veil away, from [in] to [out] (graph pads). The veil is worked out on a small picture: the darkest colour
 * around each place, without hard edges and calm over time. Taking it away is the same sum for every colour, so it can be
 * done on brightness and colour difference as they are, without a trip through RGB that could shift the colours.
 */
function hazeGraph(from, to, level, w, h) {
  const part = `min(0.8,${HAZE[level]}*y/255)`;
  return [
    `[${from}]split=2[hz_p][hz_s]`,
    '[hz_s]scale=240:-2:flags=area,format=gbrp,extractplanes=r+g+b[hz_r][hz_g][hz_b]',
    '[hz_r][hz_g]blend=all_mode=darken[hz_rg]',
    '[hz_rg][hz_b]blend=all_mode=darken,erosion,erosion,gblur=sigma=5,tmix=frames=9,split=2[hz_1][hz_2]',
    `[hz_1]scale=${w}:${h}:flags=bilinear[hz_y]`,
    `[hz_2]scale=${w / 2}:${h / 2}:flags=bilinear[hz_c]`,
    '[hz_y][hz_c]mergeplanes=0x001010:yuv420p[hz_v]',
    `[hz_p][hz_v]lut2=c0='clip(16+((x-16)-219*${part})/(1-${part}),0,255)':c1='clip(128+(x-128)/(1-${part}),0,255)':c2='clip(128+(x-128)/(1-${part}),0,255)'[${to}]`,
  ].join(';');
}

/**
 * Writes `out`: seconds `start`–`end` of `file`, repaired. Returns the exact start and end, what was done (`recipe`), what
 * came of it (`facts`) and what was not done, with the reason (`dropped`). With nothing left to do, `out` is not written
 * and `recipe` is empty.
 */
export async function makeRepaired(file, out, { fps, width, height, start, end, recipe, hasAudio = true, signal = null, onProgress = null }) {
  const [num, den] = exactRate(fps);
  const R = num / den;
  const rate = `${num}/${den}`;
  const first = Math.max(0, Math.round(start * R));
  const count = Math.max(2, Math.round(end * R) - first);
  const w = 2 * Math.round(width / 2);
  const h = 2 * Math.round(height / 2);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'montaz-repair-'));
  const moves = inFilter(path.join(tmp, 'moves.trf'));
  const source = ['-ss', Math.max(0, (first - 0.5) / R).toFixed(6), '-t', ((count + 1) / R).toFixed(6), '-i', file];
  const pictures = `setpts=PTS-STARTPTS,fps=${rate},trim=end_frame=${count},scale=${w}:${h},setsar=1,format=yuv420p`;
  const ff = async (args, from, to) => {
    const r = await run(['-y', '-hide_banner', '-nostdin', '-stats', ...args], {
      signal,
      onStderr: (s) => {
        const f = [...s.matchAll(/frame=\s*(\d+)/g)].pop();
        if (f) onProgress?.(from + (to - from) * Math.min(1, Number(f[1]) / count));
      },
    });
    if (/No such filter/.test(r.stderr)) throw new Error(`The FFmpeg on this computer cannot do this repair: ${/No such filter: '\w+'/.exec(r.stderr)?.[0] || 'a filter is missing'}.`);
    if (r.code !== 0) throw new Error(`The picture could not be repaired: ${r.stderr.slice(-300)}`);
    return r.stderr;
  };
  // Moving a picture by parts of a pixel softens it a little; the mild sharpening gives that back.
  const move = (frames) => `vidstabtransform=input=${moves}:smoothing=${frames}:interpol=bilinear,unsharp=5:5:0.4:5:5:0`;
  const todo = { ...recipe };
  const facts = {};
  const dropped = [];
  const span = [first / R, (first + count) / R];
  try {
    if (todo.denoise) {
      facts.grain = [await grainOf(file, ...span, { width: w, height: h, signal })];
      if (facts.grain[0] < CLEAN) {
        dropped.push({ part: 'denoise', needless: true, why: `it has hardly any grain (${facts.grain[0]})` });
        delete todo.denoise;
        delete facts.grain;
      }
    }
    let shakes = 0;
    if (todo.steady) {
      shakes = await shakeOf(file, ...span, { signal });
      if (shakes < CALM) {
        dropped.push({ part: 'steady', needless: true, why: `it hardly shakes (${shakes})` });
        delete todo.steady;
      }
    }
    let frames = 0;
    if (todo.steady) {
      const want = STEADY[todo.steady];
      await ff([...source, '-map', '0:v:0', '-vf', `${pictures},vidstabdetect=result=${moves}:shakiness=6:accuracy=15`, '-f', 'null', '-'], 0, 0.3);
      // The enlarging is worked out before the first picture is drawn, so one picture is enough to ask for it.
      frames = Math.max(2, Math.round(want.seconds * R));
      for (;;) {
        const log = await ff([...source, '-map', '0:v:0', '-vf', `${pictures},${move(frames)}`, '-frames:v', '1', '-f', 'null', '-'], 0.3, 0.3);
        facts.zoom = Math.round(Number(/Final zoom: ([\d.]+)/.exec(log)?.[1] || 0) * 10) / 10;
        if (facts.zoom <= want.most || frames <= 2) break;
        frames = Math.max(2, Math.floor(frames * 0.65));
      }
    }
    const write = (from) => {
      const graph = [`[0:v:0]${pictures}${todo.denoise ? `,${grainFilters(todo.denoise, facts.grain[0])}` : ''}[a]`];
      if (todo.dehaze) graph.push(hazeGraph('a', 'b', todo.dehaze, w, h));
      graph.push(`[${todo.dehaze ? 'b' : 'a'}]${[todo.steady && move(frames), todo.sharpen && `cas=strength=${SHARP[todo.sharpen]}`, 'format=yuv420p'].filter(Boolean).join(',')}[v]`);
      return ff([
        ...source, ...(hasAudio ? ['-ss', span[0].toFixed(6), '-t', (count / R).toFixed(6), '-i', file] : []),
        '-filter_complex', graph.join(';'), '-map', '[v]', ...(hasAudio ? ['-map', '1:a:0', '-c:a', 'aac', '-b:a', '192k'] : []),
        '-r', rate, '-frames:v', String(count),
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-pix_fmt', 'yuv420p', '-video_track_timescale', String(num), '-movflags', '+faststart', out,
      ], from, 0.95);
    };
    if (Object.keys(todo).length) await write(todo.steady ? 0.3 : 0);
    if (todo.steady) {
      // Where something large moves close to the camera, or all is a blur, the measuring can be misled and the moves do harm.
      facts.shake = [shakes, await shakeOf(out, 0, count / R, { signal })];
      const [before, after] = facts.shake;
      if (shakesMore(before, after)) {
        dropped.push(before < STILL
          ? { part: 'steady', needless: true, why: `it hardly shakes (${before})` }
          : { part: 'steady', why: `it did not get steadier (shake ${before} → ${after}): something large moves close to the camera, or the pictures are too blurred` });
        delete todo.steady;
        delete facts.shake;
        delete facts.zoom;
        if (Object.keys(todo).length) await write(0.3);
        else fs.rmSync(out, { force: true });
      }
    }
    // Sharpening brings out what it finds, so after it the grain says nothing about the cleaning.
    if (todo.denoise && !todo.sharpen) facts.grain.push(await grainOf(out, 0, count / R, { width: w, height: h, signal }));
    return { start: span[0], end: span[1], recipe: todo, facts, dropped };
  } catch (e) {
    fs.rmSync(out, { force: true });
    throw e;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/**
 * Repairs the picture of clips. `changes`: { steady, denoise, dehaze, sharpen }, each 'off', 'light', 'medium' or
 * 'strong'; what is not named stays as the clip has it. Each clip switches to a copy of the part it shows (with nothing
 * left to repair, back to the original); its place, length and speed stay the same. In a result, `dropped` is what was
 * not done and why, `lost` what was made from the file it had before and has to be made again ('smooth' slow motion,
 * 'clean' sound).
 */
export async function repairClips(projectId, clipIds, changes, { source = 'user', signal = null } = {}) {
  recipeOf(null, changes); // says what is wrong with them before anything is done
  const ids = [...new Set(clipIds)];
  const look = (id) => {
    const p = loadProject(projectId);
    const c = findClip(p, id)?.clip;
    if (!c) throw new Error(`No clip with id "${id}".`);
    if (c.type !== 'video') throw new Error(`Clip "${id}" is ${c.type}; only the picture of video clips can be repaired.`);
    const o = onUntouched(p, c);
    return { p, c, o, want: recipeOf(o.repair, changes) };
  };
  const needsWork = ids.map(look).some((x) => Object.keys(x.want).length);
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
    saveProject(p, { source, label: asset.repair ? 'repaired picture' : 'original picture' });
    return lost;
  };
  const finish = (id, o, asset, more = {}) => {
    const lost = switchTo(id, o, asset);
    if (lost) done.push({ id, lost, recipe: recipeOf(asset.repair), dropped: [], ...more });
    else skipped.push({ id, why: 'it was deleted or changed meanwhile' });
  };
  const each = async (job) => {
    for (const id of ids) {
      job?.signal.throwIfAborted();
      const { p, c, o, want } = look(id);
      const root = o.asset;
      if (!Object.keys(want).length) {
        if (o.repair) finish(id, o, root);
        else skipped.push({ id, why: 'it already shows the original picture' });
        continue;
      }
      if (!(root?.fps > 0)) {
        skipped.push({ id, why: 'its frame rate is unknown' });
        continue;
      }
      const t0 = o.in;
      const t1 = sourceAt({ ...c, in: o.in, ramp: o.ramp }, c.duration);
      if (t1 - t0 > MOST) throw new Error(`Clip ${id} shows ${Math.round(t1 - t0)} s of its file; up to ${MOST} s can be repaired in one clip. Split it or trim it first.`);
      const fits = (r) => r && sameRecipe(r, want) && r.start <= t0 + 0.02 && r.end >= Math.min(t1, root.duration) - 0.05;
      if (fits(o.repair)) {
        skipped.push({ id, why: 'it is already repaired like this' });
        continue;
      }
      const started = Date.now();
      let copy = Object.values(p.assets).find((a) => a.repair?.of === root.id && !a.cleanOf && !a.smooth && fits(a.repair) && fs.existsSync(sourceFile(projectId, a)));
      let dropped = [];
      if (!copy) {
        const file = sourceFile(projectId, root);
        if (!fs.existsSync(file)) throw new Error(`The file of "${root.name}" is missing.`);
        job.show(root.name);
        const stem = path.parse(root.name).name;
        const out = mediaFile(projectId, `${stem}.repaired-${Math.round(t0 * 10) / 10}s.mp4`);
        const made = await makeRepaired(file, out, {
          fps: root.fps, width: root.width, height: root.height, start: Math.max(0, t0 - MARGIN), end: Math.min(root.duration || Infinity, t1 + MARGIN), recipe: want, hasAudio: !!root.hasAudio, signal: job.signal, onProgress: job.progress,
        });
        dropped = made.dropped;
        if (sameRecipe(made.recipe, o.repair) || !Object.keys(made.recipe).length) {
          fs.rmSync(out, { force: true });
          skipped.push({ id, dropped, why: dropped.map((x) => x.why).join('; ') });
          continue;
        }
        const [start, end] = [r3(made.start), r3(made.end)];
        copy = await registerMedia(projectId, out, { name: `${stem} (repaired ${start}–${end}s).mp4`, repair: { of: root.id, start, end, ...made.recipe, ...made.facts }, ...wordsBetween(root, start, end) });
      }
      const { zoom, shake, grain } = copy.repair;
      finish(id, o, copy, { dropped, zoom, shake, grain, seconds: Math.round((copy.repair.end - copy.repair.start) * 10) / 10, took: Math.round((Date.now() - started) / 100) / 10 });
    }
  };
  await (needsWork ? asOneJob('repair', signal, each) : each(null));
  return { project: loadProject(projectId), done, skipped };
}
