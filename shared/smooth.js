// Smooth slow motion: when a clip plays so slowly that its file has too few pictures, Montaz can make the missing ones
// (core/smooth.mjs) in a copy of the part that the clip shows. The copy's asset says where it came from:
//   smooth: { of, start, end, fps, times, slow }
// `of` the original's id, `start`–`end` the seconds of it that the copy holds (the copy starts at 0), `fps` the original's
// pictures a second, `times` how many the copy has for each, `slow` the stretches [from, to] with real in-between ones.
import { sourceAt, speedAtSource } from './speed.js';
import { shiftKeys } from './motion.js';

const r3 = (n) => Math.round(n * 1000) / 1000;

/** The stretches of the file, [from, to] in its seconds, that play too slowly for its `fps`; and the slowest speed. */
export function slowSpans(clip, fps, projectFps) {
  const from = clip.in || 0;
  const to = sourceAt(clip, clip.duration);
  const spans = [];
  let slowest = Infinity;
  const n = Math.max(1, Math.ceil((to - from) / 0.02));
  for (let i = 0; i < n; i++) {
    const a = from + ((to - from) * i) / n;
    const b = from + ((to - from) * (i + 1)) / n;
    const v = speedAtSource(clip, (a + b) / 2);
    slowest = Math.min(slowest, v);
    if (v * fps >= projectFps * 0.95) continue;
    const last = spans[spans.length - 1];
    if (last && a - last[1] < 0.1) last[1] = b;
    else spans.push([a, b]);
  }
  return { spans: spans.map(([a, b]) => [r3(a), r3(b)]), slowest };
}

/** The clip as it would be on the original file: { asset, in, ramp, motion }. */
export function onOriginal(p, clip) {
  const a = p.assets[clip.assetId];
  const root = a?.smooth && p.assets[a.smooth.of];
  if (!root) return { asset: a, in: clip.in || 0, ramp: clip.ramp, motion: clip.motion };
  const by = a.smooth.start;
  return { asset: root, in: r3((clip.in || 0) + by), ramp: clip.ramp?.map((q) => ({ ...q, at: r3(q.at + by) })), motion: shiftKeys(clip.motion, by) };
}

/**
 * 'unneeded' (the file has enough pictures), 'off' (it has too few), 'on' (in-between ones are there), 'stale' (there are
 * some, but the slow part was changed since).
 */
export function smoothState(p, clip) {
  if (clip.type !== 'video') return 'unneeded';
  const made = p.assets[clip.assetId]?.smooth;
  const o = onOriginal(p, clip);
  if (!o.asset?.fps) return 'unneeded';
  const { spans, slowest } = slowSpans({ ...clip, in: o.in, ramp: o.ramp }, o.asset.fps, p.fps);
  if (!made || o.asset.id !== made.of) return spans.length ? 'off' : 'unneeded';
  const enough = o.asset.fps * made.times * slowest >= p.fps * 0.95 || made.times >= MAX_TIMES;
  return enough && spans.every(([a, b]) => made.slow.some(([x, y]) => a >= x - 0.06 && b <= y + 0.06)) ? 'on' : 'stale';
}

export const MAX_TIMES = 8;

/** Puts a clip on another file that holds the same pictures from second `start` of the original (0: the original). */
export function moveClipTo(clip, original, assetId, start) {
  clip.assetId = assetId;
  clip.in = r3(Math.max(0, original.in - start));
  if (original.ramp) clip.ramp = original.ramp.map((q) => ({ ...q, at: r3(q.at - start) }));
  if (original.motion) clip.motion = shiftKeys(original.motion, -start);
}
