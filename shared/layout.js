// The layout check: from the boxes of what is visible at a few moments (measured by the exporter's page),
// find what a person would fix — text running out of the frame, texts on top of each other, a label covering
// the fish, a picture cut off at the edge, text where Reels/TikTok put their buttons. Answers in words, so
// Claude can check a video for a few hundred tokens instead of looking at pictures.
import { allClips } from './model.js';

const r1 = (n) => Math.round(n * 10) / 10;

/** Moments worth measuring: each text, ring and picture once its animation has settled, and halfway through. */
export function layoutTimes(p, { max = 48 } = {}) {
  const set = new Set();
  for (const { track, clip: c } of allClips(p)) {
    if (track.kind !== 'visual' || track.hidden) continue;
    if (!['text', 'ring', 'image'].includes(c.type)) continue;
    if (track.role === 'subtitles') continue;
    set.add(r1(Math.min(c.start + 0.8, c.start + c.duration * 0.5)));
    if (c.duration > 3) set.add(r1(c.start + c.duration * 0.6));
  }
  let times = [...set].sort((a, b) => a - b);
  if (times.length > max) times = times.filter((_, i) => i % Math.ceil(times.length / max) === 0);
  return times;
}

const inter = (a, b) => {
  const w = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]);
  const h = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]);
  return w > 0 && h > 0 ? w * h : 0;
};
const area = (b) => b[2] * b[3];
const label = (it) => `«${(it.name || it.type).slice(0, 40)}»`;

/**
 * samples: [{ t, items: [{ id, type: text|subtitle|picture|backdrop|ring, name, box, solid? }] }]
 * Returns [{ kind, text, times: [first, last], ids }], most important first.
 */
export function layoutIssues({ width: W, height: H, samples }, { safeBottom = 400 } = {}) {
  const found = new Map();
  const note = (key, kind, text, t, ids) => {
    const f = found.get(key);
    if (f) (f.times[0] = Math.min(f.times[0], t)), (f.times[1] = Math.max(f.times[1], t));
    else found.set(key, { kind, text, times: [t, t], ids });
  };
  const portrait = H > W;
  const u = Math.min(W, H) / 1080;
  for (const { t, items } of samples) {
    const texts = items.filter((i) => i.type === 'text' || i.type === 'subtitle');
    const pics = items.filter((i) => i.type === 'picture' && i.solid);
    for (const it of texts) {
      const [x, y, w, h] = it.box;
      const out = [x < -2 && 'left', y < -2 && 'top', x + w > W + 2 && 'right', y + h > H + 2 && 'bottom'].filter(Boolean);
      if (out.length) note('out' + it.id, 'out', `${label(it)} runs out of the frame (${out.join(', ')}).`, t, [it.id]);
      if (portrait && it.type === 'text' && y + h > H - safeBottom * u) note('safe' + it.id, 'safe', `${label(it)} is in the bottom ${safeBottom}px, where Reels/TikTok/Shorts put their buttons.`, t, [it.id]);
    }
    for (let i = 0; i < texts.length; i++)
      for (let j = i + 1; j < texts.length; j++) {
        const a = texts[i];
        const b = texts[j];
        const o = inter(a.box, b.box);
        if (o > 0.05 * Math.min(area(a.box), area(b.box))) note('tt' + [a.id, b.id].sort().join(), 'overlap', `${label(a)} and ${label(b)} overlap.`, t, [a.id, b.id]);
      }
    for (const it of texts) {
      if (it.type === 'subtitle') continue;
      for (const pic of pics) {
        const o = inter(it.box, pic.solid) / area(it.box);
        if (o > 0.25) note('tp' + it.id + pic.id, 'covers', `${label(it)} covers the picture ${label(pic)} (${Math.round(o * 100)}% of the text is on it).`, t, [it.id, pic.id]);
      }
    }
    for (const pic of pics) {
      const [x, y, w, h] = pic.solid;
      const cut = [x < -0.01 * w && 'left', y < -0.01 * h && 'top', x + w > W + 0.01 * w && 'right', y + h > H + 0.01 * h && 'bottom'].filter(Boolean);
      if (cut.length) note('cut' + pic.id, 'cut', `The picture ${label(pic)} is cut off at the ${cut.join(' and ')} edge.`, t, [pic.id]);
    }
  }
  const order = ['out', 'cut', 'overlap', 'covers', 'safe'];
  return [...found.values()].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.times[0] - b.times[0]);
}

export const describeIssues = (issues) =>
  issues.length
    ? issues.map((i) => `- ${i.times[0] === i.times[1] ? i.times[0] + 's' : `${i.times[0]}–${i.times[1]}s`}: ${i.text} [${i.ids.join(', ')}]`).join('\n')
    : 'No layout problems found.';
