// Listens to a project's voice (track A1) the way the fish videos are checked before they go out, with the same
// measures and limits as a story project's pick-take.mjs --rise and gaps.mjs:
//   - the end of a statement must fall: the pitch of its last 0.35 s against the rest, in semitones (−6 to −18 is
//     good; above −4 needs a fix). A yes/no question must rise by +5 or more; a question with a question word
//     («Πώς…», «Τι…») falls like a statement;
//   - a cut: 0.25 s or more of silence between two words with no punctuation between them, or more pauses in a
//     sentence clip than it has punctuation marks;
//   - a run-through: a comma, «·» or «:» followed by less than 0.1 s of silence, or a stop, «;», «!» or «?» inside
//     a clip followed by less than 0.2 s;
//   - a short burst after the voice has stopped at a clip's end is a click or a breath;
//   - one sentence much louder or quieter than the others stands out.
// The analysis (analyzeVoice) works on plain samples, so it can be tested without files.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { normWord, timelineWords } from '../shared/model.js';
import { clipSound } from './stretch.mjs';
import { sourceFile, loadProject } from './project.mjs';
import { run } from './media.mjs';

export const RATE = 16000;
const HOP = 0.01; // level frames
const QUIET_DB = -42;
/** The limits, as in the story project (gaps.mjs GAP_MAX, THROUGH_MIN, STOP_MIN; pick-take.mjs). */
export const LIMITS = { cut: 0.25, comma: 0.1, stop: 0.2, fall: -4, goodFall: -6, questionRise: 5 };
const r2 = (n) => Math.round(n * 100) / 100;

const STOP = /[.!…;?;]["»”')\]]*$/; // a sentence ends (Greek ";" is a question mark)
const QUESTION = /[?;;]["»”')\]]*$/;
// As gaps.mjs: no cut is looked for after these; a run-through is looked for after the last two.
const MARK = /[,.;:··!?;—–…»"”]$/;
const RUN_STOP = /[.;!?;]$/;
const RUN_COMMA = /[,··:]$/;
// A question with a question word falls in Greek like a statement (pick-take.mjs).
const WH = /^(και\s+)?(πώς|πως|τι|τί|γιατί|πού|που|πόσο|πόση|πόσα|πόσοι|ποιος|ποια|ποιο|πότε)\s/i;

/** Level of each 10 ms frame in dB. */
function levels(x) {
  const n = Math.floor(x.length / (RATE * HOP));
  const out = new Float32Array(n);
  const len = RATE * HOP;
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = i * len; k < (i + 1) * len; k++) s += x[k] * x[k];
    out[i] = s > 0 ? 10 * Math.log10(s / len) : -120;
  }
  return out;
}

/** Quiet frames; loud blips up to 30 ms inside quiet count as quiet (a click, a breath). */
function quietMask(db) {
  const quiet = Array.from(db, (d) => d < QUIET_DB);
  for (let i = 0; i < quiet.length; ) {
    if (quiet[i]) {
      i++;
      continue;
    }
    let j = i;
    while (j < quiet.length && !quiet[j]) j++;
    if (j - i <= 3 && i > 0 && j < quiet.length) for (let k = i; k < j; k++) quiet[k] = true;
    i = j;
  }
  return quiet;
}
function runsOf(quiet) {
  const runs = [];
  for (let i = 0; i < quiet.length; ) {
    if (!quiet[i]) {
      i++;
      continue;
    }
    let j = i;
    while (j < quiet.length && quiet[j]) j++;
    runs.push([i * HOP, j * HOP]);
    i = j;
  }
  return runs;
}
/** gaps.mjs: the longest silence that starts between frames `from` and `to` (or is already running at `from`), to its end, in seconds. */
function silenceFrom(quiet, from, to) {
  let best = 0;
  for (let k = Math.max(0, from); k < to && k < quiet.length; k++) {
    if (!quiet[k] || (k > from && quiet[k - 1])) continue;
    let e = k;
    while (e < quiet.length && quiet[e]) e++;
    best = Math.max(best, e - k);
  }
  return best / 100;
}

/** pick-take.mjs: pitch per 10 ms of voiced sound in [a, b) seconds, as [time, semitones above 100 Hz]. */
export function contour(x, a, b, [lo, hi]) {
  const W = 640;
  const out = [];
  const first = Math.max(0, Math.round(a * RATE));
  const last = Math.min(x.length, Math.round(b * RATE));
  const N = W - Math.ceil(RATE / lo);
  const l0 = Math.floor(RATE / hi);
  const l1 = Math.ceil(RATE / lo);
  for (let i = first; i < last && i + W <= x.length; i += 160) {
    let e = 0;
    for (let j = 0; j < W; j++) e += x[i + j] ** 2;
    if (Math.sqrt(e / W) < 0.015) continue;
    let e0 = 0;
    for (let j = 0; j < N; j++) e0 += x[i + j] ** 2;
    let best = 0;
    let bl = 0;
    for (let l = l0; l <= l1; l++) {
      let c = 0;
      let e1 = 0;
      for (let j = 0; j < N; j++) {
        c += x[i + j] * x[i + j + l];
        e1 += x[i + j + l] ** 2;
      }
      c /= Math.sqrt(e0 * e1) + 1e-9;
      if (c > best) [best, bl] = [c, l];
    }
    if (best > 0.75) out.push([i / RATE, 12 * Math.log2(RATE / bl / 100)]);
  }
  return out;
}

const median = (a) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  return s[s.length >> 1];
};
/** pick-take.mjs endMovement: the last 0.35 s of voiced sound against the rest, in semitones (NaN when too short). */
export function endMovement(x, a, b, range) {
  const c = contour(x, a, b, range);
  if (c.length < 6) return NaN;
  const end = c[c.length - 1][0];
  const tail = median(c.filter((p) => p[0] > end - 0.35).map((p) => p[1]));
  const rest = median(c.filter((p) => p[0] <= end - 0.35).map((p) => p[1]));
  return tail == null || rest == null ? NaN : tail - rest;
}
/** pick-take.mjs reads a woman's voice between 120 and 400 Hz and a man's between 60 and 260: tell them apart by the median pitch. */
function voiceRange(x, spans) {
  const hz = [];
  for (const [a, b] of spans.slice(0, 20)) for (const [, s] of contour(x, a, Math.min(b, a + 2), [70, 400]).filter((_, i) => i % 3 === 0)) hz.push(100 * 2 ** (s / 12));
  const m = median(hz);
  return m && m > 165 ? [120, 400] : [60, 260];
}

/**
 * samples: Float32Array of the voice at RATE (timeline time 0 = sample 0)
 * words:   [{ text (with its punctuation), t, end? }] in timeline seconds; may be empty
 * clips:   [{ start, end, name }] the voice clips (one per sentence in story projects)
 */
export function analyzeVoice({ samples, words = [], clips = [] }) {
  const db = levels(samples);
  const quiet = quietMask(db);
  const runs = runsOf(quiet);
  const loudDb = (a, b) => {
    const v = [];
    for (let i = Math.max(0, Math.floor(a / HOP)); i < Math.min(db.length, Math.ceil(b / HOP)); i++) if (db[i] > QUIET_DB) v.push(db[i]);
    return v.length ? 10 * Math.log10(v.reduce((s, d) => s + 10 ** (d / 10), 0) / v.length) : null;
  };
  const voiceEnd = (from, limit) => {
    // The voice stops at the first quiet run of 0.15 s or more after `from`.
    for (const [s, e] of runs) if (s >= from && e - s >= 0.15 && s <= limit) return s;
    return limit;
  };

  const issues = { rising: [], flat: [], questions: [], pauses: [], through: [], bursts: [], level: [] };
  // Tokens as gaps.mjs reads them: a lone dash («βυθό — με») is a pause mark glued to the word before; a " / "
  // breath mark is dropped; other tokens without letters or digits too.
  const ws = [];
  for (const w of [...words].filter((x) => x.text).sort((a, b) => a.t - b.t)) {
    const text = String(w.text).trim();
    if (normWord(text)) ws.push({ ...w, text });
    else if (/^[—–]/.test(text) && ws.length) ws[ws.length - 1] = { ...ws[ws.length - 1], text: ws[ws.length - 1].text + text };
  }
  // The clip each word is in: cuts and run-throughs are looked for inside one clip (one sentence of a story project).
  const clipOf = (t) => clips.findIndex((c) => t >= c.start - 0.05 && t < c.end);
  const groups = new Map();
  ws.forEach((w) => {
    const k = clips.length ? clipOf(w.t) : 0;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(w);
  });

  let pauses = 0;
  let marks = 0;
  for (const [k, g] of groups) {
    let cut = false;
    for (let i = 0; i + 1 < g.length; i++) {
      const w = g[i];
      const a = Math.round(w.t * 100);
      const b = Math.round(g[i + 1].t * 100);
      if (!MARK.test(w.text)) {
        // A silence that starts between the two word starts (or up to 0.1 s after: alignment sometimes puts a word's
        // start inside the pause before it), measured to its end.
        const gap = silenceFrom(quiet, a, b + 10);
        if (gap >= LIMITS.cut) {
          issues.pauses.push({ t: r2(w.t), word: w.text, next: g[i + 1].text, gap: r2(gap) });
          cut = true;
        }
        continue;
      }
      const stop = RUN_STOP.test(w.text);
      if (!stop && !RUN_COMMA.test(w.text)) continue;
      // From 0.6 s before the next word; a silence already running there counts too.
      const gap = silenceFrom(quiet, Math.max(a, b - 60), b + 10);
      if (gap < (stop ? LIMITS.stop : LIMITS.comma)) issues.through.push({ t: r2(w.t), word: w.text, gap: r2(gap), mark: stop ? 'full stop' : 'comma' });
    }
    // More pauses inside the clip than punctuation marks means at least one pause where there is none.
    const m = g.slice(0, -1).filter((w) => MARK.test(w.text)).length;
    marks += m;
    const c = clips[k];
    const lo = Math.floor((c ? c.start : 0) / HOP);
    const hi = Math.min(quiet.length - 1, Math.ceil((c ? c.end : quiet.length * HOP) / HOP));
    let first = lo;
    while (first <= hi && quiet[first]) first++;
    let last = hi;
    while (last > first && quiet[last]) last--;
    let n = 0;
    let shortest = Infinity;
    for (let f = first, len = 0; f <= last; f++) {
      len = quiet[f] ? len + 1 : 0;
      if (len && !quiet[f + 1] && len / 100 >= LIMITS.cut) {
        n++;
        shortest = Math.min(shortest, len / 100);
      }
    }
    pauses += n;
    if (!cut && n > m) issues.pauses.push({ t: r2(g[0].t), word: `${n} pauses, ${m} punctuation mark${m === 1 ? '' : 's'}`, gap: r2(shortest), count: true });
  }

  // Sentences: from the text when there is one, else each voice clip
  const sentences = [];
  if (ws.length) {
    let first = 0;
    ws.forEach((w, i) => {
      if (STOP.test(w.text) || i === ws.length - 1) {
        const limit = i + 1 < ws.length ? ws[i + 1].t : w.t + 3;
        const c = clips[clipOf(w.t)];
        const text = ws.slice(first, i + 1).map((x) => x.text).join(' ');
        sentences.push({ start: ws[first].t, end: voiceEnd(w.end ?? w.t + 0.1, limit), limit: c ? Math.min(limit, c.end) : limit, text, question: QUESTION.test(w.text), clip: clips.length ? clipOf(w.t) : -1 });
        first = i + 1;
      }
    });
  } else clips.forEach((c, k) => sentences.push({ start: c.start, end: voiceEnd(c.start + 0.3, c.end), limit: c.end, text: c.name || '', question: false, clip: k }));

  // Endings: pick-take.mjs's measure (the last 0.35 s of voiced sound against the rest). In a story project a voice clip
  // is one line, measured whole up to where the voice stops; a sentence inside a line is not measured there either.
  // A long narration in one clip has each sentence measured on its own.
  const perClip = new Map();
  sentences.forEach((s) => perClip.set(s.clip, (perClip.get(s.clip) || 0) + 1));
  const range = voiceRange(samples, sentences.map((s) => [s.start, s.limit]));
  sentences.forEach((s, i) => {
    const line = s.clip >= 0 && perClip.get(s.clip) <= 3;
    if (line && sentences[i + 1]?.clip === s.clip) return;
    const from = line ? Math.min(s.start, clips[s.clip].start) : s.start;
    if (s.end - from < 0.8) return;
    // Up to where the voice stops (a click or a breath after it is not the sentence's ending).
    const move = endMovement(samples, from, Math.min(s.limit, s.end + 0.05), range);
    if (!Number.isFinite(move)) return;
    const text = line ? sentences.filter((x) => x.clip === s.clip).map((x) => x.text).join(' ') : s.text;
    const where = { t: r2(from), end: r2(s.end), text, move: Math.round(move * 10) / 10 };
    if (s.question && !WH.test(text + ' ')) {
      if (move < LIMITS.questionRise) issues.questions.push(where);
    } else if (move > 0.5) issues.rising.push(where);
    else if (move > LIMITS.fall) issues.flat.push(where);
  });

  // Sentence levels
  const lv = sentences.map((s) => loudDb(s.start, s.end));
  const mid = median(lv.filter((v) => v != null));
  sentences.forEach((s, i) => {
    if (lv[i] == null || mid == null) return;
    const d = lv[i] - mid;
    if (Math.abs(d) > 3) issues.level.push({ t: r2(s.start), text: s.text, diff: Math.round(d * 10) / 10 });
  });

  // A burst shorter than 0.15 s after at least 0.15 s of quiet, in the last 0.8 s of a voice clip
  for (const c of clips) {
    const a = Math.max(c.start, c.end - 0.8);
    for (let k = 0; k < runs.length - 1; k++) {
      const [qs, qe] = runs[k];
      const [ns] = runs[k + 1];
      if (qe < a || qe >= c.end - 0.01 || qe - qs < 0.15) continue;
      if (ns - qe < 0.15 && ns <= c.end + 0.02) issues.bursts.push({ t: r2(qe), clip: c.name || '', length: r2(ns - qe) });
    }
  }

  const speech = ws.length > 1 ? ws[ws.length - 1].t - ws[0].t : 0;
  return {
    voice: r2(clips.reduce((s, c) => s + (c.end - c.start), 0)),
    sentences: sentences.length,
    words: ws.length,
    wpm: speech > 5 ? Math.round((ws.length / speech) * 60) : null,
    pauses,
    marks,
    issues,
  };
}

/** Cuts and run-throughs: what the story project's deliver.mjs refuses to deliver with. */
export const blocksDelivery = (r) => r.issues.pauses.length + r.issues.through.length;

/** Words with their punctuation and timeline times: transcripts first, else the subtitle texts laid over the known word times. */
export function voiceWords(p) {
  const tw = timelineWords(p);
  if (tw.length) return { words: tw.map((w) => ({ text: w.text, t: w.start, end: w.end })), from: 'transcript' };
  let subs = p.tracks.filter((t) => t.role === 'subtitles').flatMap((t) => t.clips.filter((c) => c.type === 'text'));
  // A story for YouTube keeps its subtitles off the picture.
  if (!subs.length && Array.isArray(p.cues)) subs = p.cues.map((c) => ({ start: c.start, duration: c.end - c.start, text: c.text }));
  const raw = subs.sort((a, b) => a.start - b.start).flatMap((c) => {
    const toks = String(c.text).replace(/\s+/g, ' ').trim().split(' ');
    const len = Math.max(1, toks.join(' ').length);
    let pos = 0;
    return toks.map((tok) => {
      const t = c.start + (c.duration * pos) / len;
      pos += tok.length + 1;
      return { text: tok, t };
    });
  });
  if (!raw.length) return { words: [], from: null };
  // Exact word times (a story project's alignment) when the project has them; the subtitle spread otherwise.
  const known = p.words || [];
  if (known.length) {
    let j = 0;
    for (const r of raw) {
      const n = normWord(r.text);
      if (!n) continue;
      let hit = -1;
      for (let k = j; k < Math.min(known.length, j + 6); k++) {
        if (known[k].w === n) {
          hit = k;
          break;
        }
      }
      // Written differently (YouTube / γιουτιουμπ, 2 / δύο): the next word in order.
      if (hit < 0 && j < known.length) hit = j;
      if (hit >= 0) {
        r.t = known[hit].t;
        j = hit + 1;
      }
    }
    return { words: raw, from: 'subtitles + word times' };
  }
  return { words: raw, from: 'subtitles (estimated times)' };
}

/** Decodes the voice track of a project into one buffer at RATE. */
export async function voiceSamples(projectId, p = loadProject(projectId)) {
  const track = p.tracks.find((t) => t.id === 'A1') || p.tracks.find((t) => t.kind === 'audio');
  const clips = (track?.clips || []).filter((c) => c.assetId && p.assets[c.assetId] && !c.muted);
  if (!clips.length) return { samples: new Float32Array(0), clips: [] };
  const end = Math.max(...clips.map((c) => c.start + c.duration));
  const samples = new Float32Array(Math.ceil((end + 0.5) * RATE));
  for (const c of clips) {
    let tmp = null;
    const sound = await clipSound(sourceFile(projectId, p.assets[c.assetId]), c, 0, c.duration, () => (tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'montaz-voice-'))));
    const args = ['-hide_banner', '-loglevel', 'error', ...sound.input, '-map', '0:a:0', '-ac', '1', '-ar', String(RATE)];
    if (sound.filters.length) args.push('-af', sound.filters.join(','));
    args.push('-f', 'f32le', '-');
    const r = await run(args, { binary: true }).finally(() => tmp && fs.rmSync(tmp, { recursive: true, force: true }));
    if (r.code !== 0) throw new Error(`Could not read the voice clip "${c.name || c.id}": ${r.stderr.slice(-300)}`);
    const buf = new Float32Array(r.stdout.buffer, r.stdout.byteOffset, Math.floor(r.stdout.length / 4));
    const at = Math.round(c.start * RATE);
    const vol = c.volume ?? 1;
    for (let i = 0; i < buf.length && at + i < samples.length; i++) samples[at + i] += buf[i] * vol;
  }
  return { samples, clips: clips.map((c) => ({ start: c.start, end: c.start + c.duration, name: c.name || p.assets[c.assetId].name })) };
}

const quote = (s, n = 40) => `«${s.length > n ? '…' + s.slice(-n) : s}»`;

/** The report Claude reads: a few lines, problems first. */
export function describeVoice(r, from) {
  const L = [];
  const head = `Voice: ${r.voice}s in ${r.sentences} sentence${r.sentences === 1 ? '' : 's'}${r.words ? `, ${r.words} words` : ''}${r.wpm ? `, ${r.wpm} words a minute` : ''}${from ? ` (text from ${from})` : ' (no text: sentences are the clips)'}.`;
  L.push(head);
  const I = r.issues;
  if (I.rising.length) L.push(`Endings that go UP (sound like questions; regenerate or pick another take):\n${I.rising.map((x) => `- ${x.t}s ${quote(x.text)} +${x.move} semitones`).join('\n')}`);
  if (I.flat.length) L.push(`Endings that hardly fall (a statement should fall 6–18 semitones; above −4 needs another take, −2 only when none is better):\n${I.flat.map((x) => `- ${x.t}s ${quote(x.text)} ${x.move} semitones`).join('\n')}`);
  if (I.questions.length) L.push(`Yes/no questions that do not rise (they should rise by 5 semitones or more):\n${I.questions.map((x) => `- ${x.t}s ${quote(x.text)} ${x.move > 0 ? '+' : ''}${x.move} semitones`).join('\n')}`);
  if (I.pauses.length) L.push(`Cuts: pauses of 0.25 s or more where the text has no punctuation (another take, or close the gap with cut_ranges):\n${I.pauses.map((x) => (x.count ? `- ${x.t}s ${x.word} in that clip` : `- ${x.t}s ${quote(x.word)} … ${quote(x.next || '')}: ${x.gap}s`)).join('\n')}`);
  if (I.through.length) L.push(`Punctuation read straight through (a comma, «·» or «:» needs 0.1 s of silence, a stop, «;», «!» or «?» 0.2 s; another take, or « — » for that comma):\n${I.through.map((x) => `- ${x.t}s ${x.mark} after ${quote(x.word)}: ${x.gap}s`).join('\n')}`);
  if (I.bursts.length) L.push(`Clicks or breaths after the voice stops (trim the clip's end):\n${I.bursts.map((x) => `- ${x.t}s at the end of "${x.clip}" (${x.length}s)`).join('\n')}`);
  if (I.level.length) L.push(`Sentences louder or quieter than the rest (set that clip's volume):\n${I.level.map((x) => `- ${x.t}s ${quote(x.text)} ${x.diff > 0 ? '+' : ''}${x.diff} dB`).join('\n')}`);
  if (r.words) L.push(`${r.pauses} pause${r.pauses === 1 ? '' : 's'} of 0.25 s or more; ${r.marks} punctuation mark${r.marks === 1 ? '' : 's'} inside the text.`);
  if (L.length === (r.words ? 2 : 1)) L.push('No problems heard.');
  return L.join('\n');
}

export async function checkVoice(projectId) {
  const p = loadProject(projectId);
  const { samples, clips } = await voiceSamples(projectId, p);
  if (!clips.length) return 'No voice: track A1 has no audio clips.';
  const { words, from } = voiceWords(p);
  return describeVoice(analyzeVoice({ samples, words, clips }), from);
}
