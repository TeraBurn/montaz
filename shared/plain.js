// Which moments of a timeline are just footage: one video fills the frame and nothing lies on it or moves. The exporter
// sends those straight from the recording to the encoder (core/direct.mjs); the page draws the rest. The rules follow
// Stage.tsx: what is on screen when, and what covers what.
import { captionLines, clipEnd, pictureRect, trackTransitions } from './model.js';

const TOL = 0.0005; // as in Stage.tsx

/** One video as it is, standing still and covering the whole frame. */
export function fillsFrame(p, c) {
  const a = p.assets[c.assetId];
  if (c.type !== 'video' || !a || a.missing || !(c.scale > 0 || c.scale == null)) return false;
  if (c.motion || c.rotation || c.swim || c.radius || (c.opacity ?? 1) !== 1) return false;
  const s = c.scale ?? 1;
  const rect = pictureRect(a, c.fit, p.width, p.height);
  const covers = (at, L, r0, r1) => {
    const from = Math.max(0, r0);
    const to = Math.min(L, r0 + r1);
    // Half a pixel may be missing at an edge: sizes are rounded.
    return at * L + (from - L / 2) * s <= 0.5 && at * L + (to - L / 2) * s >= L - 0.5;
  };
  return covers(c.x ?? 0.5, p.width, rect.x, rect.w) && covers(c.y ?? 0.5, p.height, rect.y, rect.h);
}

/** For each of `total` frames, the id of the clip that alone makes the picture, or null when the page must draw it. */
export function plainFrames(p, { start = 0, fps, total }) {
  const tracks = p.tracks.filter((t) => t.kind === 'visual' && !t.hidden); // from the top down
  const lines = p.captions?.enabled ? captionLines(p) : [];
  const spans = [];
  for (const track of tracks) {
    const tx = trackTransitions(track);
    for (const c of track.clips) {
      const end = clipEnd(c);
      const out = tx.out.get(c.id);
      spans.push({
        clip: c,
        track,
        from: c.start - TOL,
        // Held under the clip after it while a transition lasts.
        to: end - TOL + (out ? out.duration : 0),
        plain: fillsFrame(p, c),
        // Mixed with another picture, or fading, outside these moments.
        own: [c.start - TOL + Math.max(tx.into.get(c.id)?.duration || 0, c.fadeIn || 0), end - TOL - (c.fadeOut || 0)],
      });
    }
  }
  const order = new Map(tracks.map((t, i) => [t, i]));
  spans.sort((a, b) => a.from - b.from);
  const frames = new Array(total).fill(null);
  let live = [];
  let next = 0;
  let line = 0;
  for (let f = 0; f < total; f++) {
    const t = start + f / fps;
    while (next < spans.length && spans[next].from <= t) live.push(spans[next++]);
    live = live.filter((x) => t < x.to);
    while (line < lines.length && t >= lines[line].hold) line++;
    if (line < lines.length && t >= lines[line].start - 0.02) continue; // a caption
    // The highest track with something on it now decides; a video that fills the frame hides all below.
    let top = null;
    let several = false;
    for (const x of live) {
      if (!top || order.get(x.track) < order.get(top.track)) [top, several] = [x, false];
      else if (x.track === top.track) several = true;
    }
    if (top && !several && top.plain && t >= top.own[0] && t < top.own[1]) frames[f] = top.clip.id;
  }
  return frames;
}

/**
 * The export as pieces in order: { from, to, parts }. `parts` (stretches of single clips) are for footage; pieces
 * without them are drawn by the page. Footage shorter than `least` frames joins what is around it.
 */
export function exportPieces(frames, least) {
  const runs = [];
  frames.forEach((id, f) => {
    const last = runs.at(-1);
    if (last && last.id === id) last.to = f + 1;
    else runs.push({ id, from: f, to: f + 1 });
  });
  // Clips one after the other make one piece of footage.
  const pieces = [];
  for (const r of runs) {
    const last = pieces.at(-1);
    if (last && !!last.parts === !!r.id) {
      last.to = r.to;
      last.parts?.push({ clipId: r.id, from: r.from, to: r.to });
    } else pieces.push({ from: r.from, to: r.to, parts: r.id ? [{ clipId: r.id, from: r.from, to: r.to }] : null });
  }
  const out = [];
  for (const x of pieces) {
    if (x.parts && x.to - x.from < least && pieces.length > 1) x.parts = null;
    const last = out.at(-1);
    if (last && !last.parts && !x.parts) last.to = x.to;
    else out.push(x);
  }
  return out;
}
