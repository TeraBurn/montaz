// The moments found in a file (core/moments.mjs), seen from a clip that plays it. They are kept with the original file,
// in its own seconds: asset.bangs = [{ t, by, sure, loud }], asset.beats = { bpm, times, strong, clear }.
import { localAt } from './speed.js';
import { onUntouched } from './repair.js';

const r3 = (n) => Math.round(n * 1000) / 1000;

/** The original file behind a clip (under repaired, smooth and cleaned copies) and where the clip is in it. */
export function listenedTo(p, clip) {
  const o = onUntouched(p, clip);
  const root = o.asset?.cleanOf && p.assets[o.asset.cleanOf];
  return { ...o, asset: root || o.asset };
}

/**
 * The moments inside a clip: { bangs: [{ at, local, t, sure, by }], beats: [{ at, local, t, strong }], bpm }. `at` is in
 * seconds of the timeline, `local` from the clip's start, `t` of the file.
 * @returns {{ bangs: { at: number, local: number, t: number, sure: boolean, by: string }[], beats: { at: number, local: number, t: number, strong: boolean }[], bpm: number | null }}
 */
export function momentsOf(p, clip) {
  if (clip.type !== 'video' && clip.type !== 'audio') return { bangs: [], beats: [], bpm: null };
  const { asset, in: from, ramp } = listenedTo(p, clip);
  if (!asset?.bangs && !asset?.beats) return { bangs: [], beats: [], bpm: null };
  const c = { ...clip, in: from, ramp };
  const place = (q) => {
    const local = localAt(c, q.t);
    return local >= -0.001 && local < clip.duration ? [{ ...q, local: r3(Math.max(0, local)), at: r3(clip.start + Math.max(0, local)) }] : [];
  };
  const beats = asset.beats?.clear ? asset.beats : null;
  return {
    bangs: (asset.bangs || []).flatMap(place),
    beats: (beats?.times || []).map((t, i) => ({ t, strong: i % 4 === beats.strong })).flatMap(place),
    bpm: beats ? r3(beats.bpm * (clip.speed || 1)) : null,
  };
}
