// Repaired copies: the part of a video that a clip shows, with its faults put right (core/repair.mjs). The copy's asset
// says how:
//   repair: { of, start, end, steady, denoise, dehaze, sharpen, zoom, shake, grain }
// `of` the original's id, `start`–`end` the seconds of it that the copy holds (the copy starts at 0). `steady` (shake),
// `denoise` (grain), `dehaze` and `sharpen` are each one of LEVELS, or not there. What came of it: `zoom` how many
// percent the picture was enlarged to hide the moving edges, `shake` and `grain` [before, after] as core/shake.mjs and
// core/grain.mjs measure them. A copy is always made from the original in one go, never from another repaired copy;
// in-between pictures (shared/smooth.js) are made from the repaired one.
import { onOriginal } from './smooth.js';
import { shiftKeys } from './motion.js';

const r3 = (n) => Math.round(n * 1000) / 1000;

export const REPAIRS = ['steady', 'denoise', 'dehaze', 'sharpen'];
export const LEVELS = ['light', 'medium', 'strong'];

/** Only what is to be repaired: { steady: 'medium', … }, from a repair or from what it has (`now`) with `changes` ('off' takes one away). */
export function recipeOf(now, changes = {}) {
  const out = {};
  for (const k of REPAIRS) {
    const v = changes[k] ?? now?.[k];
    if (v == null || v === 'off') continue;
    if (!LEVELS.includes(v)) throw new Error(`Unknown strength "${v}" for ${k}. Choose one of: off, ${LEVELS.join(', ')}.`);
    out[k] = v;
  }
  return out;
}

export const sameRecipe = (a, b) => REPAIRS.every((k) => (a?.[k] || null) === (b?.[k] || null));

/** The clip as it would be on the file nobody changed: { asset, in, ramp, motion, repair, smooth } (the last two: what it has now). */
export function onUntouched(p, clip) {
  const smooth = p.assets[clip.assetId]?.smooth || null;
  const o = onOriginal(p, clip);
  const repair = o.asset?.repair || null;
  const root = repair && p.assets[repair.of];
  if (!root) return { ...o, repair: null, smooth };
  return { asset: root, in: r3(o.in + repair.start), ramp: o.ramp?.map((q) => ({ ...q, at: r3(q.at + repair.start) })), motion: shiftKeys(o.motion, repair.start), repair, smooth };
}
