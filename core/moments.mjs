// Moments in a recording. Bangs: a gunshot, a door, a clap: a sudden loud sound, or (also when the file has no sound) what
// a shot does to the picture: with a camera on the gun it is thrown off as a whole from one frame to the next, with a
// camera on the head the gun jumps in a picture that stands still. Beats: of a piece of music, so that cuts can land on
// them. All in seconds of the file, kept with it (asset.bangs, asset.beats).
import fs from 'node:fs';
import path from 'node:path';
import { run } from './media.mjs';
import { asOneJob } from './copies.mjs';
import { inPool } from './pool.mjs';
import { lightOf } from './light.mjs';
import { assetPath, loadProject, saveProject, sourceFile } from './project.mjs';
import { findClip } from '../shared/model.js';
import { listenedTo } from '../shared/moments.js';

const r3 = (n) => Math.round(n * 1000) / 1000;
const db = (power) => 10 * Math.log10(power + 1e-10);
const pause = () => new Promise((ok) => setImmediate(ok)); // the app's server goes on answering meanwhile

/** The sound of a file as mono 16-bit samples, handed over in pieces as FFmpeg reads it. */
async function listen(file, rate, take, signal) {
  let odd = null;
  const r = await run(['-hide_banner', '-loglevel', 'error', '-i', file, '-map', '0:a:0', '-vn', '-ac', '1', '-ar', String(rate), '-f', 's16le', 'pipe:1'], {
    signal,
    onStdout: (d) => {
      const b = odd ? Buffer.concat([odd, d]) : d;
      const n = b.length >> 1;
      odd = b.length & 1 ? b.subarray(b.length - 1) : null;
      for (let i = 0; i < n; i++) take(b.readInt16LE(i * 2) / 32768);
    },
  });
  if (r.code !== 0) throw new Error(`Could not read the sound of "${path.basename(file)}": ${r.stderr.slice(-300)}`);
}

// ---------- bangs ----------

const BANG_RATE = 16000;
const STEP = 64; // samples: 4 ms
const SEC = BANG_RATE / STEP;

/** Loudness every 4 ms (dB, without the low end, where wind and engines are) and the highest sample. */
export async function levelsOf(file, { signal = null } = {}) {
  const level = [], peak = [];
  let sum = 0, max = 0, n = 0, last = 0, low = 0;
  await listen(file, BANG_RATE, (v) => {
    low = 0.8 * (low + v - last); // a one-pole high-pass at about 600 Hz
    last = v;
    sum += low * low;
    const a = Math.abs(v);
    if (a > max) max = a;
    if (++n === STEP) {
      level.push(db(sum / STEP));
      peak.push(max);
      sum = max = n = 0;
    }
  }, signal);
  return { level: Float32Array.from(level), peak: Float32Array.from(peak) };
}

const middle = (a) => Float32Array.from(a).sort()[a.length >> 1];

/**
 * Sudden loud sounds: [{ t, loud, sure }]. Each jumps up within a few milliseconds, far above what is heard around it,
 * and rings on for a moment (a switch does not). `loud` is in dB; `sure`: as loud as the microphone takes, or nearly.
 */
export function bangsIn({ level, peak }) {
  const n = level.length;
  if (n < SEC / 4) return [];
  // What is heard around each moment: the middle level of the seconds around it.
  const around = [];
  for (let i = 0; i < n; i += SEC) around.push(middle(level.subarray(Math.max(0, i - 2 * SEC), Math.min(n, i + 3 * SEC))));
  let top = -Infinity;
  for (const v of level) if (v > top) top = v;
  const found = [];
  for (let i = 2; i < n - 2; i++) {
    if (level[i] < Math.max(-45, top - 9) || level[i] < level[i - 1] || level[i] < level[i + 1]) continue;
    let before = 0, k = 0;
    for (let j = Math.max(0, i - 15); j < i - 4; j++, k++) before += level[j]; // 60 to 20 ms earlier
    if (!k) continue;
    const rise = level[i] - before / k;
    const over = level[i] - around[Math.floor(i / SEC)];
    if (rise < 12 || over < 16) continue;
    let rings = 0;
    while (i + rings < n && rings < SEC && level[i + rings] > level[i] - 20) rings++;
    if (rings < 8) continue;
    let start = i;
    while (start > 0 && i - start < 10 && level[start - 1] < level[start] && level[start] > level[i] - 25) start--;
    const q = { t: r3((start * STEP) / BANG_RATE), loud: Math.round(level[i]), rise, over, peak: Math.max(...peak.subarray(i - 2, i + 3)), until: i };
    const last = found[found.length - 1];
    // One bang and its echo, not two.
    if (last && i - last.until < 0.15 * SEC) {
      last.until = i;
      for (const f of ['loud', 'rise', 'over', 'peak']) last[f] = Math.max(last[f], q[f]);
    } else found.push(q);
  }
  return found
    .map((q) => ({ t: q.t, loud: q.loud, sure: q.loud >= -18 && q.peak >= 0.5 && q.over >= 22 && q.rise >= 15 }))
    .filter((q) => q.sure || q.loud >= -24 || top < -24);
}

// ---------- the kick in the picture ----------

const W = 160, H = 90;
const KICK_FPS = 30;
const PLACE = 10; // pixels: the picture is also looked at in 16 x 9 places of this size
const ACROSS = W / PLACE;

/** The sums of the columns and of the rows of a picture. */
function sumsOf(f) {
  const x = new Float64Array(W), y = new Float64Array(H);
  for (let i = 0, r = 0; r < H; r++) for (let c = 0; c < W; c++, i++) (x[c] += f[i]), (y[r] += f[i]);
  return { x, y };
}

/** How many steps the sums `b` lie further than `a`, at most `far`: how far a picture moved as a whole. */
function slid(a, b, far) {
  let best = 0, least = Infinity;
  for (let k = 0; k <= 2 * far; k++) {
    const s = k % 2 ? (k + 1) / 2 : -k / 2; // 0, 1, -1, 2, …
    const from = Math.max(0, -s), to = Math.min(a.length, a.length - s);
    let off = 0, e = 0;
    for (let i = from; i < to; i++) off += b[i + s] - a[i];
    off /= to - from; // it may have got brighter as well
    for (let i = from; i < to; i++) e += Math.abs(b[i + s] - a[i] - off);
    e /= to - from;
    if (e < least - 1e-6) (least = e), (best = s);
  }
  return best;
}

/** How much each place changed (0–255) beyond the picture moving as a whole by dx, dy, and one pixel more or less. */
function placesOf(a, b, dx, dy) {
  const sum = new Float32Array(ACROSS * (H / PLACE)), n = new Uint8Array(sum.length);
  for (let y = 0; y < H; y++) {
    const y0 = y - dy;
    if (y0 < 1 || y0 >= H - 1) continue;
    for (let x = 0; x < W; x++) {
      const x0 = x - dx;
      if (x0 < 1 || x0 >= W - 1) continue;
      const v = b[y * W + x];
      let e = 255;
      for (let r = (y0 - 1) * W + x0, k = 0; k < 3; k++, r += W) e = Math.min(e, Math.abs(v - a[r - 1]), Math.abs(v - a[r]), Math.abs(v - a[r + 1]));
      const c = Math.floor(y / PLACE) * ACROSS + Math.floor(x / PLACE);
      sum[c] += e;
      n[c]++;
    }
  }
  for (let c = 0; c < sum.length; c++) sum[c] = n[c] > 20 ? sum[c] / n[c] : 0;
  return sum;
}

/**
 * What happens from each frame to the next, 30 times a second: [{ all, light, sway, places }]. `all`: how much the
 * picture changes (0–255); `light`: how bright the new one is; `sway`: how many pixels it moved as a whole.
 */
async function changesOf(file, { from = 0, long = null, signal = null } = {}) {
  const size = W * H;
  const out = [];
  let last = null, now = Buffer.alloc(size), have = 0, before = null;
  const r = await run(['-v', 'error', '-ss', from.toFixed(3), ...(long ? ['-t', long.toFixed(3)] : []), '-i', file, '-map', '0:v:0', '-an', '-vf', `fps=${KICK_FPS},scale=${W}:${H}:flags=area,format=gray`, '-f', 'rawvideo', 'pipe:1'], {
    signal,
    onStdout: (d) => {
      for (let at = 0; at < d.length; ) {
        const k = Math.min(size - have, d.length - at);
        d.copy(now, have, at, at + k);
        have += k;
        at += k;
        if (have < size) continue;
        const sums = sumsOf(now);
        if (last) {
          let all = 0, light = 0;
          for (let i = 0; i < size; i += 3) (all += Math.abs(now[i] - last[i])), (light += now[i]);
          const dx = slid(before.x, sums.x, 10), dy = slid(before.y, sums.y, 8);
          out.push({ all: all / (size / 3), light: light / (size / 3), sway: Math.abs(dx) + Math.abs(dy), places: placesOf(last, now, dx, dy) });
        }
        before = sums;
        [last, now] = [now, last || Buffer.alloc(size)];
        have = 0;
      }
    },
  });
  if (r.code !== 0) throw new Error(`Could not read the picture of "${path.basename(file)}": ${r.stderr.slice(-300)}`);
  return out;
}

/** Black just before or after, or a file that ends getting dark: a cut or a fade, not a shot. */
const dark = (changes, i) => changes.slice(Math.max(0, i - 8), i + 9).some((x) => x.light < 5) || (i + 9 > changes.length && changes.at(-1).light < changes[i - 1].light / 2);

/**
 * Kicks in those changes: [{ t, kick }]. A picture that was calm, or moving evenly, is thrown off within one frame; a
 * quick pan gets faster over several. `kick`: how many times more it changes than just before. The numbers come from
 * 31 shots seen through a scope camera, placed by hand: 27 found, with 3 other jolts in 68 clips.
 */
export function kicksIn(changes, from = 0) {
  const found = [];
  const d = changes.map((x) => x.all);
  for (let i = 4; i < d.length; i++) {
    const top = Math.max(d[i], d[i + 1] ?? 0, d[i + 2] ?? 0);
    if (top < 3.9 || d[i] < 0.4 * top || d[i - 1] > 0.5 * d[i]) continue;
    const b = d.slice(Math.max(0, i - 12), i).sort((x, y) => x - y);
    const kick = top / (b[Math.floor(b.length * 0.8)] + 0.6);
    if (kick < 3.5 || dark(changes, i)) continue;
    const t = from + (i + 1) / KICK_FPS;
    const last = found[found.length - 1];
    if (last && t - last.t < 0.25) last.kick = Math.max(last.kick, kick);
    else found.push({ t: r3(t), kick });
  }
  return found;
}

/**
 * A gun that jumps in a picture that stands still (a camera on the head or the chest of whoever shoots): [{ t }]. Several
 * places change at once, far more than in the half second before, which was the calm of taking aim. In the same 68 clips
 * it finds 11 shots that do not throw the whole picture off, and nothing else; without the calm it would find 30 more
 * things (branches going by, a hand).
 */
export function jumpsIn(changes, from = 0) {
  const found = [];
  let end = -Infinity;
  for (let i = 6; i < changes.length; i++) {
    const past = changes.slice(Math.max(0, i - 15), i);
    const usual = (k) => past.reduce((n, x) => n + x[k], 0) / past.length;
    if (usual('sway') > 0.6 || usual('all') > 7) continue;
    const now = changes[i].places, next = changes[i + 1]?.places || now;
    let count = 0, power = 0, top = 0, later = 0;
    for (let c = 0; c < now.length; c++) {
      const v = Math.max(now[c], next[c]);
      if (v < 3) continue;
      let before = 0;
      for (const x of past) if (x.places[c] > before) before = x.places[c];
      if (v < 2.2 * (before + 0.8)) continue;
      count++;
      power += v - before;
      later += next[c] - now[c];
      top = Math.max(top, v - before);
    }
    if (count < 4 || power < 50 || top < 15 || dark(changes, i)) continue;
    const t = from + (i + (later > power / 3 ? 2 : 1)) / KICK_FPS;
    if (t - end > 0.5) found.push({ t: r3(t) });
    end = t;
  }
  return found;
}

/** The shots seen in a picture: [{ t, kick }]; a kick of 0: the gun alone jumped. */
function seenIn(changes, from) {
  const kicks = kicksIn(changes, from);
  return [...kicks, ...jumpsIn(changes, from).filter((q) => !kicks.some((k) => Math.abs(k.t - q.t) < 0.5)).map((q) => ({ ...q, kick: 0 }))];
}

// ---------- both together ----------

const SHORT = 60; // seconds: up to here the whole picture is looked at, also when there is sound
const LONGEST = 1200; // a silent file longer than this is looked at up to here
const PLACES = 12; // in a longer file with sound, only around the loud moments that are not sure yet

/**
 * The bangs of a file: [{ t, by: 'sound' | 'picture' | 'both', sure, loud? }]. `picture`: a smaller copy to look at.
 */
export async function bangsOf(file, { hasSound = true, hasPicture = false, duration = 0, picture = file, signal = null } = {}) {
  const heard = hasSound ? bangsIn(await levelsOf(file, { signal })) : [];
  let seen = [];
  if (hasPicture && (!hasSound || duration <= SHORT)) seen = seenIn(await changesOf(picture, { long: LONGEST, signal }), 0);
  else if (hasPicture) {
    const places = heard.filter((q) => !q.sure).sort((a, b) => b.loud - a.loud).slice(0, PLACES);
    const next = async () => {
      for (let q; (q = places.shift()); ) {
        const from = Math.max(0, q.t - 0.4);
        seen.push(...seenIn(await changesOf(picture, { from, long: 0.8, signal }), from).filter((k) => Math.abs(k.t - q.t) < 0.2));
      }
    };
    await Promise.all([next(), next()]);
  }
  const out = heard.map((q) => ({ t: q.t, by: 'sound', sure: q.sure, loud: q.loud }));
  for (const k of seen) {
    const q = out.filter((x) => x.by !== 'picture' && Math.abs(x.t - k.t) < 0.2).sort((a, b) => Math.abs(a.t - k.t) - Math.abs(b.t - k.t))[0];
    if (q) Object.assign(q, { by: 'both', sure: true });
    else out.push({ t: k.t, by: 'picture', sure: !hasSound || k.kick >= 8 });
  }
  // Where shots throw the picture off, a sound alone counts only when it is as loud as they are.
  const shots = out.filter((q) => q.by === 'both').map((q) => q.loud);
  if (shots.length) for (const q of out) if (q.by === 'sound' && q.loud < Math.min(...shots) - 1) q.sure = false;
  return out.sort((a, b) => a.t - b.t);
}

// ---------- beats ----------

const BEAT_RATE = 22050;
const HOP = 256; // 11.6 ms
const N = 1024;
const FPS = BEAT_RATE / HOP;
const BANDS = 36;
const LONGEST_MUSIC = 1200; // seconds
const LATE = 0.007; // seconds from where a start shows most to where it is heard (measured on clicks)

const HANN = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
const COS = Float64Array.from({ length: N / 2 }, (_, i) => Math.cos((-2 * Math.PI * i) / N));
const SIN = Float64Array.from({ length: N / 2 }, (_, i) => Math.sin((-2 * Math.PI * i) / N));
// Narrow bands low down, wide ones high up, 40 Hz to 9 kHz.
const EDGES = Array.from({ length: BANDS + 1 }, (_, i) => Math.round((40 * Math.pow(9000 / 40, i / BANDS) * N) / BEAT_RATE)).reduce((a, v) => [...a, Math.max(v, (a[a.length - 1] ?? 0) + 1)], []);

const re = new Float64Array(N), im = new Float64Array(N);
/** Energy in each band of N samples from `at`, on a log scale. */
function bandsAt(x, at, out) {
  for (let i = 0; i < N; i++) (re[i] = (x[at + i] || 0) * HANN[i]), (im[i] = 0);
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j]] = [re[j], re[i]];
  }
  for (let len = 2; len <= N; len <<= 1) {
    const half = len / 2, step = N / len;
    for (let i = 0; i < N; i += len) {
      for (let k = 0; k < half; k++) {
        const c = COS[k * step], s = SIN[k * step], b = i + k + half;
        const tr = re[b] * c - im[b] * s, ti = re[b] * s + im[b] * c;
        re[b] = re[i + k] - tr;
        im[b] = im[i + k] - ti;
        re[i + k] += tr;
        im[i + k] += ti;
      }
    }
  }
  for (let b = 0; b < BANDS; b++) {
    let sum = 0;
    for (let i = EDGES[b]; i < EDGES[b + 1]; i++) sum += re[i] * re[i] + im[i] * im[i];
    out[b] = Math.log(1 + 10 * Math.sqrt(sum));
  }
}

/** How much starts at each moment (a note, a drum): all of it, and the low end alone. */
async function startsIn(x) {
  const n = Math.floor(x.length / HOP);
  const all = new Float32Array(n), low = new Float32Array(n);
  let last = new Float64Array(BANDS), now = new Float64Array(BANDS);
  for (let f = 0; f < n; f++) {
    bandsAt(x, f * HOP - N / 2, now);
    if (f) {
      for (let b = 0; b < BANDS; b++) {
        const up = now[b] - last[b];
        if (up > 0) (all[f] += up), b < 10 && (low[f] += up);
      }
    }
    [last, now] = [now, last];
    if (f % 800 === 0) await pause();
  }
  // Against what is usual around it, so that a quiet verse counts like a loud chorus.
  const level = (v) => {
    const out = new Float32Array(n), r = Math.round(FPS);
    const sums = new Float64Array(n + 1), squares = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) (sums[i + 1] = sums[i] + v[i]), (squares[i + 1] = squares[i] + v[i] * v[i]);
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - r), b = Math.min(n, i + r), k = b - a;
      const mean = (sums[b] - sums[a]) / k;
      const dev = Math.sqrt(Math.max(0, (squares[b] - squares[a]) / k - mean * mean));
      out[i] = Math.max(0, (v[i] - mean) / (dev + 0.15));
    }
    return out;
  };
  return { all: level(all), low: level(low) };
}

/**
 * The beats of a piece of music (mono samples at BEAT_RATE): { bpm, times, strong, clear }. `strong`: which of the first
 * four beats starts the bar, as far as can be told (every 4th from there); `clear`: whether there is a beat to speak of.
 */
export async function beatsIn(x) {
  const { all, low } = await startsIn(x);
  const n = all.length;
  if (n < FPS * 4) return null;
  // The distance between beats: the one at which the sound repeats best, nearer to 120 a minute when in doubt.
  const like = (lag) => {
    let sum = 0;
    for (let i = lag; i < n; i++) sum += all[i] * all[i - lag];
    return sum / (n - lag);
  };
  const longest = Math.ceil(FPS * 1.1 * 4);
  const ac = new Float64Array(Math.min(longest, n - 1));
  for (let lag = 1; lag < ac.length; lag++) {
    ac[lag] = like(lag);
    if (lag % 40 === 0) await pause();
  }
  let self = 0, mean = 0;
  for (let i = 0; i < n; i++) (self += all[i] * all[i]), (mean += all[i]);
  self /= n;
  mean = (mean / n) ** 2;
  const at = (lag) => {
    const i = Math.floor(lag);
    return i + 1 < ac.length ? ac[i] + (ac[i + 1] - ac[i]) * (lag - i) - mean : 0;
  };
  let best = { score: -Infinity, lag: 0 };
  for (let bpm = 55; bpm <= 200; bpm += 0.1) {
    const lag = (60 / bpm) * FPS;
    const score = (at(lag) + 0.6 * at(2 * lag) + 0.6 * at(4 * lag)) * Math.exp(-0.5 * (Math.log2(bpm / 120) / 0.8) ** 2);
    if (score > best.score) best = { score, lag };
  }
  const { lag } = best;
  // The way through the whole piece that meets the most starts while keeping that distance.
  const soft = new Float32Array(n);
  for (let i = 0; i < n; i++) soft[i] = 0.25 * (all[i - 1] || 0) + 0.5 * all[i] + 0.25 * (all[i + 1] || 0);
  const total = new Float64Array(n), from = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    let top = 0;
    for (let j = Math.max(0, Math.floor(i - 1.6 * lag)); j <= i - 0.6 * lag; j++) {
      const v = total[j] - 100 * Math.log((i - j) / lag) ** 2;
      if (v > top) (top = v), (from[i] = j);
    }
    total[i] = soft[i] + top;
    if (i % 20000 === 0) await pause();
  }
  let end = n - 1;
  for (let i = Math.max(0, Math.floor(n - lag * 1.2)); i < n; i++) if (total[i] > total[end]) end = i;
  const frames = [];
  for (let i = end; i >= 0; i = from[i]) frames.unshift(i);
  // Silence before the music and after it has no beats.
  const loud = (f) => Math.max(...all.subarray(Math.max(0, Math.round(f - 2 * lag)), Math.round(f + 2 * lag))) > 1;
  while (frames.length && !loud(frames[0])) frames.shift();
  while (frames.length && !loud(frames[frames.length - 1])) frames.pop();
  if (frames.length < 4) return null;
  const near = (v, f) => Math.max(v[f - 1] || 0, v[f], v[f + 1] || 0);
  const hit = frames.reduce((a, f) => a + near(all, f), 0) / frames.length;
  let off = 0;
  for (const f of frames) off += near(all, Math.min(n - 1, Math.round(f + lag * 0.37)));
  off /= frames.length;
  const bar = [0, 1, 2, 3].map((k) => {
    const b = frames.filter((_, i) => i % 4 === k);
    return b.reduce((a, f) => a + near(low, f) + 0.5 * near(all, f), 0) / b.length;
  });
  const steps = frames.slice(1).map((f, i) => f - frames[i]);
  const usual = steps.reduce((a, b) => a + b, 0) / steps.length;
  return {
    bpm: Math.round(((60 * FPS) / usual) * 10) / 10,
    times: frames.map((f) => r3(Math.max(0, f / FPS + LATE))),
    strong: bar.indexOf(Math.max(...bar)),
    clear: hit > 1.5 * off && at(lag) / (self - mean) > 0.12,
  };
}

export async function beatsOf(file, { signal = null } = {}) {
  const x = new Float32Array(BEAT_RATE * LONGEST_MUSIC);
  let n = 0;
  await listen(file, BEAT_RATE, (v) => n < x.length && (x[n++] = v), signal);
  return beatsIn(x.subarray(0, n));
}

// ---------- in a project ----------

const WAY = 2; // the way pictures are looked at: videos that were looked at in an older one are looked at again

/**
 * Finds the bangs or the beats of the files that these clips play (or of files, by their own id) and keeps them with
 * the file. What was found before is not looked for again, unless `again`. Returns { project, assets, skipped }.
 */
export async function findMoments(projectId, ids, kind, { source = 'user', again = false, signal = null } = {}) {
  if (kind !== 'bangs' && kind !== 'beats') throw new Error('Look for "bangs" or "beats".');
  const p = loadProject(projectId);
  const assets = new Map();
  const skipped = [];
  for (const id of ids) {
    const c = findClip(p, id)?.clip;
    const a = c ? (c.assetId ? listenedTo(p, c).asset : null) : p.assets[id];
    if (!a && !c) throw new Error(`No clip or file with id "${id}".`);
    const sound = a && (a.type === 'audio' || (a.type === 'video' && a.hasAudio));
    if (!a || (a.type !== 'audio' && a.type !== 'video')) skipped.push({ id, why: 'it is not a video or a sound' });
    else if (kind === 'beats' && !sound) skipped.push({ id, why: 'it has no sound' });
    else assets.set(a.id, a);
  }
  const todo = [...assets.values()].filter((a) => again || !a[kind] || (kind === 'bangs' && a.type === 'video' && a.bangsWay !== WAY));
  const look = async (job) => {
    job.show(kind);
    let done = 0;
    let saved = false;
    await inPool(todo, 3, async (a) => {
      job.signal.throwIfAborted();
      const file = sourceFile(projectId, a);
      if (!fs.existsSync(file)) throw new Error(`The file of "${a.name}" is missing.`);
      // Looking at a copy that is quicker to read is enough, when there is one.
      const copies = [lightOf(file), assetPath(projectId, a)];
      const picture = copies.find((f) => f && fs.existsSync(f)) || file;
      const found =
        kind === 'beats'
          ? ((await beatsOf(file, { signal: job.signal })) || { bpm: 0, times: [], strong: 0, clear: false })
          : await bangsOf(file, { hasSound: a.type === 'audio' || !!a.hasAudio, hasPicture: a.type === 'video', duration: a.duration, picture, signal: job.signal });
      const now = loadProject(projectId); // it may have been edited meanwhile
      if (now.assets[a.id]) {
        now.assets[a.id][kind] = found;
        if (kind === 'bangs' && a.type === 'video') now.assets[a.id].bangsWay = WAY;
        // One version for all of them, not one for each file.
        saveProject(now, { source, label: saved ? '' : kind === 'beats' ? 'found the beat' : 'found loud moments' });
        saved = true;
      }
      job.progress(++done / todo.length);
    });
  };
  if (todo.length) await asOneJob('moments', signal, look);
  const project = loadProject(projectId);
  return { project, assets: [...assets.keys()].filter((id) => project.assets[id]), skipped };
}
