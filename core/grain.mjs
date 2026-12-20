// How grainy a recording is: the size of the noise in the calmest parts of a few of its pictures, where there is nothing
// else to see. In steps of brightness (0–255): below 1 is clean, 2–3 can be seen, 5 and more is a dark room or dusk.
import { run } from './media.mjs';

const B = 16; // side of the squares that are looked at

/** The noise of one grey picture: what is left of each square once even areas and slopes are taken out. */
export function grainOfPicture(g, w, h) {
  const found = [];
  for (let y = 1; y + B < h - 1; y += B) {
    for (let x = 1; x + B < w - 1; x += B) {
      let sum = 0, mean = 0;
      for (let j = y; j < y + B; j++) {
        for (let i = x; i < x + B; i++) {
          const p = j * w + i;
          // This pattern answers nothing to flat areas, slopes and bends, only to single pixels that stand out.
          const v = 4 * g[p] - 2 * (g[p - 1] + g[p + 1] + g[p - w] + g[p + w]) + g[p - w - 1] + g[p - w + 1] + g[p + w - 1] + g[p + w + 1];
          sum += v * v;
          mean += g[p];
        }
      }
      mean /= B * B;
      if (mean > 22 && mean < 235) found.push(Math.sqrt(sum / (B * B)) / 6); // crushed black and burnt white hide the noise
    }
  }
  if (found.length < 20) return null;
  found.sort((a, b) => a - b);
  // Grain is everywhere; leaves, grass and gravel look just like it, but leave some calm place free. So the calmest
  // twentieth decides (a little up, as it is the calmest by chance too).
  return found[Math.floor(found.length * 0.05)] * 1.12;
}

/** The grain of seconds `start`–`end` of a file. */
export async function grainOf(file, start, end, { width, height, signal = null }) {
  const at = [0.15, 0.5, 0.85].map((k) => start + (end - start) * k);
  const all = await Promise.all(at.map(async (s) => {
    const r = await run(['-v', 'error', '-ss', s.toFixed(3), '-i', file, '-map', '0:v:0', '-frames:v', '1', '-vf', `scale=${width}:${height},format=gray`, '-f', 'rawvideo', 'pipe:1'], { binary: true, signal });
    return r.stdout.length >= width * height ? grainOfPicture(r.stdout, width, height) : null;
  }));
  const seen = all.filter((x) => x != null).sort((a, b) => a - b);
  return seen.length ? Math.round(seen[seen.length >> 1] * 100) / 100 : 0;
}
