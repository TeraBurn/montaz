#!/usr/bin/env node
// Montaz MCP server: lets Claude (or any MCP-capable AI app) edit Montaz projects.
// It works on the project files directly, so the Montaz window does not have to be open;
// if it is open, every change shows up there live.
import fs from 'node:fs';
import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { workspaceDir } from '../core/config.mjs';
import * as store from '../core/project.mjs';
import * as media from '../core/media.mjs';
import * as eleven from '../core/elevenlabs.mjs';
import * as jobs from '../core/render-client.mjs';
import * as m from '../shared/model.js';
import * as subs from '../shared/subtitles.js';
import * as bundle from '../core/bundle.mjs';
import * as looks from '../core/looks.mjs';
import { listMaterial, resolvePath } from '../core/paths.mjs';
import { BUILTIN_LOOKS, lookSummary } from '../shared/looks.js';
import { buildNarratedVideo } from '../shared/recipes.js';

const INSTRUCTIONS = `Montaz is a video editor you operate through these tools. A project is a timeline of tracks and clips.

Conventions
- Times are seconds on the timeline. "in" is the offset into the source file.
- Positions x,y are the clip's centre as a fraction of the canvas (0.5,0.5 = centre; y=0 is the top). scale 1 = fills the canvas.
- Text fontSize is in units of 1/1080 of the canvas's shorter side, so it survives a format change.
- Tracks: visual tracks (V1 main picture, V2+ overlays; higher number = on top) and audio tracks (A1 voice, A2 music). Unknown track ids are created.
- "project" may be an id or a name; leave it out to use the most recently changed project.

How to work
1. get_project first. Never guess clip or asset ids.
2. You cannot hear or see the files by default: use look_at_media to see footage, transcribe + get_transcript to read speech, and render_frames to check your own work. Look at a few frames after any visual change before you say it is done.
3. Batch edits: add_clips / update_clips take many items in one call.
4. Captions are derived from transcripts (transcribe, or generate_voiceover which carries word timings). They follow cuts automatically; switch them on with set_captions.
5. To remove silences or mistakes: get_transcript, decide the time ranges, cut_ranges (ripple keeps everything in sync). remove_silences does the plain silence case.
6. Motion graphics are HTML: add a clip of type "graphic" with an "html" string. It is shown in a transparent frame of the canvas size. Use vw/vh units, CSS animations (they are scrubbed by the timeline, so use animation-fill-mode: both) or define window.onFrame = (t, duration) => {...}. No timers, no requestAnimationFrame loops.
7. Every change you make is saved as a version marked "AI"; restore_version undoes it. Tell the user what you changed.
8. export_video renders the final MP4. It takes a while; poll export_status. subtitles: true also writes an .srt next to it.
9. Subtitle files: export_subtitles (SRT, WebVTT, text); import_subtitles puts an SRT on a "Subtitles" track as editable text clips. Fix wrong words with fix_transcript, whole phrases with rewrite_transcript.
10. Files: save_project_file writes a .montaz copy (to back up or send); open_project_file opens one as a new project.
11. The person may be editing by hand in the Montaz window at the same time. Before a big change, get_project again so you work on their latest version.
12. A narration that already exists (audio + SRT + pictures) becomes a finished video in one call: find_material to locate the files, read the subtitles to choose a hook title, 3–6 keyword labels and when the subject's name is said, then make_narrated_video with a look (list_looks; the person's own look carries their brand and closing card). Check with render_frames, then export_video.`;

const server = new McpServer({ name: 'montaz', version: '0.1.0' }, { instructions: INSTRUCTIONS });

const text = (s) => ({ content: [{ type: 'text', text: String(s) }] });
const r2 = (n) => Math.round(n * 100) / 100;
const projectArg = z.string().optional().describe('Project id or name. Omit for the most recently changed project.');

function tool(name, description, shape, handler, annotations = {}) {
  server.registerTool(name, { description, inputSchema: shape, annotations }, async (args) => {
    try {
      return await handler(args);
    } catch (e) {
      return { isError: true, content: [{ type: 'text', text: e?.message || String(e) }] };
    }
  });
}

/** Load → change → save as an AI version. */
function mutate(ref, label, fn) {
  const id = store.resolveProjectId(ref);
  const p = store.loadProject(id);
  const result = fn(p);
  store.saveProject(p, { source: 'ai', label });
  return { p, result };
}

const clipLine = (c) => `${c.id} (${c.type}) ${c.start}→${r2(m.clipEnd(c))}s`;

// ---------- projects ----------

tool('list_projects', 'List all Montaz projects, most recently changed first.', {}, async () => {
  const all = store.listProjects();
  if (!all.length) return text(`No projects yet in ${workspaceDir()}. Use create_project.`);
  return text(all.map((p) => `- "${p.name}" (id: ${p.id}) — ${p.width}x${p.height}, ${p.duration}s, changed ${new Date(p.modified).toISOString().slice(0, 16).replace('T', ' ')}`).join('\n') + `\n\nWorkspace: ${workspaceDir()}`);
}, { readOnlyHint: true });

tool('create_project', 'Create a new, empty project.', {
  name: z.string(),
  format: z.enum(['9:16', '16:9', '1:1', '4:5']).default('9:16').describe('9:16 for Reels/TikTok/Shorts, 16:9 for YouTube.'),
  fps: z.number().default(30),
}, async ({ name, format, fps }) => {
  const p = store.createProject(name, format, fps);
  return text(`Created project "${p.name}" (id: ${p.id}), ${p.width}x${p.height} at ${p.fps} fps.\nFolder: ${store.projectDir(p.id)}`);
});

tool('get_project', 'Describe a project: its tracks, every clip with id and times, its assets and caption settings. Call this before editing.', { project: projectArg }, async ({ project }) => {
  return text(m.describeProject(store.loadProject(store.resolveProjectId(project))));
}, { readOnlyHint: true });

tool('update_project', 'Change project settings: name, format (canvas size), fps or background colour. Clips keep their relative positions when the format changes.', {
  project: projectArg,
  name: z.string().optional(),
  format: z.enum(['9:16', '16:9', '1:1', '4:5']).optional(),
  fps: z.number().optional(),
  background: z.string().optional().describe('CSS colour.'),
}, async ({ project, name, format, fps, background }) => {
  const { p } = mutate(project, 'project settings', (p) => {
    if (name) p.name = name;
    if (format) m.setFormat(p, format);
    if (fps) p.fps = fps;
    if (background) p.background = background;
  });
  return text(`Project "${p.name}" is now ${p.width}x${p.height} at ${p.fps} fps, background ${p.background}.`);
});

tool('duplicate_project', 'Copy a project under a new name (for example before making a vertical version).', { project: projectArg, newName: z.string() }, async ({ project, newName }) => {
  const p = store.duplicateProject(store.resolveProjectId(project), newName);
  return text(`Created "${p.name}" (id: ${p.id}) as a copy.`);
});

tool('update_track', 'Rename, mute or hide a track.', {
  project: projectArg,
  track: z.string().describe('Track id, e.g. V1 or A2.'),
  name: z.string().optional(),
  muted: z.boolean().optional(),
  hidden: z.boolean().optional(),
}, async ({ project, track, name, muted, hidden }) => {
  mutate(project, 'track', (p) => {
    const t = m.getTrack(p, track);
    if (!t) throw new Error(`No track "${track}".`);
    if (name != null) t.name = name;
    if (muted != null) t.muted = muted;
    if (hidden != null) t.hidden = hidden;
  });
  return text(`Track ${track} updated.`);
});

// ---------- media ----------

tool('import_media', 'Add video, audio or image files from disk to the project so they can be placed on the timeline. Files are referenced where they are, not copied.', {
  project: projectArg,
  paths: z.array(z.string()).describe('Absolute file paths. A folder path imports the media files directly inside it.'),
}, async ({ project, paths }) => {
  const id = store.resolveProjectId(project);
  const files = [];
  for (const given of paths) {
    const p = resolvePath(given);
    if (fs.existsSync(p) && fs.statSync(p).isDirectory()) {
      for (const f of fs.readdirSync(p).sort()) if (/\.(mp4|mov|m4v|webm|mkv|avi|mp3|wav|m4a|aac|ogg|flac|png|jpe?g|webp|avif)$/i.test(f)) files.push(path.join(p, f));
    } else files.push(p);
  }
  if (!files.length) throw new Error('No media files found at those paths.');
  const assets = await media.importMedia(id, files);
  return text(`Imported ${assets.length} file(s):\n` + assets.map((a) => `- ${a.id} | ${a.type} | "${a.name}"${a.duration ? ` | ${r2(a.duration)}s` : ''}${a.width ? ` | ${a.width}x${a.height}` : ''}${a.type === 'video' ? (a.hasAudio ? ' | has audio' : ' | no audio') : ''}${a.proxy ? ' | converted for playback' : ''}`).join('\n'));
});

tool('look_at_media', 'See what is in a video or image asset: returns a grid of evenly spaced frames with their source timestamps. Use it to pick shots and in/out points.', {
  project: projectArg,
  asset: z.string().describe('Asset id.'),
  frames: z.number().min(1).max(16).default(8),
  from: z.number().optional().describe('Start of the stretch to look at, in source seconds.'),
  to: z.number().optional(),
}, async ({ project, asset, frames, from, to }) => {
  const id = store.resolveProjectId(project);
  const p = store.loadProject(id);
  const a = p.assets[asset];
  if (!a) throw new Error(`Unknown asset "${asset}".`);
  if (a.type === 'audio') throw new Error('That asset is audio only. Use transcribe to read it.');
  const sheet = await media.contactSheet(store.assetPath(id, a), a.type, a.duration, { frames, from: from ?? 0, to: to ?? null });
  const caption = a.type === 'image' ? `Image "${a.name}" (${a.width}x${a.height}).` : `"${a.name}" — frames left to right, top to bottom, at source seconds: ${sheet.times.join(', ')} (grid ${sheet.columns} wide).`;
  return { content: [{ type: 'text', text: caption }, { type: 'image', data: sheet.jpeg.toString('base64'), mimeType: 'image/jpeg' }] };
}, { readOnlyHint: true });

// ---------- clips ----------

const styleShape = z.object({
  fontFamily: z.enum(m.FONTS).optional(),
  fontWeight: z.number().optional(),
  fontSize: z.number().optional(),
  color: z.string().optional(),
  stroke: z.string().optional(),
  strokeWidth: z.number().optional(),
  shadow: z.boolean().optional(),
  background: z.string().optional().describe('Box colour behind the text.'),
  padding: z.number().optional(),
  radius: z.number().optional(),
  align: z.enum(['left', 'center', 'right']).optional(),
  maxWidth: z.number().optional().describe('Fraction of canvas width, default 0.88.'),
  uppercase: z.boolean().optional(),
  lineHeight: z.number().optional(),
  letterSpacing: z.number().optional(),
}).partial();

const motionShape = z.object({
  from: z.object({ x: z.number().optional(), y: z.number().optional(), scale: z.number().optional() }).optional(),
  to: z.object({ x: z.number().optional(), y: z.number().optional(), scale: z.number().optional() }).optional(),
  ease: z.enum(['inOut', 'linear']).optional(),
}).describe('Animate position/scale across the clip (Ken Burns, push-in, pan). Example slow zoom: {from:{scale:1},to:{scale:1.15}}.');

const clipProps = {
  start: z.union([z.number(), z.literal('end')]).optional().describe('Timeline second, or "end" (default) to append after the last clip of the track.'),
  duration: z.number().optional().describe('Seconds on the timeline. Default: rest of the source for video/audio, 4 for images, 3 for text.'),
  in: z.number().optional().describe('Where in the source file the clip begins (seconds).'),
  speed: z.number().optional(),
  volume: z.number().optional().describe('1 = original. Music under a voice is usually 0.1–0.2.'),
  muted: z.boolean().optional(),
  x: z.number().optional(),
  y: z.number().optional(),
  scale: z.number().optional(),
  rotation: z.number().optional(),
  opacity: z.number().optional(),
  fit: z.enum(['cover', 'contain']).optional().describe('cover fills the canvas (crops); contain shows the whole picture.'),
  radius: z.number().optional().describe('Rounded corners.'),
  fadeIn: z.number().optional().describe('Seconds; fades picture and sound.'),
  fadeOut: z.number().optional(),
  motion: motionShape.optional(),
  text: z.string().optional(),
  preset: z.enum(Object.keys(m.TEXT_PRESETS)).optional().describe('Text look to start from.'),
  style: styleShape.optional(),
  anim: z.enum(['none', 'fade', 'pop', 'slide-up', 'typewriter']).optional(),
  html: z.string().optional().describe('For type "graphic": HTML/CSS (and optional JS) drawn over the canvas. See server instructions.'),
  name: z.string().optional(),
};

tool('add_clips', 'Put clips on the timeline: media from assets, text, or HTML motion graphics. Several at once, in order.', {
  project: projectArg,
  clips: z.array(z.object({
    asset: z.string().optional().describe('Asset id for video/audio/image clips.'),
    type: z.enum(['text', 'graphic']).optional().describe('For clips without an asset.'),
    track: z.string().optional().describe('Default: V1 for video/images, V2 for text/graphics, A1 for audio.'),
    ...clipProps,
  })),
}, async ({ project, clips }) => {
  const { result } = mutate(project, 'add clips', (p) => clips.map((c) => {
    const { asset, track, ...rest } = c;
    if (!asset && !rest.type) throw new Error('Each clip needs an "asset" or a "type" (text or graphic).');
    return m.addClip(p, { ...rest, assetId: asset }, track);
  }));
  return text(`Added ${result.length} clip(s):\n` + result.map((c) => '- ' + clipLine(c)).join('\n'));
});

tool('update_clips', 'Change properties of existing clips (timing, position, volume, text, style, motion, track…). Only the given fields change.', {
  project: projectArg,
  updates: z.array(z.object({ id: z.string(), track: z.string().optional().describe('Move to another track.'), ...clipProps, start: z.number().optional(), motion: motionShape.nullable().optional() })),
}, async ({ project, updates }) => {
  const { result } = mutate(project, 'update clips', (p) => updates.map(({ id, ...patch }) => m.updateClip(p, id, patch)));
  return text(`Updated ${result.length} clip(s):\n` + result.map((c) => '- ' + clipLine(c)).join('\n'));
});

tool('remove_clips', 'Delete clips. With ripple, later clips on the same track move left to close the gap.', {
  project: projectArg,
  ids: z.array(z.string()),
  ripple: z.boolean().default(false),
}, async ({ project, ids, ripple }) => {
  const { result } = mutate(project, 'remove clips', (p) => m.removeClips(p, ids, { ripple }));
  return text(`Removed ${result.length} of ${ids.length} clip(s).`);
}, { destructiveHint: true });

tool('split_clip', 'Cut one clip in two at a timeline time.', { project: projectArg, id: z.string(), at: z.number() }, async ({ project, id, at }) => {
  const { result } = mutate(project, 'split clip', (p) => m.splitClip(p, id, at));
  return text(`Split into ${result.map(clipLine).join(' and ')}.`);
});

tool('cut_ranges', 'Remove time ranges from the timeline (silences, mistakes, anything unwanted). With ripple (default) everything after each cut moves left on all tracks, so picture, sound, text and captions stay in sync.', {
  project: projectArg,
  ranges: z.array(z.object({ start: z.number(), end: z.number() })),
  ripple: z.boolean().default(true),
  tracks: z.array(z.string()).optional().describe('Limit the cut to these tracks. Default: all tracks.'),
}, async ({ project, ranges, ripple, tracks }) => {
  const { p, result } = mutate(project, 'cut ranges', (p) => m.cutRanges(p, ranges, { ripple, trackIds: tracks || null }));
  return text(`Cut ${result.ranges.length} range(s), ${result.removed}s in total. The project is now ${m.projectDuration(p)}s long.`);
}, { destructiveHint: true });

tool('remove_silences', 'Find silent stretches in the spoken audio on the timeline and cut them out (ripple). Music tracks are left untouched by default.', {
  project: projectArg,
  minSilence: z.number().default(0.6).describe('Only silences at least this long (seconds) are cut.'),
  keep: z.number().default(0.15).describe('Breathing room left on each side of a cut (seconds).'),
  thresholdDb: z.number().default(-35).describe('Quieter than this counts as silence.'),
  leaveTracks: z.array(z.string()).default(['A2']).describe('Tracks that are neither analysed nor cut (music).'),
}, async ({ project, minSilence, keep, thresholdDb, leaveTracks }) => {
  const id = store.resolveProjectId(project);
  const p = store.loadProject(id);
  const silent = [];
  const active = [];
  const cache = new Map();
  for (const track of p.tracks) {
    if (leaveTracks.includes(track.id) || track.muted) continue;
    for (const c of track.clips) {
      const a = p.assets[c.assetId];
      if (!m.isMedia(c) || !a || c.muted || !(c.volume > 0) || (c.type === 'video' && !a.hasAudio)) continue;
      if (!cache.has(a.id)) cache.set(a.id, await media.detectSilences(store.assetPath(id, a), { thresholdDb, minSilence: Math.max(0.2, minSilence / 2) }));
      const speed = c.speed || 1;
      const srcA = c.in || 0;
      const srcB = srcA + c.duration * speed;
      let cursor = srcA;
      for (const s of cache.get(a.id)) {
        const s0 = Math.max(s.start, srcA);
        const s1 = Math.min(s.end, srcB);
        if (s1 <= s0) continue;
        if (s0 > cursor) active.push({ start: c.start + (cursor - srcA) / speed, end: c.start + (s0 - srcA) / speed });
        silent.push({ start: c.start + (s0 - srcA) / speed, end: c.start + (s1 - srcA) / speed });
        cursor = s1;
      }
      if (cursor < srcB) active.push({ start: c.start + (cursor - srcA) / speed, end: m.clipEnd(c) });
    }
  }
  // A stretch is cut only where nothing audible is playing on any analysed track.
  let ranges = m.mergeRanges(silent);
  for (const act of m.mergeRanges(active)) {
    ranges = ranges.flatMap((r) => {
      if (act.end <= r.start || act.start >= r.end) return [r];
      const out = [];
      if (act.start > r.start) out.push({ start: r.start, end: act.start });
      if (act.end < r.end) out.push({ start: act.end, end: r.end });
      return out;
    });
  }
  ranges = ranges.map((r) => ({ start: r.start + (r.start < 0.01 ? 0 : keep), end: r.end - keep })).filter((r) => r.end - r.start >= Math.max(0.05, minSilence - 2 * keep));
  if (!ranges.length) return text('No silences long enough to cut were found.');
  const tracks = p.tracks.map((t) => t.id).filter((t) => !leaveTracks.includes(t));
  const before = m.projectDuration(p);
  const { p: after, result } = mutate(id, 'remove silences', (q) => m.cutRanges(q, ranges, { ripple: true, trackIds: tracks }));
  return text(`Removed ${result.ranges.length} silence(s), ${result.removed}s in total (${before}s → ${m.projectDuration(after)}s).\nCut at (old timeline seconds): ${result.ranges.map((r) => `${r2(r.start)}–${r2(r.end)}`).join(', ')}`);
}, { destructiveHint: true });

// ---------- speech, captions ----------

tool('transcribe', 'Transcribe the speech of an asset with ElevenLabs (word-level timing). Needed for captions and for editing by transcript. Without "asset", transcribes every audible asset on the timeline that has no transcript yet.', {
  project: projectArg,
  asset: z.string().optional(),
  language: z.string().optional().describe('ISO code such as "el" or "en". Leave out to auto-detect.'),
}, async ({ project, asset, language }) => {
  const id = store.resolveProjectId(project);
  const p = store.loadProject(id);
  let targets = [];
  if (asset) targets = [asset];
  else {
    const used = new Set();
    for (const { track, clip } of m.allClips(p)) {
      const a = p.assets[clip.assetId];
      if (!a || !m.isMedia(clip) || a.transcript || used.has(a.id)) continue;
      if (clip.type === 'video' && !a.hasAudio) continue;
      if (track.id === 'A2' || /music/i.test(track.name)) continue;
      used.add(a.id);
    }
    targets = [...used];
  }
  if (!targets.length) return text('Nothing to transcribe: every spoken asset on the timeline already has a transcript.');
  const lines = [];
  for (const t of targets) {
    const a = await eleven.transcribeAsset(id, t, { languageCode: language });
    lines.push(`- ${a.id} "${a.name}": ${a.transcript.words.length} words (${a.transcript.language || 'language unknown'})`);
  }
  return text(`Transcribed:\n${lines.join('\n')}\n\nUse get_transcript to read it with timeline times.`);
});

tool('get_transcript', 'Read what is said on the timeline, with timeline times and pauses. Use it to find mistakes, false starts and silences, and to time text and graphics to the speech.', { project: projectArg }, async ({ project }) => {
  return text(m.describeTranscript(store.loadProject(store.resolveProjectId(project))));
}, { readOnlyHint: true });

tool('fix_transcript', 'Correct words the transcription got wrong (names, terms). Captions use the corrected words.', {
  project: projectArg,
  replacements: z.array(z.object({ from: z.string().describe('The wrong word as it appears.'), to: z.string().describe('The right word. Empty string removes the word.') })),
  asset: z.string().optional().describe('Limit to one asset.'),
}, async ({ project, replacements, asset }) => {
  let count = 0;
  mutate(project, 'fix transcript', (p) => {
    for (const a of Object.values(p.assets)) {
      if (!a.transcript || (asset && a.id !== asset)) continue;
      for (const { from, to } of replacements) {
        const strip = (s) => s.toLowerCase().replace(/[.,;:!?…«»"']/g, '');
        a.transcript.words = a.transcript.words.flatMap((w) => {
          if (strip(w.text) !== strip(from)) return [w];
          count++;
          if (!to) return [];
          const tail = (w.text.match(/[.,;:!?…»]+$/) || [''])[0];
          return [{ ...w, text: to + (/[.,;:!?…»]$/.test(to) ? '' : tail) }];
        });
      }
    }
  });
  return text(`Corrected ${count} word(s).`);
});

tool('set_captions', 'Switch captions on or off and style them. Captions come from the transcripts of the clips on the timeline.', {
  project: projectArg,
  enabled: z.boolean().optional(),
  preset: z.enum(Object.keys(m.CAPTION_PRESETS)).optional().describe(Object.entries(m.CAPTION_PRESET_NOTES).map(([k, v]) => `${k}: ${v}`).join('; ') + '.'),
  mode: z.enum(['highlight', 'plain', 'word', 'reveal']).optional().describe('highlight: whole line, spoken word lit; reveal: words appear as spoken; plain; word: one word at a time.'),
  highlightStyle: z.enum(['color', 'box']).optional().describe('color: the spoken word changes colour; box: it sits on a box of the highlight colour.'),
  wordPop: z.boolean().optional().describe('The spoken word grows briefly.'),
  shadow: z.boolean().optional(),
  y: z.number().optional().describe('Vertical position 0–1 (0.76 = lower third).'),
  fontSize: z.number().optional(),
  fontFamily: z.enum(m.FONTS).optional(),
  fontWeight: z.number().optional(),
  color: z.string().optional(),
  highlight: z.string().optional().describe('Colour of the word being spoken.'),
  stroke: z.string().optional(),
  strokeWidth: z.number().optional(),
  background: z.string().optional(),
  uppercase: z.boolean().optional(),
  maxWords: z.number().optional().describe('Words per caption line.'),
  maxChars: z.number().optional(),
}, async ({ project, preset, ...rest }) => {
  const { p } = mutate(project, 'captions', (p) => {
    if (preset) p.captions = { ...p.captions, highlightStyle: 'color', wordPop: false, shadow: false, background: '', ...m.CAPTION_PRESETS[preset], preset };
    for (const [k, v] of Object.entries(rest)) if (v !== undefined) p.captions[k] = v;
  });
  const words = m.timelineWords(p).length;
  return text(`Captions are ${p.captions.enabled ? 'on' : 'off'} (preset ${p.captions.preset}, ${p.captions.mode}). ${words ? `${words} words on the timeline.` : 'There is no transcript on the timeline yet, so nothing will show: run transcribe or generate_voiceover.'}`);
});

tool('rewrite_transcript', 'Replace what the transcript says between two timeline times with new text (fixes a whole phrase, not just single words). The new words share the old timing; captions and subtitles follow.', {
  project: projectArg,
  start: z.number().describe('Timeline seconds (from get_transcript).'),
  end: z.number(),
  text: z.string().describe('The corrected words. Empty removes them from the captions (the audio stays).'),
}, async ({ project, start, end, text: newText }) => {
  const { result: n } = mutate(project, 'rewrite transcript', (p) => m.rewriteWords(p, m.timelineWords(p).filter((w) => (w.start + w.end) / 2 >= start && (w.start + w.end) / 2 <= end), newText));
  return text(`Replaced the words between ${start}s and ${end}s with ${n} word(s).`);
});

// ---------- subtitle files ----------

tool('export_subtitles', 'Write the subtitles as an SRT or WebVTT file, or the transcript as plain text. They come from the transcripts on the timeline (they follow every cut), or from the Subtitles track when there is no transcript.', {
  project: projectArg,
  format: z.enum(['srt', 'vtt', 'txt']).default('srt'),
  output: z.string().optional().describe('Absolute path to write. Default: next to the exports, named after the project. Omit with preview: true to just read them.'),
  maxChars: z.number().optional().describe('Characters per subtitle line (default 42).'),
  lines: z.number().optional().describe('Lines per subtitle (default 2).'),
  times: z.boolean().optional().describe('txt only: put [m:ss] before each paragraph.'),
  preview: z.boolean().optional().describe('Return the text instead of writing a file.'),
}, async ({ project, format, output, maxChars, lines, times, preview }) => {
  const id = store.resolveProjectId(project);
  const body = subs.formatSubtitles(store.loadProject(id), format, { maxChars, lines, times });
  if (!body.replace(/WEBVTT/, '').trim()) return text('There are no subtitles yet: transcribe the clips (or generate a voiceover), or import an SRT.');
  if (preview) return text(body.length > 12000 ? body.slice(0, 12000) + '\n…' : body);
  const out = output || path.join(workspaceDir(), 'exports', `${id}.${format}`);
  if (!path.isAbsolute(out) || !new RegExp(`\\.${format}$`, 'i').test(out)) throw new Error(`output must be an absolute path ending in .${format}`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, body);
  return text(`Wrote ${out}`);
}, { readOnlyHint: false });

tool('import_subtitles', 'Put an SRT or WebVTT file on the timeline as editable text clips on a "Subtitles" track (S1, above everything). Use it for subtitles made elsewhere or translations. The person can then edit each line by hand.', {
  project: projectArg,
  path: z.string().optional().describe('Absolute path of the .srt or .vtt file.'),
  text: z.string().optional().describe('Or the SRT/VTT content itself (e.g. a translation you wrote).'),
  offset: z.number().optional().describe('Shift every subtitle by this many seconds.'),
  replace: z.boolean().default(true).describe('Clear the Subtitles track first.'),
  track: z.string().default('S1'),
}, async ({ project, path: file, text: body, offset, replace, track }) => {
  if (!file && !body) throw new Error('Give either path or text.');
  if (file && !/\.(srt|vtt)$/i.test(file)) throw new Error('The file should be .srt or .vtt.');
  const cues = subs.parseSubtitles(file ? fs.readFileSync(resolvePath(file), 'utf8') : body);
  const { result } = mutate(project, 'import subtitles', (p) => subs.importSubtitles(p, cues, { offset: offset || 0, replace, track }));
  return text(`Added ${result.count} subtitles on track ${result.track} (${r2(cues[0].start)}s to ${r2(cues[cues.length - 1].end)}s). If captions from a transcript are also on, both will show: switch one off with set_captions.`);
});

// ---------- whole videos from existing material ----------

tool('find_material', 'List the media, subtitle and text files in a folder (and its subfolders), to find a narration, its subtitles and pictures. Names with accents work in any Unicode form.', {
  folder: z.string().describe('Absolute folder path.'),
  match: z.string().optional().describe('Only files whose path contains this text (any case), e.g. a subject name.'),
  depth: z.number().min(0).max(6).default(3),
}, async ({ folder, match, depth }) => {
  const r = listMaterial(folder, { depth, match: match || '' });
  if (!r.files.length) return text(`No media, subtitle or text files${match ? ` matching "${match}"` : ''} in ${r.folder.normalize('NFC')}.`);
  const size = (b) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
  return text(`${r.files.length} file(s) in ${r.folder.normalize('NFC')}${r.truncated ? ' (first ones only; narrow with match)' : ''}:\n` + r.files.map((f) => `- ${f.name}  (${size(f.bytes)})`).join('\n') + '\n\nGive paths as folder + name; accents may be typed normally.');
}, { readOnlyHint: true });

tool('read_subtitles', 'Read an SRT/WebVTT file (with times) or a plain .txt script, to plan titles and labels before make_narrated_video.', {
  path: z.string().describe('Absolute path of a .srt, .vtt or .txt file.'),
}, async ({ path: given }) => {
  const file = resolvePath(given);
  if (!/\.(srt|vtt|txt)$/i.test(file)) throw new Error('Only .srt, .vtt or .txt files.');
  if (fs.statSync(file).size > 512 * 1024) throw new Error('That file is too big for a subtitle file.');
  const body = fs.readFileSync(file, 'utf8');
  if (/\.txt$/i.test(file)) return text(body);
  const cues = subs.parseSubtitles(body);
  return text(cues.map((c, i) => `${i + 1}. ${r2(c.start)}–${r2(c.end)}s  ${c.text.replace(/\n/g, ' / ')}`).join('\n'));
}, { readOnlyHint: true });

tool('list_looks', 'List the looks (styles) make_narrated_video can use: built-in ones and the person\'s saved ones (brand name, closing card).', {}, async () => {
  const saved = looks.savedLooks();
  return text(['Built-in:', ...Object.entries(BUILTIN_LOOKS).map(([n, l]) => '- ' + lookSummary(n, l)), '', 'Saved:', ...(Object.keys(saved).length ? Object.entries(saved).map(([n, l]) => '- ' + lookSummary(n, l)) : ['(none yet; save_look makes one)'])].join('\n'));
}, { readOnlyHint: true });

tool('save_look', 'Save a look (style) for make_narrated_video, starting from a built-in look and changing only what differs — typically the brand text and the default closing card. Stored in the workspace\'s looks folder.', {
  name: z.string().describe('Name for the look, e.g. the channel name.'),
  base: z.string().default('sea').describe('Look to start from: sea, studio or a saved one.'),
  description: z.string().optional(),
  brand: z.string().optional().describe('Small text shown the whole time in the top corner (channel or series name).'),
  endCard: z.object({ title: z.string().optional(), pill: z.string().optional(), url: z.string().optional() }).optional().describe('Default closing card texts.'),
  changes: z.record(z.string(), z.any()).optional().describe('Advanced: any other part of the look to override (same shape as the built-in look, e.g. {"labels":{"yellow":{"background":"#ffcc00"}}}).'),
}, async ({ name, base, description, brand, endCard, changes }) => {
  const look = { ...(changes || {}), base, ...(description ? { description } : {}) };
  if (brand != null) look.brand = { ...(look.brand || {}), text: brand };
  if (endCard) look.endCard = { ...(look.endCard || {}), default: endCard };
  const n = looks.saveLook(name, look);
  return text(`Saved look "${n}" (based on ${base}).`);
});

const fileOrAsset = (p, ref, what) => (p.assets[ref] ? null : (() => { const f = resolvePath(ref); if (!fs.existsSync(f)) throw new Error(`${what}: no asset id or file "${ref}".`); return f; })());

tool('make_narrated_video', 'Build a whole video in one step from a narration (audio), its subtitles (SRT) and pictures: background from a look, a picture per scene with a slow zoom, subtitles, keyword labels, a title, the subject\'s name and a closing card. Replaces the timeline of the project (a version is kept). Afterwards check it with render_frames; every part is an ordinary clip you can change.', {
  project: z.string().optional().describe('Existing project to build into (its timeline is replaced). Or give name + format for a new one.'),
  name: z.string().optional().describe('Name for a new project.'),
  format: z.enum(['9:16', '16:9', '1:1', '4:5']).default('9:16'),
  look: z.string().default('sea').describe('Look name (list_looks).'),
  narration: z.string().describe('Audio file path, or an asset id already in the project.'),
  subtitles: z.string().optional().describe('SRT/VTT file path, or the SRT text itself. Their times drive scenes and labels.'),
  photos: z.array(z.string()).min(1).describe('Picture file paths or asset ids, used in turn (cut-out PNGs with transparency look best on the sea look).'),
  scenes: z.array(z.object({ start: z.number(), end: z.number().optional(), photo: z.union([z.number(), z.string()]).optional().describe('Index into photos, or an asset id.') })).optional().describe('When each picture starts. Default: a new picture about every 5 s, on a subtitle.'),
  title: z.object({ text: z.string(), end: z.number().optional() }).optional().describe('Hook text at the very start.'),
  labels: z.array(z.object({ start: z.number(), end: z.number().optional(), text: z.string(), color: z.enum(['yellow', 'dark', 'red', 'white']).optional(), row: z.number().min(1).max(2).optional() })).optional().describe('Keyword labels at the top, timed to what is said (use subtitle times). Short: 2–5 words.'),
  subject: z.object({ text: z.string(), sub: z.string().optional(), latin: z.string().optional(), start: z.number(), end: z.number().optional(), subStart: z.number().optional() }).optional().describe('The subject\'s name shown big (e.g. when the narration says it), with a second line or a Latin name.'),
  endCard: z.object({ start: z.number().optional(), title: z.string().optional(), pill: z.string().optional(), url: z.string().optional() }).optional().describe('Closing card from this time; texts default to the look\'s. Pictures stop there.'),
}, async (a) => {
  const look = looks.getLook(a.look);
  let id;
  if (a.project) id = store.resolveProjectId(a.project);
  else if (a.name) id = store.createProject(a.name, a.format).id;
  else throw new Error('Give project, or name (and format) for a new project.');
  // Import what is not in the project yet.
  const before = store.loadProject(id);
  const narrFile = fileOrAsset(before, a.narration, 'narration');
  const photoFiles = a.photos.map((ph) => fileOrAsset(before, ph, 'photo'));
  const toImport = [...new Set([narrFile, ...photoFiles].filter(Boolean))];
  const imported = toImport.length ? await media.importMedia(id, toImport) : []; // one asset per path, in order
  const byFile = new Map(toImport.map((f, i) => [f, imported[i]?.id]));
  const idOf = (ref, file) => (file ? byFile.get(file) : ref);
  const voiceId = idOf(a.narration, narrFile);
  const photoIds = a.photos.map((ph, i) => idOf(ph, photoFiles[i]));
  if (!voiceId || photoIds.some((x) => !x)) throw new Error('Could not import all the files.');
  let cues = [];
  if (a.subtitles) {
    const isFile = !/-->/.test(a.subtitles);
    cues = subs.parseSubtitles(isFile ? fs.readFileSync(resolvePath(a.subtitles), 'utf8') : a.subtitles);
  }
  const { p, result } = mutate(id, 'make narrated video', (p) => {
    const voice = p.assets[voiceId];
    return buildNarratedVideo(p, {
      look, voice: { assetId: voiceId, duration: voice.duration || 0 }, cues, photos: photoIds,
      scenes: a.scenes, title: a.title, labels: a.labels, name: a.subject, endCard: a.endCard,
    });
  });
  const scenes = result.scenes.map((s) => `${r2(s.start)}–${r2(s.end)}s ${p.assets[s.asset]?.name}`).join('; ');
  return text(`Built "${p.name}" (id: ${p.id}): ${p.width}x${p.height}, ${r2(result.duration)}s, ${result.clips} clips, look "${a.look}".\nScenes: ${scenes}${result.endCard != null ? `\nClosing card from ${r2(result.endCard)}s.` : ''}\n${cues.length} subtitles${cues.length ? ` (first: "${cues[0].text}")` : ''}.${result.warnings.length ? `\nNote: ${result.warnings.join(' ')}` : ''}\n\nNext: render_frames at a few moments (title, a label, the name, the closing card), fix anything off, then export_video.`);
});

// ---------- project files ----------

tool('save_project_file', 'Save a copy of a project as one .montaz file (a ZIP with the timeline, the media and the history), to back it up or move it to another computer. The project itself does not change.', {
  project: projectArg,
  output: z.string().describe('Absolute path of the .montaz file to write.'),
  includeMedia: z.boolean().default(true).describe('false: a small file that only works on this computer (media stay where they are).'),
}, async ({ project, output, includeMedia }) => {
  if (!path.isAbsolute(output)) throw new Error('output must be an absolute path.');
  const r = await bundle.saveBundle(store.resolveProjectId(project), output, { includeMedia });
  return text(`Saved ${r.file} (${(r.bytes / 1048576).toFixed(1)} MB, ${r.mediaFiles} media file(s)).`);
});

tool('open_project_file', 'Open a .montaz file, a project folder or a project.json from anywhere. It is copied into the workspace as a new project (the file itself is not changed).', {
  path: z.string().describe('Absolute path.'),
}, async ({ path: file }) => {
  const p = await bundle.openAny(resolvePath(file));
  const missing = Object.values(p.assets).filter((a) => a.missing).length;
  return text(`Opened as project "${p.name}" (id ${p.id}).${missing ? ` ${missing} media file(s) are missing; import them again or open the version saved with media.` : ''}\n\n${m.describeProject(p)}`);
});

tool('duplicate_clips', 'Copy clips; each copy goes right after its original on the same track.', {
  project: projectArg,
  ids: z.array(z.string()).min(1),
}, async ({ project, ids }) => {
  const { result } = mutate(project, 'duplicate', (p) => m.duplicateClips(p, ids));
  return text(`Copied: ${result.map(clipLine).join('; ')}`);
});

// ---------- ElevenLabs ----------

tool('list_voices', 'List the ElevenLabs voices available in the user\'s account.', { search: z.string().optional() }, async ({ search }) => {
  const voices = await eleven.listVoices(search || '');
  if (!voices.length) return text('No voices found.');
  return text(voices.map((v) => `- ${v.name} — id ${v.id}${v.language ? ` — ${v.language}` : ''}${v.description ? ` — ${v.description}` : ''} (${v.category})`).join('\n'));
}, { readOnlyHint: true });

tool('generate_voiceover', 'Create a voiceover from text with ElevenLabs and place it on the timeline. It comes with word timings, so captions work at once. Uses the user\'s ElevenLabs credits.', {
  project: projectArg,
  text: z.string().describe('What the voice says. Write it in the language it should be spoken in.'),
  voiceId: z.string().optional().describe('From list_voices. Omit to use the default voice set in Montaz.'),
  model: z.string().optional().describe('ElevenLabs model id, e.g. eleven_multilingual_v2 (default), eleven_v3, eleven_v4 or eleven_flash_v2_5.'),
  language: z.string().optional().describe('ISO code, e.g. "el".'),
  speed: z.number().optional().describe('0.7–1.2.'),
  stability: z.number().optional(),
  start: z.union([z.number(), z.literal('end')]).default('end'),
  track: z.string().default('A1'),
  name: z.string().optional().describe('File name for the audio.'),
}, async ({ project, text: script, voiceId, model, language, speed, stability, start, track, name }) => {
  const id = store.resolveProjectId(project);
  const asset = await eleven.generateVoiceover(id, { text: script, voiceId, modelId: model, languageCode: language, speed, stability, name });
  const { p, result: clip } = mutate(id, 'voiceover', (p) => m.addClip(p, { assetId: asset.id, start }, track));
  const lines = m.describeTranscript({ ...p, tracks: [{ id: 'x', kind: 'audio', clips: [clip] }] });
  return text(`Voiceover created: asset ${asset.id}, ${r2(asset.duration)}s, placed as clip ${clipLine(clip)} on ${track}.\n\nTiming on the timeline:\n${lines}`);
});

tool('generate_sound', 'Create a sound effect or a music bed with ElevenLabs and (by default) place it on the timeline. Uses the user\'s ElevenLabs credits.', {
  project: projectArg,
  kind: z.enum(['sfx', 'music']),
  prompt: z.string().describe('Describe the sound, e.g. "gentle waves on a pebble beach" or "calm Mediterranean acoustic guitar, hopeful".'),
  duration: z.number().optional().describe('Seconds (sfx up to 30, music 3–600).'),
  start: z.union([z.number(), z.literal('end')]).default(0),
  track: z.string().optional().describe('Default A2 for music, A3 for effects.'),
  volume: z.number().optional().describe('Default 0.15 for music, 0.8 for effects.'),
  place: z.boolean().default(true),
}, async ({ project, kind, prompt, duration, start, track, volume, place }) => {
  const id = store.resolveProjectId(project);
  const asset = await eleven.generateSound(id, { kind, prompt, duration });
  if (!place) return text(`Created asset ${asset.id} (${r2(asset.duration)}s). Not placed on the timeline.`);
  const { result: clip } = mutate(id, kind, (p) => m.addClip(p, { assetId: asset.id, start, volume: volume ?? (kind === 'music' ? 0.15 : 0.8), fadeOut: kind === 'music' ? 1.5 : undefined }, track || (kind === 'music' ? 'A2' : 'A3')));
  return text(`Created asset ${asset.id} (${r2(asset.duration)}s) and placed it as clip ${clipLine(clip)}.`);
});

// ---------- seeing and exporting ----------

tool('render_frames', 'See the edited video: renders still frames of the timeline at the given times, exactly as the export will look (captions, text and graphics included). Use it to check your work.', {
  project: projectArg,
  times: z.array(z.number()).min(1).max(8).describe('Timeline seconds.'),
}, async ({ project, times }) => {
  const id = store.resolveProjectId(project);
  const frames = await jobs.renderFrames(id, times, { maxSize: 768 });
  const content = [];
  frames.forEach((f, i) => {
    content.push({ type: 'text', text: `Frame at ${times[i]}s:` });
    content.push({ type: 'image', data: f.toString('base64'), mimeType: 'image/jpeg' });
  });
  return { content };
}, { readOnlyHint: true });

const exportJobs = new Map();
const describeJob = (st) => {
  if (st.state === 'done') return `Export finished: ${st.output}\n${st.width}x${st.height}, ${r2(st.duration)}s, ${(st.bytes / 1048576).toFixed(1)} MB, rendered in ${st.seconds}s.`;
  if (st.state === 'error') return `Export failed: ${st.error}`;
  if (st.state === 'cancelled') return 'Export was cancelled.';
  return `Export ${st.id} is ${st.state}: ${Math.round((st.progress || 0) * 100)}%${st.eta != null ? `, about ${st.eta}s left` : ''}. Call export_status with jobId "${st.id}" to follow it.`;
};

tool('export_video', 'Render the project to an MP4 file. Returns when finished, or after about 45 seconds with a job id to follow with export_status.', {
  project: projectArg,
  output: z.string().optional().describe('Absolute path of the .mp4 to write. Default: the workspace\'s exports folder.'),
  quality: z.enum(['draft', 'standard', 'high']).default('standard').describe('draft: half size and fast, for a quick look.'),
  subtitles: z.boolean().default(false).describe('Also write an .srt with the same name next to the video (for YouTube and players).'),
}, async ({ project, output, quality, subtitles }) => {
  const id = store.resolveProjectId(project);
  const p = store.loadProject(id);
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const out = output || path.join(workspaceDir(), 'exports', `${id}-${stamp}${quality === 'draft' ? '-draft' : ''}.mp4`);
  if (!/\.mp4$/i.test(out) || !path.isAbsolute(out)) throw new Error('output must be an absolute path ending in .mp4');
  if (subtitles) {
    const srt = subs.formatSubtitles(p, 'srt');
    if (srt.trim()) {
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out.replace(/\.mp4$/i, '.srt'), srt);
    }
  }
  const q = { draft: { crf: 26, preset: 'veryfast', scale: 0.5 }, standard: { crf: 19, preset: 'medium' }, high: { crf: 16, preset: 'slow' } }[quality];
  const { id: jobId, done } = jobs.startJob({ type: 'video', projectId: id, output: out, fps: p.fps, ...q });
  exportJobs.set(jobId, done);
  return text(describeJob(await jobs.waitJob(jobId, done, 45)));
});

tool('export_status', 'Follow a running export.', { jobId: z.string(), wait: z.number().default(40).describe('Seconds to wait for it to finish before answering.') }, async ({ jobId, wait }) => {
  return text(describeJob(await jobs.waitJob(jobId, exportJobs.get(jobId) || null, Math.min(55, wait))));
}, { readOnlyHint: true });

// ---------- versions ----------

tool('list_versions', 'List saved versions of a project (most recent first). A version is the state just before a change.', { project: projectArg }, async ({ project }) => {
  const v = store.listVersions(store.resolveProjectId(project)).slice(0, 30);
  if (!v.length) return text('No versions yet.');
  return text(v.map((x) => `- ${x.id} — ${x.time.slice(0, 19).replace('T', ' ')} — ${x.source === 'ai' ? 'AI' : 'user'} — ${x.label}`).join('\n'));
}, { readOnlyHint: true });

tool('restore_version', 'Go back to a saved version (undo). The current state is kept as a version too, so this can itself be undone.', { project: projectArg, versionId: z.string() }, async ({ project, versionId }) => {
  const p = store.restoreVersion(store.resolveProjectId(project), versionId);
  return text(`Restored. The project is ${m.projectDuration(p)}s long again.\n\n${m.describeProject(p)}`);
});

await server.connect(new StdioServerTransport());
