// The sound of a clip at its speed, with the pitch kept. One speed for the whole clip is FFmpeg's atempo. Along a ramp
// (shared/speed.js) atempo loses some time at every change, up to a second in all, so the sound is worked out here:
// short overlapping pieces are taken from where the picture is at that moment, each shifted a little to fit on the
// one before it (WSOLA). It never gets further than 12 ms from the picture.
import fs from 'node:fs';
import path from 'node:path';
import { run } from './media.mjs';
import { sourceAt } from '../shared/speed.js';

const RATE = 48000;
const WINDOW = 2048; // 43 ms
const HOP = WINDOW / 2;
const SEARCH = 576; // 12 ms either way

const FADE = Float32Array.from({ length: WINDOW }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / WINDOW));

/**
 * Stretches stereo samples (16 bit, interleaved). `where(t)` is the second of the input heard at second t of the
 * output, which is `length` seconds long.
 */
export function stretch(input, where, length) {
  const frames = input.length >> 1;
  const total = Math.round(length * RATE);
  const mono = new Float32Array(frames);
  for (let i = 0; i < frames; i++) mono[i] = input[i * 2] + input[i * 2 + 1];
  const at = (i) => (i >= 0 && i < frames ? mono[i] : 0);
  const mix = new Float32Array((total + WINDOW) * 2);
  // How well the piece at `pos` continues the one at `next` (where the last piece would have gone on).
  const fit = (pos, next, step) => {
    let xy = 0, xx = 1;
    for (let i = 0; i < HOP; i += step) {
      const a = at(pos + i);
      xy += a * at(next + i);
      xx += a * a;
    }
    return xy / Math.sqrt(xx);
  };
  let next = null;
  for (let out = -HOP; out < total; out += HOP) {
    const aim = Math.round(where(Math.max(0, out + HOP) / RATE) * RATE) - HOP;
    let pos = aim;
    if (next != null && Math.abs(next - aim) <= 2) pos = next;
    else if (next != null) {
      let best = -Infinity;
      for (let d = -SEARCH; d <= SEARCH; d += 8) {
        const f = fit(aim + d, next, 8);
        if (f > best) (best = f), (pos = aim + d);
      }
      const rough = pos;
      best = -Infinity;
      for (let d = -7; d <= 7; d++) {
        const f = fit(rough + d, next, 3);
        if (f > best) (best = f), (pos = rough + d);
      }
    }
    for (let i = 0; i < WINDOW; i++) {
      const o = out + i, s = pos + i;
      if (o < 0 || s < 0 || s >= frames) continue;
      mix[o * 2] += input[s * 2] * FADE[i];
      mix[o * 2 + 1] += input[s * 2 + 1] * FADE[i];
    }
    next = pos + HOP;
  }
  const result = new Int16Array(total * 2);
  for (let i = 0; i < result.length; i++) result[i] = Math.max(-32768, Math.min(32767, Math.round(mix[i])));
  return result;
}

function wav(samples) {
  const head = Buffer.alloc(44);
  const bytes = samples.length * 2;
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + bytes, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(2, 22);
  head.writeUInt32LE(RATE, 24);
  head.writeUInt32LE(RATE * 4, 28);
  head.writeUInt16LE(4, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(bytes, 40);
  return Buffer.concat([head, Buffer.from(samples.buffer, samples.byteOffset, bytes)]);
}

/**
 * What FFmpeg needs to play a clip's sound from `from` to `to` (seconds from the clip's start): the input arguments and
 * the filters. `tmp()` gives the folder for a stretched copy; it is asked for only when one is made.
 */
export async function clipSound(file, c, from, to, tmp, name = 'sound') {
  const a = sourceAt(c, from);
  const b = sourceAt(c, to);
  const part = ['-ss', String(a), '-t', String(b - a), '-i', file];
  if (!c.ramp?.length) {
    const v = c.speed > 0 ? Number(c.speed) : 1;
    if (Math.abs(v - 1) < 0.001) return { input: part, filters: [] };
    // atempo goes from 0.5 to 2 without dropping sound: stronger changes are shared by several in a row.
    const n = Math.max(1, Math.ceil(Math.abs(Math.log2(v)) - 1e-9));
    return { input: part, filters: Array(n).fill(`atempo=${(v ** (1 / n)).toFixed(6)}`) };
  }
  // A little more than the part itself, so the pieces at its ends are whole.
  const start = Math.max(0, a - 0.1);
  const r = await run(['-v', 'error', '-ss', String(start), '-t', String(b - start + 0.1), '-i', file, '-map', '0:a:0', '-ac', '2', '-ar', String(RATE), '-f', 's16le', 'pipe:1'], { binary: true });
  if (r.code !== 0) throw new Error(`The sound of "${c.name || path.basename(file)}" could not be read: ${r.stderr.slice(-300)}`);
  const samples = new Int16Array(r.stdout.buffer.slice(r.stdout.byteOffset, r.stdout.byteOffset + (r.stdout.length & ~3)));
  const out = path.join(tmp(), `${name}.wav`);
  fs.writeFileSync(out, wav(stretch(samples, (t) => sourceAt(c, from + t) - start, to - from)));
  return { input: ['-i', out], filters: [] };
}
