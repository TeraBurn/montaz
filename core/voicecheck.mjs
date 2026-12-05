// Listens to a project's voice (track A1) the way the fish videos are checked before they go out:
//   - a statement that ends going up sounds like a question (pitch of its last 0.35 s against the rest);
//   - a pause where the text has no punctuation sounds like a cut;
//   - a comma or full stop read straight through sounds rushed;
//   - a short burst after the voice has stopped at a clip's end is a click or a breath;
//   - one sentence much louder or quieter than the others stands out.
// The analysis (analyzeVoice) works on plain samples, so it can be tested without files.
import { normWord, timelineWords } from '../shared/model.js';
import { assetPath, loadProject } from './project.mjs';
import { run } from './media.mjs';

export const RATE = 16000;
const HOP = 0.01; // level frames
const QUIET_DB = -42;
const r2 = (n) => Math.round(n * 100) / 100;

const STOP = /[.!…;?]["»”')\]]*$/; // Greek ";" is a question mark
const QUESTION = /[?;]["»”')\]]*$/;
const COMMA = /[,:—–]["»”')\]]*$/;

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

/** Quiet runs [start, end] in seconds; loud blips up to 30 ms inside quiet count as quiet. */
function quietRuns(db) {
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

/** Fundamental frequency (Hz) around time t, or 0 when unvoiced. Normalised autocorrelation over 40 ms. */
function pitchAt(x, t) {
  const N = 640;
  const c = Math.round(t * RATE) - N / 2;
  if (c < 0 || c + N + 230 > x.length) return 0;
  let mean = 0;
  for (let i = 0; i < N; i++) mean += x[c + i];
  mean /= N;
  let e = 0;
  for (let i = 0; i < N; i++) e += (x[c + i] - mean) ** 2;
  if (e / N < 1e-5) return 0;
  const r = new Float32Array(231);
  let best = 0;
  for (let L = 40; L <= 230; L++) {
    let s = 0;
    let a = 0;
    let b = 0;
    for (let i = 0; i < N - L; i++) {
      const u = x[c + i] - mean;
      const v = x[c + i + L] - mean;
      s += u * v;
      a += u * u;
      b += v * v;
    }
    r[L] = a && b ? s / Math.sqrt(a * b) : 0;
    if (r[L] > best) best = r[L];
  }
  if (best < 0.6) return 0;
  // The first peak close to the best one, so a subharmonic does not win.
  for (let L = 41; L < 230; L++) {
    if (r[L] >= 0.9 * best && r[L] >= r[L - 1] && r[L] >= r[L + 1]) {
      const d = r[L - 1] - 2 * r[L] + r[L + 1];
      const off = d ? (0.5 * (r[L - 1] - r[L + 1])) / d : 0;
      return RATE / (L + off);
    }
  }
  return 0;
}

const semis = (f) => 12 * Math.log2(f / 100);
const median = (a) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  return s[s.length >> 1];
};

/**
 * samples: Float32Array of the voice at RATE (timeline time 0 = sample 0)
 * words:   [{ text (with its punctuation), t, end? }] in timeline seconds; may be empty
 * clips:   [{ start, end, name }] the voice clips
 */
export function analyzeVoice({ samples, words = [], clips = [] }) {
  const db = levels(samples);
  const runs = quietRuns(db);
  const quietIn = (a, b) => runs.reduce((m, [s, e]) => Math.max(m, Math.min(b, e) - Math.max(a, s)), 0);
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

  const issues = { rising: [], flat: [], pauses: [], through: [], bursts: [], level: [] };
  const ws = words.filter((w) => w.text && normWord(w.text)).sort((a, b) => a.t - b.t);

  // Pauses against the punctuation
  let pauses = 0;
  const marks = ws.slice(0, -1).filter((w) => STOP.test(w.text) || COMMA.test(w.text)).length;
  for (let i = 0; i < ws.length - 1; i++) {
    const w = ws[i];
    const next = ws[i + 1];
    const from = w.end ?? w.t + 0.05;
    const gap = quietIn(from, next.t);
    const stop = STOP.test(w.text);
    const comma = !stop && COMMA.test(w.text);
    if (gap >= 0.25) pauses++;
    if (!stop && !comma && gap >= 0.25) issues.pauses.push({ t: r2(w.t), word: w.text, gap: r2(gap) });
    else if (comma && gap < 0.1) issues.through.push({ t: r2(w.t), word: w.text, gap: r2(gap), mark: 'comma' });
    else if (stop && gap < 0.2) issues.through.push({ t: r2(w.t), word: w.text, gap: r2(gap), mark: 'full stop' });
  }

  // Sentences: from the text when there is one, else each voice clip
  const sentences = [];
  if (ws.length) {
    let first = 0;
    ws.forEach((w, i) => {
      if (STOP.test(w.text) || i === ws.length - 1) {
        const limit = i + 1 < ws.length ? ws[i + 1].t : w.t + 3;
        sentences.push({ start: ws[first].t, end: voiceEnd(w.end ?? w.t + 0.1, limit), text: ws.slice(first, i + 1).map((x) => x.text).join(' '), question: QUESTION.test(w.text) });
        first = i + 1;
      }
    });
  } else for (const c of clips) sentences.push({ start: c.start, end: voiceEnd(c.start + 0.3, c.end), text: c.name || '', question: false });

  // Endings: pitch of the last 0.35 s against the rest of the sentence
  for (const s of sentences) {
    if (s.question || s.end - s.start < 0.8) continue;
    const tail = [];
    const rest = [];
    for (let t = s.start; t < s.end; t += 0.02) {
      const f = pitchAt(samples, t);
      if (f) (t >= s.end - 0.35 ? tail : rest).push(semis(f));
    }
    if (tail.length < 4 || rest.length < 8) continue;
    const move = median(tail) - median(rest);
    const where = { t: r2(s.start), end: r2(s.end), text: s.text, move: Math.round(move * 10) / 10 };
    if (move > 0.5) issues.rising.push(where);
    else if (move > -2) issues.flat.push(where);
  }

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

/** Words with their punctuation and timeline times: transcripts first, else the subtitle texts laid over the known word times. */
export function voiceWords(p) {
  const tw = timelineWords(p);
  if (tw.length) return { words: tw.map((w) => ({ text: w.text, t: w.start, end: w.end })), from: 'transcript' };
  const subs = p.tracks.filter((t) => t.role === 'subtitles').flatMap((t) => t.clips.filter((c) => c.type === 'text'));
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
  // Exact word times (fish-videos alignment) when the project has them; the subtitle spread otherwise.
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
    const speed = c.speed || 1;
    const args = ['-hide_banner', '-loglevel', 'error', '-ss', String(c.in || 0), '-t', String(c.duration * speed), '-i', assetPath(projectId, p.assets[c.assetId]), '-vn', '-ac', '1', '-ar', String(RATE)];
    if (speed !== 1) args.push('-af', `atempo=${Math.min(2, Math.max(0.5, speed))}`);
    args.push('-f', 'f32le', '-');
    const r = await run(args, { binary: true });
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
  if (I.flat.length) L.push(`Endings that hardly fall (fine for a list, flat for a statement):\n${I.flat.map((x) => `- ${x.t}s ${quote(x.text)} ${x.move} semitones`).join('\n')}`);
  if (I.pauses.length) L.push(`Pauses where the text has no punctuation (sound like cuts; close the gap with cut_ranges or move the clip):\n${I.pauses.map((x) => `- ${x.t}s after ${quote(x.word)}: ${x.gap}s`).join('\n')}`);
  if (I.through.length) L.push(`Punctuation read straight through (add a short pause):\n${I.through.map((x) => `- ${x.t}s ${x.mark} after ${quote(x.word)}: ${x.gap}s`).join('\n')}`);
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
