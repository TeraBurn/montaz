// Delivery the way narrated stories are handed over (the story project's deliver.mjs and export-voice.mjs), for projects
// made with make_story: into one folder per video,
//   <Name> – YouTube.mp4, <Name> – YouTube υπότιτλοι.srt, <Name> – Short.mp4, <Name> – Short υπότιτλοι.srt,
//   the two text files from the story project (with the YouTube chapters from the timeline), and
//   Φωνή\ — the whole narration of each video as an MP3 at −16 LUFS, one MP3 per section of the YouTube video,
//   and the narration text.
// Nothing is delivered while check_voice finds a cut or punctuation read straight through. The story project is only read.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { formatSubtitles, subtitleCues } from '../shared/subtitles.js';
import { clipSound } from './stretch.mjs';
import { sourceFile, loadProject } from './project.mjs';
import { analyzeVoice, blocksDelivery, describeVoice, voiceSamples, voiceWords } from './voicecheck.mjs';
import { readFishStory } from './stories.mjs';
import { run } from './media.mjs';
import { resolvePath } from './paths.mjs';

const LEAD = 0.4; // seconds of silence before the first word and after the last, as export-voice.mjs
const clean = (s) => String(s || '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '');

/** "Short" for a portrait project, "YouTube" for a landscape one. */
export const labelOf = (p) => (p.height > p.width ? 'Short' : 'YouTube');

const stamp = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
/** YouTube chapters from sections [{ start, title }]: the first at 0:00, in order, each at least 10 s, no title twice in a row. */
export function chapterLines(sections) {
  const out = [];
  for (const s of sections) {
    if (!s.title) continue;
    const t = out.length ? Math.floor(s.start) : 0;
    const last = out[out.length - 1];
    if (last && (last.title === s.title || t - last.t < 10)) continue;
    out.push({ t, title: s.title });
  }
  return out.map((c) => `${stamp(c.t)} ${c.title}`);
}

/** The lines after «Κεφάλαια…» in a YouTube text replaced by `chapters` (as deliver.mjs does); null when it has no such line. */
export function withChapters(md, chapters) {
  const lines = md.split('\n');
  const at = lines.findIndex((l) => l.startsWith('Κεφάλαια'));
  if (at < 0) return null;
  let end = at + 1;
  while (end < lines.length && /^\d+:\d\d /.test(lines[end])) end++;
  lines.splice(at + 1, end - at - 1, ...chapters);
  return lines.join('\n');
}

/** The story a project was made from, read again in the story project (titles, lines, texts); null for other projects. */
export function fishStoryOf(p) {
  const fv = p.story?.fishVideos;
  if (!fv?.root || !fv?.fish) return null;
  try {
    return readFishStory(fv.root, fv.fish, fv.video || (p.height > p.width ? 'short' : 'youtube'));
  } catch {
    return null;
  }
}

/** Sections of the narration: scenes with the same title in a row are one, as in export-voice.mjs. */
function sectionsOf(p, st) {
  const voice = voiceClips(p);
  if (!st) return [{ title: '', start: 0, clips: voice, text: subtitleCues(p).map((c) => c.text.replace(/\s+/g, ' ')).join(' ') || voice.map((c) => c.name).join(' ') }];
  const out = [];
  for (const sc of st.scenes) {
    const title = sc.title || sc.id;
    const clips = voice.filter((c) => c.start >= sc.start - 0.01 && c.start < sc.end - 0.01);
    const text = st.lines.filter((l) => l.scene === sc.id).map((l) => l.text).join(' ');
    const last = out[out.length - 1];
    if (last && last.title === title) {
      last.clips.push(...clips);
      last.text = [last.text, text].filter(Boolean).join(' ');
    } else out.push({ title, start: sc.start, clips, text, titled: !!sc.title });
  }
  return out;
}

function voiceClips(p) {
  const track = p.tracks.find((t) => t.id === 'A1') || p.tracks.find((t) => t.kind === 'audio');
  return (track?.clips || [])
    .filter((c) => c.assetId && p.assets[c.assetId] && !c.muted)
    .map((c) => ({ start: c.start, duration: c.duration, in: c.in || 0, speed: c.speed || 1, ramp: c.ramp, volume: c.volume ?? 1, assetId: c.assetId, name: c.name || '' }))
    .sort((a, b) => a.start - b.start);
}

/** Mixes voice clips at their times into one MP3, levelled to −16 LUFS (export-voice.mjs). */
async function mixVoice(projectId, p, clips, out, { title, album, artist }) {
  if (!clips.length) return false;
  const t0 = clips[0].start - LEAD;
  const end = Math.max(...clips.map((c) => c.start + c.duration)) - t0 + LEAD;
  const args = ['-hide_banner', '-loglevel', 'error', '-y'];
  let tmp = null;
  const folder = () => (tmp ??= fs.mkdtempSync(path.join(os.tmpdir(), 'montaz-voice-')));
  const sounds = [];
  for (const [i, c] of clips.entries()) sounds.push(await clipSound(sourceFile(projectId, p.assets[c.assetId]), c, 0, c.duration, folder, `v${i}`));
  for (const s of sounds) args.push(...s.input);
  const pre = clips.map((c, i) => `[${i}]${sounds[i].filters.map((x) => x + ',').join('')}volume=${c.volume},adelay=delays=${Math.round((c.start - t0) * 1000)}:all=1[d${i}]`).join(';');
  const filter = `${pre};${clips.map((_, i) => `[d${i}]`).join('')}amix=inputs=${clips.length}:normalize=0:duration=longest,apad=whole_dur=${end.toFixed(3)},atrim=0:${end.toFixed(3)},loudnorm=I=-16:TP=-1.5:LRA=11`;
  args.push('-filter_complex', filter, '-ar', '44100', '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '192k', '-metadata', `title=${title}`, '-metadata', `album=${album}`);
  if (artist) args.push('-metadata', `artist=${artist}`);
  args.push(out);
  const r = await run(args).finally(() => tmp && fs.rmSync(tmp, { recursive: true, force: true }));
  if (r.code !== 0) throw new Error(`Could not write ${path.basename(out)}: ${String(r.stderr).slice(-300)}`);
  return true;
}

/** check_voice for delivery: { blocked, report }. */
export async function voiceGate(projectId) {
  const p = loadProject(projectId);
  const { samples, clips } = await voiceSamples(projectId, p);
  if (!clips.length) return { blocked: 0, report: 'No voice.' };
  const { words, from } = voiceWords(p);
  const r = analyzeVoice({ samples, words, clips });
  return { blocked: blocksDelivery(r), report: describeVoice(r, from) };
}

/** The folder «<parent>\<name>», using one that is already there in another Unicode form. */
export function deliveryDir(parent, name) {
  const base = resolvePath(parent);
  fs.mkdirSync(base, { recursive: true });
  const want = clean(name).normalize('NFC');
  const found = fs.readdirSync(base).find((x) => x.normalize('NFC') === want);
  const dir = path.join(base, found || want);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * Writes everything but the videos (they are exported by the caller, as their render takes minutes):
 * subtitles, texts, the Φωνή folder. Returns { files, chapters, notes, video: { [label]: mp4 path } }.
 */
export async function deliverFiles(projects, dir, name) {
  const files = [];
  const notes = [];
  const video = {};
  let chapters = [];
  const voiceDir = path.join(dir, 'Φωνή');
  for (const { id, p } of projects) {
    const label = labelOf(p);
    const st = fishStoryOf(p);
    video[label] = path.join(dir, `${name} – ${label}.mp4`);
    const srt = formatSubtitles(p, 'srt');
    if (srt.trim()) {
      const f = path.join(dir, `${name} – ${label} υπότιτλοι.srt`);
      fs.writeFileSync(f, srt);
      files.push(f);
    } else notes.push(`${label}: no subtitles to write.`);

    const sections = sectionsOf(p, st);
    if (label === 'YouTube') chapters = chapterLines(sections.filter((s) => s.titled));
    // Texts written in the story project, copied with this video's chapters.
    if (st?.texts) {
      const src = label === 'YouTube' ? st.texts.youtube : st.texts.short;
      if (src) {
        let md = fs.readFileSync(src, 'utf8');
        if (label === 'YouTube' && chapters.length) {
          const with_ = withChapters(md, chapters);
          if (with_ == null) notes.push('YouTube.md has no «Κεφάλαια» line: the chapters are below, add them by hand.');
          else md = with_;
        }
        const f = path.join(dir, label === 'YouTube' ? 'YouTube – τίτλος, περιγραφή, tags.txt' : 'Short – κείμενα για Facebook, TikTok, Instagram, Shorts.txt');
        fs.writeFileSync(f, md);
        files.push(f);
      } else notes.push(`The story project has no texts/${label === 'YouTube' ? 'YouTube' : 'Short'}.md yet: write it there, then deliver again.`);
    }

    // Φωνή: the whole narration, its sections (YouTube) and its text.
    fs.mkdirSync(voiceDir, { recursive: true });
    const brand = p.tracks.flatMap((t) => t.clips).find((c) => c.name === 'Brand' && c.type === 'text')?.text || '';
    const all = sections.flatMap((s) => s.clips).sort((a, b) => a.start - b.start);
    const whole = path.join(voiceDir, `${name} – αφήγηση ${label}.mp3`);
    if (await mixVoice(id, p, all, whole, { title: `${name} (${label})`, album: name, artist: brand })) files.push(whole);
    if (label === 'YouTube' && sections.some((s) => s.titled)) {
      const sd = path.join(voiceDir, 'Ενότητες');
      fs.mkdirSync(sd, { recursive: true });
      // A section renamed since the last delivery must not stay behind.
      for (const f of fs.readdirSync(sd)) if (/^\d\d .+\.mp3$/.test(f)) fs.rmSync(path.join(sd, f));
      let n = 0;
      for (const s of sections) {
        const f = path.join(sd, `${String(++n).padStart(2, '0')} ${clean(s.title)}.mp3`);
        if (await mixVoice(id, p, s.clips, f, { title: `${name}: ${s.title}`, album: name, artist: brand })) files.push(f);
      }
    }
    const titled = sections.some((s) => s.titled);
    const text = titled ? sections.map((s) => `${s.title}\n\n${s.text}\n`).join('\n') : `${sections.map((s) => s.text).join(' ')}\n`;
    const tf = path.join(voiceDir, `Κείμενο αφήγησης ${label}.txt`);
    fs.writeFileSync(tf, `${name}\n\n${text}`);
    files.push(tf);
  }
  return { files, chapters, notes, video };
}

/** The name the files carry: the subject's name from the story project, else the project's name before « – ». */
export function deliveryName(projects, asked) {
  if (asked) return clean(asked);
  for (const { p } of projects) {
    const st = fishStoryOf(p);
    if (st?.name) return clean(st.name);
  }
  return clean(String(projects[0].p.name).split(/\s+[–-]\s+/)[0]) || 'Video';
}
