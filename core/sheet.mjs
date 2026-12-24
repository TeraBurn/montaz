// Many small pictures in one large one, each with its number or its second written on it, so that an AI app sees a whole
// folder, a long recording or a finished film at a glance and can say which picture it means. The letters are drawn here
// dot by dot: FFmpeg would need a font file, which not every computer has in the same place.
import fs from 'node:fs';
import os from 'node:os';
import { run } from './media.mjs';

const GLYPHS = {
  0: '01110100011001110101110011000101110', 1: '00100011000010000100001000010001110', 2: '01110100010000100010001000100011111',
  3: '11111000100010000010000011000101110', 4: '00010001100101010010111110001000010', 5: '11111100001111000001000011000101110',
  6: '00110010001000011110100011000101110', 7: '11111000010001000100010000100001000', 8: '01110100011000101110100011000101110',
  9: '01110100011000101111000010001001100', ':': '00000001000010000000001000010000000', '.': '00000000000000000000000000110001100',
  '-': '00000000000000011111000000000000000', '~': '00000000000100010101000100000000000', '/': '00001000100001000100010000100010000',
  A: '01110100011000111111100011000110001', B: '11110100011000111110100011000111110', C: '01110100011000010000100001000101110',
  D: '11100100101000110001100011001011100', E: '11111100001000011110100001000011111', F: '11111100001000011110100001000010000',
  G: '01110100011000010111100011000101111', H: '10001100011000111111100011000110001', I: '01110001000010000100001000010001110',
  J: '00111000100001000010000101001001100', K: '10001100101010011000101001001010001', L: '10000100001000010000100001000011111',
  M: '10001110111010110101100011000110001', N: '10001100011100110101100111000110001', O: '01110100011000110001100011000101110',
  P: '11110100011000111110100001000010000', Q: '01110100011000110001101011001001101', R: '11110100011000111110101001001010001',
  S: '01111100001000001110000010000111110', T: '11111001000010000100001000010000100', U: '10001100011000110001100011000101110',
  V: '10001100011000110001100010101000100', W: '10001100011000110101101011010101010', X: '10001100010101000100010101000110001',
  Y: '10001100011000101010001000010000100', Z: '11111000010001000100010001000011111',
};

/** Seconds as they are written on a picture: 7.5 → "7.5", 84 → "1:24", 3723 → "1:02:03". */
export function clock(t) {
  if (t < 60) return String(Math.round(t * 10) / 10);
  const s = Math.floor(t + 0.001);
  const two = (n) => String(n).padStart(2, '0');
  return s < 3600 ? `${Math.floor(s / 60)}:${two(s % 60)}` : `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
}

/** Writes on a picture (RGB bytes, `width` across), white in a dark box whose corner is at x, y. */
export function write(rgb, width, x, y, words, { size = 2, paper = [0, 0, 0], ink = [255, 255, 255] } = {}) {
  const height = rgb.length / 3 / width;
  const letters = [...String(words).toUpperCase()].map((c) => GLYPHS[c] || '');
  const w = letters.length * 6 * size + size;
  const h = 9 * size;
  const dot = (px, py, colour) => {
    if (px < 0 || py < 0 || px >= width || py >= height) return;
    const i = (py * width + px) * 3;
    [rgb[i], rgb[i + 1], rgb[i + 2]] = colour;
  };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) dot(x + i, y + j, paper);
  letters.forEach((g, n) => {
    for (let k = 0; k < g.length; k++) {
      if (g[k] !== '1') continue;
      for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) dot(x + size + (n * 6 + (k % 5)) * size + i, y + size + Math.floor(k / 5) * size + j, ink);
    }
  });
  return { w, h };
}

/** RGB bytes → JPEG. */
export async function toJpeg(rgb, width, height, quality = 4) {
  const r = await run(['-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${width}x${height}`, '-i', 'pipe:0', '-frames:v', '1', '-c:v', 'mjpeg', '-pix_fmt', 'yuvj444p', '-q:v', String(quality), '-f', 'mjpeg', 'pipe:1'], { input: rgb, binary: true });
  if (r.code !== 0 || !r.stdout.length) throw new Error(`Could not make the picture: ${r.stderr.slice(-200)}`);
  return r.stdout;
}

/** JPEGs (one after the other in one buffer) → a list of RGB pictures, each fitted into width × height on black. */
export async function fromJpegs(jpegs, width, height) {
  if (!jpegs.length) return [];
  const r = await run(['-v', 'error', '-f', 'mjpeg', '-i', 'pipe:0', '-vf', `scale=${width}:${height}:force_original_aspect_ratio=decrease:flags=area,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,format=rgb24`, '-fps_mode', 'passthrough', '-f', 'rawvideo', 'pipe:1'], { input: jpegs, binary: true });
  const each = width * height * 3;
  return Array.from({ length: Math.floor(r.stdout.length / each) }, (_, i) => r.stdout.subarray(i * each, (i + 1) * each));
}

/**
 * The pictures of `tiles` ([{ rgb, name, time }], all width × height; rgb null leaves the place dark) in rows of
 * `across`, `name` at the top left and `time` at the bottom left of each. `above`: the words get a strip of their own
 * over the picture, so that they cannot be taken for a part of it. Returns { jpeg, width, height, rows }.
 */
export async function layOut(tiles, { width, height, across, gap = 4, above = false, size = 2 }) {
  const strip = above ? 9 * size + 2 : 0;
  const rows = Math.ceil(tiles.length / across);
  const cols = Math.min(across, tiles.length);
  const W = cols * width + (cols - 1) * gap;
  const H = rows * (height + strip) + (rows - 1) * gap;
  const out = Buffer.alloc(W * H * 3, 24);
  tiles.forEach((t, n) => {
    const x = (n % across) * (width + gap);
    const y = Math.floor(n / across) * (height + strip + gap);
    if (t.rgb) for (let j = 0; j < height; j++) t.rgb.copy(out, ((y + strip + j) * W + x) * 3, j * width * 3, (j + 1) * width * 3);
    const paper = above ? [24, 24, 24] : [0, 0, 0];
    if (t.name) write(out, W, x, y, t.name, { size, paper, ink: [255, 220, 90] });
    if (t.time != null) {
      const words = typeof t.time === 'number' ? clock(t.time) : t.time;
      if (above) write(out, W, x + (t.name ? (String(t.name).length * 6 + 6) * size : 0), y, words, { size, paper });
      else write(out, W, x, y + height - 9 * size, words, { size, paper });
    }
  });
  return { jpeg: await toJpeg(out, W, H), width: W, height: H, rows };
}

// ---------- pictures out of a file ----------

/** `n` moments of a stretch, evenly spread. */
export const moments = (from, to, n) => Array.from({ length: n }, (_, i) => Math.round((from + ((to - from) * (i + 0.5)) / n) * 100) / 100);

/** How a photograph is turned upright: the numbers a camera writes. */
export const TURN = { 2: 'hflip', 3: 'hflip,vflip', 4: 'vflip', 5: 'transpose=0', 6: 'transpose=1', 7: 'transpose=3', 8: 'transpose=2' };

/** The JPEGs in a buffer that holds them one after the other. */
function splitJpegs(all) {
  const at = [];
  for (let i = all.indexOf('ffd8ff', 0, 'hex'); i >= 0; i = all.indexOf('ffd8ff', i + 3, 'hex')) at.push(i);
  return at.map((x, i) => all.subarray(x, at[i + 1] ?? all.length));
}

/**
 * Pictures of a file at some seconds: { pictures: [RGB bytes], times: [the second each really shows] }; with `out` they
 * are also written there, as JPEGs one after the other. A recording has a whole picture every second or so and only the
 * changes in between: a whole one that is near enough (`apart`: how far the wanted seconds are from each other) is taken,
 * which is ten times less work than reaching the exact second. Only where there is none near (some programs write one in
 * eight seconds) the way is gone picture by picture.
 */
export async function picturesOf(file, f, times, { width, height, out = null, signal = null, threads = 2, apart = times.length > 1 ? times[1] - times[0] : 1 } = {}) {
  const fit = `scale=${width}:${height}:force_original_aspect_ratio=decrease:flags=area,format=rgb24,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1`;
  const each = width * height * 3;
  /** Runs FFmpeg for `n` pictures: [{ rgb, jpeg, time }] (time: how far from the asked second, when it says so). */
  const take = async (inputs, filter, n) => {
    const to = out && `${out}.${process.pid}.tmp`;
    const jpg = to ? ['-map', '[b]', '-fps_mode', 'passthrough', '-c:v', 'mjpeg', '-q:v', '4', '-f', 'mjpeg', to] : [];
    const r = await run(['-hide_banner', '-nostats', '-y', ...inputs, '-filter_complex', `${filter};[p]setpts=N/TB${to ? ',split[a][q];[q]format=yuvj420p[b];[a]' : ','}format=rgb24[raw]`, '-map', '[raw]', '-fps_mode', 'passthrough', '-f', 'rawvideo', 'pipe:1', ...jpg], { binary: true, signal, gentle: true });
    const jpegs = to && fs.existsSync(to) ? splitJpegs(fs.readFileSync(to)) : [];
    if (to) fs.rmSync(to, { force: true });
    return Array.from({ length: Math.min(n, Math.floor(r.stdout.length / each)) }, (_, i) => ({ rgb: r.stdout.subarray(i * each, (i + 1) * each), jpeg: jpegs[i], off: +(new RegExp(`\\[showinfo@p${i} @[^\\]]*\\] n: *0 pts: *-?\\d+ pts_time:(-?[\\d.]+)`).exec(r.stderr)?.[1] ?? NaN) }));
  };
  const at = (list, options) => take(
    list.flatMap((t) => [...options, '-ss', t.toFixed(3), '-i', file]),
    list.map((_, i) => `[${i}:v:0]trim=end_frame=1,showinfo@p${i}=checksum=0,setpts=0,${fit}[c${i}]`).join(';') + `;${list.map((_, i) => `[c${i}]`).join('')}${list.length > 1 ? `concat=n=${list.length}` : 'null'}[p]`,
    list.length,
  );
  let got = times.map(() => null);
  if (f.type === 'image') got = await take(['-noautorotate', '-i', file], `[0:v:0]trim=end_frame=1${f.turn ? `,${TURN[f.turn]}` : ''},${fit}[p]`, 1);
  else {
    // The last whole picture before half a step later: it is at most half a step from the wanted second, on either side.
    const seek = times.map((t) => Math.max(0, Math.min(t + Math.min(apart / 2, 5), f.duration - 0.2)));
    const whole = await at(seek, ['-threads', '1', '-noaccurate_seek', '-skip_frame', 'nokey']);
    let last = -1;
    if (whole.length === times.length) whole.forEach((x, i) => {
      const time = Math.max(0, Math.round((seek[i] + x.off) * 100) / 100);
      if (Math.abs(time - times[i]) <= Math.min(apart * 0.55, 6) && time > last) (got[i] = { ...x, time }), (last = time);
    });
    const missing = times.map((_, i) => i).filter((i) => !got[i]);
    const exact = missing.length ? await at(missing.map((i) => times[i]), ['-threads', String(threads)]) : [];
    if (exact.length === missing.length) missing.forEach((i, k) => (got[i] = { ...exact[k], time: times[i] }));
    // Some recordings (camcorder files with few whole pictures) cannot be opened in the middle: read them from the start.
    else if (times.at(-1) < 400) {
      const pick = times.map((t) => `gte(t,${t})*(isnan(prev_t)+lt(prev_t,${t}))`).join('+');
      const all = await take(['-i', file], `[0:v:0]setpts=PTS-STARTPTS,select='${pick}',${fit}[p]`, times.length);
      if (all.length >= got.filter(Boolean).length) got = all.map((x, i) => ({ ...x, time: times[i] }));
    }
  }
  got = got.filter(Boolean);
  if (out) fs.writeFileSync(out, Buffer.concat(got.map((x) => x.jpeg).filter(Boolean)));
  return { times: got.map((x) => x.time ?? 0), pictures: got.map((x) => x.rgb) };
}

/** Evenly spaced pictures of a video, each with its second (or an image itself): { jpeg, times, columns, rows }. */
export async function contactSheet(file, { type, duration, width, height, fps }, { frames = 8, from = 0, to = null } = {}) {
  if (type === 'image') {
    const r = await run(['-v', 'error', '-i', file, '-frames:v', '1', '-vf', 'scale=768:-2:force_original_aspect_ratio=decrease', '-c:v', 'mjpeg', '-q:v', '5', '-f', 'mjpeg', 'pipe:1'], { binary: true });
    if (r.code !== 0) throw new Error(r.stderr.slice(-300));
    return { jpeg: r.stdout, times: [0], columns: 1, rows: 1 };
  }
  const end = Math.min(to ?? duration, duration);
  const span = Math.max(1 / (fps || 30), end - from);
  const n = Math.max(1, Math.min(16, frames, Math.round(span * (fps || 30)))); // not more than there are
  const across = n <= 4 ? Math.min(n, 2) : 4;
  const wide = n <= 2 ? 640 : n <= 4 ? 480 : 320;
  const upright = height > width;
  const even = (x) => Math.max(2, Math.round(x / 2) * 2);
  const tile = upright ? { width: even(wide * 0.8), height: even((wide * 0.8 * height) / width) } : { width: wide, height: even((wide * height) / width) };
  const { times, pictures } = await picturesOf(file, { type, duration }, moments(from, from + span, n), { ...tile, threads: Math.max(2, os.availableParallelism() >> 1), apart: span / n });
  if (!pictures.length) throw new Error('Could not read pictures from this file.');
  const { jpeg, rows } = await layOut(pictures.map((rgb, i) => ({ rgb, time: times[i] })), { ...tile, across });
  return { jpeg, times, columns: across, rows };
}
