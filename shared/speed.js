// A clip's speed over time. `speed` is one number for the whole clip. `ramp` changes it along the way: points
// [{ at, speed }] where `at` is a second of the FILE (like `in`), so a ramp stays on the same moment when the clip is
// trimmed, cut or split. Before the first point and after the last the speed stays; between two it changes smoothly.
// `speed` multiplies the whole ramp. A point may lie before second 0: in a copy that holds only a part of the file
// (shared/smooth.js), points of the rest are kept for going back to the original.

export const RAMP_MIN = 0.1;
export const RAMP_MAX = 8;

const r3 = (n) => Math.round(n * 1000) / 1000;

/** Points in order, with speeds in range; null when there are none. */
export function normalRamp(points) {
  if (points == null) return null;
  if (!Array.isArray(points)) throw new Error('ramp is a list of points, e.g. [{at: 12, speed: 1}, {at: 12.3, speed: 0.25}].');
  if (points.length > 200) throw new Error('A ramp can have up to 200 points.');
  const out = [];
  for (const q of [...points].sort((a, b) => a?.at - b?.at)) {
    const at = Number(q?.at);
    const speed = Number(q?.speed);
    if (!Number.isFinite(at) || !(speed > 0)) throw new Error('Each ramp point needs at (a second of the file) and speed (above 0).');
    const p = { at: r3(at), speed: r3(Math.min(RAMP_MAX, Math.max(RAMP_MIN, speed))) };
    if (out.length && p.at - out.at(-1).at < 0.01) out[out.length - 1] = p;
    else out.push(p);
  }
  return out.length ? out : null;
}

// The sums use slowness (seconds on the timeline for a second of the file, 1 / speed), eased between points with
// 3x² − 2x³. Its integral is exact, so a clip's length is too.
const eased = (x) => x ** 3 - x ** 4 / 2;

/** Timeline seconds from the first point of the ramp to a second of the file (before `speed`). */
function elapsed(ramp, s) {
  if (s <= ramp[0].at) return (s - ramp[0].at) / ramp[0].speed;
  let sum = 0;
  for (let i = 0; i + 1 < ramp.length; i++) {
    const a = ramp[i], b = ramp[i + 1];
    const len = b.at - a.at;
    const x = Math.min(1, (s - a.at) / len);
    sum += len * (x / a.speed + (1 / b.speed - 1 / a.speed) * eased(x));
    if (s <= b.at) return sum;
  }
  const last = ramp[ramp.length - 1];
  return sum + (s - last.at) / last.speed;
}

const rate = (c) => (c.speed > 0 ? Number(c.speed) : 1);

/** Where a second of the file falls in the clip, in seconds from the clip's start (may be outside it). */
export function localAt(c, source) {
  const from = c.in || 0;
  if (!c.ramp?.length) return (source - from) / rate(c);
  return (elapsed(c.ramp, source) - elapsed(c.ramp, from)) / rate(c);
}

/** The second of the file shown `local` seconds after the clip's start. */
export function sourceAt(c, local) {
  const from = c.in || 0;
  if (!c.ramp?.length) return from + local * rate(c);
  const want = elapsed(c.ramp, from) + local * rate(c);
  const first = c.ramp[0], last = c.ramp[c.ramp.length - 1];
  if (want <= 0) return first.at + want * first.speed;
  const end = elapsed(c.ramp, last.at);
  if (want >= end) return last.at + (want - end) * last.speed;
  let lo = first.at, hi = last.at;
  for (let i = 0; i < 40 && hi - lo > 1e-7; i++) {
    const mid = (lo + hi) / 2;
    if (elapsed(c.ramp, mid) < want) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** The second of its file a clip shows at a moment of the timeline; past the end of the file, its last picture. */
export function fileTime(c, asset, time) {
  const max = asset?.duration ? Math.max(0, asset.duration - 0.02) : Infinity;
  return Math.max(0, Math.min(max, sourceAt(c, time - (c.start || 0))));
}

/** The speed at a second of the file. */
export function speedAtSource(c, source) {
  const ramp = c.ramp;
  if (!ramp?.length) return rate(c);
  if (source <= ramp[0].at) return ramp[0].speed * rate(c);
  for (let i = 0; i + 1 < ramp.length; i++) {
    const a = ramp[i], b = ramp[i + 1];
    if (source > b.at) continue;
    const x = (source - a.at) / (b.at - a.at);
    return rate(c) / (1 / a.speed + (1 / b.speed - 1 / a.speed) * (3 * x * x - 2 * x ** 3));
  }
  return ramp[ramp.length - 1].speed * rate(c);
}

/** How many seconds of the file a clip shows. */
export const sourceLength = (c) => sourceAt(c, c.duration) - (c.in || 0);

/**
 * A ramp with one more moment in another speed: around second `at` of the file it runs at `speed` for `hold` seconds
 * of the file, with `ease` seconds before and after to get there and back to the speed it had.
 */
export function rampMoment(ramp, { at, speed = 0.25, hold = 0.5, ease = 0.3 }) {
  const a = Math.max(0, at - hold / 2 - ease);
  const b = at + hold / 2 + ease;
  const was = { ramp, in: 0 };
  return normalRamp([
    ...(ramp || []).filter((q) => q.at < a || q.at > b),
    { at: a, speed: speedAtSource(was, a) },
    { at: Math.max(a + 0.01, at - hold / 2), speed },
    { at: Math.max(a + 0.02, at + hold / 2), speed },
    { at: b, speed: speedAtSource(was, b) },
  ]);
}
