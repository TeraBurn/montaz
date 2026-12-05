// Reads a narrated story made by the fish-videos project (Remotion): its timeline (scenes, one voice clip per
// sentence, word times, subtitle cues), the photos, the brand pictures and the fish's names. Read only: nothing
// in that folder is changed; make_story imports the files into a Montaz project.
import fs from 'node:fs';
import path from 'node:path';
import { normWord } from '../shared/model.js';
import { resolvePath } from './paths.mjs';

const r3 = (n) => Math.round(n * 1000) / 1000;
const exists = (f) => f && fs.existsSync(f);

/** Lists the fish that have a timeline for a video kind ("short" or "youtube"). */
export function listFishStories(root) {
  const dir = path.join(resolvePath(root), 'video', 'src', 'fish');
  if (!fs.existsSync(dir)) throw new Error(`No fish-videos project in "${root}" (expected video/src/fish).`);
  return fs
    .readdirSync(dir)
    .filter((f) => /^[a-z0-9-]+$/.test(f))
    .map((fish) => ({ fish, videos: ['short', 'youtube'].filter((v) => fs.existsSync(path.join(dir, fish, `${v}.timeline.json`))) }))
    .filter((x) => x.videos.length);
}

export function readFishStory(root, fish, video = 'short') {
  if (!/^[a-z0-9-]+$/.test(fish || '')) throw new Error(`"${fish}" is not a fish folder name (like "two-banded-seabream").`);
  if (!['short', 'youtube'].includes(video)) throw new Error('video is "short" or "youtube".');
  const base = resolvePath(root);
  const tlFile = path.join(base, 'video', 'src', 'fish', fish, `${video}.timeline.json`);
  if (!fs.existsSync(tlFile)) throw new Error(`No ${video} timeline for "${fish}" (${tlFile}). Narrate it first in fish-videos.`);
  const tl = JSON.parse(fs.readFileSync(tlFile, 'utf8'));
  const fps = tl.fps || 30;
  const pub = path.join(base, 'video', 'public');
  const inside = (f) => {
    const full = path.resolve(pub, f);
    if (!full.startsWith(path.resolve(pub) + path.sep)) throw new Error(`"${f}" is outside the project's public folder.`);
    return full;
  };

  // Section titles (YouTube chapters, the voice's sections) come from the script.
  let script = {};
  try {
    script = JSON.parse(fs.readFileSync(path.join(base, 'fish', fish, `script-${video}.json`), 'utf8'));
  } catch {
    /* optional */
  }
  const titleOf = (id) => (script.scenes || []).find((x) => x.id === id)?.title || '';
  const scenes = [];
  const lines = [];
  const words = [];
  for (const s of tl.scenes) {
    const start = s.from / fps;
    scenes.push({ id: s.id, start: r3(start), end: r3((s.from + s.durationInFrames) / fps), lineAt: r3(start + (s.lines[0]?.from || 0) / fps), text: s.lines.map((l) => l.text).join(' '), title: titleOf(s.id) });
    for (const l of s.lines) {
      const t0 = (s.from + l.from) / fps;
      lines.push({ file: inside(l.src), start: r3(t0), duration: r3(l.durationInFrames / fps), text: l.text, scene: s.id });
      if (l.words?.length) for (const w of l.words) words.push({ w: normWord(w.w), t: r3(t0 + w.f / fps) });
      else {
        const len = Math.max(1, l.text.length);
        let pos = 0;
        for (const raw of l.text.split(/\s+/)) {
          const w = normWord(raw);
          if (w) words.push({ w, t: r3(t0 + ((l.durationInFrames / fps) * pos) / len) });
          pos += raw.length + 1;
        }
      }
    }
  }
  words.sort((a, b) => a.t - b.t);
  const cues = (tl.cues || []).map((c) => ({ start: r3(c.from / fps), end: r3(c.to / fps), text: c.text }));

  const photoDir = [path.join(pub, 'fish', fish, 'photos'), path.join(base, 'fish', fish, 'photos')].find((d) => fs.existsSync(d));
  let data = {};
  try {
    data = JSON.parse(fs.readFileSync(path.join(base, 'fish', fish, 'data.json'), 'utf8'));
  } catch {
    /* names are optional */
  }
  const photos = photoDir ? mainFirst(fs.readdirSync(photoDir).filter((f) => /\.(png|webp|jpe?g)$/i.test(f) && !/\.part\./i.test(f)).sort(), data.name?.el).map((f) => path.join(photoDir, f)) : [];
  // The script says which ElevenLabs voice read it (a second-language version uses the same voice).
  const voice = script.voice || null;
  const pick = (f) => (exists(f) ? f : null);
  return {
    fish,
    video,
    fps,
    duration: r3(tl.durationInFrames / fps),
    scenes,
    lines,
    words,
    cues,
    photos,
    thumbnail: pick(path.join(pub, 'fish', fish, 'thumbnail.jpg')),
    icon: pick(path.join(pub, 'brand', 'app_icon_source.png')),
    backdrop: pick(path.join(pub, 'brand', 'fish_bg.webp')),
    ambience: pick(path.join(pub, 'audio', 'underwater-ambience.mp3')),
    name: data.name?.el || data.name?.en || '',
    latin: data.scientific_name || '',
    names: data.name && typeof data.name === 'object' ? data.name : {},
    voice: voice?.id ? { id: String(voice.id), name: voice.name || '' } : null,
    texts: { youtube: pick(path.join(base, 'fish', fish, 'texts', 'YouTube.md')), short: pick(path.join(base, 'fish', fish, 'texts', 'Short.md')) },
  };
}

/** "Τον λένε κακαρέλο, ή αλλιώς χαρατζίδα." → "ή αλλιώς χαρατζίδα" */
/** Greek letters to the Latin spelling fish-videos uses for photo names (Δράκαινα → drakaina, Βλάχος → vlachos). */
const LATIN = { α: 'a', β: 'v', γ: 'g', δ: 'd', ε: 'e', ζ: 'z', η: 'i', θ: 'th', ι: 'i', κ: 'k', λ: 'l', μ: 'm', ν: 'n', ξ: 'x', ο: 'o', π: 'p', ρ: 'r', σ: 's', ς: 's', τ: 't', υ: 'i', φ: 'f', χ: 'x', ψ: 'ps', ω: 'o' };
const latin = (s) => [...String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()].map((c) => LATIN[c] ?? c).join('').replace(/[^a-z]/g, '');
const plain = (f) => path.basename(f, path.extname(f)).toLowerCase().replace(/ch/g, 'x').replace(/y/g, 'i').replace(/-\d+$/, '').replace(/[^a-z]/g, '');

/**
 * The fish's own photo first, so a scene with no photo given shows the fish itself and never its prey or a
 * lookalike: the photo whose name is the Greek name in Latin letters (Αθερίνα → Atherina.webp), the plain one
 * before its variants (-1, -2).
 */
export function mainFirst(files, greekName) {
  const names = String(greekName || '').split(/[\/,(]/).map((n) => latin(n.trim().split(/\s+/)[0])).filter((n) => n.length >= 3);
  const score = (f) => {
    const p = plain(f);
    let best = 0;
    for (const n of names) {
      let k = 0;
      while (k < Math.min(p.length, n.length) && p[k] === n[k]) k++;
      if (k >= Math.min(5, n.length, p.length)) best = Math.max(best, k * 10 - (/-\d+\./.test(f) ? 1 : 0));
    }
    return best;
  };
  const ranked = files.map((f, i) => ({ f, i, s: score(f) })).sort((a, b) => b.s - a.s || a.i - b.i);
  return ranked[0]?.s > 0 ? [ranked[0].f, ...files.filter((f) => f !== ranked[0].f)] : files;
}

export function otherName(text) {
  const m = /(ή αλλιώς|ή αλλιως|or)\s+([^.,;!?|]+)/i.exec(text || '');
  return m ? `${m[1]} ${m[2].trim()}` : '';
}
