// Subtitle files: SRT, WebVTT and plain text out; SRT and WebVTT in. Pure functions, like model.js.
//
// Out: the cues come from the transcript words on the timeline (the same words the captions use, so they follow
// every cut), or, when there is no transcript, from the text clips on a subtitles track.
// In: a subtitle file becomes text clips on a "Subtitles" track that anyone can edit by hand on the timeline.
import { TEXT_PRESETS, captionLines, ensureTrack, normalizeClip, timelineWords } from './model.js';

const r3 = (n) => Math.round(n * 1000) / 1000;

export const SUBTITLE_FORMATS = ['srt', 'vtt', 'txt'];

/** Breaks a cue's text into at most `lines` lines of about `maxChars`, at the space nearest the middle. */
export function wrapCue(text, maxChars = 42, lines = 2) {
  const t = String(text).replace(/\s+/g, ' ').trim();
  if (t.length <= maxChars || lines < 2) return t;
  let best = -1;
  for (let i = 0; i < t.length; i++) if (t[i] === ' ' && (best < 0 || Math.abs(i - t.length / 2) < Math.abs(best - t.length / 2))) best = i;
  return best < 0 ? t : t.slice(0, best) + '\n' + t.slice(best + 1);
}

/** Text clips on tracks marked as subtitles (an imported SRT, or ones typed by hand). */
function subtitleTextClips(p) {
  const out = [];
  for (const track of p.tracks) {
    if (track.role !== 'subtitles' || track.hidden) continue;
    for (const c of track.clips) if (c.type === 'text' && String(c.text || '').trim()) out.push({ start: c.start, end: r3(c.start + c.duration), text: String(c.text).trim() });
  }
  return out.sort((a, b) => a.start - b.start);
}

/** Subtitles kept with a story whose subtitles are not on the picture (make_story for YouTube). */
const storedCues = (p) => (Array.isArray(p.cues) ? p.cues : []).filter((c) => c && Number.isFinite(c.start) && Number.isFinite(c.end) && c.end > c.start && String(c.text || '').trim()).map((c) => ({ start: r3(c.start), end: r3(c.end), text: String(c.text).trim() }));

/**
 * The project's subtitles as cues { start, end, text }.
 * source: 'auto' (transcript, else subtitle clips) · 'transcript' · 'clips'.
 */
export function subtitleCues(p, { maxChars = 42, lines = 2, source = 'auto' } = {}) {
  const words = source === 'clips' ? [] : timelineWords(p);
  if (!words.length) return source === 'transcript' ? [] : subtitleTextClips(p).length ? subtitleTextClips(p) : storedCues(p);
  const groups = captionLines(p, words, { mode: 'plain', maxWords: 40, maxChars: maxChars * lines });
  return groups.map((g, i) => {
    const next = groups[i + 1];
    let end = Math.max(g.end, Math.min(g.hold, g.start + 7));
    if (next) end = Math.min(end, next.start);
    // Readers need time: stretch very short cues up to 0.8 s when there is room.
    if (end - g.start < 0.8) end = next ? Math.min(next.start, g.start + 0.8) : g.start + 0.8;
    return { start: r3(g.start), end: r3(end), text: wrapCue(g.text, maxChars, lines) };
  });
}

function stamp(t, sep) {
  const ms = Math.max(0, Math.round(t * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)}${sep}${pad(ms % 1000, 3)}`;
}

export function toSRT(cues) {
  return cues.map((c, i) => `${i + 1}\n${stamp(c.start, ',')} --> ${stamp(c.end, ',')}\n${c.text}\n`).join('\n');
}

export function toVTT(cues) {
  return 'WEBVTT\n\n' + cues.map((c) => `${stamp(c.start, '.')} --> ${stamp(c.end, '.')}\n${c.text}\n`).join('\n');
}

/** The transcript as readable text: one paragraph per sentence run, optionally with [m:ss] times. */
export function toText(p, { times = false } = {}) {
  const cues = subtitleCues(p, { maxChars: 400, lines: 1 });
  const paras = [];
  let cur = null;
  for (const c of cues) {
    if (!cur || c.start - cur.end > 1.2) {
      cur = { start: c.start, end: c.end, text: [] };
      paras.push(cur);
    }
    cur.text.push(c.text.replace(/\n/g, ' '));
    cur.end = c.end;
  }
  const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  return paras.map((q) => (times ? `[${mmss(q.start)}] ` : '') + q.text.join(' ')).join('\n\n') + '\n';
}

export function formatSubtitles(p, format = 'srt', opts = {}) {
  if (format === 'txt') return toText(p, opts);
  const cues = subtitleCues(p, opts);
  return format === 'vtt' ? toVTT(cues) : toSRT(cues);
}

const TIME = /(?:(\d+):)?(\d{1,2}):(\d{2})[,.](\d{1,3})/;
function seconds(s) {
  const m = TIME.exec(s);
  if (!m) return NaN;
  return (Number(m[1] || 0) * 3600) + Number(m[2]) * 60 + Number(m[3]) + Number(m[4].padEnd(3, '0')) / 1000;
}

/** Reads SRT or WebVTT text into cues. Styling tags (<i>, {\an8}) are dropped; line breaks are kept. */
export function parseSubtitles(text) {
  const blocks = String(text).replace(/^﻿/, '').replace(/\r\n?/g, '\n').split(/\n{2,}/);
  const cues = [];
  for (const block of blocks) {
    const rows = block.split('\n').filter((r) => r.trim() !== '');
    const at = rows.findIndex((r) => r.includes('-->'));
    if (at < 0) continue;
    const [a, b] = rows[at].split('-->');
    const start = seconds(a);
    const end = seconds(b);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    const body = rows
      .slice(at + 1)
      .map((r) => r.replace(/<[^>]*>/g, '').replace(/\{\\[^}]*\}/g, '').trim())
      .filter(Boolean)
      .join('\n');
    if (body) cues.push({ start: r3(start), end: r3(end), text: body });
  }
  if (!cues.length) throw new Error('No subtitles found. The file should be SRT or WebVTT (lines like "00:00:01,000 --> 00:00:03,500").');
  return cues.sort((x, y) => x.start - y.start);
}

export const SUBTITLE_TEXT_STYLE = { ...TEXT_PRESETS.subtitle, fontSize: 46, fontWeight: 600, shadow: false, background: 'rgba(0,0,0,0.6)', padding: 14, radius: 8, maxWidth: 0.86 };

/**
 * Puts cues on the timeline as text clips on a subtitles track (default "S1", above everything else).
 * replace: clear that track first. offset: shift all cues by this many seconds.
 */
export function importSubtitles(p, cues, { track = 'S1', replace = true, offset = 0, y = 0.88, style = {} } = {}) {
  const t = ensureTrack(p, track, 'visual');
  t.role = 'subtitles';
  if (t.name === t.id) t.name = 'Subtitles';
  if (replace) t.clips = [];
  for (const c of cues) {
    const start = r3(Math.max(0, c.start + offset));
    const clip = normalizeClip(p, { type: 'text', preset: 'subtitle', text: c.text, start, duration: Math.max(0.2, c.end - c.start), y, anim: 'none', style: { ...SUBTITLE_TEXT_STYLE, ...style }, name: c.text.slice(0, 30) });
    t.clips.push(clip);
  }
  t.clips.sort((a, b) => a.start - b.start);
  return { track: t.id, count: cues.length };
}
