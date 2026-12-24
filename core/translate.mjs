// A story in a second language: the same scenes, read again sentence by sentence in the new language (same voice),
// then laid out one after another. The scenes start where their first sentence starts, as in the original, so the
// pictures, labels and rings follow the new voice. Pure functions: the ElevenLabs part is in mcp/server.mjs.
import { normWord } from '../shared/model.js';

const r3 = (n) => Math.round(n * 1000) / 1000;

/** The text sent to the voice: "|" marks where a subtitle breaks (as in the scripts of a story project), not spoken. */
export const spoken = (line) => String(line).replace(/\s*\|\s*/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Subtitles for one sentence: split at "|", else a long sentence (over `max` characters) in two near the middle,
 * after a comma when there is one. Times come from the sentence's words (seconds from the sentence's start).
 */
export function lineCues(line, words, duration, max = 84) {
  let parts = String(line).split('|').map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (parts.length === 1 && parts[0].length > max) {
    const t = parts[0].split(' ');
    const total = parts[0].length;
    let best = -1;
    let bestScore = Infinity;
    let pos = 0;
    for (let i = 0; i < t.length - 1; i++) {
      pos += t[i].length + 1;
      const score = Math.abs(pos - total / 2) - (/[,;:.!?·]$/.test(t[i]) ? total * 0.2 : 0);
      if (score < bestScore) (bestScore = score), (best = i);
    }
    if (best >= 0) parts = [t.slice(0, best + 1).join(' '), t.slice(best + 1).join(' ')];
  }
  const counts = parts.map((x) => x.split(' ').length);
  const exact = words.length === counts.reduce((a, b) => a + b, 0);
  const total = parts.reduce((a, x) => a + x.length, 0) || 1;
  const cues = [];
  let wi = 0;
  let chars = 0;
  parts.forEach((text, k) => {
    let start;
    let end;
    if (exact) {
      start = words[wi].start;
      end = words[wi + counts[k] - 1].end;
      wi += counts[k];
    } else {
      start = (duration * chars) / total;
      chars += text.length;
      end = (duration * chars) / total;
    }
    cues.push({ start: r3(start), end: r3(end), text });
  });
  // Each cue stays until the next one begins (no flicker between parts of a sentence).
  for (let i = 0; i < cues.length - 1; i++) cues[i].end = cues[i + 1].start;
  if (cues.length) cues[cues.length - 1].end = r3(Math.max(cues[cues.length - 1].end, duration));
  return cues;
}

/**
 * Lays the new sentences out on the timeline.
 * scenes: [{ id, lines: [{ text, duration, words: [{ text, start, end }] }], lead?, tail?, length? }]
 *   lead: seconds from the scene's start to its first sentence (the original's), tail: after its last sentence,
 *   length: for a scene without sentences, how long it stays.
 * Returns { scenes: [{ id, start, end, lineAt }], audio: [{ scene, line, start }], words: [{ w, t }], cues, duration }.
 */
export function layoutVoice(scenes, { gap = 0.35, lead = 0.25, tail = 0.45 } = {}) {
  const out = { scenes: [], audio: [], words: [], cues: [], duration: 0 };
  let t = 0;
  scenes.forEach((s, si) => {
    const start = r3(t);
    const ld = Math.min(1.2, Math.max(0.1, s.lead ?? lead));
    let at = start + ld;
    const lineAt = r3(at);
    if (!s.lines.length) {
      t = start + Math.max(1, s.length ?? 3);
    } else {
      s.lines.forEach((l, li) => {
        if (li) at += gap;
        out.audio.push({ scene: si, line: li, start: r3(at) });
        for (const w of l.words || []) {
          const n = normWord(w.text);
          if (n) out.words.push({ w: n, t: r3(at + w.start) });
        }
        for (const c of lineCues(l.text, l.words || [], l.duration)) out.cues.push({ start: r3(at + c.start), end: r3(at + c.end), text: c.text });
        at += l.duration;
      });
      t = at + Math.min(2.5, Math.max(0.25, s.tail ?? tail));
      // An end card stays at least as long as it did in the original.
      if (s.length != null) t = Math.max(t, start + s.length);
    }
    out.scenes.push({ id: s.id, start, end: r3(t), lineAt });
  });
  out.duration = r3(t);
  return out;
}
