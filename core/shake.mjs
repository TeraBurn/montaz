// How much a recording shakes: follows the whole picture from one frame to the next and takes the size of its changes of
// speed. An even pan counts as nothing; tremble and jolts count. In pixels of a picture 1920 wide.
import { run } from './media.mjs';

const W = 320, H = 180, N = W * H;
const FPS = 30;
const WINDOW = 6; // seconds looked at in one place; a long recording is looked at in three

/**
 * The shift between two small grey pictures, in their pixels: coarse search, fine search, then between pixels. The third
 * number is how much better the pictures fit when shifted: next to nothing on a plain sky, where any shift fits.
 */
function shift(a, b) {
  const cost = (dx, dy, step) => {
    let sum = 0, n = 0;
    for (let y = 18; y < H - 18; y += step) {
      for (let x = 34; x < W - 34; x += step) {
        const d = Math.abs(a[y * W + x] - b[(y + dy) * W + x + dx]);
        sum += d < 30 ? d : 30; // something that moves by itself must not outweigh the rest
        n++;
      }
    }
    return sum / n;
  };
  let best = [Infinity, 0, 0];
  const look = (x0, x1, y0, y1, by, step) => {
    for (let dy = Math.max(-16, y0); dy <= Math.min(16, y1); dy += by) {
      for (let dx = Math.max(-32, x0); dx <= Math.min(32, x1); dx += by) {
        const c = cost(dx, dy, step);
        if (c < best[0]) best = [c, dx, dy];
      }
    }
  };
  look(-32, 32, -16, 16, 2, 5);
  const [, cx, cy] = best;
  best = [Infinity, 0, 0];
  look(cx - 2, cx + 2, cy - 2, cy + 2, 1, 3);
  const [c, dx, dy] = best;
  const between = (p, q) => (p + q - 2 * c > 0 ? (p - q) / (2 * (p + q - 2 * c)) : 0);
  return [dx + between(cost(dx - 1, dy, 3), cost(dx + 1, dy, 3)), dy + between(cost(dx, dy - 1, 3), cost(dx, dy + 1, 3)), dx || dy ? cost(0, 0, 3) - c : 0];
}

/** The shake of seconds `start`–`end` of a file. `sure`: null when there is too little in the picture to tell (a plain sky). */
export async function shakeOf(file, start, end, { signal = null, sure = false } = {}) {
  const long = end - start;
  const at = long > WINDOW * 3 ? [start, (start + end - WINDOW) / 2, end - WINDOW] : [start];
  const each = at.length > 1 ? WINDOW : long;
  let sum = 0, n = 0;
  const gains = [];
  for (const s of at) {
    const r = await run(['-v', 'error', '-ss', s.toFixed(3), '-t', each.toFixed(3), '-i', file, '-map', '0:v:0', '-vf', `fps=${FPS},scale=${W}:${H}:flags=area,gblur=0.7,format=gray`, '-f', 'rawvideo', 'pipe:1'], { binary: true, signal });
    let last = null;
    for (let i = 1; (i + 1) * N <= r.stdout.length; i++) {
      const move = shift(r.stdout.subarray((i - 1) * N, i * N), r.stdout.subarray(i * N, (i + 1) * N));
      if (last) {
        sum += (move[0] - last[0]) ** 2 + (move[1] - last[1]) ** 2;
        n++;
      }
      last = move;
      if (move[2]) gains.push(move[2]);
      if (i % 30 === 0) await new Promise((ok) => setImmediate(ok)); // the app's server goes on answering meanwhile
    }
  }
  if (sure && gains.length > 3 && gains.sort((a, b) => a - b)[gains.length >> 1] < 0.5) return null;
  return n ? Math.round(Math.sqrt(sum / (2 * n)) * (1920 / W) * 10) / 10 : 0;
}

/** Below this there is nothing to put right: a steadied recording measures as much. */
export const CALM = 0.5;

/** True when steadying did more harm than good (a little more is within what can be measured). */
export const shakesMore = (before, after) => after > before * 1.05 + Math.min(0.4, before * 0.4);
