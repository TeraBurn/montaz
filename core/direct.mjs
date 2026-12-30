// Footage straight from the recording into the export: where one video fills the frame (shared/plain.js), its pictures
// go from the reader (core/frames.mjs) to the encoder without being drawn on a page. Several times faster, and the
// picture is not turned into RGB and back. Colour correction is done with the same curves as on the page.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { FrameReader, colourSpace, picturesOf, videoInfo } from './frames.mjs';
import { ffmpegPath, giveWay } from './media.mjs';
import { sourceFile } from './project.mjs';
import { gradeCurves, parseCube } from '../shared/colour.js';
import { feedPlan } from '../shared/feed.js';
import { findClip, projectDuration } from '../shared/model.js';
import { exportPieces, plainFrames } from '../shared/plain.js';
import { fileTime } from '../shared/speed.js';

/**
 * An H.264 file that takes raw pictures: { write(buffer), end() }. `stop` holds what is to be ended when the export is
 * cancelled or fails: { error, kill }.
 */
export function openEncoder({ file, width, height, pixFmt, outW, outH, fps, frames, crf = 18, preset = 'medium', stop }) {
  const args = ['-y', '-hide_banner', '-loglevel', 'error', '-nostats', '-progress', 'pipe:1', '-f', 'rawvideo', '-pix_fmt', pixFmt, '-s', `${width}x${height}`, '-r', String(fps), '-i', 'pipe:0'];
  // BT.709, and it says so in the file: left to itself FFmpeg writes BT.601, which players show with other colours.
  if (pixFmt !== 'yuv420p') args.push('-vf', `scale=${outW}:${outH}:flags=${width !== outW || height !== outH ? 'lanczos' : 'bicubic'}:in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p`);
  args.push('-c:v', 'libx264', '-preset', preset, '-crf', String(crf), '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv');
  args.push('-r', String(fps), '-frames:v', String(frames), file);
  const ff = spawn(ffmpegPath(), args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  giveWay(ff);
  let errors = '';
  let gone = false;
  let broken = null; // the pipe to it failed
  let told = '';
  ff.stdout.on('data', (d) => (told = (told + d).slice(-2000)));
  ff.stderr.on('data', (d) => (errors = (errors + d).slice(-2000)));
  ff.stdin.on('error', (e) => (broken ??= e)); // it went away: `closed` tells why
  const closed = new Promise((res) => {
    ff.on('error', (e) => ((gone = true), (errors += e.message), res(-1)));
    ff.on('close', (code) => ((gone = true), res(code)));
  });
  stop.kill.push(() => ff.kill('SIGKILL'));
  return {
    /** False when the encoder has gone: there is no use in going on. */
    async write(buf) {
      if (gone || broken) return false;
      // The next picture is made while FFmpeg takes this one; wait only when three are queued.
      const full = !ff.stdin.write(buf); // only then it says when there is room again
      if (full && ff.stdin.writableLength > 3 * buf.length) await Promise.race([once(ff.stdin, 'drain').catch(() => {}), closed]);
      return !gone && !broken;
    },
    async end() {
      ff.stdin.end();
      const code = await closed;
      if (stop.error) return;
      if (code !== 0) throw Object.assign(new Error(`FFmpeg failed while encoding (code ${code}, frames ${width}x${height}): ${errors.slice(-600) || broken?.message || ''}`), { short: !!broken });
      // When the pipe breaks, FFmpeg takes it for the end of the film and is content: only the count tells.
      const written = Number(told.match(/frame=\s*(\d+)/g)?.at(-1).slice(6) || 0);
      if (broken || written !== frames) throw Object.assign(new Error(`A part of the film was cut short (${written} of ${frames} pictures${broken ? `, ${broken.message}` : ''}). Export it again.`), { short: true });
    },
  };
}

/**
 * Makes a piece of the export, and once more when it was cut short (a computer with too much to do). `undo` takes back
 * what the first try has counted.
 */
export async function wholePiece(make, undo) {
  try {
    await make();
  } catch (e) {
    if (!e.short) throw e;
    console.log(e.message, 'Once more.');
    undo();
    await make();
  }
}

/** Filters that do what the page does with a clip's colour correction. Tables are written to `dir`, if there is one. */
function gradeFilters(grade, lut, dir, name) {
  if (!dir) return []; // only how long it takes is asked
  const f = [];
  const curves = gradeCurves(grade, 256);
  // FFmpeg cuts the decimals of what these tables give: half a shade more, and it rounds as the page does.
  const line = (v) => v.map((x) => (x + 0.5 / 255).toFixed(6)).join(' ');
  fs.writeFileSync(path.join(dir, `${name}-curves.cube`), 'LUT_1D_SIZE 256\n' + Array.from({ length: 256 }, (_, i) => line(curves.map((c) => c[i]))).join('\n') + '\n');
  f.push(`lut1d=file=${name}-curves.cube:interp=nearest`);
  const s = grade.saturation ?? 1;
  if (s !== 1) {
    const w = { r: 0.2126, g: 0.7152, b: 0.0722 };
    f.push('colorchannelmixer=' + ['r', 'g', 'b'].flatMap((o) => ['r', 'g', 'b'].map((i) => `${o}${i}=${(w[i] * (1 - s) + (o === i ? s : 0)).toFixed(6)}`)).join(':'));
  }
  if (lut) {
    const amount = grade.lutAmount ?? 1;
    const { size: n, data } = lut;
    const rows = new Array(n ** 3);
    for (let i = 0; i < rows.length; i++) {
      const at = [i % n, Math.floor(i / n) % n, Math.floor(i / n / n)];
      rows[i] = line(at.map((x, k) => x / (n - 1) + (data[i * 3 + k] - x / (n - 1)) * amount));
    }
    fs.writeFileSync(path.join(dir, `${name}-lut.cube`), `LUT_3D_SIZE ${n}\n${rows.join('\n')}\n`);
    f.push(`lut3d=file=${name}-lut.cube:interp=trilinear`);
  }
  return f;
}

/**
 * For one export: `project` as it was when it started. `check(clipId)` tells whether a clip's pictures can go straight
 * to the encoder; `make(piece, …)` makes a piece of the export from them (shared/plain.js).
 */
export function createDirect(project, { scale, outW, outH, fps, start, dir }) {
  const infos = new Map();
  const plans = new Map();
  let tables = 0;

  async function makePlan(clipId) {
    const clip = findClip(project, clipId).clip;
    const asset = project.assets[clip.assetId];
    const file = sourceFile(project.id, asset);
    if (!infos.has(file)) infos.set(file, videoInfo(file).catch(() => null));
    const info = await infos.get(file);
    const space = info && colourSpace(info);
    // Only what needs no change of colours: ordinary HD video. The browser knows how to turn the rest into it.
    if (!space || picturesOf(info).alpha || !/^yuv/.test(info.pixFmt)) return null;
    if (space.matrix !== 'bt709' || space.primaries !== 'bt709' || space.transfer === 'pq' || space.transfer === 'hlg') return null;
    const plan = feedPlan(project, clip, { ...info, fullRange: space.fullRange }, scale);
    // The clip must give exactly the frame: every pixel of it, none stretched.
    if (!plan || plan.width !== outW || plan.height !== outH) return null;
    const { x = 0.5, y = 0.5, scale: zoom = 1, flip } = clip;
    const edge = (at, u, dir) => at + (u - 0.5) * zoom * dir;
    const left = flip ? edge(x, plan.box.x + plan.box.w, -1) : edge(x, plan.box.x, 1);
    if (Math.abs(left) * outW > 0.6 || Math.abs(edge(y, plan.box.y, 1)) * outH > 0.6) return null;

    const lut = clip.grade?.lut && project.assets[clip.grade.lut];
    let colours = [];
    if (clip.grade) {
      let table = null;
      try {
        if (clip.grade.lut) table = parseCube(fs.readFileSync(sourceFile(project.id, lut), 'utf8'), lut.name);
      } catch {
        return null; // the page tells what is wrong with it
      }
      colours = ['scale=in_color_matrix=bt709:in_range=tv:flags=bicubic+accurate_rnd', 'format=gbrp', ...gradeFilters(clip.grade, table, dir, `colour${++tables}`), 'scale=in_range=pc:out_color_matrix=bt709:out_range=tv:flags=bicubic+accurate_rnd'];
    }
    const filter = [info.interlaced ? 'yadif' : '', plan.filter, flip ? 'hflip' : '', ...colours].filter(Boolean).join(',');
    return { clip, asset, file, filter, fps: info.fps, pixels: info.width * info.height };
  }

  const planOf = (clipId) => {
    if (!plans.has(clipId)) plans.set(clipId, makePlan(clipId));
    return plans.get(clipId);
  };

  /** The clips of `ids` that can go straight to the encoder. */
  async function check(ids) {
    const good = new Set();
    const queue = [...ids];
    await Promise.all(Array.from({ length: Math.min(6, queue.length) }, async () => {
      for (let id = queue.shift(); id; id = queue.shift()) if (await planOf(id)) good.add(id);
    }));
    return good;
  }

  /** What these pieces cost, in millions of pixels (see core/machine.mjs): { straight, source, drawn }. */
  async function work(pieces) {
    const w = { straight: 0, source: 0, drawn: 0 };
    const each = (outW * outH) / 1e6;
    for (const x of pieces) {
      w[x.parts ? 'straight' : 'drawn'] += (x.to - x.from) * each;
      for (const part of x.parts || []) {
        const plan = await planOf(part.clipId);
        // Pictures of the file read for each one of the film: four, when 120 a second become 30.
        w.source += ((part.to - part.from) * plan.pixels * Math.max(plan.fps, 1) * (plan.clip.speed > 0 ? plan.clip.speed : 1)) / fps / 1e6;
      }
    }
    for (const k of Object.keys(w)) w[k] = Math.round(w[k]);
    return w;
  }

  /** Makes one piece of the export (frames from–to, from the stretches of clips in `parts`) into `file`. */
  async function make({ from, to, parts, file }, { crf, preset, stop, onFrame }) {
    const readers = new Map();
    const read = async (i) => {
      if (i >= parts.length || readers.has(i)) return;
      const part = parts[i];
      const plan = await planOf(part.clipId);
      const at = (f) => fileTime(plan.clip, plan.asset, start + f / fps);
      const speed = plan.clip.speed > 0 ? Number(plan.clip.speed) : 1;
      const every = plan.clip.ramp?.length ? null : { from: at(part.from), step: speed / fps };
      const reader = new FrameReader(plan.file, { filter: plan.filter, width: outW, height: outH, fps: plan.fps, every, dir });
      reader.prepare(at(part.from));
      readers.set(i, { reader, at });
    };
    const out = openEncoder({ file, width: outW, height: outH, pixFmt: 'yuv420p', outW, outH, fps, frames: to - from, crf, preset, stop });
    try {
      for (const [i, part] of parts.entries()) {
        await read(i);
        const { reader, at } = readers.get(i);
        for (let f = part.from; f < part.to; f++) {
          if (stop.error) return void (await out.end());
          // The next clip is opened a moment before it is needed.
          if (part.to - f === Math.min(fps, part.to - part.from)) await read(i + 1);
          const { data } = await reader.at(at(f));
          if (!(await out.write(data))) return void (await out.end());
          onFrame();
        }
        reader.close();
      }
      await out.end();
    } finally {
      for (const { reader } of readers.values()) reader.close();
    }
  }

  return { check, make, work };
}

const even = (n) => Math.max(2, Math.round(n / 2) * 2);

/**
 * What an export will do: { fps, start, end, total (frames), scale, outW, outH, pieces, work, direct }. Where one video
 * fills the frame and nothing lies on it, its pictures go straight from the recording to the encoder; the page draws
 * the rest. Without `dir` (a folder for its tables) it only tells how long the export will take.
 */
export async function planExport(p, job, dir = null) {
  const fps = job.fps || p.fps || 30;
  const duration = projectDuration(p);
  if (duration <= 0) throw new Error('The timeline is empty, so there is nothing to export.');
  const start = Math.max(0, job.start || 0);
  const end = Math.min(duration, job.end || duration);
  const total = Math.max(1, Math.round((end - start) * fps));
  const scale = Math.min(4, Math.max(0.25, Number(job.scale) || 1));
  const [outW, outH] = [even(p.width * scale), even(p.height * scale)];
  const direct = createDirect(p, { scale, outW, outH, fps, start, dir });
  const plain = job.direct === false ? new Array(total).fill(null) : plainFrames(p, { start, fps, total });
  const straight = await direct.check(new Set(plain.filter(Boolean)));
  const pieces = exportPieces(plain.map((id) => (straight.has(id) ? id : null)), Math.round(fps));
  return { fps, start, end, total, scale, outW, outH, pieces, direct, work: { ...(await direct.work(pieces)), preset: job.preset || 'medium' } };
}
