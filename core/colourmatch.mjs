// Brings the colours of several clips together: looks at a few frames of each clip, measures its black and white
// levels, middle brightness, colour cast and saturation, and works out the colour correction (shared/colour.js) that
// takes them to one look, or to the look of a reference clip.
import fs from 'node:fs';
import { colourSpace, videoInfo } from './frames.mjs';
import { run } from './media.mjs';
import * as store from './project.mjs';
import { updateClip } from '../shared/model.js';
import { sourceLength } from '../shared/speed.js';
import { GRADE, applyGrade, normalGrade, parseCube } from '../shared/colour.js';

const W = 48;
const H = 27;
const FRAMES = 5;

const matrices = new Map();

/** How a video's colours are written, for FFmpeg's scale filter: measured as they are shown, HD beside an old SD tape. */
function matrixOf(file) {
  if (!matrices.has(file)) matrices.set(file, videoInfo(file).then((i) => ({ bt709: 'bt709', 'bt2020-ncl': 'bt2020' })[i && colourSpace(i)?.matrix] || 'bt601', () => 'bt601'));
  return matrices.get(file);
}

/** A few small frames (W × H, RGBA, one after the other) of the part of the file that a clip shows. */
export async function sampleClip(project, clip) {
  const asset = project.assets[clip.assetId];
  if (!asset || (clip.type !== 'video' && clip.type !== 'image')) throw new Error(`Clip ${clip.id} is not a video or a picture.`);
  const file = store.sourceFile(project.id, asset);
  if (!fs.existsSync(file)) throw new Error(`The file of "${asset.name}" is missing.`);
  const from = clip.in || 0;
  const length = sourceLength(clip);
  const out = ['-f', 'rawvideo', '-pix_fmt', 'rgba', 'pipe:1'];
  const small = `scale=${W}:${H}:flags=area+full_chroma_int${clip.type === 'video' ? `:in_color_matrix=${await matrixOf(file)}` : ''}`;
  // A short clip is read once from start to end: faster than looking for each frame (see below), which reads from the
  // last whole picture before it every time.
  if (clip.type === 'video' && length <= 12) {
    const { stdout } = await run(['-v', 'error', '-ss', from.toFixed(3), '-t', length.toFixed(3), '-i', file, '-map', '0:v:0', '-vf', `fps=${(FRAMES / length).toFixed(4)},${small}`, '-frames:v', String(FRAMES), ...out], { binary: true });
    if (stdout.length >= W * H * 4) return new Uint8ClampedArray(stdout.subarray(0, stdout.length - (stdout.length % (W * H * 4))));
  }
  const times = clip.type === 'image' ? [null] : Array.from({ length: FRAMES }, (_, i) => from + (length * (i + 0.5)) / FRAMES);
  const frames = await Promise.all(times.map(async (t) => {
    const at = t == null ? [] : ['-ss', String(Math.max(0, Math.min(t, (asset.duration || t) - 0.1)).toFixed(3))];
    const { stdout } = await run(['-v', 'error', ...at, '-i', file, '-map', '0:v:0', '-frames:v', '1', '-vf', small, ...out], { binary: true });
    return stdout.length === W * H * 4 ? stdout : null;
  }));
  const good = frames.filter(Boolean);
  if (!good.length) throw new Error(`No frame of "${asset.name}" could be read.`);
  return new Uint8ClampedArray(Buffer.concat(good));
}

/**
 * The pixels worth measuring: without see-through ones and without a border that is black in every frame (the round
 * picture of a scope camera, letterbox bars), each with a weight for the colour cast: strong colours (grass, a red
 * jacket) say little about the light, so they count less.
 */
export function usefulPixels(frames) {
  const size = W * H * 4;
  const n = frames.length / size;
  const keep = [];
  for (let p = 0; p < size; p += 4) {
    let black = true;
    for (let f = 0; f < n && black; f++) {
      const i = f * size + p;
      if (Math.max(frames[i], frames[i + 1], frames[i + 2]) > 14) black = false;
    }
    if (!black) keep.push(p);
  }
  const spots = keep.length > W * H * 0.1 ? keep : Array.from({ length: W * H }, (_, i) => i * 4);
  const px = [];
  for (let f = 0; f < n; f++) for (const p of spots) {
    const i = f * size + p;
    if (frames[i + 3] > 128) px.push(frames[i], frames[i + 1], frames[i + 2], 255);
  }
  if (!px.length) throw new Error('The picture is empty (see-through).');
  // About 1500 evenly spread pixels say the same as all of them, and are tried hundreds of times below.
  const every = Math.floor(px.length / 4 / 1500);
  if (every > 1) {
    const some = [];
    for (let i = 0; i < px.length; i += 4 * every) some.push(px[i], px[i + 1], px[i + 2], 255);
    px.splice(0, px.length, ...some);
  }
  let rg = 0, bg = 0;
  for (let i = 0; i < px.length; i += 4) {
    rg += px[i] - px[i + 1];
    bg += px[i + 2] - px[i + 1];
  }
  rg /= px.length / 4;
  bg /= px.length / 4;
  const weights = new Float32Array(px.length / 4);
  for (let i = 0; i < px.length; i += 4) weights[i / 4] = 0.1 + Math.exp(-((px[i] - px[i + 1] - rg) ** 2 + (px[i + 2] - px[i + 1] - bg) ** 2) / (2 * 30 ** 2));
  return { px: Uint8ClampedArray.from(px), weights };
}

/** What a set of pixels looks like, everything from 0 to 1: black, mid, white; warm (+ red, − blue); pink (+) or green (−); saturation. */
export function measure({ px, weights }, grade = null, lut = null) {
  const q = grade || lut ? applyGrade(px.slice(), grade || {}, lut) : px;
  const hist = new Uint32Array(256);
  const n = q.length / 4;
  let warm = 0, pink = 0, sum = 0, saturation = 0;
  for (let i = 0; i < q.length; i += 4) {
    const r = q[i], g = q[i + 1], b = q[i + 2], w = weights[i / 4];
    hist[Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b)]++;
    warm += (r - b) * w;
    pink += ((r + b) / 2 - g) * w;
    sum += w;
    saturation += Math.max(r, g, b) - Math.min(r, g, b);
  }
  const level = (part) => {
    let left = part * n;
    for (let v = 0; v < 256; v++) if ((left -= hist[v]) <= 0) return v / 255;
    return 1;
  };
  return { black: level(0.02), mid: level(0.5), white: level(0.98), warm: warm / sum / 255, pink: pink / sum / 255, saturation: saturation / n / 255 };
}

// How far each setting may go (an automatic correction should never ruin a shot), and its first step.
const RANGE = { black: [0, 0.25, 0.04], white: [0.5, 1, 0.08], exposure: [-1, 1.5, 0.3], gamma: [0.6, 1.8, 0.2], temperature: [-1, 1, 0.2], tint: [-0.4, 0.4, 0.1], saturation: [0.6, 1.5, 0.15] };
// Without a reference nobody has said what the place looks like: brown ground or green woods must not be "corrected"
// to grey, so colours may only move a little.
const CAREFUL = { ...RANGE, black: [0, 0.15, 0.04], white: [0.65, 1, 0.08], exposure: [-0.5, 1, 0.3], gamma: [0.75, 1.5, 0.2], temperature: [-0.35, 0.35, 0.1], tint: [-0.15, 0.15, 0.05], saturation: [0.85, 1.25, 0.1] };
const CAST_LEFT = 0.05; // a cast this far from the common one is taken as the scene's own colour
const COST = { black: 0.5, white: 0.5, exposure: 0.05, gamma: 0.05, temperature: 0.02, tint: 0.05, saturation: 0.02 };
const WEIGHT = { black: 2, mid: 4, white: 2, warm: 8, pink: 8, saturation: 2 };

const SAY = { mid: ['darker', 'brighter', 0.06], warm: ['colder', 'warmer', 0.04], pink: ['greener', 'pinker', 0.03], saturation: ['paler', 'stronger colours', 0.1], white: ['whites duller', 'whites brighter', 0.1], black: ['blacks deeper', 'blacks greyer', 0.08] };

/** How far a measured look is from another: { far (0: the same; from about 0.04 on it shows), words }. */
export function offLook(is, look) {
  const far = Object.entries(WEIGHT).reduce((s, [k, w]) => s + w * (is[k] - look[k]) ** 2, 0);
  const words = Object.entries(SAY).filter(([k, v]) => Math.abs(is[k] - look[k]) > v[2]).map(([k, [less, more]]) => `${is[k] < look[k] ? less : more} (${k} ${is[k].toFixed(2)})`);
  return { far, words: words.join(', ') || 'a little of everything' };
}

/** The correction that takes pixels nearest to the wanted look, trying it with the real sums and the clip's own LUT. */
export function solveGrade(pixels, want, lut = null, lutFields = {}, range = RANGE) {
  const g = Object.fromEntries(Object.keys(range).map((k) => [k, GRADE[k].off]));
  const miss = () => {
    const m = measure(pixels, { ...g, ...lutFields }, lut);
    let e = 0;
    for (const k of Object.keys(WEIGHT)) e += WEIGHT[k] * (m[k] - want[k]) ** 2;
    // A little against every change, so that nothing moves without a reason.
    for (const k of Object.keys(COST)) e += 0.02 * COST[k] * (g[k] - GRADE[k].off) ** 2;
    return e;
  };
  let best = miss();
  const step = Object.fromEntries(Object.entries(range).map(([k, r]) => [k, r[2]]));
  for (let round = 0; round < 40; round++) {
    for (const [k, [min, max]] of Object.entries(range)) {
      const was = g[k];
      let moved = false;
      for (const d of [step[k], -step[k]]) {
        g[k] = Math.min(max, Math.max(min, was + d));
        const e = g[k] === was ? Infinity : miss();
        if (e < best) {
          best = e;
          moved = true;
          break;
        }
        g[k] = was;
      }
      if (!moved) step[k] /= 2;
    }
    if (Object.entries(range).every(([k, r]) => step[k] < r[2] / 30)) break;
  }
  return Object.fromEntries(Object.entries(g).map(([k, v]) => [k, Math.round(v * 100) / 100]));
}

const median = (list) => {
  const s = [...list].sort((a, b) => a - b);
  return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2;
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/**
 * The common look of some clips without a reference: full blacks and whites, a middle brightness like most of them but
 * neither dark nor pale, and most of their shared colour cast taken out (not all: some of it is the place itself).
 */
export function commonLook(stats) {
  const m = (k) => median(stats.map((s) => s[k]));
  return { black: 0.03, mid: clamp(m('mid'), 0.36, 0.5), white: 0.94, warm: m('warm') * 0.35, pink: m('pink') * 0.35, saturation: clamp(m('saturation'), 0.14, 0.3) };
}

/**
 * Measures clips and sets their colour correction (the earlier one is replaced; a LUT stays). `reference` is a clip id:
 * its picture as it is drawn now, with its own correction, is the look to reach, and it is not changed. `strength` is
 * how far to go towards the look, 0–1. The project is changed only once everything is measured.
 */
export async function matchColour(id, ids, { reference = null, strength = 0.8, source = 'ai', signal = null } = {}) {
  const p = store.loadProject(id);
  const clips = new Map(p.tracks.flatMap((t) => t.clips).map((c) => [c.id, c]));
  const find = (cid) => {
    if (!clips.has(cid)) throw new Error(`Unknown clip "${cid}".`);
    return clips.get(cid);
  };
  const work = [...new Set(ids)].filter((x) => x !== reference).map(find);
  if (!work.length) throw new Error('No clips to match.');
  const luts = new Map();
  const lutOf = (clip) => {
    const a = clip.grade?.lut && p.assets[clip.grade.lut];
    if (!a) return null;
    if (!luts.has(a.id)) luts.set(a.id, parseCube(fs.readFileSync(store.sourceFile(id, a), 'utf8'), a.name));
    return luts.get(a.id);
  };
  const ref = reference ? find(reference) : null;
  const all = ref ? [ref, ...work] : work;
  const seen = new Map();
  const failed = [];
  // Three clips at a time.
  const queue = [...all];
  await Promise.all([0, 1, 2].map(async () => {
    for (let c = queue.shift(); c; c = queue.shift()) {
      signal?.throwIfAborted();
      try {
        seen.set(c.id, usefulPixels(await sampleClip(p, c)));
      } catch (e) {
        if (c === ref) throw e;
        failed.push({ id: c.id, error: e.message });
      }
    }
  }));
  const lutFields = (c) => (lutOf(c) ? { lutAmount: c.grade.lutAmount ?? 1 } : {});
  const before = new Map(work.filter((c) => seen.has(c.id)).map((c) => [c.id, measure(seen.get(c.id), lutFields(c), lutOf(c))]));
  if (!before.size) throw new Error(`No clip could be measured: ${failed[0].error}`);
  const look = ref ? measure(seen.get(ref.id), ref.grade, lutOf(ref)) : commonLook([...before.values()]);
  const s = clamp(strength, 0, 1);
  const results = [];
  for (const [cid, was] of before) {
    signal?.throwIfAborted();
    const c = find(cid);
    const want = Object.fromEntries(Object.entries(look).map(([k, v]) => [k, was[k] + (v - was[k]) * s]));
    if (!ref) for (const k of ['warm', 'pink']) want[k] = was[k] + Math.sign(look[k] - was[k]) * Math.max(0, Math.abs(look[k] - was[k]) - CAST_LEFT) * s;
    const solved = solveGrade(seen.get(cid), want, lutOf(c), lutFields(c), ref ? RANGE : CAREFUL);
    const grade = normalGrade({ ...solved, ...(c.grade?.lut ? { lut: c.grade.lut, lutAmount: c.grade.lutAmount ?? 1 } : {}) });
    results.push({ id: cid, grade, before: was, after: measure(seen.get(cid), grade, lutOf(c)) });
    await new Promise((r) => setImmediate(r));
  }
  // Read again: the person may have edited the project while the clips were being measured.
  const now = store.loadProject(id);
  const there = new Set(now.tracks.flatMap((t) => t.clips).map((c) => c.id));
  const done = results.filter((r) => there.has(r.id));
  for (const r of done) {
    updateClip(now, r.id, { grade: null });
    if (r.grade) updateClip(now, r.id, { grade: r.grade });
  }
  if (done.length) store.saveProject(now, { source, label: 'match colours' });
  return { project: store.loadProject(id), look, results: done, failed };
}
