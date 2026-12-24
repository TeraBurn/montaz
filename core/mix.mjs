// The sound of an export: every clip at its speed, volume and fades, music lower while somebody speaks, as one WAV file
// as long as the film. It is made while the pictures are, so a sound that cannot be read stops an export at once and
// not at its end. The sounds of a long film are mixed in stretches first: Windows takes no command line longer than
// 32,000 characters, and FFmpeg would hold every recording of the film open at the same time.
import fs from 'node:fs';
import path from 'node:path';
import { run } from './media.mjs';
import { inPool } from './pool.mjs';
import { sourceFile } from './project.mjs';
import { clipSound } from './stretch.mjs';
import { clipEnd, duckExpression, speechRanges } from '../shared/model.js';

const TOGETHER = 40; // sounds in one mix
const LINE = 20000; // characters of their names on the command line

/** What is heard between `start` and `end`: [{ from (seconds of the timeline), input, filters }], in order of time. */
async function soundsOf(p, start, end, dir) {
  const out = [];
  for (const track of p.tracks) {
    if (track.muted) continue;
    for (const c of track.clips) {
      if (c.type !== 'audio' && c.type !== 'video') continue;
      const asset = p.assets[c.assetId];
      if (!asset || c.muted || !(c.volume > 0)) continue;
      if (c.type === 'video' && !asset.hasAudio) continue;
      const a = Math.max(c.start, start);
      const b = Math.min(clipEnd(c), end);
      if (b - a < 0.01) continue;
      const file = sourceFile(p.id, asset);
      if (!fs.existsSync(file)) continue;
      const sound = await clipSound(file, c, a - c.start, b - c.start, () => dir, `sound${out.length}`);
      const f = ['aformat=sample_rates=48000:channel_layouts=stereo', ...sound.filters];
      if (c.volume !== 1) f.push(`volume=${c.volume}`);
      // Music that gets quieter while someone speaks: a gain that follows the transcripts, worked out per audio frame.
      const duck = c.duck != null ? duckExpression(c, speechRanges(p, c.duckRamp > 0 ? c.duckRamp : 0.5), a, b - a) : null;
      if (duck) f.push(`volume='${duck}':eval=frame`);
      if (c.fadeIn > 0 && a === c.start) f.push(`afade=t=in:st=0:d=${c.fadeIn}`);
      if (c.fadeOut > 0 && b === clipEnd(c)) f.push(`afade=t=out:st=${Math.max(0, b - a - c.fadeOut)}:d=${c.fadeOut}`);
      out.push({ from: a, input: sound.input, filters: f });
    }
  }
  return out.sort((x, y) => x.from - y.from);
}

/** Mixes sounds into `file`, which begins at second `from`; `finish` are filters for the sum, `more` further arguments. */
async function mix(list, file, { from, finish = '', more = [], signal }) {
  const chains = list.map((x, i) => {
    const wait = Math.round((x.from - from) * 48000);
    // :0, an iPhone adds a second track FFmpeg cannot read
    return `[${i}:a:0]${[...x.filters, wait > 0 && `adelay=${wait}S:all=1`].filter(Boolean).join(',') || 'anull'}[a${i}]`;
  });
  const sum = list.length > 1 ? `amix=inputs=${list.length}:normalize=0:dropout_transition=0` : 'anull';
  const graph = `${chains.join(';')};${chains.map((_, i) => `[a${i}]`).join('')}${sum}${finish}[out]`;
  const script = `${file}.txt`; // many stretches of speech make a long one
  fs.writeFileSync(script, graph);
  const r = await run(['-y', '-hide_banner', '-loglevel', 'error', ...list.flatMap((x) => x.input), '-filter_complex_script', script, '-map', '[out]', ...more, '-c:a', 'pcm_f32le', '-ar', '48000', '-rf64', 'auto', file], { signal, gentle: true });
  if (r.code !== 0) throw new Error(`The sound could not be mixed: ${r.stderr.trim().slice(-600) || `FFmpeg ended with code ${r.code}`}`);
}

/** The list in stretches of time that fit in one mix each. */
function stretches(list, together) {
  const out = [];
  let room = 0;
  for (const x of list) {
    const long = x.input.join(' ').length;
    if (!out.length || out.at(-1).length >= together || long > room) {
      out.push([]);
      room = LINE;
    }
    out.at(-1).push(x);
    room -= long;
  }
  return out;
}

/**
 * Mixes the sound of project `p` from second `start` to `end` into a WAV file in `dir` and returns its path, or null
 * when nothing is heard.
 */
export async function mixSound(p, { start, end, dir, signal = null, together = TOGETHER }) {
  let list = await soundsOf(p, start, end, dir);
  if (!list.length) return null;
  // One sound goes as it is. More of them together could be too loud: a limiter holds the peaks (it looks 5 ms ahead,
  // and `latency` takes those off again).
  const single = list.length === 1;
  for (let round = 0, parts; (parts = stretches(list, together)).length > 1; round++) {
    list = await inPool(parts, 3, async (some, i) => {
      const file = path.join(dir, `mix${round}-${i}.wav`);
      await mix(some, file, { from: some[0].from, signal });
      return { from: some[0].from, input: ['-i', file], filters: [] };
    });
  }
  // An optional loudness target (e.g. -14 LUFS for YouTube) evens out the whole mix.
  const loud = Number(p.loudness) < 0 ? `,loudnorm=I=${Math.max(-40, Number(p.loudness))}:TP=-1.5:LRA=11,aresample=48000` : '';
  const file = path.join(dir, 'mix.wav');
  await mix(list, file, { from: start, finish: `${loud}${single ? '' : ',alimiter=limit=0.97:latency=1'},apad`, more: ['-t', String(end - start)], signal });
  return file;
}
