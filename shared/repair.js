// Repaired copies: the part of a video that a clip shows, made steady (core/repair.mjs). The copy's asset says how:
//   repair: { of, start, end, steady, zoom, shake }
// `of` the original's id, `start`–`end` the seconds of it that the copy holds (the copy starts at 0), `steady` one of
// STEADY, `zoom` how many percent the picture was enlarged to hide the moving edges, `shake` [before, after] as core/shake.mjs measures it. A copy is always made from the
// original, never from another repaired copy; in-between pictures (shared/smooth.js) are made from the repaired one.
import { onOriginal } from './smooth.js';

const r3 = (n) => Math.round(n * 1000) / 1000;

/**
 * How steady: `seconds` over which the camera's path is evened out (either side), `most` percent of enlarging that it
 * may cost (the path is evened out less when it would need more).
 */
export const STEADY = {
  light: { seconds: 0.25, most: 8 },
  medium: { seconds: 0.7, most: 14 },
  strong: { seconds: 1.6, most: 24 },
};

/** The clip as it would be on the file nobody changed: { asset, in, ramp, repair, smooth } (the last two: what it has now). */
export function onUntouched(p, clip) {
  const smooth = p.assets[clip.assetId]?.smooth || null;
  const o = onOriginal(p, clip);
  const repair = o.asset?.repair || null;
  const root = repair && p.assets[repair.of];
  if (!root) return { ...o, repair: null, smooth };
  return { asset: root, in: r3(o.in + repair.start), ramp: o.ramp?.map((q) => ({ ...q, at: r3(q.at + repair.start) })), repair, smooth };
}
