#!/usr/bin/env node
// Montaz MCP server: lets Claude (or any MCP-capable AI app) edit Montaz projects.
// It works on the project files directly, so the Montaz window does not have to be open;
// if it is open, every change shows up there live.
import fs from 'node:fs';
import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { APP_ROOT, readConfig, workspaceDir } from '../core/config.mjs';
import * as store from '../core/project.mjs';
import * as media from '../core/media.mjs';
import { isLottieFile } from '../core/lottie.mjs';
import * as eleven from '../core/elevenlabs.mjs';
import * as jobs from '../core/render-client.mjs';
import * as m from '../shared/model.js';
import * as subs from '../shared/subtitles.js';
import { pieceList } from '../shared/graphics.js';
import { problemText } from '../shared/graphics-draw.js';
import * as bundle from '../core/bundle.mjs';
import * as looks from '../core/looks.mjs';
import { listMaterial, localTime, placeAndRest, resolvePath } from '../core/paths.mjs';
import { BUILTIN_LOOKS, lookSummary } from '../shared/looks.js';
import { buildNarratedVideo } from '../shared/recipes.js';
import { buildStory } from '../shared/story.js';
import { describeIssues, layoutIssues, layoutTimes } from '../shared/layout.js';
import * as stories from '../core/stories.mjs';
import { mapFontCss } from '../core/fontdata.mjs';
import { DRAW_KINDS, needsFonts } from '../shared/gfx.js';
import { checkVoice } from '../core/voicecheck.mjs';
import * as clean from '../core/audioclean.mjs';
import * as whisper from '../core/whisper.mjs';
import { GRADE } from '../shared/colour.js';
import { RAMP_MAX, RAMP_MIN, localAt, rampMoment, sourceAt } from '../shared/speed.js';
import { keyLocal, zoomKeys } from '../shared/motion.js';
import { findMoments } from '../core/moments.mjs';
import { listenedTo, momentsOf } from '../shared/moments.js';
import { smoothClips } from '../core/smooth.mjs';
import { repairClips } from '../core/repair.mjs';
import { matchColour, offLook } from '../core/colourmatch.mjs';
import { CLEAN_IDS, CLEAN_PRESETS } from '../shared/clean.js';
import * as deliver from '../core/deliver.mjs';
import { layoutVoice, spoken } from '../core/translate.mjs';
import * as presence from '../core/presence.mjs';
import * as machine from '../core/machine.mjs';
import * as kinds from '../core/kinds.mjs';
import * as footage from '../core/survey.mjs';
import { clock, contactSheet, fromJpegs, layOut } from '../core/sheet.mjs';
import { KINDS } from '../shared/kinds.js';
import { orderOf } from '../shared/request.js';
import { checkTimeline, describeFindings, isHeard, shotsOf } from '../shared/check.js';
import { lookAtFilm, tellFilm } from '../core/filmcheck.mjs';
import { SEABEDS } from '../shared/looks.js';

// The first 512 characters must be enough by themselves: some AI apps read no further.
const INSTRUCTIONS = `Montaz is a video editor you operate through these tools; a project is a timeline of tracks and clips. A new video from somebody's footage: call start_video first (it knows what a hunting, family, travel… film needs, what this person likes, their computer and their folder), then survey_footage, create_project, import_media, add_clips, check_video, render_frames, export_video. Rarer tools (speech, colour, speed, subtitles, voiceover, undo…) run through "more"; more → guide tells how to use them well.

Conventions
- Times in seconds on the timeline; "in" is the offset into the source file.
- x,y: the clip's centre as a fraction of the canvas (0.5,0.5 centre; y=0 top). scale 1 fills the canvas. fontSize is in 1/1080 of the shorter side.
- Tracks: V1 main picture, V2+ overlays (higher = on top); A1 voice, A2 music. Unknown track ids are created.
- "project": id or name; omit it for the most recently changed project.

How to work
1. get_project first; never guess ids. The person may be editing in the Montaz window too: get_project again before big changes, and build on what they changed.
2. You cannot see or hear files: survey_footage for a folder, look_at_media for one file, more → transcribe / get_transcript for speech. After changes, render_frames with sheet:true (all moments in one picture).
3. Batch: add_clips / update_clips take many items. "word" starts a clip when a word is spoken. Text "preset" takes the project's styles (label, headline, name…). Clips of one group (an end card) move together.
4. Speech: cut with more → cut_ranges (keeps everything in sync) or remove_silences; captions come from transcripts: more → set_captions.
5. A "graphic" clip is a ready "piece" (label, title, end card, counter, chart, route map, arrow…: guide graphics) or your own "html": a transparent frame of the canvas' size, vw/vh units, CSS animations with fill-mode both, or window.onFrame = (t, duration) => {}. No timers or requestAnimationFrame.
6. check_video before you show or export; export_video renders the MP4, export_status follows it.
7. Every change is a version marked "AI" (more → restore_version undoes it). Tell the person what you changed, in their language and plain words.`;

const { version } = JSON.parse(fs.readFileSync(path.join(APP_ROOT, 'package.json'), 'utf8'));
const server = new McpServer({ name: 'montaz', version }, { instructions: INSTRUCTIONS });

const text = (s) => ({ content: [{ type: 'text', text: String(s) }] });
const r2 = (n) => Math.round(n * 100) / 100;
const projectArg = z.string().optional().describe('Id or name; default: the last changed.');

// The tools every message carries in full. The others are reached through "more" (one line each in its description,
// their parameters on request), which keeps each message small. MONTAZ_ALL_TOOLS=1 lists every tool in full.
const CORE = new Set(['start_video', 'survey_footage', 'list_projects', 'create_project', 'get_project', 'import_media', 'look_at_media', 'add_clips', 'update_clips', 'remove_clips', 'check_video', 'render_frames', 'export_video', 'export_status']);
const ALL_TOOLS = process.env.MONTAZ_ALL_TOOLS === '1';
const extra = new Map();

/** The numbers that the files of a project have in survey_footage: asset id → "A17". */
function numbersIn(p) {
  const assets = Object.values(p.assets);
  const numbers = footage.numbersOf(assets.map((a) => store.sourceFile(p.id, a)));
  return new Map(assets.map((a, i) => [a.id, numbers[i]]).filter(([, n]) => n));
}

/** Files named by their number get the id they have in the project; one that is not in it yet stays as it is. */
function withIds(args) {
  let ids = null;
  const idOf = (x) => {
    if (!footage.isNumber(x)) return x;
    try {
      ids ||= new Map([...numbersIn(store.loadProject(store.resolveProjectId(args.project)))].map(([id, n]) => [n, id]));
    } catch {
      return x; // the tool says what is wrong
    }
    return ids.get(String(x).trim().replace('#', '').toUpperCase()) ?? x;
  };
  const walk = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => {
    if ((k === 'asset' || k === 'assetId') && typeof v === 'string') return [k, idOf(v)];
    if (k === 'ids' && Array.isArray(v)) return [k, v.map(idOf)];
    if ((k === 'clips' || k === 'updates') && Array.isArray(v)) return [k, v.map((x) => (x && typeof x === 'object' ? walk(x) : x))];
    return [k, v];
  }));
  return walk(args || {});
}

function tool(name, description, shape, handler, annotations = {}) {
  const run = async (args, ex) => {
    presence.touch(name);
    try {
      return await handler(withIds(args), ex);
    } catch (e) {
      const why = e?.message || String(e);
      const number = /(?:Unknown|No clip|no asset)[^"]*"(#?[A-Z]{1,2}\d{1,4})"/i.exec(why)?.[1];
      return { isError: true, content: [{ type: 'text', text: number && footage.isFile(number) ? `${why} ${number} is a file of survey_footage that is not in this project yet: import_media takes the number.` : why }] };
    }
  };
  if (ALL_TOOLS || CORE.has(name)) server.registerTool(name, { description, inputSchema: shape, annotations }, run);
  else extra.set(name, { description, shape, run });
}

/** A tool's parameters in a few lines: name, type, required or default, and the description; the fields of objects under them. */
function paramsText(name, t) {
  const js = z.toJSONSchema(z.object(t.shape), { io: 'input', unrepresentable: 'any' });
  const typeOf = (p) => (p.enum ? p.enum.map((v) => JSON.stringify(v)).join('|') : p.anyOf ? p.anyOf.map(typeOf).join('|') : p.type === 'array' ? `${typeOf(p.items || {})}[]` : p.type === 'object' && p.properties ? `{${Object.keys(p.properties).join(', ')}}` : p.type || 'any');
  const lines = (o, deep) => Object.entries(o.properties || {}).flatMap(([k, p]) => {
    const inside = [p, p.items].find((x) => x?.type === 'object' && x.properties);
    const more = inside && deep < 3 && Object.values(inside.properties).some((x) => x.description || x.default !== undefined || x.enum || x.type === 'object') ? lines(inside, deep + 1) : [];
    return [`${'  '.repeat(deep)}- ${k}${o.required?.includes(k) ? '' : '?'}: ${more.length ? (p === inside ? 'object' : 'object[]') : typeOf(p)}${p.default !== undefined ? ` = ${JSON.stringify(p.default)}` : ''}${p.description ? ' — ' + p.description : ''}`, ...more];
  });
  return `${name}: ${t.description}\nargs:\n${lines(js, 0).join('\n') || '(none: use {})'}`;
}

/** Load → change → save as an AI version. */
function mutate(ref, label, fn) {
  const id = store.resolveProjectId(ref);
  const p = store.loadProject(id);
  const result = fn(p);
  store.saveProject(p, { source: 'ai', label });
  return { p, result };
}

/** The time a word is spoken in a project (transcripts, else its word list from subtitles or a story). */
function atWord(p, word, after = 0) {
  const words = m.spokenWords(p);
  if (!words.length) throw new Error('This project has no word timings (no transcript, subtitles or story). Give start instead of word.');
  const t = m.wordTime(words, word, after);
  if (t == null) throw new Error(`"${word}" is not spoken${after ? ` after ${after}s` : ''}.`);
  return t;
}

const clipLine = (c) => `${c.id} (${c.type}) ${c.start}→${r2(m.clipEnd(c))}s`;
/** Clips in a line each, with what they show: the file's number (or name) and second, or the text. */
function clipLines(p, clips) {
  const numbers = numbersIn(p);
  const what = (c) => (c.type === 'text' ? JSON.stringify(c.text.length > 40 ? c.text.slice(0, 40) + '…' : c.text) : c.piece ? `${c.piece.id}${c.piece.title ? ` ${JSON.stringify(c.piece.title)}` : ''}` : c.assetId ? `${numbers.get(c.assetId) || p.assets[c.assetId]?.name}${m.isMedia(c) ? ` from ${r2(c.in || 0)}` : ''}` : '');
  return clips.map((c) => `- ${clipLine(c)} ${what(c)}`.trimEnd()).join('\n');
}
const rippleArg = z.union([z.boolean(), z.literal('all')]);
/** Clips of other tracks from a second on, which did not move with the picture: told, so that titles and sounds are not forgotten. */
function leftBehind(p, track, from) {
  const later = p.tracks.filter((t) => t !== track).map((t) => [t.id, t.clips.filter((c) => c.start >= from - 0.001).length]).filter(([, n]) => n);
  return later.length ? ` Not moved: later clips on ${later.map(([t, n]) => `${t} (${n})`).join(', ')}; ripple "all" takes them along.` : '';
}

// ---------- beginning a video ----------

/** The survey of a folder, or null while its files are still being asked (many files, a slow disk): it goes on meanwhile. */
const asking = new Map();
async function surveyOf(place, ms = 40000) {
  const at = resolvePath(place);
  if (!asking.has(at)) asking.set(at, footage.survey(at).finally(() => asking.delete(at)));
  let timer;
  const late = new Promise((ok) => (timer = setTimeout(ok, ms, null)));
  return Promise.race([asking.get(at), late]).finally(() => clearTimeout(timer));
}
const STILL = 'Its files are still being counted (many, or a slow disk): call survey_footage for it in half a minute.';
let lastFolder = '';
const told = new Set(); // folders whose overview was given in this conversation

tool('start_video', 'Begin a video: call this first when somebody wants one made from their footage or pictures. Answers with how that kind of video is made, what this person likes, how strong and how busy the computer is, and what is in their folder, so that they need not explain it. With nothing given: what they prepared in the Montaz window, else the kinds to choose from.', {
  kind: z.string().optional().describe(`${KINDS.map((k) => k.id).join(', ')}, a kind of their own, or the words they used.`),
  footage: z.array(z.string()).optional().describe('Folders or files with their material (absolute paths).'),
}, async ({ kind, footage: given }) => {
  // What the person prepared in the window counts when nothing else was said, or the same kind without a folder (/hunting).
  const waiting = given?.length ? null : kinds.readRequest();
  const request = waiting && (!kind || kinds.whichKind(kind)?.id === kinds.whichKind(waiting.kind)?.id) ? waiting : null;
  const which = kinds.whichKind(kind || request?.kind);
  const parts = (given || []).map(placeAndRest); // the folder and the wish behind it, when they came as one
  const places = given?.length ? parts.map((x) => x.at) : request?.footage || [];
  const behind = parts.filter((x) => x.rest).map((x) => `"${x.rest}"`).join(', ');
  const minutes = request && Math.max(1, Math.round((Date.now() - request.time) / 60000));
  const said = request ? `They prepared this in the Montaz window ${minutes} min ago${minutes > 90 ? ' (if they mean another video, leave it aside)' : ''}. Do not ask again what it settles.\n${request.wishes || '(no wishes written)'}` : '';
  const folders = [...new Set(places.map((x) => {
    const at = resolvePath(x);
    return fs.existsSync(at) && !fs.statSync(at).isDirectory() ? path.dirname(at) : at;
  }))];
  const mute = []; // for each folder: no sound at all?
  const looked = await Promise.all(folders.map(async (f, i) => {
    const s = await surveyOf(f).catch((e) => e);
    mute[i] = !!s?.worth && footage.silent(s);
    if (s instanceof Error) return `${f}: ${s.message}`;
    lastFolder = f;
    if (!s) return `${f}: ${STILL}`;
    told.add(s.folder);
    const pages = footage.pagesOf(s.worth).length;
    return `${footage.overview(s)}${pages ? `\nNext: survey_footage {"folder": ${JSON.stringify(s.folder)}} shows them in ${pages} picture sheet${pages > 1 ? 's (page 1, 2, …)' : ''}.` : ''}`;
  }));
  const brief = kinds.briefOf(which, { silent: mute.length > 0 && mute.every(Boolean) });
  const rarer = [...extra.keys()].filter((n) => n !== 'guide' && new RegExp(`\\b${n}\\b`).test(brief));
  return text([
    brief,
    rarer.length > 1 && `The rarer tools named above, read in one call: more {"tool": "${rarer.join(', ')}"}`,
    !which && `${kind ? `"${kind}" is none of the kinds Montaz knows.` : 'Which kind of video?'} If one of these fits what they want, call start_video again with it; else go on without.\n${kinds.kindList()}`,
    said,
    behind && `Behind the folder they wrote ${behind}: that is their wish.`,
    `This computer\n${machine.describe(await machine.look())}`,
    looked.length ? `Their footage\n${looked.join('\n\n')}` : 'Their footage: not named yet. Ask for the folder (or use the files of an open project: get_project).',
  ].filter(Boolean).join('\n\n'));
}, { readOnlyHint: true });

tool('survey_footage', 'See a whole folder of footage at once, before choosing: picture sheets with about 20 files each, every picture with its second, and for each file its date, length, size, camera, and whether it is dark, shaky, silent, a copy of another, already edited or only online. Every file has a number (A17) that stays the same and that import_media takes as a path. "closer" shows some files large, to choose the seconds. Nothing is imported or changed.', {
  folder: z.string().optional().describe('Absolute path; default: the last one looked at.'),
  page: z.number().int().min(1).default(1),
  only: z.string().optional().describe('Only files whose date begins with this, or whose number or path has it: "2025-10", "A12", "beach"; "all": copies and pieces too.'),
  closer: z.array(z.string()).min(1).max(10).optional().describe('Numbers of files to see closer: up to 3 large (15 pictures each), 4 to 10 side by side (12 smaller ones each: the way to choose the seconds from many files).'),
  from: z.number().optional().describe('With closer: from this second of the file…'),
  to: z.number().optional().describe('…to this one.'),
}, async ({ folder, page, only, closer, from, to }) => {
  if (closer) {
    const stretch = { from: from ?? 0, to: to ?? null };
    const line = (c) => footage.lineOf({ number: c.number, facts: c.facts, inside: path.basename(c.file) });
    const image = (jpeg) => ({ type: 'image', data: jpeg.toString('base64'), mimeType: 'image/jpeg' });
    if (closer.length > 3) {
      const { files, sheets } = await footage.strips(closer, stretch);
      return { content: [{ type: 'text', text: files.map((c) => (c.error ? `${c.number}: ${c.error}` : line(c))).join('\n') }, ...sheets.map(image)] };
    }
    const all = await Promise.all(closer.map((number) => footage.closer(number, stretch)));
    return { content: all.flatMap((c) => [{ type: 'text', text: `${line(c)}${c.times.length > 1 ? `\nPictures at ${c.times.join(', ')} s:` : ''}` }, image(c.jpeg)]) };
  }
  const place = folder || lastFolder;
  if (!place) throw new Error('Which folder?');
  const s = await surveyOf(place);
  lastFolder = resolvePath(place);
  if (!s) return text(STILL);
  const has = String(only || '').toLowerCase();
  const list = !has ? s.worth : has === 'all' ? s.list : s.list.filter((x) => (footage.isNumber(has) ? x.number.toLowerCase() === has.replace('#', '') : (x.facts.date || '').startsWith(has) || x.inside.toLowerCase().includes(has)));
  const pages = footage.pagesOf(list);
  if (!pages.length) return text(`${footage.overview(s)}\n\nNo videos or pictures to show${has ? ` for "${only}"` : ''}.${list.length ? `\n${list.slice(0, 100).map((x) => footage.lineOf(x, s)).join('\n')}` : ''}`);
  if (page > pages.length) throw new Error(`There ${pages.length > 1 ? `are ${pages.length} pages` : 'is 1 page'}.`);
  const shown = pages[page - 1];
  const late = await footage.ready(s, shown.map((q) => q.x));
  const sheet = await footage.sheetOf(shown);
  const rest = footage.toGo(s);
  return { content: [
    { type: 'text', text: [
      page === 1 && !has && !told.has(s.folder) && `${footage.overview(s)}\n`,
      `Page ${page} of ${pages.length}${late ? ` (${late} of its files are still being looked into: ask again for them)` : ''}. number, length, size + frames a second, date, camera · remarks | file`,
      ...shown.map((q) => footage.lineOf(q.x, s)),
      rest && !late && `(${rest} files of other pages are being looked into meanwhile; more copies may be found.)`,
    ].filter(Boolean).join('\n') },
    { type: 'image', data: sheet.jpeg.toString('base64'), mimeType: 'image/jpeg' },
  ] };
}, { readOnlyHint: true });

tool('remember', 'Keep what this person likes in their videos, for next time: start_video tells it at the beginning of every such video. For lasting tastes they told you ("no loud music", "up to ten minutes"), not for things about one video. Kept only on this computer; they can read and change it in the Montaz window. Tell them what you kept.', {
  kind: z.string().describe('Which videos: a kind (hunting, family…), "all", or a new name for a kind of their own.'),
  note: z.string().describe('One short sentence, in their language.'),
  instead: z.boolean().default(false).describe('Replace all notes of that kind by this text (after reading them with start_video).'),
}, async ({ kind, note, instead }) => {
  const which = kind === kinds.ALL ? { id: kinds.ALL, name: 'every video' } : kinds.whichKind(kind);
  const id = which?.id ?? kinds.newKind(kind);
  if (instead) kinds.setNotes(id, note);
  else kinds.addNote(id, note);
  return text(`Kept for ${which?.name ?? `"${kind}", a new kind`}. Its notes now:\n${kinds.notesOf(id) || '(none)'}`);
});

// ---------- projects ----------

tool('list_projects', 'List all Montaz projects, most recently changed first.', {}, async () => {
  const all = store.listProjects();
  if (!all.length) return text(`No projects yet in ${workspaceDir()}. Use create_project.`);
  return text(all.map((p) => `- "${p.name}" (id: ${p.id}) — ${p.width}x${p.height}, ${p.duration}s, changed ${localTime(new Date(p.modified)).slice(0, 16).replace('T', ' ')}`).join('\n') + `\n\nWorkspace: ${workspaceDir()}`);
}, { readOnlyHint: true });

tool('create_project', 'Create a new, empty project.', {
  name: z.string(),
  format: z.enum(['9:16', '16:9', '1:1', '4:5']).default('9:16').describe('What it is for, else the shape of the footage: 9:16 for Reels/TikTok/Shorts, 16:9 for YouTube and TV.'),
  fps: z.number().default(30),
}, async ({ name, format, fps }) => {
  const p = store.createProject(name, format, fps);
  return text(`Created project "${p.name}" (id: ${p.id}), ${p.width}x${p.height} at ${p.fps} fps.\nFolder: ${store.projectDir(p.id)}`);
});

tool('get_project', 'Describe a project: its tracks, every clip with id and times, its assets and caption settings. Call this before editing.', {
  project: projectArg,
  from: z.number().optional().describe('Only from this second on: for a long film…'),
  to: z.number().optional().describe('…to this one.'),
}, async ({ project, from, to }) => {
  const p = store.loadProject(store.resolveProjectId(project));
  return text(m.describeProject(p, { from: from ?? null, to: to ?? null, numbers: numbersIn(p) }));
}, { readOnlyHint: true });

tool('update_project', 'Change project settings: name, format (canvas size), fps, background colour or loudness. Clips keep their relative positions when the format changes.', {
  project: projectArg,
  name: z.string().optional(),
  format: z.enum(['9:16', '16:9', '1:1', '4:5']).optional(),
  fps: z.number().optional(),
  background: z.string().optional().describe('CSS colour.'),
  loudness: z.number().min(-40).max(-5).nullable().optional().describe('Even out the loudness of the whole sound on export, in LUFS: -14 for YouTube and phones, -16 for calm films; null: leave it as it is.'),
}, async ({ project, name, format, fps, background, loudness }) => {
  const { p } = mutate(project, 'project settings', (p) => {
    if (name) p.name = name;
    if (format) m.setFormat(p, format);
    if (fps) p.fps = fps;
    if (background) p.background = background;
    if (loudness !== undefined) p.loudness = loudness;
  });
  return text(`Project "${p.name}" is now ${p.width}x${p.height} at ${p.fps} fps, background ${p.background}${p.loudness ? `, sound evened out to ${p.loudness} LUFS on export` : ''}.`);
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

tool('import_media', 'Add video, audio, image, Lottie (.json, .lottie) or LUT (.cube) files from disk to the project. At once, whatever their size: files stay where they are, nothing is converted.', {
  project: projectArg,
  paths: z.array(z.string()).describe('Absolute file paths, or numbers from survey_footage ("A17"). A folder path imports the media files directly inside it.'),
}, async ({ project, paths }) => {
  const id = store.resolveProjectId(project);
  const files = [];
  const numbers = new Map(); // file → its number
  for (const given of paths) {
    const p = footage.isNumber(given) ? footage.fileOf(given) : resolvePath(given);
    if (footage.isNumber(given)) numbers.set(p, given.replace('#', '').toUpperCase());
    if (fs.existsSync(p) && fs.statSync(p).isDirectory()) {
      for (const f of fs.readdirSync(p).sort()) {
        if (media.isMediaName(f)) files.push(path.join(p, f));
        else if (/\.json$/i.test(f) && (await isLottieFile(path.join(p, f)))) files.push(path.join(p, f));
      }
    } else files.push(p);
  }
  if (!files.length) throw new Error('No media files found at those paths.');
  const assets = await media.importMedia(id, files, { skipBad: true });
  if (!assets.length) throw new Error(`None of these files could be read: ${assets.skipped.map((x) => `${path.basename(x.file)}: ${x.why}`).join('; ')}`);
  return text(`Imported ${assets.length} file(s):\n` + assets.map((a) => `- ${a.id}${numbers.has(store.sourceFile(id, a)) ? ` = ${numbers.get(store.sourceFile(id, a))}` : ''} | ${a.type} | "${a.name}"${a.duration ? ` | ${r2(a.duration)}s` : ''}${a.width ? ` | ${a.width}x${a.height}` : ''}${a.type === 'video' ? (a.hasAudio ? ' | has audio' : ' | no audio') : ''}`).join('\n') + (assets.skipped.length ? `\nNot imported: ${assets.skipped.map((x) => x.why).join('; ')}` : ''));
});

tool('look_at_media', 'See what is in one video or image of the project: evenly spaced pictures, each with its second of the file, to choose "in" and the length. (A whole folder: survey_footage.)', {
  project: projectArg,
  asset: z.string().describe('Asset id, or its number in survey_footage.'),
  frames: z.number().min(1).max(16).default(8),
  from: z.number().optional().describe('Look only from this second of the file…'),
  to: z.number().optional().describe('…to this one.'),
}, async ({ project, asset, frames, from, to }) => {
  const id = store.resolveProjectId(project);
  const p = store.loadProject(id);
  const a = p.assets[asset];
  if (!a) throw new Error(`Unknown asset "${asset}".`);
  if (a.type === 'audio') throw new Error('That asset is audio only. Use transcribe to read it.');
  if (a.type === 'lut') throw new Error('That asset is a LUT. Give it to clips with grade_clips and look with render_frames.');
  if (a.type === 'lottie') throw new Error(`That asset is a Lottie animation (${a.width}x${a.height}, ${r2(a.duration)}s). Place it with add_clips and look at it with render_frames.`);
  if (a.type !== 'image' && from >= a.duration) throw new Error(`"${a.name}" is ${r2(a.duration)} s long.`);
  const sheet = await contactSheet(store.sourceFile(id, a), a, { frames, from: from ?? 0, to: to ?? null });
  const caption = a.type === 'image' ? `Image "${a.name}" (${a.width}x${a.height}).` : `"${a.name}" (${r2(a.duration)} s) at ${sheet.times.join(', ')} s:`;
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
  shadow: z.union([z.boolean(), z.literal('soft')]).optional().describe("'soft': wide glow for headlines."),
  textShadow: z.string().optional(),
  boxShadow: z.string().optional(),
  italic: z.boolean().optional(),
  nowrap: z.boolean().optional(),
  balance: z.boolean().optional().describe('Even line lengths.'),
  valign: z.enum(['middle', 'top', 'bottom']).optional().describe('Which edge sits at y.'),
  anchor: z.enum(['center', 'left', 'right']).optional().describe('Which edge sits at x.'),
  background: z.string().optional().describe('Box colour behind the text.'),
  padding: z.number().optional(),
  radius: z.number().optional(),
  align: z.enum(['left', 'center', 'right']).optional(),
  maxWidth: z.number().optional().describe('Fraction of canvas width, default 0.88.'),
  uppercase: z.boolean().optional(),
  lineHeight: z.number().optional(),
  letterSpacing: z.number().optional().describe('Canvas pixels (2–4 for a wide title); under 1 is a fraction of the font size (0.05).'),
}).partial();

const motionShape = z.object({
  from: z.object({ x: z.number().optional(), y: z.number().optional(), scale: z.number().optional() }).optional(),
  to: z.object({ x: z.number().optional(), y: z.number().optional(), scale: z.number().optional() }).optional(),
  ease: z.enum(['inOut', 'linear', 'out']).optional(),
}).strict().describe('Ken Burns, e.g. {from:{scale:1},to:{scale:1.15}}.');

const clipProps = {
  start: z.union([z.number(), z.literal('end')]).optional().describe('Seconds, or "end" (default): after the track’s last clip.'),
  duration: z.number().optional().describe('Default: rest of the source; 4 images, 3 text.'),
  in: z.number().optional().describe('Offset into the source.'),
  speed: z.number().optional(),
  volume: z.number().optional().describe('Music under a voice: 0.1–0.2.'),
  duck: z.number().nullable().optional().describe('Music: share of volume left under speech (transcripts), 0.35.'),
  muted: z.boolean().optional(),
  x: z.number().optional(),
  y: z.number().optional(),
  scale: z.number().optional(),
  rotation: z.number().optional(),
  opacity: z.number().optional(),
  fit: z.enum(['cover', 'contain']).optional().describe('contain: whole picture.'),
  radius: z.number().optional().describe('Rounded corners.'),
  fadeIn: z.number().optional().describe('Seconds; fades picture and sound.'),
  fadeOut: z.number().optional(),
  motion: motionShape.optional(),
  grade: z.record(z.string(), z.any()).nullable().optional().describe('Colour: see grade_clips.'),
  text: z.string().optional(),
  preset: z.string().optional().describe('Text style: one of the project’s (get_project lists them: label, label-yellow, headline, name…) or title, subtitle, label, lowerThird, serif.'),
  // Listed as one line (it is checked against styleShape when used): the full shape would double this tool's size.
  style: z.record(z.string(), z.any()).optional().describe('Text style fields: fontFamily (Inter|Manrope|Roboto Condensed|Noto Serif|Commissioner|Literata + " Variable"), fontWeight, fontSize, color, background (box), padding, radius, align, maxWidth (0.88), stroke, strokeWidth, shadow (true|"soft"), textShadow, boxShadow, italic, uppercase, nowrap, balance, valign (top|middle|bottom: edge at y), anchor (left|center|right: edge at x), lineHeight, letterSpacing (px; <1: em).'),
  anim: z.enum(['none', 'fade', 'pop', 'slide-up', 'typewriter', 'chip', 'rise']).optional().describe('chip: label rises and grows in; rise: headline rises in. Leave with fadeOut.'),
  word: z.string().optional().describe('Start when this word is spoken (accents ignored, a prefix is enough); overrides start.'),
  after: z.number().optional().describe('With word: search from this second.'),
  swim: z.number().optional().describe('Pictures: gentle swimming, 0.4 is typical.'),
  flip: z.boolean().optional(),
  shadow: z.boolean().optional().describe('Pictures: soft drop shadow.'),
  target: z.string().optional().describe('Rings: the picture clip they sit on; x, y, rx, ry are fractions of it.'),
  rx: z.number().optional(),
  ry: z.number().optional(),
  color: z.string().optional(),
  strokeWidth: z.number().optional(),
  dashed: z.boolean().optional(),
  loop: z.boolean().optional().describe('Lottie: replay when longer.'),
  transition: z.union([z.string(), z.object({ kind: z.string(), duration: z.number().optional() })]).nullable().optional().describe('Into this clip from the one ending where it starts (same track), which runs on underneath for that long, past its cut: crossfade, dip (black), dip-white, slide-*/wipe-* (left|right|up|down), zoom. Or {kind, duration} (0.5 s); null removes.'),
  piece: z.record(z.string(), z.any()).optional().describe('Ready graphic: {id, …fields}, see guide graphics.'),
  html: z.string().optional().describe('type graphic: HTML/CSS drawn over the canvas.'),
  name: z.string().optional(),
};

function checkStyle(st, where) {
  if (!st) return st;
  const r = styleShape.strict().safeParse(st);
  if (!r.success) throw new Error(where + ' style: ' + r.error.issues.map((x) => (x.path.join('.') || x.keys?.join(', ') || '') + ': ' + x.message).join('; '));
  return r.data;
}

const updateShape = z.object({ id: z.string(), track: z.string().optional(), assetId: z.string().optional(), before: z.string().optional(), ...clipProps, start: z.number().optional(), motion: motionShape.nullable().optional(), group: z.string().optional() }).strict();

/** A ready graphic that would not show what is meant (a place the map does not know, no words) is refused, with the reason. */
function wellDrawn(clip) {
  const wrong = clip.piece && problemText(clip.piece);
  if (wrong) throw new Error(wrong);
  return clip;
}

tool('add_clips', 'Put clips on the timeline: media from assets (video, audio, image, Lottie), text, or HTML motion graphics. Several at once, in order.', {
  project: projectArg,
  clips: z.array(z.object({
    asset: z.string().optional().describe('Asset id; or a number from survey_footage ("A17") or a path: imported by itself.'),
    type: z.enum(['text', 'graphic', 'ring']).optional().describe('For clips without an asset. ring: a circle drawn around a spot of a picture.'),
    track: z.string().optional().describe('Default: V1 for video/images, V2 for text/graphics, A1 for audio.'),
    ...clipProps,
  })),
}, async ({ project, clips }) => {
  const id = store.resolveProjectId(project);
  // Files that are not in the project yet, named by their number or path: import them first.
  const known = store.loadProject(id).assets;
  const files = new Map(clips.filter((c) => c.asset && !known[c.asset] && (footage.isNumber(c.asset) || path.isAbsolute(c.asset))).map((c) => [c.asset, footage.isNumber(c.asset) ? footage.fileOf(c.asset) : resolvePath(c.asset)]));
  const imported = files.size ? await media.importMedia(id, [...files.values()]) : [];
  const idOf = new Map([...files.keys()].map((k, i) => [k, imported[i].id]));
  const { p, result } = mutate(id, 'add clips', (p) => clips.map((c) => {
    const { asset, track, word, after, ...rest } = c;
    if (!asset && !rest.type && !rest.piece) throw new Error('Each clip needs an "asset", a "piece" or a "type" (text, graphic or ring).');
    if (word) rest.start = atWord(p, word, after);
    rest.style = checkStyle(rest.style, 'Clip');
    return wellDrawn(m.addClip(p, { ...rest, assetId: idOf.get(asset) ?? asset }, track));
  }));
  return text(`Added ${result.length} clip(s):\n${clipLines(p, result)}`);
});

tool('update_clips', 'Change properties of existing clips (timing, position, volume, text, style, motion, track…). Only the given fields change.', {
  project: projectArg,
  updates: z.array(z.object({ id: z.string() }).passthrough()).describe('Each: the clip id and the add_clips fields to change (track moves it, motion null removes it, word restarts it on a spoken word, assetId swaps in another imported file of the same kind and keeps the rest, before: "v12" puts it right before that clip, or "end" last on its track; its old place closes and the others make room).'),
  ripple: rippleArg.default(false).describe('Later clips on the track follow when a clip ends earlier or later than before; "all": those of every track (titles, sounds). Without it a shorter clip leaves a gap.'),
}, async ({ project, updates, ripple }) => {
  const checked = updates.map((u, i) => {
    const r = updateShape.safeParse(u);
    if (!r.success) throw new Error(`Update ${i + 1}: ${r.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ')}`);
    return r.data;
  });
  let from = Infinity; // where later clips of the same track began to move
  let moved = null;
  const { p, result } = mutate(project, 'update clips', (p) => checked.map(({ id, word, after, before, ...patch }) => {
    patch.style = checkStyle(patch.style, id);
    const f = m.findClip(p, id);
    const end = f && m.clipEnd(f.clip);
    const c = m.changeClip(p, id, word ? { ...patch, start: atWord(p, word, after) } : patch, { ripple });
    if (patch.piece) wellDrawn(c);
    if (before) m.orderClip(p, id, before);
    if (before || (ripple === true && Math.abs(m.clipEnd(c) - end) > 0.001)) (from = Math.min(from, end, c.start)), (moved = m.findClip(p, id).track);
    return c;
  }));
  return text(`Updated ${result.length} clip(s):\n${clipLines(p, result)}${moved ? `\nThe other clips of ${moved.id} moved as well (check_video shows gaps).${leftBehind(p, moved, from).replace('; ripple "all" takes them along', '')}` : ''}`);
});

tool('remove_clips', 'Delete clips. With ripple, later clips on the same track move left to close the gap ("all": on every track).', {
  project: projectArg,
  ids: z.array(z.string()),
  ripple: rippleArg.default(false),
}, async ({ project, ids, ripple }) => {
  const { result } = mutate(project, 'remove clips', (p) => m.removeClips(p, ids, { ripple }));
  return text(`Removed ${result.length} of ${ids.length} clip(s).`);
}, { destructiveHint: true });

const gradeNumber = (k, what) => z.number().min(GRADE[k].min).max(GRADE[k].max).nullable().optional().describe(`${GRADE[k].min} to ${GRADE[k].max}, ${GRADE[k].off} = unchanged. ${what}`);

tool('grade_clips', 'Correct the colours of video and picture clips: same numbers for all the clips given. Only the settings given change; null takes one away, reset starts from the original. The same fields work as "grade" in add_clips / update_clips (there, lut is an asset id). Look at the result with render_frames.', {
  project: projectArg,
  ids: z.array(z.string()).describe('Clip ids.'),
  exposure: gradeNumber('exposure', 'In stops: +1 is twice the light.'),
  contrast: gradeNumber('contrast', ''),
  gamma: gradeNumber('gamma', 'Midtones; above 1 brightens, black and white stay.'),
  shadows: gradeNumber('shadows', 'Plus opens dark areas.'),
  highlights: gradeNumber('highlights', 'Minus calms bright areas.'),
  black: gradeNumber('black', 'This brightness becomes black: for washed-out footage, about 0.05–0.15.'),
  white: gradeNumber('white', 'This brightness becomes white: for flat footage, about 0.85–0.95.'),
  saturation: gradeNumber('saturation', '0 is black and white.'),
  temperature: gradeNumber('temperature', 'Minus bluer (footage that is too yellow), plus warmer.'),
  tint: gradeNumber('tint', 'Minus greener, plus pinker.'),
  lut: z.string().nullable().optional().describe('A .cube file: its path, or the id of one already imported.'),
  lutAmount: gradeNumber('lutAmount', 'How much of the LUT.'),
  reset: z.boolean().default(false).describe('Forget the clips\' earlier correction first.'),
}, async ({ project, ids, reset, lut, ...fields }) => {
  const id = store.resolveProjectId(project);
  let lutId = lut;
  if (lut && !store.loadProject(id).assets[lut]) {
    if (!/\.cube$/i.test(lut)) throw new Error(`"${lut}" is neither a .cube file nor the id of one in this project.`);
    lutId = (await media.importMedia(id, [resolvePath(lut)]))[0].id;
  }
  const { result } = mutate(id, 'colour correction', (p) => ids.map((c) => {
    if (reset) m.updateClip(p, c, { grade: null });
    return m.updateClip(p, c, { grade: { ...fields, lut: lutId } });
  }));
  return text(result.map((c) => `- ${c.id}: ${c.grade ? JSON.stringify(c.grade) : 'original colours'}`).join('\n'));
});

tool('match_color', 'Make clips from different cameras or light look alike: measures each clip (black and white levels, brightness, colour cast, saturation) and sets its colour correction, to one common look or to a reference clip as it is drawn now. Replaces the clips\' earlier correction, keeps their LUT. It only sees numbers: compare the result with render_frames and adjust odd ones with grade_clips.', {
  project: projectArg,
  ids: z.array(z.string()).optional().describe('Clip ids. Default: every video clip.'),
  reference: z.string().optional().describe('A clip whose look the others take; it is not changed. Choose one with similar content and light. Without it colour casts are only softened.'),
  strength: z.number().min(0).max(1).default(0.8).describe('How far towards the look: 1 all the way, 0.5 half.'),
}, async ({ project, ids, reference, strength }, ex) => {
  const id = store.resolveProjectId(project);
  const list = ids || store.loadProject(id).tracks.flatMap((t) => t.clips).filter((c) => c.type === 'video').map((c) => c.id);
  const r = await matchColour(id, list, { reference, strength, signal: ex?.signal });
  const say = (s) => `black ${r2(s.black)} mid ${r2(s.mid)} white ${r2(s.white)} warm ${r2(s.warm)} pink ${r2(s.pink)} sat ${r2(s.saturation)}`;
  const head = `Matched ${r.results.length} clip(s) to ${reference ? `clip ${reference}` : 'a common look'}: ${say(r.look)}`;
  const failed = r.failed.map((x) => `- ${x.id}: left as it was (${x.error})`);
  if (r.results.length <= 12) return text([head, ...r.results.map((x) => `- ${x.id}: ${say(x.before)} → ${say(x.after)} | ${x.grade ? JSON.stringify(x.grade) : 'no change needed'}`), ...failed].join('\n'));
  // Of many clips only those that still look different, the worst first.
  const at = new Map(r.project.tracks.flatMap((t) => t.clips).map((c) => [c.id, c.start]));
  const odd = r.results.map((x) => ({ ...x, off: offLook(x.after, r.look) })).filter((x) => x.off.far > 0.04).sort((a, b) => b.off.far - a.off.far).slice(0, 12);
  return text([
    head,
    odd.length ? 'Still different from it, the most different first (their light or place is another one: look at them, then grade_clips):' : 'All of them are near it now.',
    ...odd.map((x) => `- ${x.id} at ${r2(at.get(x.id))}s: ${x.off.words} | ${x.grade ? JSON.stringify(x.grade) : 'not changed'}`),
    ...failed,
    'See them side by side: render_frames {"times": "shots"}.',
  ].join('\n'));
});

tool('speed_ramp', 'Change the speed along a video or audio clip: e.g. normal, slow at a shot, normal again, smoothly. Give moments (the easy way) or exact points. Times are seconds of the source FILE (as in look_at_media), so a ramp stays on its moment when the clip is trimmed or split. The clip keeps the same part of the file and gets longer or shorter; later clips on its track move with it (ripple "all": titles and sounds of every track too). Sound follows at the same pitch (update_clips muted: true silences it). Slow motion is smooth when the file has frames to spare: 60 fps down to 0.5, 120 fps down to 0.25 in a 30 fps project.', {
  project: projectArg,
  id: z.string().describe('Clip id.'),
  moments: z.array(z.object({
    at: z.number().describe('The middle of the moment, in source seconds.'),
    speed: z.number().min(RAMP_MIN).max(RAMP_MAX).default(0.25),
    hold: z.number().min(0).default(0.5).describe('Source seconds at that speed.'),
    ease: z.number().min(0.01).default(0.3).describe('Source seconds to get there, and back.'),
  })).optional().describe('Added to the ramp the clip has.'),
  points: z.array(z.object({ at: z.number(), speed: z.number().min(RAMP_MIN).max(RAMP_MAX) })).optional().describe('The whole ramp instead: speed at source seconds, eased between them.'),
  clear: z.boolean().default(false).describe('Forget the earlier ramp first (alone: back to one speed).'),
  ripple: rippleArg.default(true),
}, async ({ project, id, moments, points, clear, ripple }) => {
  if (!moments?.length && !points && !clear) throw new Error('Give moments, points or clear: true.');
  const { p, result } = mutate(project, 'speed ramp', (p) => {
    const f = m.findClip(p, id);
    if (!f) throw new Error(`No clip with id "${id}".`);
    const c = f.clip;
    const fps = p.assets[c.assetId]?.fps;
    let ramp = points ?? (clear ? null : c.ramp ?? null);
    for (const x of moments || []) {
      const end = sourceAt(c, c.duration);
      if (x.at < (c.in || 0) || x.at > end) throw new Error(`Second ${x.at} of the file is not in this clip, which shows ${r2(c.in || 0)}–${r2(end)}.`);
      ramp = rampMoment(ramp, x);
    }
    const end = m.clipEnd(c);
    return { ...m.rampClip(p, id, ramp, { ripple }), fps, end };
  });
  const { clip, delta, fps, end } = result;
  const slowest = Math.min(...(clip.ramp || [{ speed: 1 }]).map((q) => q.speed)) * (clip.speed || 1);
  const few = clip.type === 'video' && fps && fps * slowest < p.fps * 0.95;
  return text(`${clipLine(clip)}: ${clip.ramp ? clip.ramp.map((q) => `${q.at}s→${q.speed}x (timeline ${r2(clip.start + localAt(clip, q.at))}s)`).join(', ') : 'one speed'}. ${delta ? `${delta > 0 ? 'Longer' : 'Shorter'} by ${r2(Math.abs(delta))}s${ripple === 'all' ? '; later clips of every track moved' : ripple ? '; later clips on the track moved' : ''}.${ripple === true ? leftBehind(p, m.findClip(p, id).track, end) : ''}` : 'Same length.'}${few ? ` The file has ${r2(fps)} fps, so at ${r2(slowest)}x each picture is shown more than once (a little jerky); smooth_motion can make the missing ones.` : ''}`);
});

tool('smooth_motion', 'Make slow motion smooth when the file has too few frames for it (30 fps slowed down; speed_ramp says so): the missing in-between pictures are worked out from the movement, in a copy of the part the clip shows, and the clip switches to it. Nothing else about the clip changes. Set the speed first: after a change of the slow part run it again. Slow work: for 1080p about half a minute for every second of the file that is slowed, up to two on a busy computer; do a few clips at a time. Fast, crossing or blurred things (a bird\'s wings, branches in front, a gun\'s barrel at the recoil) can look smeared or double: check with render_frames, and go back with mode original.', {
  project: projectArg,
  ids: z.array(z.string()).describe('Video clip ids.'),
  mode: z.enum(['smooth', 'original']).default('smooth'),
}, async ({ project, ids, mode }, ex) => {
  const r = await smoothClips(store.resolveProjectId(project), ids, mode, { source: 'ai', signal: ex?.signal });
  return text([
    ...r.done.map((x) => (mode === 'original' ? `- ${x.id}: back on the original file` : `- ${x.id}: smooth, ${x.times} pictures for each one in the file (${x.seconds}s of slowed footage, ${x.took}s of work)`) + (x.lost.length ? '; do again: clean_audio' : '')),
    ...r.skipped.map((x) => `- ${x.id}: left as it is, ${x.why}`),
  ].join('\n') || 'Nothing changed.');
});

const level = z.enum(['off', 'light', 'medium', 'strong']).optional();
tool('repair_picture', 'Put right what is wrong with footage: shake, grain (dark rooms, dusk), haze or a misted lens, softness. All of it is done in one go in a copy of the part each clip shows, and the clip switches to the copy; place, length, speed and sound stay the same. Name only what is to change; "off" takes one away, all off brings the original back. medium is right for most. Montaz measures shake and grain and leaves out what is not needed or did not help (the answer says so). Look at a frame before and after with render_frames. Do this before grade_clips / match_color (a brightened dark clip shows its grain) and before smooth_motion. For 1080p roughly 3–12 seconds of work for every second of footage, more on a busy computer.', {
  project: projectArg,
  ids: z.array(z.string()).describe('Video clip ids.'),
  steady: level.describe('Shake. light evens out tremble, strong looks like a glide. Enlarges the picture a few percent to hide its moving edges. Footage through a scope, or with anything fixed to the camera in view, can mislead it: look at the result.'),
  denoise: level.describe('Grain; as strong as the grain that is measured. strong smooths fine texture too.'),
  dehaze: level.describe('Haze, mist, a washed-out distance. Where the picture is clear it changes nothing.'),
  sharpen: level.describe('Crisper edges. It cannot bring back what is out of focus, and with grain use denoise too.'),
}, async ({ project, ids, ...changes }, ex) => {
  if (!Object.values(changes).some(Boolean)) throw new Error('Say what to repair: steady, denoise, dehaze, sharpen.');
  const r = await repairClips(store.resolveProjectId(project), ids, changes, { source: 'ai', signal: ex?.signal });
  const named = { steady: 'shake', denoise: 'grain' };
  return text([
    ...r.done.map((x) => `- ${x.id}: ` + [
      Object.keys(x.recipe).length ? `repaired (${Object.entries(x.recipe).map(([k, v]) => `${k} ${v}`).join(', ')})` : 'back on the original picture',
      x.shake && `shake ${x.shake[0]} → ${x.shake[1]}, enlarged by ${x.zoom}%`,
      x.grain && `grain ${x.grain.join(' → ')}`,
      x.took != null && `${x.seconds}s of footage, ${x.took}s of work`,
      ...x.dropped.map((d) => `${named[d.part]} left as it is: ${d.why}`),
      x.lost.length && `do again: ${x.lost.map((k) => (k === 'smooth' ? 'smooth_motion' : 'clean_audio')).join(', ')}`,
    ].filter(Boolean).join('; ')),
    ...r.skipped.map((x) => `- ${x.id}: left as it is, ${x.why}`),
  ].join('\n') || 'Nothing changed.');
});

tool('move_picture', 'Move a picture through several places: zoom in on something and back, follow an animal across the frame, go from one detail to the next; or move a label or overlay along a path. Give moments (zoom on a spot, hold, back: the easy way) or exact points. It flows through the points without stopping at those on the way and stands still between two equal ones. Times: for a video clip, seconds of the source FILE (as in look_at_media and speed_ramp), so the moves stay on what happens in the picture when the clip is trimmed, split or slowed down; for anything else, seconds into the clip. It replaces the motion the clip had. Find the spot with render_frames or look_at_media first, and look at the result.', {
  project: projectArg,
  id: z.string().describe('Clip id (not a sound).'),
  moments: z.array(z.object({
    at: z.number().describe('When it is fully zoomed in.'),
    zoom: z.number().min(1).max(8).default(1.6).describe('Above about 2 a 1080p file gets soft.'),
    x: z.number().min(0).max(1).default(0.5).describe('The spot to look at, as a fraction of the frame without zoom: 0 left, 1 right.'),
    y: z.number().min(0).max(1).default(0.5).describe('0 top, 1 bottom.'),
    hold: z.number().min(0).default(1.2).describe('Seconds on the timeline that it stays there.'),
    move: z.number().min(0.05).default(0.8).describe('Seconds to get there, and back.'),
    stay: z.boolean().default(false).describe('No way back.'),
  })).optional(),
  points: z.array(z.object({ at: z.number(), x: z.number().optional(), y: z.number().optional(), scale: z.number().positive().optional() })).optional().describe('Exact places: x, y, scale as in add_clips (what is left out is as on the clip). To look at spot (px, py) at scale s: x = 0.5 - (px - 0.5) * s, y likewise.'),
  linear: z.boolean().default(false).describe('Straight lines between points, for following something at an even pace.'),
  clear: z.boolean().default(false).describe('No motion.'),
}, async ({ project, id, moments, points, linear, clear }) => {
  if (!moments?.length && !points?.length && !clear) throw new Error('Give moments, points or clear: true.');
  if (moments?.length && points?.length) throw new Error('Give either moments or points, not both.');
  const { result: clip } = mutate(project, clear ? 'no motion' : 'move picture', (p) => {
    const c = m.findClip(p, id)?.clip;
    if (!c) throw new Error(`No clip with id "${id}".`);
    for (const x of moments || points || []) {
      const local = keyLocal(c, x.at);
      if (moments && (local < -0.01 || local > c.duration + 0.01)) throw new Error(c.type === 'video' ? `Second ${x.at} of the file is not in this clip, which shows ${r2(c.in || 0)}–${r2(sourceAt(c, c.duration))}.` : `Second ${x.at} is not in this clip, which lasts ${c.duration}s.`);
    }
    if (clear && !moments && !points) return m.updateClip(p, id, { motion: null });
    const keys = moments ? zoomKeys(c, moments.map(({ at, ...x }) => ({ ...x, local: keyLocal(c, at) }))) : points;
    return m.updateClip(p, id, { motion: { keys, ...(linear ? { ease: 'linear' } : {}) } });
  });
  return text(`${clipLine(clip)}: ${clip.motion ? clip.motion.keys.map((k) => `timeline ${r2(clip.start + keyLocal(clip, k.at))}s (${k.at}): x ${k.x}, y ${k.y}, scale ${k.scale}`).join('; ') : 'no motion'}.`);
});

tool('find_moments', 'Find moments by their time. bangs: gunshots and other sudden loud sounds; in video also what a shot does to the picture (a scope camera is thrown off, a gun jumps in the view of a head camera), so silent files work too, but there about one in seven is missed: look at every aim yourself. beats: the beats of a piece of music, with the tempo and the first beat of each bar (a guess), so that cuts and shots can land on them. Gives seconds of the file (for speed_ramp, move_picture, "in") and of the timeline. "sure" ones are safe to use; look at the others with look_at_media (from/to) first. Kept with the file: asking again is instant. A long 4K file without sound can take minutes.', {
  project: projectArg,
  ids: z.array(z.string()).describe('Clips, or files of the project (asset ids, or their numbers in survey_footage).'),
  kind: z.enum(['bangs', 'beats']),
  again: z.boolean().default(false).describe('Look again, though it was done before.'),
}, async ({ project, ids, kind, again }, ex) => {
  const r = await findMoments(store.resolveProjectId(project), ids, kind, { source: 'ai', again, signal: ex?.signal });
  const p = r.project;
  const clips = ids.map((id) => m.findClip(p, id)?.clip).filter((c) => c && !r.skipped.some((x) => x.id === c.id));
  const lines = [];
  const numbers = numbersIn(p);
  const most = 120; // of each kind in one answer
  const list = (a, f) => a.slice(0, most).map(f).join(', ') + (a.length > most ? ` … and ${a.length - most} more` : '');
  const shot = (q) => `${q.t}${q.sure ? ' sure' : ' maybe'} (${q.by})`;
  for (const c of clips) {
    const { asset } = listenedTo(p, c);
    const f = momentsOf(p, c);
    if (kind === 'bangs') lines.push(`- ${clipLine(c)}: ${f.bangs.length ? list(f.bangs, (q) => `${shot(q)} → timeline ${q.at}`) : 'none in this clip'}${asset.bangs.length > f.bangs.length ? `; ${asset.bangs.length - f.bangs.length} more in the rest of the file` : ''}`);
    else lines.push(`- ${clipLine(c)}: ${asset.beats.clear ? `${r2(f.bpm)} beats a minute; timeline (* starts a bar): ${list(f.beats, (b) => r2(b.at) + (b.strong ? '*' : ''))}` : 'no clear beat'}`);
  }
  for (const id of r.assets.filter((x) => ids.includes(x))) {
    const a = p.assets[id];
    const name = [numbers.get(id), a.name].filter(Boolean).join(' ');
    if (kind === 'bangs') lines.push(`- ${name}, seconds of the file: ${a.bangs.length ? list(a.bangs, shot) : 'none'}`);
    else lines.push(`- ${name}, seconds of the file: ${a.beats.clear ? `${a.beats.bpm} beats a minute (* starts a bar): ${list(a.beats.times, (t, i) => r2(t) + (i % 4 === a.beats.strong ? '*' : ''))}` : 'no clear beat'}`);
  }
  return text([...lines, ...r.skipped.map((x) => `- ${x.id}: ${x.why}`)].join('\n') || 'Nothing to look at.');
});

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
      if (!cache.has(a.id)) cache.set(a.id, await media.detectSilences(store.sourceFile(id, a), { thresholdDb, minSilence: Math.max(0.2, minSilence / 2) }));
      const srcA = c.in || 0;
      const srcB = sourceAt(c, c.duration);
      const at = (s) => c.start + localAt(c, s);
      let cursor = srcA;
      for (const s of cache.get(a.id)) {
        const s0 = Math.max(s.start, srcA);
        const s1 = Math.min(s.end, srcB);
        if (s1 <= s0) continue;
        if (s0 > cursor) active.push({ start: at(cursor), end: at(s0) });
        silent.push({ start: at(s0), end: at(s1) });
        cursor = s1;
      }
      if (cursor < srcB) active.push({ start: at(cursor), end: m.clipEnd(c) });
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

tool('transcribe', 'Transcribe the speech of an asset with word-level timing: free on this computer (whisper.cpp) or with ElevenLabs Scribe (most accurate, uses credits). Needed for captions and for editing by transcript. Without "asset", transcribes every audible asset on the timeline that has no transcript yet.', {
  project: projectArg,
  asset: z.string().optional(),
  language: z.string().optional().describe('ISO code such as "el" or "en". Leave out to auto-detect.'),
  engine: z.enum(['local', 'elevenlabs']).optional().describe('local: free, nothing leaves the computer (the first time it downloads whisper.cpp and a ~575 MB model; on a Mac whisper.cpp comes from Homebrew). elevenlabs: most accurate, uses credits. Default: the choice in Montaz settings (ElevenLabs when a key is set, otherwise local).'),
}, async ({ project, asset, language, engine }) => {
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
    const a = await whisper.transcribe(id, t, { languageCode: language, engine });
    const gone = a.transcript.dropped || [];
    lines.push(`- ${a.id} "${a.name}": ${a.transcript.words.length} words (${a.transcript.language || 'language unknown'})${gone.length ? `; left out ${gone.length} line(s) made up from noise: ${gone.slice(0, 5).map((x) => JSON.stringify(x.slice(0, 50))).join(', ')}` : ''}`);
  }
  const how = whisper.transcribeEngine(engine) === 'local' ? 'on this computer (whisper.cpp; word times are approximate, check cuts by ear)' : 'with ElevenLabs Scribe';
  return text(`Transcribed ${how}:\n${lines.join('\n')}\n\nUse get_transcript to read it with timeline times.`);
});

tool('snap_to_speech', 'Move the cuts of video/audio clips to where sentences start and end (from each file\'s transcript), so nobody is cut off mid-sentence: an in or out point inside a sentence goes to the nearer boundary, earlier or later, at most maxShift seconds. Cuts already in a pause stay. Without ids: every video/audio clip with a transcript.', {
  project: projectArg,
  ids: z.array(z.string()).optional(),
  edges: z.enum(['both', 'in', 'out']).default('both'),
  maxShift: z.number().default(6).describe('Seconds an edge may move.'),
  ripple: z.boolean().default(true).describe('Later clips on the same track move with the change in length. Sound of the same shot on another track does not: snap it too.'),
}, async ({ project, ids, edges, maxShift, ripple }) => {
  const { result } = mutate(project, 'snap cuts to sentences', (p) => {
    const list = ids?.length ? ids : m.allClips(p).filter(({ clip }) => m.isMedia(clip) && p.assets[clip.assetId]?.transcript?.words?.length).sort((x, y) => x.clip.start - y.clip.start).map(({ clip }) => clip.id);
    if (!list.length) throw new Error('No video or audio clip with a transcript on the timeline: transcribe first.');
    return list.map((id) => ({ id, ...m.snapClipToSpeech(p, id, { edges, maxShift, ripple }) }));
  });
  const changed = result.filter((r) => r.moved.length);
  return text(`${changed.length} of ${result.length} clip(s) changed.\n` + changed.map((r) => `- ${r.id}: ${r.moved.join('; ')}${r.delta ? ` (${r.delta > 0 ? '+' : ''}${r2(r.delta)}s)` : ''}`).join('\n'));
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
  base: z.string().default('sea').describe('Look to start from: ocean, sea, studio or a saved one.'),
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

// ---------- stories (scenes as data: swimming photos, labels on spoken words, rings, end cards) ----------

const when = z.union([z.number(), z.string()]).optional();
const fishShape = z.object({
  photo: z.union([z.string(), z.number()]).optional().describe('Photo name, index or path.'),
  x: z.number().optional(), y: z.number().optional(), width: z.number().optional().describe('px of a 1080 (or 1920) wide frame.'),
  flip: z.boolean().optional(), swim: z.number().optional(), rotate: z.number().optional(), opacity: z.number().optional(),
}).catchall(z.any());
const sceneShape = z.object({
  id: z.string().optional().describe('The scene\'s id (hook, marks, reveal, full, cta…).'),
  start: z.number().optional(), at: z.string().optional().describe('Or start on a spoken word.'),
  kind: z.enum(['fish', 'reveal', 'full', 'cta', 'map']).optional().describe('reveal: name; full, cta: end cards; map (or id map…): Mediterranean.'),
  mood: z.enum(['shallow', 'deep', 'warm', 'danger', 'barren']).optional(),
  seabed: z.union([z.string(), z.object({}).catchall(z.any())]).optional().describe(`${SEABEDS.join(', ')}, joined by +, or {kind, y, count, height}.`),
  map: z.any().optional().describe('Mediterranean map {labels: [Greek place or {text, lon, lat, kind: sea|country|pin, at, until, rotate, size}], route: places/[lon,lat] or "suez", or {points, at, until, from, fish}, canal: {at}, bounds: [[W,S],[E,N]] (zoom 1 = bounds), camera: [{at, place or lon/lat, zoom}]}.'),
  photo: z.union([z.string(), z.number()]).optional().describe('One photo, default place.'),
  fish: z.array(fishShape).optional().describe('Several, placed; at, until, from {x,y}, moveAt, moveUntil, ease.'),
  headline: z.object({ text: z.string(), at: when, until: when, size: z.number().optional(), x: z.number().optional(), y: z.number().optional() }).optional(),
  chips: z.array(z.object({ text: z.string(), at: when, until: when, color: z.string().optional().describe('card, accent, danger, blue, pink, CSS.'), x: z.number().optional(), y: z.number().optional(), row: z.number().optional(), size: z.number().optional(), anchor: z.enum(['center', 'left', 'right']).optional() })).optional().describe('Labels. at/until: spoken word or seconds.'),
  rings: z.array(z.object({ x: z.number(), y: z.number(), r: z.number().optional(), rx: z.number().optional(), ry: z.number().optional(), at: when, until: when, on: z.number().optional().describe('Photo index.'), dashed: z.boolean().optional(), color: z.string().optional(), rotate: z.number().optional() })).optional().describe('px on the photo at 1200 wide.'),
  tint: z.any().optional().describe('Darker water {color, opacity, at}.'),
  surface: z.any().optional().describe('Surface at y px.'),
  panels: z.array(z.any()).optional().describe('Cards {x, y, w, h, at, big, small, gauge}.'),
  draw: z.array(z.any()).optional().describe(`{kind (${DRAW_KINDS.join(' ')}), at, until…}`),
  glows: z.array(z.any()).optional().describe('Glow {points: [[x, y]…] as rings, at}.'),
  name: z.string().optional(), alt: z.string().optional(), latin: z.string().optional(),
  title: z.string().optional(), channel: z.string().optional(), pill: z.string().optional(), url: z.string().optional(),
});

tool('make_story', 'A narrated video from scenes as data: drawn sea, swimming photos, labels and rings on spoken words, maps, name reveal, end cards, subtitles. From a narration + SRT + photos, or from a folder of written stories. Scenes left out get defaults; every part is an editable clip. Read guide {about: "stories"} first.', {
  project: z.string().optional().describe('Existing project (timeline replaced), or give name/format.'),
  name: z.string().optional(),
  format: z.enum(['9:16', '16:9', '1:1', '4:5']).optional(),
  look: z.string().default('ocean'),
  fishVideos: z.object({ root: z.string().describe('A folder of stories about animals, with video/ and fish/ in it. Only read.'), fish: z.string().describe('Folder name of the animal, e.g. two-banded-seabream.'), video: z.enum(['short', 'youtube']).default('short') }).optional(),
  narration: z.string().optional().describe('Without fishVideos: the narration audio file.'),
  subtitles: z.string().optional().describe('Without fishVideos: SRT/VTT file (times for scenes and words).'),
  photos: z.array(z.string()).optional().describe('Without fishVideos: photo files.'),
  burnSubtitles: z.boolean().optional().describe('Default: yes for vertical, no for landscape.'),
  scenes: z.array(sceneShape).optional(),
  patch: z.boolean().optional().describe('Redo only the scenes given (by id), keep the rest.'),
}, async (a) => text(await makeStory(a.patch ? patchStory(a) : a)));

/** make_story with patch: the story stored in the project, with the scenes given put in place of theirs (same id). */
function patchStory(a) {
  const p = store.loadProject(store.resolveProjectId(a.project));
  if (!p.story) throw new Error(`"${p.name}" was not made with make_story: nothing to patch.`);
  const old = p.story.scenes || [];
  const given = a.scenes || [];
  // A scene given by id changes only the parts it names (chips: [] takes them away); new ids are added.
  const byId = new Map(given.filter((s) => s.id).map((s) => [s.id, s]));
  const drop = (s) => Object.fromEntries(Object.entries(s).filter(([, v]) => v !== null));
  const scenes = [...old.map((s) => (s.id && byId.has(s.id) ? drop({ ...s, ...byId.get(s.id) }) : s)), ...given.filter((s) => !s.id || !old.some((o) => o.id === s.id)).map(drop)];
  const own = Object.fromEntries(Object.entries(a).filter(([k, v]) => v !== undefined && !['patch', 'scenes', 'look'].includes(k)));
  return { ...p.story, ...own, look: a.look !== 'ocean' ? a.look : p.story.look || a.look, project: p.id, scenes };
}

/**
 * Builds a story (make_story). `tr` is a translation: { projectId, timing: { cues, words, audio, duration, base },
 * name?, brand?, language } — the new voice is already in the project, so the original's voice files are not brought in.
 */
async function makeStory(a, tr = null) {
  const look = looks.getLook(a.look);
  if (!look.story) throw new Error(`Look "${a.look}" has no story layout; use "ocean" or a look based on it.`);
  let st = null;
  if (a.fishVideos) st = stories.readFishStory(a.fishVideos.root, a.fishVideos.fish, a.fishVideos.video);
  else if (!tr && !a.narration && !a.subtitles) throw new Error('Give fishVideos, or narration and subtitles.');
  const id = tr ? tr.projectId : a.project ? store.resolveProjectId(a.project) : store.createProject(a.name || (st ? `${st.name || st.fish} – ${st.video === 'short' ? 'Short' : 'YouTube'}` : 'Story'), a.format || (st && st.video === 'youtube' ? '16:9' : '9:16')).id;

  // Files to bring in
  const photoFiles = st ? [...st.photos] : (a.photos || []).map((f) => resolvePath(f));
  const extraPhoto = (ref) => {
    if (typeof ref !== 'string' || !/[\\/]|\.\w{3,4}$/.test(ref)) return null;
    // A bare file name ("Atherina.webp") is one of the story's own photos when it has one by that name.
    if (!/[\\/]/.test(ref) && photoFiles.some((x) => path.basename(x).toLowerCase() === ref.toLowerCase())) return null;
    const f = resolvePath(ref);
    if (!fs.existsSync(f)) throw new Error(`No photo "${ref}".`);
    if (!photoFiles.includes(f)) photoFiles.push(f);
    return f;
  };
  for (const s of a.scenes || []) for (const r of [s.photo, ...(s.fish || []).map((f) => f.photo)]) extraPhoto(r);
  const lookFile = (f) => (f ? (fs.existsSync(resolvePath(f)) ? resolvePath(f) : null) : null);
  const icon = lookFile(look.brand?.icon) || st?.icon || null;
  const backdrop = lookFile(look.backdrop) || st?.backdrop || null;
  // No sea sound under the voice unless a look asks for one: in headphones it sounded like a crackle behind the narration.
  const ambience = lookFile(look.ambience?.file) || null;
  const narration = st || tr ? null : a.narration ? resolvePath(a.narration) : null;
  const files = [...new Set([...(st && !tr ? st.lines.map((l) => l.file) : []), narration, ...photoFiles, icon, backdrop, ambience, st?.thumbnail].filter(Boolean))];
  for (const f of files) if (!fs.existsSync(f)) throw new Error(`Missing file: ${f}`);
  const imported = await media.importMedia(id, files);
  const assetOf = new Map(files.map((f, i) => [f, imported[i]]));
  const idOf = (f) => (f ? assetOf.get(f)?.id : undefined);

  // Timing: words, subtitles, audio, duration
  let cues;
  let words;
  let audio;
  let duration;
  let base;
  if (tr) ({ cues, words, audio, duration, base } = tr.timing);
  else if (st) {
    cues = st.cues;
    words = st.words;
    audio = st.lines.map((l) => ({ assetId: idOf(l.file), start: l.start, name: l.text.slice(0, 40) }));
    duration = st.duration;
    base = st.scenes;
  } else {
    cues = a.subtitles ? subs.parseSubtitles(/-->/.test(a.subtitles) ? a.subtitles : fs.readFileSync(resolvePath(a.subtitles), 'utf8')) : [];
    words = m.wordsFromCues(cues);
    const voice = narration ? assetOf.get(narration) : null;
    audio = voice ? [{ assetId: voice.id, start: 0 }] : [];
    duration = r2(Math.max(voice?.duration || 0, cues.length ? cues[cues.length - 1].end : 0) + 0.8);
    base = [];
  }

  // Scenes: the story's own (by id) with what was asked layered on top, or the ones given by start/word.
  const photoRef = (ref, i) => {
    if (ref == null) return photoFiles.length ? idOf(photoFiles[i % photoFiles.length]) : undefined;
    if (typeof ref === 'number') return idOf(photoFiles[ref]);
    const ext = extraPhoto(ref);
    if (ext) return idOf(ext);
    const want = ref.toLowerCase().replace(/\.\w{3,4}$/, '');
    const f = photoFiles.find((x) => path.basename(x, path.extname(x)).toLowerCase() === want) || photoFiles.find((x) => path.basename(x).toLowerCase().startsWith(want));
    if (!f) throw new Error(`No photo called "${ref}". Photos: ${photoFiles.map((x) => path.basename(x, path.extname(x))).join(', ')}.`);
    return idOf(f);
  };
  const kindOf = (sid) => (/^(reveal|name)/.test(sid) ? 'reveal' : /^map/.test(sid) ? 'map' : sid === 'full' ? 'full' : /^(cta|app|outro)$/.test(sid) ? 'cta' : 'fish');
  let specs;
  if (base.length) {
    const asked = new Map((a.scenes || []).filter((s) => s.id).map((s) => [s.id, s]));
    for (const sid of asked.keys()) if (!base.some((b) => b.id === sid)) throw new Error(`No scene "${sid}" in this story. Scenes: ${base.map((b) => b.id).join(', ')}.`);
    specs = base.map((b) => {
      const s = asked.get(b.id) || {};
      const kind = s.kind || (s.map ? 'map' : kindOf(b.id));
      const d = { id: b.id, start: b.start, end: b.end, lineAt: b.lineAt, kind, mood: s.mood };
      if (kind === 'reveal') Object.assign(d, { name: tr?.name || st?.name || '', latin: st?.latin || '', alt: stories.otherName(b.text) });
      if (kind === 'full' && st) d.thumbnail = idOf(st.thumbnail);
      return { ...d, ...s, start: b.start, end: b.end, kind, fishSpec: s.fish || (kind === 'fish' || kind === 'reveal' ? [{ photo: s.photo ?? 0 }] : []) };
    });
  } else {
    const list = (a.scenes || [{ start: 0 }]).map((s, i) => {
      const start = s.start ?? (s.at ? m.wordTime(words, s.at, 0) : i === 0 ? 0 : null);
      if (start == null) throw new Error(`Scene ${i + 1}: give start, or an "at" word that is spoken.`);
      const kind = s.kind || (s.id ? kindOf(s.id) : s.map ? 'map' : 'fish');
      return { ...s, start, kind, fishSpec: s.fish || (kind === 'map' ? (s.photo != null ? [{ photo: s.photo }] : []) : [{ photo: s.photo ?? i }]) };
    });
    specs = list.sort((x, y) => x.start - y.start);
  }
  // Photos picked by turn (not asked for) go round again when there are fewer photos than scenes.
  for (const s of specs) if (!s.fish && Array.isArray(s.fishSpec)) for (const f of s.fishSpec) if (typeof f.photo === 'number' && photoFiles.length && f.photo >= photoFiles.length && s.photo == null) f.photo %= photoFiles.length;
  const scenes = specs.map(({ fishSpec, ...s }) => ({ ...s, fish: (fishSpec || []).map((f) => ({ ...f, assetId: photoRef(f.photo, 0) })).filter((f) => f.assetId) }));

  for (const s of scenes) {
    const r = s.map?.route;
    if (!r || typeof r !== 'object' || r.fish == null || r.fish === false) continue;
    const aid = photoRef(r.fish === true ? 0 : r.fish, 0);
    const file = files.find((f) => idOf(f) === aid);
    s.map = { ...s.map, route: { ...r, fishSrc: file ? await media.smallImage(file, 380) : null } };
  }
  const { p, result } = mutate(id, tr ? 'translate story' : 'make story', (p) => {
    if (!m.timelineWords(p).length) p.words = words;
    // What the story was made from, so it can be made again in another language (translate_story).
    p.story = { look: a.look, fishVideos: a.fishVideos, narration: a.narration, subtitles: a.subtitles, photos: a.photos, burnSubtitles: a.burnSubtitles, format: a.format, scenes: a.scenes || [], ...(tr ? { language: tr.language, brand: tr.brand || '', from: tr.from } : {}) };
    return buildStory(p, {
      look, duration, words, cues, subtitles: a.burnSubtitles, audio, assets: p.assets, scenes,
      ambience: ambience ? { assetId: idOf(ambience), duration: assetOf.get(ambience)?.duration || 0 } : null,
      brand: { text: tr?.brand || look.brand?.text || '', icon: idOf(icon) },
      backdrop: idOf(backdrop),
      mapFontCss: scenes.some((s) => s.kind === 'map' || (s.draw || []).some((g) => needsFonts(g.kind)) || (s.panels || []).some((pn) => needsFonts(pn.gauge?.kind))) ? mapFontCss() : '',
    });
  });
  const lines = result.scenes.map((s) => `- ${s.id ? s.id + ' ' : ''}${r2(s.start)}–${r2(s.end)}s ${s.kind}${s.made?.length ? ': ' + s.made.join(', ') : ''}`);
  return `Built "${p.name}" (id: ${p.id}): ${p.width}x${p.height}, ${r2(result.duration)}s, ${result.clips} clips, look "${a.look}"${p.loudness ? `, sound to ${p.loudness} LUFS` : ''}.\n${lines.join('\n')}${result.warnings.length ? `\nNotes:\n- ${result.warnings.join('\n- ')}` : ''}\n\nNext: check_layout (no pictures needed), more → check_voice for a new voice, then render_frames with sheet:true at a few moments, then export_video.`;
}

// ---------- the same story in another language ----------

/** A translated scene over the original: lists item by item (the translation's length), objects key by key. */
function overlay(orig, tr) {
  if (Array.isArray(tr)) return tr.map((x, i) => overlay(Array.isArray(orig) ? orig[i] : undefined, x));
  if (tr && typeof tr === 'object' && orig && typeof orig === 'object' && !Array.isArray(orig)) {
    const out = { ...orig };
    for (const [k, v] of Object.entries(tr)) out[k] = overlay(orig[k], v);
    return out;
  }
  return tr === undefined ? orig : tr;
}

tool('translate_story', 'The same video in another language: every sentence is read again in the new language with the same voice (ElevenLabs), and the same scenes (photos, rings, seabed, cards, map) are built in a new project on the new voice\'s words, with the texts on screen and the subtitles translated. For a video made with make_story. Run it with dryRun first: it says how many ElevenLabs characters the voice will use.', {
  project: projectArg,
  language: z.string().describe('The new language as an ISO code: en, de, fr, it, es…'),
  // Only what changes is given (a ring's new word without its place, a label's text…), so the scene's fields are not checked here.
  scenes: z.array(z.object({ id: z.string().optional(), lines: z.array(z.string()).optional().describe('The scene\'s sentences in the new language, in order. "|" marks where a subtitle breaks.'), altAt: when }).catchall(z.any())).describe('Every scene of the original, in order (same ids), with its sentences and, in make_story\'s fields, its texts on screen translated: headline, chips (text and an "at" word of the NEW sentences), rings\' and glows\' "at" words, name / alt / latin, the cards\' title / channel / pill / url, panels big / small, map labels as {text, place: the Greek place name}. A list replaces the original\'s item by item (give every item you keep, at least its text or word); what you leave out stays as it was.'),
  name: z.string().optional().describe('Default: the original\'s name with the language, e.g. "The harbour – Short (EN)".'),
  brand: z.string().optional().describe('The brand text in the corner, translated.'),
  voice: z.string().optional().describe('ElevenLabs voice id. Default: the voice that read the original (from its script), else the default voice.'),
  model: z.string().optional().describe('ElevenLabs model. Default: eleven_v3 (reads many languages and takes the language code).'),
  dryRun: z.boolean().default(false).describe('Only check the scenes and count the characters; nothing is generated.'),
}, async (a) => {
  const srcId = store.resolveProjectId(a.project);
  const src = store.loadProject(srcId);
  const spec = src.story;
  if (!spec) throw new Error(`"${src.name}" was not made with make_story by this version of Montaz. Run make_story for it once more, then translate it.`);
  const lang = a.language.trim().toLowerCase();
  const LANG = lang.toUpperCase();
  const st = spec.fishVideos ? stories.readFishStory(spec.fishVideos.root, spec.fishVideos.fish, spec.fishVideos.video) : null;
  const kindOf = (sid) => (/^(reveal|name)/.test(sid) ? 'reveal' : /^map/.test(sid) ? 'map' : sid === 'full' ? 'full' : /^(cta|app|outro)$/.test(sid) ? 'cta' : 'fish');

  // The original's scenes, in order, with how long they wait before their first sentence and after their last.
  const asked = new Map((spec.scenes || []).filter((s) => s.id).map((s) => [s.id, s]));
  const orig = st
    ? st.scenes.map((b) => {
        const ls = st.lines.filter((l) => l.scene === b.id);
        const last = ls[ls.length - 1];
        const kind = asked.get(b.id)?.kind || kindOf(b.id);
        return { id: b.id, spoken: ls.length, lead: b.lineAt - b.start, tail: last ? b.end - (last.start + last.duration) : undefined, length: kind === 'full' || kind === 'cta' || !ls.length ? b.end - b.start : undefined, spec: asked.get(b.id) || {} };
      })
    : (spec.scenes?.length ? spec.scenes : [{}]).map((s, i) => ({ id: s.id || `scene${i + 1}`, spoken: 1, spec: { ...s, id: s.id || `scene${i + 1}` } }));
  const given = a.scenes.map((s, i) => ({ ...s, id: s.id || orig[i]?.id }));
  const byId = new Map(given.map((s) => [s.id, s]));
  const unknown = given.filter((s) => !orig.some((o) => o.id === s.id)).map((s) => s.id);
  if (unknown.length) throw new Error(`No scene ${unknown.map((x) => `"${x}"`).join(', ')} in "${src.name}". Its scenes: ${orig.map((o) => o.id).join(', ')}.`);
  const missing = orig.filter((o) => o.spoken && !byId.get(o.id)?.lines?.length).map((o) => o.id);
  if (missing.length) throw new Error(`These scenes are spoken in the original but have no sentences: ${missing.join(', ')}. Give each its "lines" in the new language.`);
  const chars = given.reduce((n, s) => n + (s.lines || []).reduce((k, l) => k + spoken(l).length, 0), 0);
  const voiceId = a.voice || st?.voice?.id || readConfig().defaultVoiceId;
  const voiceName = a.voice ? a.voice : st?.voice?.id ? `${st.voice.name || st.voice.id} (as in the original)` : voiceId ? 'the default voice' : '';
  const model = a.model || 'eleven_v3';
  const nLines = given.reduce((n, s) => n + (s.lines || []).length, 0);
  if (a.dryRun) return text(`Ready to translate "${src.name}" into ${LANG}: ${orig.length} scenes, ${nLines} sentences, ${chars} characters for ElevenLabs (about ${Math.round(chars / 15)} s of voice), voice ${voiceName || 'NOT SET (give voice)'}, model ${model}. Nothing was generated. Run again without dryRun to make it.`);
  if (!voiceId) throw new Error('No voice: give voice (an ElevenLabs voice id; more → list_voices).');

  // A new project, then the voice sentence by sentence.
  const name = a.name || (st ? `${st.name || st.fish} – ${st.video === 'short' ? 'Short' : 'YouTube'} (${LANG})` : `${src.name} (${LANG})`);
  const pid = store.createProject(name, m.formatOf(src)).id;
  const layoutIn = [];
  for (const o of orig) {
    const g = byId.get(o.id) || {};
    const lines = [];
    for (const [i, line] of (g.lines || []).entries()) {
      let asset;
      try {
        asset = await eleven.generateVoiceover(pid, { text: spoken(line), voiceId, modelId: model, languageCode: lang, name: `${lang}-${o.id}-${i + 1}` });
      } catch (e) {
        throw new Error(`The voice stopped at scene "${o.id}", sentence ${i + 1}: ${e.message}\nThe project "${name}" keeps the sentences made so far.`);
      }
      lines.push({ text: line, duration: asset.duration || 0, words: asset.transcript?.words || [], assetId: asset.id });
    }
    layoutIn.push({ id: o.id, lines, lead: o.lead, tail: o.tail, length: o.length });
  }
  const lay = layoutVoice(layoutIn);
  const audio = lay.audio.map((x) => ({ assetId: layoutIn[x.scene].lines[x.line].assetId, start: x.start, name: spoken(layoutIn[x.scene].lines[x.line].text).slice(0, 40) }));
  const base = lay.scenes.map((s, i) => ({ ...s, text: layoutIn[i].lines.map((l) => spoken(l.text)).join(' ') }));
  const scenes = orig.map((o) => {
    const { lines, ...g } = byId.get(o.id) || {};
    // The other name appears on its own first word ("or julida" on "or"), not on the Greek «αλλιώς».
    if (g.alt && g.altAt == null) g.altAt = g.alt.split(/\s+/)[0];
    return overlay(o.spec, { ...g, id: o.id });
  });
  const report = await makeStory(
    { ...spec, project: undefined, name: undefined, narration: undefined, subtitles: undefined, scenes },
    { projectId: pid, language: lang, brand: a.brand, name: st ? st.names?.[lang] || '' : '', from: src.id, timing: { cues: lay.cues, words: lay.words, audio, duration: lay.duration, base } },
  );
  return text(`${LANG} voice: ${nLines} sentences, ${chars} characters, ${r2(lay.duration)} s (the original: ${r2(m.projectDuration(src))} s).\n${report}`);
});


tool('check_voice', 'Listen to the voice (track A1) the way a narrated video is checked before it goes out: statements whose pitch goes up at the end (sound like questions), pauses where the text has no punctuation (sound like cuts), commas and full stops read straight through, clicks or breaths after the voice stops, sentences louder or quieter than the rest, pace. Uses transcripts or the subtitles for the text. Answers in a few lines.', {
  project: projectArg,
}, async ({ project }) => text(await checkVoice(store.resolveProjectId(project))), { readOnlyHint: true });

/** The clips a sound tool works on: the ones named, else every clip with sound on a track (default: the voice, A1). */
function soundClipIds(p, clips, track) {
  if (clips?.length) return clips;
  const t = p.tracks.find((x) => x.id === (track || 'A1')) || (!track && p.tracks.find((x) => x.kind === 'audio'));
  if (!t) throw new Error(`No track ${track || 'A1'}. Give clips or a track.`);
  return t.clips.map((c) => c.id);
}

tool('check_noise', 'Listen for background noise under a voice (default: every clip on the voice track A1), measured in its pauses, per file: mains hum (50/60 Hz), hiss or a fan, low rumble (wind, traffic), crackle and clicks, clipping. Says which clean_audio preset fits. Answers in a few lines. Generated voices (ElevenLabs) are normally clean.', {
  project: projectArg,
  clips: z.array(z.string()).optional(),
  track: z.string().optional().describe('Default A1.'),
}, async ({ project, clips, track }) => {
  const id = store.resolveProjectId(project);
  return text(clean.describeNoise(await clean.checkNoise(id, soundClipIds(store.loadProject(id), clips, track))));
}, { readOnlyHint: true });

tool('clean_audio', `Take background noise out of the sound of clips (default: every clip on A1). Each file gets a cleaned copy and the clips switch to it; the original stays ("original" switches back) and restore_version undoes it. Presets: ${CLEAN_PRESETS.map((x) => `${x.id} (${x.hint})`).join('; ')}. Run check_noise first to choose. "isolate" sends the sound to ElevenLabs and costs credits: ask the person first.`, {
  project: projectArg,
  preset: z.enum(CLEAN_IDS),
  clips: z.array(z.string()).optional(),
  track: z.string().optional().describe('Default A1.'),
}, async ({ project, preset, clips, track }) => {
  const id = store.resolveProjectId(project);
  const r = await clean.cleanClips(id, soundClipIds(store.loadProject(id), clips, track), preset, { source: 'ai' });
  if (!r.changed) return text(`Nothing changed: the clips already use ${preset === 'original' ? 'the original sound' : `the "${preset}" cleaning`}.`);
  const after = preset === 'original' ? '' : `\n${clean.describeNoise(await clean.checkNoise(id, soundClipIds(r.project, clips, track)).catch(() => []))}`;
  return text(`${preset === 'original' ? 'Back to the original sound' : `Cleaned with "${preset}"`}: ${r.changed} clip(s), ${r.files} file(s).${preset === 'original' ? '' : ' The originals are kept; preset "original" switches back.'}${after ? '\nNow:' + after : ''}`);
});

tool('check_layout', 'Check a video\'s layout without looking at pictures: text running out of the frame, texts on top of each other, labels covering a photo\'s subject (its non-transparent part), photos cut off at the edges, text where Reels/TikTok/Shorts put their buttons. Answers in a few lines.', {
  project: projectArg,
  times: z.array(z.number()).optional().describe('Default: every label, ring and photo once settled.'),
}, async ({ project, times }) => {
  const id = store.resolveProjectId(project);
  const p = store.loadProject(id);
  const ts = times?.length ? times : layoutTimes(p);
  if (!ts.length) return text('Nothing to check: no text or pictures on the timeline.');
  const data = await jobs.layoutAt(id, ts);
  return text(`Checked ${ts.length} moments.\n${describeIssues(layoutIssues(data, { safeBottom: p.height > p.width ? 400 : 0 }))}`);
}, { readOnlyHint: true });

tool('check_video', 'Check a film before you show or export it: black holes and flashes, files that are gone, the same moment twice, clips seen for a blink, words cut in the middle, music that stops too early or covers voices, jerky slow motion, too much zoom, texts too short to read, and the layout of texts and pictures. "file" looks at a finished MP4 instead: length, black pictures, silence, loudness (export_video and export_status do that by themselves).', {
  project: projectArg,
  file: z.string().optional().describe('Absolute path of an exported film.'),
}, async ({ project, file }) => {
  if (file) return text(tellFilm(await lookAtFilm(resolvePath(file))));
  const id = store.resolveProjectId(project);
  const p = store.loadProject(id);
  if (!m.projectDuration(p)) return text('The timeline is empty.');
  const out = [`"${p.name}", ${m.fmtTime(m.projectDuration(p))}`, describeFindings(checkTimeline(p))];
  const times = layoutTimes(p);
  if (times.length) out.push(`Layout (${times.length} moments):\n${await jobs.layoutAt(id, times).then((d) => describeIssues(layoutIssues(d, { safeBottom: p.height > p.width ? 400 : 0 })), (e) => `could not be checked: ${e.message}`)}`);
  return text(`${out.join('\n')}\n\nIt cannot judge the pictures: render_frames {"times": "shots"}.`);
}, { readOnlyHint: true });

// ---------- how things are done well ----------

const GUIDES = {
  speech: 'cleaning up a recording of somebody talking, talk in footage, captions, subtitle files',
  effects: 'slow and fast motion, zoom, repairs, colours, transitions',
  graphics: 'the ready graphics (labels, titles, counters, charts, map, marks, grain) and their fields; your own in HTML',
  narration: 'a video from a script, or from a narration with its SRT and pictures',
  stories: 'drawn scenes with make_story; the same video in another language',
  formats: 'vertical from landscape, project files',
};
tool('guide', 'How something is done well in Montaz, step by step, with the tools and numbers that work. Read the one you need before you begin.', {
  about: z.enum(Object.keys(GUIDES)).describe(Object.entries(GUIDES).map(([k, v]) => `${k}: ${v}`).join('; ')),
}, async ({ about }) => text(fs.readFileSync(path.join(APP_ROOT, 'mcp', 'guides', `${about}.md`), 'utf8').replace('{{pieces}}', () => pieceList())), { readOnlyHint: true });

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

tool('render_frames', 'See the edited video exactly as the export will look (captions, text and graphics included): the whole film at a glance, or stills at chosen times. Use it to check your work.', {
  project: projectArg,
  times: z.union([z.array(z.number()).min(1).max(48), z.enum(['shots', 'cuts', 'sentences'])]).describe('Timeline seconds (more than 8: always in sheets). "shots": the middle of every shot, up to 48 in one picture. "cuts": how every shot begins and ends. "sentences": the end of every voice clip.'),
  sheet: z.boolean().default(false).describe('The chosen times side by side in one smaller picture (about a third of the tokens).'),
  from: z.number().default(0).describe('With shots and cuts: from this second on, for a longer film.'),
}, async ({ project, times, sheet, from }) => {
  const id = store.resolveProjectId(project);
  const p = store.loadProject(id);
  if (times === 'shots' || times === 'cuts') return allShots(id, p, from, times === 'cuts');
  // 4 frames before the end of every sentence (one voice clip each), in sheets of 12.
  const all = times === 'sentences' ? sentenceEnds(p) : times.map(r2);
  if (!all.length) throw new Error('No voice clips on track A1 to take sentences from: give times.');
  if (times === 'sentences' || all.length > 8) sheet = true;
  const frames = await jobs.renderFrames(id, all, { maxSize: sheet ? 560 : 768 });
  if (sheet && frames.length > 1) {
    const content = [];
    for (let i = 0; i < frames.length; i += 12) {
      const part = all.slice(i, i + 12);
      const tile = tileOf(p, p.height > p.width ? 270 : 400);
      const g = await layOut((await Promise.all(frames.slice(i, i + 12).map((f) => fromJpegs(f, tile.width, tile.height)))).map(([rgb], k) => ({ rgb, time: part[k] })), { ...tile, across: part.length <= 4 ? part.length : Math.ceil(part.length / 2), above: true });
      content.push({ type: 'text', text: `${i ? '' : times === 'sentences' ? `${all.length} sentence ends. ` : ''}At ${part.join(', ')} s (written over each):` });
      content.push({ type: 'image', data: g.jpeg.toString('base64'), mimeType: 'image/jpeg' });
    }
    return { content };
  }
  const content = [];
  frames.forEach((f, i) => {
    content.push({ type: 'text', text: `Frame at ${all[i]}s:` });
    content.push({ type: 'image', data: f.toString('base64'), mimeType: 'image/jpeg' });
  });
  return { content };
}, { readOnlyHint: true });

/** A small picture of the project's shape, `width` wide. */
const tileOf = (p, width) => ({ width, height: Math.round((width * p.height) / p.width / 2) * 2 });

/** Every shot of the film, numbered, and a line for each: when, which clip, which file. `ends`: its first and last picture. */
async function allShots(id, p, from, ends = false) {
  const length = m.projectDuration(p);
  if (!length) throw new Error('The timeline is empty.');
  if (from >= length) throw new Error(`The film ends at ${r2(length)}.`);
  const all = shotsOf(p);
  let shots = all.filter((s) => s.to > from + 0.006); // `from` comes back from an answer, where it was rounded
  // Films of drawn scenes or one long take: evenly spaced moments say more.
  if (all.length < 3 || !shots.length) shots = Array.from({ length: 24 }, (_, i) => ({ from: from + ((length - from) * i) / 24, to: from + ((length - from) * (i + 1)) / 24 }));
  const part = shots.slice(0, 48);
  const tile = tileOf(p, p.height > p.width ? 144 : 240);
  const one = 1 / (p.fps || 30);
  const middle = (s) => r2((s.from + s.to) / 2);
  const tiles = part.flatMap((s, i) => {
    if (!ends) return [{ at: middle(s), name: `${i + 1}`, time: s.from }];
    // The first one after a transition, where the shot before it is gone.
    const first = s.from + (s.clip?.start >= s.from - one ? s.clip.transition?.duration || 0 : 0) + one / 2;
    return [{ at: first < s.to - one ? first : middle(s), name: `${i + 1}`, time: s.from }, { at: Math.max(s.from, s.to - one * 1.5), name: '', time: `to ${clock(s.to)}` }];
  });
  const frames = await jobs.renderFrames(id, tiles.map((x) => x.at), { maxSize: Math.max(tile.width, tile.height) });
  const pictures = await Promise.all(frames.map((f) => fromJpegs(f, tile.width, tile.height)));
  const sheets = [];
  for (let i = 0; i < tiles.length; i += 48) sheets.push(await layOut(tiles.slice(i, i + 48).map((x, k) => ({ ...x, rgb: pictures[i + k][0] })), { ...tile, across: p.height > p.width ? 10 : 6, above: true }));
  return { content: [
    { type: 'text', text: `${shots.length > 48 ? `The first 48 of ${shots.length} shots; the rest: from ${r2(part.at(-1).to)}.` : `${part.length} ${part[0].clip ? 'shots' : 'moments'}`} of "${p.name}" (${m.fmtTime(length)}). ${ends ? 'Two pictures of each, how it begins (after its transition) and how it ends; over them its number, its beginning and its end.' : 'Over each: its number and when it begins.'}${part[0].clip ? `\n${part.map((s, i) => `${i + 1} ${clock(s.from)} (${r2(s.to - s.from)} s) ${s.clip.id} ${p.assets[s.clip.assetId]?.name ?? ''}`).join('\n')}` : ''}` },
    ...sheets.map((g) => ({ type: 'image', data: g.jpeg.toString('base64'), mimeType: 'image/jpeg' })),
  ] };
}

/** The end of every voice clip on A1, 4 frames early. */
function sentenceEnds(p) {
  const track = p.tracks.find((t) => t.id === 'A1') || p.tracks.find((t) => t.kind === 'audio');
  const back = 4 / (p.fps || 30);
  return [...new Set((track?.clips || []).filter((c) => c.duration > back * 2).map((c) => r2(c.start + c.duration - back)))].sort((a, b) => a - b);
}

tool('check_computer', 'What this computer has, how busy it is right now and how long exports take on it. Look before long work: a big export, repairs or smooth motion of many clips. With project: how long exporting that one takes, how big it gets, whether it fits on the disk.', {
  project: z.string().optional().describe('Also work out the export of this project (id or name).'),
  quality: z.enum(['draft', 'standard', 'high', '4k']).default('standard').describe('Of that export.'),
}, async ({ project, quality }) => {
  const words = machine.describe(await machine.look());
  if (!project) return text(words);
  const p = store.loadProject(store.resolveProjectId(project));
  return text(`${words}\n\nExport of "${p.name}" (${quality}): ${exportGuess(await machine.estimateExport(p, m.exportSettings(quality, p), path.join(workspaceDir(), 'exports', 'x.mp4')))}`);
}, { readOnlyHint: true });

/** An estimate (machine.estimateExport) in words. */
const exportGuess = (e) => `about ${machine.spell(e.seconds)} for ${m.fmtTime(e.length)} of video, ${machine.gigabytes(e.bytes)}${e.sure ? '' : ' (a first guess)'}.${e.room.ok ? (e.room.tight ? ` Little room would be left on ${e.room.disk}.` : '') : ` It does not fit: ${machine.gigabytes(e.room.need)} needed on ${e.room.disk}, ${machine.gigabytes(e.room.free)} free. Tell the person.`}`;

const exportJobs = new Map();
const seenFilms = new Map(); // job id → what was found in its film: looked at once
const LOOK = 5000; // ms an answer waits for that: many apps give up on a call after a minute
const mute = new Set(); // exports of films that have no sound on the timeline either
async function describeJob(st) {
  if (st.state === 'done') {
    if (!seenFilms.has(st.id)) seenFilms.set(st.id, lookAtFilm(st.output).then((x) => tellFilm(x, { length: st.duration, quiet: mute.has(st.id) }), () => ''));
    let timer;
    const later = new Promise((res) => (timer = setTimeout(res, LOOK, `The file is ready. It is still being looked over (black or silent places): export_status with jobId "${st.id}" tells what was found.`)));
    return `${finished(st)}\n${await Promise.race([seenFilms.get(st.id), later]).finally(() => clearTimeout(timer))}`.trim();
  }
  if (st.state === 'error') return `Export failed: ${st.error}`;
  if (st.state === 'cancelled') return 'Export was cancelled.';
  return `Export ${st.id} is ${st.state}: ${Math.round((st.progress || 0) * 100)}%${st.eta != null ? `, about ${st.eta}s left` : ''}. Call export_status with jobId "${st.id}" to follow it.`;
}
const finished = (st) => `Export finished: ${st.output}\n${st.width}x${st.height}, ${r2(st.duration)}s, ${(st.bytes / 1048576).toFixed(1)} MB, rendered in ${st.seconds}s.${st.missing ? `\nEmpty in it, because the file is no longer where it was: ${st.missing.join(', ')}. Ask the person where it went, import it again and use it in those clips.` : ''}`;

/** A file in a folder, named after the project and not taken yet: "Name.mp4", else "Name (2).mp4"… (nor its .srt). */
function freeName(dir, name, quality) {
  fs.mkdirSync(dir, { recursive: true });
  const clean = String(name || 'Video').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '') || 'Video';
  const base = clean + (quality === 'draft' ? ' (draft)' : quality === '4k' ? ' (4K)' : '');
  for (let n = 1; ; n++) {
    const f = path.join(dir, n === 1 ? `${base}.mp4` : `${base} (${n}).mp4`);
    if (!fs.existsSync(f) && !fs.existsSync(f.replace(/\.mp4$/i, '.srt'))) return f;
  }
}

tool('export_video', 'Render the project to an MP4 file. Returns when finished, or after about 45 seconds with a job id to follow with export_status.', {
  project: projectArg,
  output: z.string().optional().describe('Absolute .mp4 path or a folder (named after the project; never overwrites). Default: exports folder.'),
  quality: z.enum(['draft', 'standard', 'high', '4k']).default('standard').describe('draft: half size and fast, for a quick look. 4k: drawn at 2160 px on the short side (slower).'),
  subtitles: z.boolean().default(false).describe('Also write an .srt with the same name next to the video (for YouTube and players).'),
}, async ({ project, output, quality, subtitles }) => {
  const id = store.resolveProjectId(project);
  const p = store.loadProject(id);
  const stamp = localTime().slice(0, 16).replace(/[:T]/g, '-');
  const out = output && path.isAbsolute(output) && !/\.mp4$/i.test(output) ? freeName(output, p.name, quality) : output || path.join(workspaceDir(), 'exports', `${id}-${stamp}${quality === 'draft' ? '-draft' : quality === '4k' ? '-4k' : ''}.mp4`);
  if (!/\.mp4$/i.test(out) || !path.isAbsolute(out)) throw new Error('output must be an absolute path: a folder, or a file ending in .mp4');
  if (subtitles) {
    const srt = subs.formatSubtitles(p, 'srt');
    if (srt.trim()) {
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out.replace(/\.mp4$/i, '.srt'), srt);
    }
  }
  const q = m.exportSettings(quality, p);
  const guess = await machine.estimateExport(p, q, out).catch(() => null);
  if (guess && !guess.room.ok) throw new Error(`Not started. ${exportGuess(guess)}`);
  const { id: jobId, done } = jobs.startJob({ type: 'video', projectId: id, output: out, fps: p.fps, ...q });
  exportJobs.set(jobId, done);
  if (!isHeard(p)) mute.add(jobId);
  const st = await jobs.waitJob(jobId, done, 45);
  return text((await describeJob(st)) + (guess && st.state !== 'done' && st.state !== 'error' ? `\nExpected on this computer: ${exportGuess(guess)}` : ''));
});

tool('deliver', 'Hand over the finished videos of a written story (make_story with fishVideos): into <folder>\\<name>\\ "<name> – Short.mp4", "<name> – YouTube.mp4" (4K), their "… υπότιτλοι.srt", the story\'s texts with the YouTube chapters, and Φωνή\\ (narration MP3s at −16 LUFS, whole and by section, and the text). Refuses while check_voice finds cuts or punctuation read through. Replaces an earlier delivery.', {
  projects: z.array(z.string()).min(1).max(2).describe('The Short and/or the YouTube project.'),
  folder: z.string().describe('Absolute folder; one named after the video is made inside.'),
  name: z.string().optional().describe('Name on the files (default: the story\'s name).'),
  quality: z.enum(['draft', 'high', '4k']).optional().describe('Default: high for the Short, 4k for YouTube.'),
}, async ({ projects, folder, name, quality }) => {
  if (!path.isAbsolute(folder)) throw new Error('folder must be an absolute path.');
  const list = projects.map((ref) => {
    const id = store.resolveProjectId(ref);
    return { id, p: store.loadProject(id) };
  });
  const labels = list.map((x) => deliver.labelOf(x.p));
  if (new Set(labels).size !== labels.length) throw new Error(`Give one Short (portrait) and one YouTube (landscape) project, not two of a kind (${labels.join(', ')}).`);
  const blocked = [];
  for (const x of list) {
    const g = await deliver.voiceGate(x.id);
    if (g.blocked) blocked.push(`${x.p.name}:\n${g.report}`);
  }
  if (blocked.length) throw new Error(`Not delivered: the voice stops where it should not, or runs through punctuation. Fix it first (another take, or « — » for a run-on comma), then deliver again.\n\n${blocked.join('\n\n')}`);
  const nm = deliver.deliveryName(list, name);
  const dir = deliver.deliveryDir(folder, nm);
  const { files, chapters, notes, video } = await deliver.deliverFiles(list, dir, nm);
  const started = list.map((x) => {
    const label = deliver.labelOf(x.p);
    const q = m.exportSettings(quality || (label === 'YouTube' ? '4k' : 'high'), x.p);
    const { id: jobId, done } = jobs.startJob({ type: 'video', projectId: x.id, output: video[label], fps: x.p.fps, ...q });
    exportJobs.set(jobId, done);
    return `- ${path.basename(video[label])}: export_status with jobId "${jobId}"`;
  });
  const rel = (f) => path.relative(dir, f);
  return text(`Delivering "${nm}" into ${dir}\nWritten:\n${files.map((f) => `- ${rel(f)}`).join('\n')}\nRendering:\n${started.join('\n')}${chapters.length ? `\nYouTube chapters:\n${chapters.join('\n')}` : ''}${notes.length ? `\nNotes:\n- ${notes.join('\n- ')}` : ''}`);
});

tool('export_status', 'Follow a running export.', { jobId: z.string(), wait: z.number().default(40).describe('Seconds to wait for it to finish before answering.') }, async ({ jobId, wait }) => {
  return text(await describeJob(await jobs.waitJob(jobId, exportJobs.get(jobId) || null, Math.min(50, wait))));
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

if (extra.size) {
  // By topic, names only: the first call with a name gives its description and parameters.
  const TOPICS = [
    ['Speech', 'check_voice (pitch, pauses, levels), check_noise, clean_audio, transcribe, get_transcript, fix_transcript, rewrite_transcript, snap_to_speech, cut_ranges, remove_silences, set_captions'],
    ['Subtitle files', 'read_subtitles, import_subtitles, export_subtitles, find_material'],
    ['Whole videos', 'make_narrated_video (SRT + pictures), make_story (drawn scenes), translate_story, deliver, list_looks, save_look'],
    ['Layout', 'check_layout (texts and pictures at given moments; check_video does it for all)'],
    ['ElevenLabs', 'list_voices, generate_voiceover, generate_sound'],
    ['Clips', 'find_moments (shots, beats), split_clip, speed_ramp, smooth_motion, move_picture (zoom), repair_picture (shake, grain), duplicate_clips, update_track, grade_clips, match_color'],
    ['How-to', `guide (step by step: ${Object.keys(GUIDES).join(', ')})`],
    ['The person', 'remember (a lasting taste, for next time)'],
    ['This computer', 'check_computer (its strength, how busy, how long an export takes)'],
    ['Projects', 'update_project (name, format, fps), duplicate_project, save_project_file, open_project_file, restore_version (undo), list_versions'],
  ];
  const named = new Set(TOPICS.flatMap(([, l]) => l.split(', ').map((x) => x.split(' ')[0])));
  const rest = [...extra.keys()].filter((n) => !named.has(n));
  const list = [...TOPICS.map(([k, l]) => `${k}: ${l}`), ...(rest.length ? [`Other: ${rest.join(', ')}`] : [])].join('\n');
  server.registerTool('more', {
    description: `More Montaz tools, run through this one: "tool" alone shows its parameters (several at once: names with commas), then "tool" and "args" ({} for none).\n${list}`,
    inputSchema: { tool: z.string().describe('A name of the list above.'), args: z.record(z.string(), z.any()).optional() },
  }, async ({ tool: names, args }, ex) => {
    const wanted = [...new Set(names.split(/[\s,;]+/).filter(Boolean))];
    const unknown = wanted.filter((n) => !extra.has(n));
    if (!wanted.length || unknown.length) return { isError: true, content: [{ type: 'text', text: unknown.every((n) => CORE.has(n)) && unknown.length ? `${unknown.join(', ')}: a tool of its own, not run through "more".` : `No tool ${unknown.join(', ') || 'named'} here. There are:\n${list}` }] };
    if (!args) return text(wanted.map((n) => paramsText(n, extra.get(n))).join('\n\n'));
    if (wanted.length > 1) return { isError: true, content: [{ type: 'text', text: 'One tool at a time with "args".' }] };
    const [name] = wanted;
    const t = extra.get(name);
    const parsed = z.object(t.shape).safeParse(args);
    if (!parsed.success) return { isError: true, content: [{ type: 'text', text: `Wrong args: ${parsed.error.issues.map((i) => `${i.path.join('.') || 'args'}: ${i.message}`).join('; ')}\n\n${paramsText(name, t)}` }] };
    return t.run(parsed.data, ex);
  });
}

// The kinds of video as ready requests, for AI apps that show them (Claude: /montaz:hunting; others in their menus).
for (const k of KINDS) {
  server.registerPrompt(k.id, {
    title: `${k.name.en} · ${k.name.el}`,
    description: `${k.film.en[0].toUpperCase()}${k.film.en.slice(1)}. ${k.what.en}`,
    argsSchema: { footage: z.string().optional().describe('Folder with the footage (absolute path)'), wishes: z.string().optional().describe('What you want in it, in your own words') },
  }, ({ footage: at, wishes }) => ({
    messages: [{ role: 'user', content: { type: 'text', text: `${orderOf({ kind: k.id, footage: at ? [at] : [], wishes })}\n(Follow what start_video answers; ask me only what it leaves open.${at ? ' If that folder is not there, its path was cut at a space: ask me for it.' : ''})` } }],
  }));
}

// The open Montaz window shows "Claude connected" while this server runs (core/presence.mjs).
server.server.oninitialized = () => presence.announce(server.server.getClientVersion()?.name);
process.stdin.once('end', footage.stopSurveys); // the conversation is over: nothing goes on looking into files
await server.connect(new StdioServerTransport());
presence.announce();
