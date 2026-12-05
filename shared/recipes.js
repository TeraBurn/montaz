// Recipes: whole videos built in one step from material that already exists.
//
// buildNarratedVideo — a narration (audio), its subtitles (cues with times) and a few pictures become a finished
// short or long video in a look (looks.js): background, pictures changing on sentence boundaries with a slow
// zoom, subtitles, keyword labels, a title, the subject's name and a closing card. Everything it makes is ordinary
// clips on ordinary tracks, so the person (or Claude) can change any part afterwards.
import { addClip, ensureTrack } from './model.js';
import { importSubtitles } from './subtitles.js';

const r3 = (n) => Math.round(n * 1000) / 1000;

/** Splits the time 0…end into scenes that start on a subtitle and last about `target` seconds. */
export function autoScenes(cues, end, { target = 5, min = 2.5 } = {}) {
  const starts = [0];
  for (const c of cues) if (c.start - starts[starts.length - 1] >= target && end - c.start >= min) starts.push(c.start);
  return starts.map((s, i) => ({ start: r3(s), end: r3(i + 1 < starts.length ? starts[i + 1] : end) }));
}

const TRACKS = { background: 'V1', photos: 'V2', text: 'V3', text2: 'V4', brand: 'V6', subtitles: 'S1', voice: 'A1' };

/**
 * opts:
 *   look        full look (resolveLook)
 *   voice       { assetId, duration }
 *   cues        [{ start, end, text }] — the subtitles, in narration time
 *   photos      [assetId] — used in turn, one per scene
 *   scenes      optional [{ start, end?, photo? (index or assetId) }]; default: a new picture about every 5 s, on a sentence
 *   title       optional { text, end? } — big text at the very start
 *   labels      optional [{ start, end?, text, color?: yellow|dark|red|white, row?: 1|2 }]
 *   name        optional { text, sub?, latin?, start, end? } — the subject's name, big
 *   endCard     optional { start, title?, pill?, url? } (missing fields come from the look's endCard.default)
 *   tail        seconds after the narration (default 0.8)
 */
export function buildNarratedVideo(p, opts) {
  const look = opts.look;
  const cues = [...(opts.cues || [])].sort((a, b) => a.start - b.start);
  const voiceEnd = opts.voice ? opts.voice.duration : 0;
  const duration = r3(Math.max(voiceEnd, cues.length ? cues[cues.length - 1].end : 0) + (opts.tail ?? 0.8));
  if (duration < 1) throw new Error('Nothing to build: give a narration or subtitles.');
  const wide = p.width > p.height;
  const L = look.layout[wide ? 'landscape' : 'portrait'];
  const made = { clips: 0 };
  const add = (clip, track) => (made.clips++, addClip(p, clip, track));

  // Start from a clean timeline; the imported media stay in the project.
  p.tracks = p.tracks.filter((t) => t.kind === 'audio').map((t) => ({ ...t, clips: [] }));
  // ensureTrack puts each new visual track on top, so create them bottom first.
  for (const id of [TRACKS.background, TRACKS.photos, TRACKS.text, TRACKS.text2, TRACKS.brand]) ensureTrack(p, id, 'visual');
  const name = (id, n) => (p.tracks.find((t) => t.id === id).name = n);
  name(TRACKS.background, 'Background'); name(TRACKS.photos, 'Pictures'); name(TRACKS.text, 'Titles'); name(TRACKS.text2, 'Labels'); name(TRACKS.brand, 'Brand');

  // Background
  if (look.background?.html) add({ type: 'graphic', html: look.background.html, start: 0, duration, name: 'Background' }, TRACKS.background);
  else p.background = look.background?.color || p.background;

  // Narration
  if (opts.voice) add({ assetId: opts.voice.assetId, start: 0, volume: 1 }, TRACKS.voice);

  // Closing card
  const endDefaults = look.endCard?.default || {};
  const end = opts.endCard ? { ...endDefaults, ...opts.endCard } : null;
  const endStart = end ? r3(Math.min(Math.max(0, end.start ?? duration - 7), duration - 1)) : duration;

  // Pictures, scene by scene
  const photos = opts.photos || [];
  const scenes = (opts.scenes?.length ? opts.scenes.map((s, i, a) => ({ ...s, end: s.end ?? (a[i + 1]?.start ?? endStart) })) : autoScenes(cues, endStart)).filter((s) => s.start < endStart);
  const placed = [];
  if (photos.length) {
    scenes.forEach((s, i) => {
      const pick = typeof s.photo === 'string' ? s.photo : photos[(s.photo ?? i) % photos.length];
      const z = look.photo?.zoom ?? 0.08;
      const { y, scale } = L.photo;
      const grow = i % 2 === 0;
      const a = { scale: r3(scale * (grow ? 1 - z / 2 : 1 + z / 2)), y: r3(y + (grow ? 0.01 : -0.01)) };
      const b = { scale: r3(scale * (grow ? 1 + z / 2 : 1 - z / 2)), y: r3(y + (grow ? -0.01 : 0.01)) };
      const d = r3(Math.min(s.end, endStart) - s.start);
      if (d <= 0.1) return;
      add({ assetId: pick, start: s.start, duration: d, fit: look.photo?.fit || 'contain', fadeIn: i ? 0.35 : 0.5, fadeOut: s.end >= endStart - 0.01 && end ? 0.4 : 0, motion: { from: a, to: b, ease: 'inOut' } }, TRACKS.photos);
      placed.push({ start: s.start, end: r3(s.start + d), asset: pick });
    });
  }

  // Subtitles
  if (cues.length) importSubtitles(p, cues, { track: TRACKS.subtitles, y: L.subtitles, style: look.subtitles?.style || {} });
  made.clips += cues.length;

  // The top of the frame holds one thing at a time: the title, then labels; while the subject's name is shown
  // big, labels move below it. Nothing there runs into the closing card.
  const warnings = [];
  const sceneEndAt = (t) => (placed.find((s) => t >= s.start && t < s.end)?.end ?? endStart);
  const n = opts.name?.text ? opts.name : null;
  const nEnd = n ? Math.min(n.end ?? sceneEndAt(n.start), endStart) : 0;
  const labels = [...(opts.labels || [])].sort((a, b) => a.start - b.start);

  // Title at the start
  if (opts.title?.text) {
    const tEnd = Math.min(opts.title.end ?? Math.min(cues[1]?.start ?? 2.5, 3), labels[0]?.start ?? Infinity, n && n.start > 0.05 ? n.start : Infinity, endStart);
    if (tEnd >= 0.8) add({ type: 'text', text: opts.title.text, start: 0, duration: tEnd, y: L.title, anim: 'pop', style: look.title.style, name: 'Title' }, TRACKS.text);
    else warnings.push('The title was left out: a label or the name starts before 0.8s.');
  }

  // Keyword labels: each lasts until the next one on its row, or until its scene ends.
  for (const row of [1, 2]) {
    const mine = labels.filter((l) => (l.row || 1) === row);
    mine.forEach((l, i) => {
      let stop = Math.min(l.end ?? Math.min(mine[i + 1]?.start ?? Infinity, sceneEndAt(l.start)), endStart);
      let y = r3(L.labels + (row - 1) * L.labelRow);
      const underName = n && l.start >= n.start - 0.05 && l.start < nEnd;
      if (underName) y = r3(L.name + L.labelRow * (n.sub || n.latin ? 2.2 : 1.1) + (row - 1) * L.labelRow);
      else if (n && l.start < n.start) stop = Math.min(stop, n.start);
      if (stop - l.start < 0.3) return;
      const style = look.labels[l.color || 'yellow'] || look.labels.yellow;
      add({ type: 'text', text: l.text, start: l.start, duration: r3(stop - l.start), y, anim: 'pop', style, name: l.text.slice(0, 30) }, row === 1 ? TRACKS.text : TRACKS.text2);
    });
  }

  // The subject's name, big, with an optional second line and Latin name
  if (n) {
    add({ type: 'text', text: n.text, start: n.start, duration: nEnd - n.start, y: L.name, anim: 'fade', style: look.name.style, name: 'Name' }, TRACKS.text);
    const sub = n.sub ? { text: n.sub, style: look.labels.dark } : n.latin ? { text: n.latin, style: look.name.latin } : null;
    if (sub) add({ type: 'text', text: sub.text, start: n.subStart ?? n.start, duration: nEnd - (n.subStart ?? n.start), y: r3(L.name + L.labelRow * 1.1), anim: 'pop', style: sub.style, name: 'Name, second line' }, TRACKS.text2);
  }

  // Closing card
  if (end) {
    const [ty, py, uy] = L.endCard;
    if (end.title) add({ type: 'text', text: end.title, start: endStart, duration: duration - endStart, y: ty, anim: 'pop', style: look.endCard.title, name: 'End title' }, TRACKS.text);
    if (end.pill) add({ type: 'text', text: end.pill, start: r3(endStart + 0.4), duration: r3(duration - endStart - 0.4), y: py, anim: 'pop', style: look.endCard.pill, name: 'End pill' }, TRACKS.text2);
    if (end.url) add({ type: 'text', text: end.url, start: r3(endStart + 0.8), duration: r3(duration - endStart - 0.8), y: uy, anim: 'fade', style: look.endCard.url, name: 'End link' }, TRACKS.photos);
  }

  // Brand, the whole time
  if (look.brand?.text) {
    const [bx, by] = L.brand;
    add({ type: 'text', text: look.brand.text, start: 0, duration, x: bx, y: by, anim: 'none', style: look.brand.style, name: 'Brand' }, TRACKS.brand);
  }

  return { duration, scenes: placed, clips: made.clips, endCard: end ? endStart : null, warnings };
}
