// The local server behind the Montaz window. It listens on 127.0.0.1 only and wants a token on every request.
// It serves the interface, the project's media files, and a small JSON API over the core modules.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { APP_ROOT, publicConfig, workspaceDir, writeConfig } from '../core/config.mjs';
import * as store from '../core/project.mjs';
import * as media from '../core/media.mjs';
import * as eleven from '../core/elevenlabs.mjs';
import * as jobs from '../core/render-client.mjs';
import * as bundle from '../core/bundle.mjs';
import * as clean from '../core/audioclean.mjs';
import { matchColour } from '../core/colourmatch.mjs';
import { makingNow, stopMaking } from '../core/copies.mjs';
import { askLight, dropLight, lightOf, lightState, stopLight } from '../core/light.mjs';
import { repairClips } from '../core/repair.mjs';
import { serveFeed } from '../core/feed.mjs';
import { findMoments } from '../core/moments.mjs';
import { smoothClips } from '../core/smooth.mjs';
import * as whisper from '../core/whisper.mjs';
import * as machine from '../core/machine.mjs';
import { localTime } from '../core/paths.mjs';
import { connectedClients } from '../core/presence.mjs';
import { appLink, codexConfig, keepReady, makeReady } from '../core/assistants.mjs';
import * as kinds from '../core/kinds.mjs';
import { stopSurveys, survey } from '../core/survey.mjs';
import { addClip } from '../shared/model.js';
import * as subs from '../shared/subtitles.js';
import { KINDS } from '../shared/kinds.js';
import { pointerOf, wishesOf } from '../shared/request.js';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif', '.bmp': 'image/bmp',
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.mkv': 'video/x-matroska',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.oga': 'audio/ogg', '.flac': 'audio/flac', '.opus': 'audio/ogg',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ico': 'image/x-icon',
};

class HttpError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > 80 * 1024 * 1024) throw new HttpError(413, 'Request too large.');
    chunks.push(c);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'The request body is not valid JSON.');
  }
}

/** Compares a secret in constant time. */
function sameSecret(given, secret) {
  if (typeof given !== 'string') return false;
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(body);
}

function sendFile(req, res, file, { cache = false } = {}) {
  let stat;
  try {
    stat = fs.statSync(file);
  } catch {
    res.writeHead(404).end('Not found');
    return;
  }
  const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
  const headers = { 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': cache ? 'max-age=3600' : 'no-cache' };
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (range && stat.size > 0) {
    let start = range[1] ? parseInt(range[1], 10) : 0;
    let end = range[2] ? parseInt(range[2], 10) : stat.size - 1;
    if (!range[1] && range[2]) {
      start = Math.max(0, stat.size - parseInt(range[2], 10));
      end = stat.size - 1;
    }
    end = Math.min(end, stat.size - 1);
    if (start > end) {
      res.writeHead(416, { 'content-range': `bytes */${stat.size}` }).end();
      return;
    }
    res.writeHead(206, { ...headers, 'content-range': `bytes ${start}-${end}/${stat.size}`, 'content-length': end - start + 1 });
    fs.createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res);
    return;
  }
  res.writeHead(200, { ...headers, 'content-length': stat.size });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
}

/** How an AI app should start the Montaz MCP server on this machine. */
function mcpConfig() {
  const script = path.join(APP_ROOT, 'mcp', 'server.mjs');
  const packaged = process.versions.electron && !/[\/]node_modules[\/]electron[\/]/.test(process.execPath);
  return packaged ? { command: process.execPath, args: [script], env: { ELECTRON_RUN_AS_NODE: '1' } } : { command: 'node', args: [script] };
}

/** The same as one command for a terminal, for Claude Code in every folder. */
function claudeCommand({ command, args, env = {} }) {
  const vars = Object.entries(env).map(([k, v]) => `--env ${k}=${v} `).join(''); // another option must follow it, not the name
  return `claude mcp add ${vars}--scope user montaz -- ${[command, ...args].map((x) => (/^[\w@%+=:./\\-]+$/.test(x) ? x : `"${x}"`)).join(' ')}`;
}

/** A folder with footage in numbers, for the window where a video is ordered. */
function footageOf(s) {
  const of = (type) => s.worth.filter((x) => x.facts.type === type).length;
  return {
    folder: s.folder,
    videos: of('video'),
    photos: of('image'),
    sounds: of('audio'),
    seconds: Math.round(s.worth.reduce((n, x) => n + (x.facts.type === 'video' ? x.facts.duration || 0 : 0), 0)),
    bytes: s.worth.reduce((n, x) => n + x.size, 0),
    copies: s.list.filter((x) => x.copyOf).length,
    pieces: s.list.filter((x) => x.pieceOf).length,
    away: s.list.filter((x) => x.away).length,
  };
}

/**
 * `job`: the server of an export or of still frames. Its page sees `job.project` (the project as it was when the job
 * started, whatever is edited meanwhile) and gets its video pictures from `job.feed`.
 */
export async function startServer({ port = 0, token = crypto.randomBytes(18).toString('hex'), native = {}, job = null } = {}) {
  // A projects' folder that Claude or ChatGPT was opened in before gets this version's commands, and where Montaz is now.
  if (!job && native.openAssistant) keepReady(workspaceDir(), mcpConfig());
  const dist = path.join(APP_ROOT, 'dist');
  const clients = new Set();
  const liveJobs = new Map();
  // The ElevenLabs account is asked at most every 10 minutes (and again when the key changes).
  let account = null;
  const broadcast = (event, data) => {
    const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const c of clients) c.write(msg);
  };

  // Tell the open window when a project file changes on disk (that is how the edits of an AI app show up live).
  const timers = new Map();
  let watcher = null;
  try {
    if (!job) watcher = fs.watch(store.projectsDir(), { recursive: true }, (_ev, filename) => {
      if (!filename) return;
      const parts = String(filename).split(/[\\/]/);
      const id = parts[0];
      if (parts.length === 1 || parts[1] === 'project.json') {
        clearTimeout(timers.get(id));
        timers.set(id, setTimeout(() => {
          let rev = -1;
          try {
            rev = JSON.parse(fs.readFileSync(store.projectFile(id), 'utf8')).rev;
          } catch {
            /* removed or mid-write */
          }
          broadcast('project', { id, rev });
        }, 120));
      }
    });
  } catch (e) {
    console.error('Could not watch the projects folder:', e.message);
  }

  const api = async (req, res, url) => {
    const seg = url.pathname.split('/').filter(Boolean).slice(1).map(decodeURIComponent);
    const m = req.method;
    const is = (method, ...pattern) => m === method && seg.length === pattern.length && pattern.every((x, i) => x === '*' || x === seg[i]);

    if (is('GET', 'state')) return sendJson(res, 200, { config: publicConfig(), projects: store.listProjects({ covers: true }), native: Object.keys(native), appRoot: APP_ROOT, mcp: mcpConfig() });
    if (is('POST', 'config')) {
      const b = await readJson(req);
      const patch = {};
      for (const k of ['elevenLabsKey', 'defaultVoiceId', 'defaultVoiceName', 'ttsModel', 'language']) if (k in b) patch[k] = b[k];
      if ('autoUpdate' in b) patch.autoUpdate = b.autoUpdate === true;
      if ('transcribeEngine' in b) patch.transcribeEngine = b.transcribeEngine === 'local' || b.transcribeEngine === 'elevenlabs' ? b.transcribeEngine : '';
      if ('whisperModel' in b) patch.whisperModel = b.whisperModel === 'small' ? 'small' : 'turbo';
      // The person's own requests for the AI panel: plain texts, a few of them.
      if (Array.isArray(b.prompts)) patch.prompts = b.prompts.filter((p) => typeof p === 'string' && p.trim()).slice(0, 30).map((p) => p.trim().slice(0, 2000));
      // Where projects are kept. Takes full effect (live updates from an AI app) after Montaz restarts.
      if ('workspace' in b) {
        if (!path.isAbsolute(String(b.workspace)) || /^(\\\\|\/\/)/.test(String(b.workspace))) throw new HttpError(400, 'Choose a folder on this computer.');
        fs.mkdirSync(path.join(b.workspace, 'projects'), { recursive: true });
        patch.workspace = b.workspace;
      }
      writeConfig(patch);
      if ('elevenLabsKey' in patch) account = null;
      return sendJson(res, 200, { config: publicConfig() });
    }
    // Who is connected: the AI apps (one entry per running MCP server) and ElevenLabs.
    if (is('GET', 'status')) return sendJson(res, 200, { claude: connectedClients(), elevenLabs: { hasKey: publicConfig().hasElevenLabsKey } });
    // The kinds of video with the person's own notes, for the window where a video is ordered.
    if (is('GET', 'kinds')) {
      return sendJson(res, 200, { kinds: [
        ...KINDS.map(({ id, icon, name, what }) => ({ id, icon, name, what, own: false, notes: kinds.notesOf(id) })),
        ...kinds.ownKinds().map(({ id, name }) => ({ id, icon: 'anim', name: { en: name, el: name }, what: null, own: true, notes: kinds.notesOf(id) })),
      ] });
    }
    if (is('POST', 'kinds')) {
      const b = await readJson(req);
      return sendJson(res, 200, { id: kinds.newKind(b.name, b.notes) });
    }
    if (is('PUT', 'kinds', '*')) {
      kinds.setNotes(seg[1], (await readJson(req)).notes);
      return sendJson(res, 200, { ok: true });
    }
    if (is('DELETE', 'kinds', '*')) {
      kinds.removeKind(seg[1]);
      return sendJson(res, 200, { ok: true });
    }
    // The folder of a new video: how much is in it. Looking into its files goes on until nobody waits for them.
    if (is('POST', 'footage')) {
      const b = await readJson(req);
      if (!b.path || !path.isAbsolute(b.path) || !fs.existsSync(b.path)) throw new HttpError(400, 'There is no such folder.');
      return sendJson(res, 200, footageOf(await survey(b.path)));
    }
    if (is('DELETE', 'footage')) {
      stopSurveys();
      return sendJson(res, 200, { ok: true });
    }
    // Claude and ChatGPT: which of them is on this computer, how they are connected by hand, and opening one of them in
    // the projects' folder with a message written there. The link is made here; the page only names the app.
    if (is('GET', 'assistants')) {
      const mcp = mcpConfig();
      const apps = native.assistants ? await native.assistants() : null; // in a browser nothing can be opened
      return sendJson(res, 200, { folder: workspaceDir(), apps, mcp, codex: codexConfig(mcp).replace(/^#.*\n/, ''), claudeCommand: claudeCommand(mcp) });
    }
    if (is('POST', 'assistants', 'open')) {
      if (!native.openAssistant) throw new HttpError(404, 'Not available outside the desktop app.');
      const b = await readJson(req);
      const lang = b.lang === 'el' ? 'el' : 'en';
      const folder = workspaceDir();
      const message = b.request ? pointerOf(b.request, lang) : lang === 'el' ? 'Βλέπεις τα projects μου στο Montaz;' : 'Can you see my Montaz projects?';
      const link = appLink(b.app, { message, folder }); // only Claude and ChatGPT
      const { kept } = makeReady(folder, mcpConfig());
      if (b.request) {
        stopSurveys(); // what was found is kept; the rest is looked at by the AI app's own server
        kinds.saveRequest({ kind: b.request.kind, footage: b.request.footage, wishes: wishesOf(b.request, lang) });
      }
      await native.openAssistant({ link });
      writeConfig({ assistant: b.app });
      return sendJson(res, 200, { kept });
    }
    // What this computer is, what it can do and how busy it is (core/machine.mjs), for its own window.
    if (is('GET', 'computer')) return sendJson(res, 200, await machine.look({ again: url.searchParams.get('again') === '1' }));
    // A video copy being made (POST …/smooth, …/repair): how far it is, and stopping it.
    if (is('GET', 'making')) return sendJson(res, 200, { progress: makingNow()?.progress ?? null });
    if (is('POST', 'making', 'stop')) {
      stopMaking();
      return sendJson(res, 200, { ok: true });
    }
    // Free transcription on this computer: is it installed, and how far a download has got.
    if (is('GET', 'whisper')) return sendJson(res, 200, whisper.whisperStatus());
    if (is('POST', 'whisper', 'install')) {
      whisper.installInBackground().catch(() => {});
      return sendJson(res, 200, whisper.whisperStatus());
    }
    if (is('GET', 'elevenlabs', 'account')) {
      if (!account || Date.now() - account.at > 600000 || url.searchParams.get('fresh')) account = { at: Date.now(), info: await eleven.accountInfo() };
      return sendJson(res, 200, account.info);
    }
    if (is('GET', 'events')) {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
      res.write('retry: 1500\n\n');
      clients.add(res);
      req.on('close', () => clients.delete(res));
      return;
    }
    if (is('GET', 'voices')) return sendJson(res, 200, { voices: await eleven.listVoices(url.searchParams.get('search') || '') });
    if (is('POST', 'native', '*')) {
      const fn = native[seg[1]];
      if (!fn) throw new HttpError(404, 'Not available outside the desktop app.');
      return sendJson(res, 200, { result: await fn(await readJson(req)) });
    }

    if (is('POST', 'projects')) {
      const b = await readJson(req);
      const p = store.createProject(b.name || 'Untitled', b.format, b.fps);
      return sendJson(res, 200, { project: p });
    }
    // Open a .montaz file, a project folder or a project.json from anywhere: it becomes a new project.
    if (is('POST', 'open')) {
      const b = await readJson(req);
      if (!b.path || !path.isAbsolute(b.path)) throw new HttpError(400, 'Give the full path of a .montaz file or a project folder.');
      return sendJson(res, 200, { project: await bundle.openAny(b.path) });
    }
    if (is('GET', 'jobs', '*')) return sendJson(res, 200, jobs.readStatus(seg[1]));
    if (is('POST', 'jobs', '*', 'cancel')) return sendJson(res, 200, { cancelled: jobs.cancelJob(seg[1]) });

    if (seg[0] === 'projects' && seg[1]) {
      const id = seg[1];
      const rest = seg.slice(2);
      const on = (method, ...pattern) => m === method && rest.length === pattern.length && pattern.every((x, i) => x === rest[i]);
      if (on('GET')) return sendJson(res, 200, { project: job?.project || store.loadProject(id) });
      if (on('PUT')) {
        const b = await readJson(req);
        const disk = store.loadProject(id);
        if (disk.rev !== b.baseRev) return sendJson(res, 409, { project: disk });
        const p = b.project;
        p.id = id;
        p.rev = disk.rev;
        store.saveProject(p, { source: 'user', label: b.label || '' });
        return sendJson(res, 200, { rev: p.rev });
      }
      if (on('DELETE')) return sendJson(res, 200, { trashed: store.trashProject(id) });
      if (on('POST', 'duplicate')) return sendJson(res, 200, { project: store.duplicateProject(id, (await readJson(req)).name) });
      if (on('POST', 'import')) {
        const b = await readJson(req);
        const assets = await media.importMedia(id, b.paths || [], { copy: !!b.copy, skipBad: true });
        return sendJson(res, 200, { assets, skipped: assets.skipped, project: store.loadProject(id) });
      }
      if (on('PUT', 'upload')) {
        const file = store.mediaFile(id, url.searchParams.get('name') || 'upload.bin');
        await pipeline(req, fs.createWriteStream(file));
        const assets = await media.importMedia(id, [file]);
        return sendJson(res, 200, { assets, project: store.loadProject(id) });
      }
      // Light copies of recordings that this window cannot play, or not smoothly: { asset id: { state, progress, error } }.
      if (on('GET', 'light') || on('POST', 'light')) {
        const p = store.loadProject(id);
        const plays = (a) => (a?.type === 'video' || a?.type === 'audio') && !a.missing;
        if (m === 'POST') {
          const b = await readJson(req);
          const a = p.assets[b.asset];
          if (!plays(a)) throw new HttpError(404, 'That is not a video or a sound of this project.');
          const file = store.sourceFile(id, a);
          if (b.drop) dropLight(file);
          else askLight(file, { again: !!b.again });
        }
        const copies = Object.values(p.assets).filter(plays).map((a) => [a.id, lightState(store.sourceFile(id, a))]);
        return sendJson(res, 200, { copies: Object.fromEntries(copies.filter(([, s]) => s)) });
      }
      if (on('GET', 'versions')) return sendJson(res, 200, { versions: store.listVersions(id) });
      if (on('POST', 'restore')) return sendJson(res, 200, { project: store.restoreVersion(id, (await readJson(req)).versionId) });
      if (on('POST', 'transcribe')) {
        const b = await readJson(req);
        await whisper.transcribe(id, b.assetId, { languageCode: b.languageCode, engine: b.engine });
        return sendJson(res, 200, { project: store.loadProject(id) });
      }
      if (on('POST', 'tts')) {
        const b = await readJson(req);
        const asset = await eleven.generateVoiceover(id, b);
        const p = store.loadProject(id);
        let clip = null;
        if (b.place !== false) {
          clip = addClip(p, { assetId: asset.id, start: b.start ?? 'end' }, b.track || 'A1');
          store.saveProject(p, { source: 'user', label: 'voiceover' });
        }
        return sendJson(res, 200, { asset, clip, project: store.loadProject(id) });
      }
      if (on('POST', 'sound')) {
        const b = await readJson(req);
        const asset = await eleven.generateSound(id, b);
        return sendJson(res, 200, { asset, project: store.loadProject(id) });
      }
      // Background noise: what is under the sound of some clips, and taking it out (a cleaned copy; the original stays).
      if (on('POST', 'noise')) return sendJson(res, 200, { reports: await clean.checkNoise(id, (await readJson(req)).clipIds || []) });
      if (on('POST', 'clean')) {
        const b = await readJson(req);
        return sendJson(res, 200, await clean.cleanClips(id, b.clipIds || [], b.preset, { source: 'user' }));
      }
      // The colours of some clips brought to one look, or to a reference clip's.
      if (on('POST', 'match')) {
        const b = await readJson(req);
        const r = await matchColour(id, b.clipIds || [], { reference: b.reference || null, strength: b.strength ?? 0.8, source: 'user' });
        return sendJson(res, 200, { project: r.project, changed: r.results.length, failed: r.failed });
      }
      // In-between pictures for slow motion, in a copy; or back to the original file.
      if (on('POST', 'smooth')) {
        const b = await readJson(req);
        return sendJson(res, 200, await smoothClips(id, b.clipIds || [], b.mode === 'original' ? 'original' : 'smooth', { source: 'user' }));
      }
      // Shake, grain, haze and softness put right, in a copy; with all 'off', back to the original picture.
      // Loud moments (shots) or the beat of some clips' files.
      if (on('POST', 'moments')) {
        const b = await readJson(req);
        return sendJson(res, 200, await findMoments(id, b.clipIds || [], b.kind, { source: 'user', again: !!b.again }));
      }
      if (on('POST', 'repair')) {
        const b = await readJson(req);
        return sendJson(res, 200, await repairClips(id, b.clipIds || [], b.changes || {}, { source: 'user' }));
      }
      // Save a copy of the project as one .montaz file.
      if (on('POST', 'bundle')) {
        const b = await readJson(req);
        if (!b.output || !path.isAbsolute(b.output)) throw new HttpError(400, 'Give the full path of the .montaz file to write.');
        return sendJson(res, 200, await bundle.saveBundle(id, b.output, { includeMedia: b.includeMedia !== false }));
      }
      // An SRT/VTT file (by path, or its text) becomes text clips on a Subtitles track.
      if (on('POST', 'subtitles', 'import')) {
        const b = await readJson(req);
        let body = b.text;
        if (b.path) {
          if (!path.isAbsolute(b.path) || !/\.(srt|vtt)$/i.test(b.path)) throw new HttpError(400, 'Choose an .srt or .vtt file.');
          body = fs.readFileSync(b.path, 'utf8');
        }
        const cues = subs.parseSubtitles(body || '');
        const p = store.loadProject(id);
        const r = subs.importSubtitles(p, cues, { replace: b.replace !== false, offset: Number(b.offset) || 0 });
        store.saveProject(p, { source: 'user', label: 'import subtitles' });
        return sendJson(res, 200, { ...r, project: store.loadProject(id) });
      }
      // Subtitles as SRT, WebVTT or plain text: returned, or written to `output`.
      if (on('POST', 'subtitles')) {
        const b = await readJson(req);
        const format = subs.SUBTITLE_FORMATS.includes(b.format) ? b.format : 'srt';
        const body = subs.formatSubtitles(store.loadProject(id), format, { maxChars: b.maxChars, lines: b.lines, times: b.times });
        if (!b.output) return sendJson(res, 200, { text: body });
        if (!path.isAbsolute(b.output) || !/\.(srt|vtt|txt)$/i.test(b.output)) throw new HttpError(400, 'The subtitles path must be a full path ending in .srt, .vtt or .txt.');
        fs.writeFileSync(b.output, body);
        return sendJson(res, 200, { output: b.output });
      }
      // How long an export takes here and how big it gets, before it is started.
      if (on('POST', 'estimate')) {
        const b = await readJson(req);
        return sendJson(res, 200, await machine.estimateExport(store.loadProject(id), { crf: b.crf, preset: b.preset, scale: b.scale }, path.join(workspaceDir(), 'exports', 'x.mp4')));
      }
      if (on('POST', 'export')) {
        const b = await readJson(req);
        const p = store.loadProject(id);
        const stamp = localTime().slice(0, 16).replace(/[:T]/g, '-');
        const output = b.output || path.join(workspaceDir(), 'exports', `${id}-${stamp}.mp4`);
        if (!/\.mp4$/i.test(output) || !path.isAbsolute(output)) throw new HttpError(400, 'The export path must be a full path ending in .mp4.');
        // Optional subtitle file next to the video (same name, .srt), for YouTube, Vimeo and players.
        if (b.subtitles) {
          const srt = subs.formatSubtitles(p, 'srt');
          if (srt.trim()) {
            fs.mkdirSync(path.dirname(output), { recursive: true });
            fs.writeFileSync(output.replace(/\.mp4$/i, '.srt'), srt);
          }
        }
        const { id: jobId, done } = jobs.startJob({ type: 'video', projectId: id, output, crf: b.crf, preset: b.preset, scale: b.scale, fps: b.fps || p.fps });
        liveJobs.set(jobId, done);
        done.then(() => liveJobs.delete(jobId));
        return sendJson(res, 200, { jobId, output });
      }
    }
    throw new HttpError(404, 'Unknown API route.');
  };

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      const host = (req.headers.host || '').split(':')[0];
      if (host !== '127.0.0.1' && host !== 'localhost') throw new HttpError(403, 'Forbidden.');
      // Every response: no Referer (the page URL carries the token), no MIME sniffing, no framing by other pages.
      res.setHeader('referrer-policy', 'no-referrer');
      res.setHeader('x-content-type-options', 'nosniff');
      res.setHeader('content-security-policy', "frame-ancestors 'self'");
      const headerOk = sameSecret(req.headers['x-montaz-token'], token);
      // The token in the query string is enough only to read (media for <video>, the event stream).
      // Anything that changes something needs the header, which a page from another origin cannot send without CORS.
      const authed = headerOk || ((req.method === 'GET' || req.method === 'HEAD') && sameSecret(url.searchParams.get('token'), token));

      if (url.pathname.startsWith('/api/')) {
        if (!authed) throw new HttpError(401, 'Missing or wrong token.');
        return await api(req, res, url);
      }
      if (job && url.pathname.startsWith('/feed/')) {
        if (!authed) throw new HttpError(401, 'Missing or wrong token.');
        return await serveFeed(job.feed, req, res, url);
      }
      if (url.pathname.startsWith('/media/') || url.pathname.startsWith('/thumb/') || url.pathname.startsWith('/wave/')) {
        if (!authed) throw new HttpError(401, 'Missing or wrong token.');
        const [kind, id, assetId] = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
        const p = job?.project || store.loadProject(id);
        const asset = p.assets[assetId];
        if (!asset) throw new HttpError(404, 'Unknown asset.');
        const file = store.sourceFile(id, asset);
        if (kind === 'media') {
          // The window asks for a light copy by name, so the file under one address never changes while it plays.
          // Projects of older versions have a copy of their own, which is always used.
          const light = url.searchParams.get('light') === '1' && lightOf(file);
          const own = store.assetPath(id, asset);
          return sendFile(req, res, light || (!job && fs.existsSync(own) ? own : file));
        }
        if (kind === 'thumb') {
          const at = Number(url.searchParams.get('at')); // a moment of the file, else its first second
          const long = asset.duration || 0;
          const thumb = await media.thumbnail(file, asset.type, at > 0 ? Math.min(at, Math.max(0, long - 0.1)) : Math.min(1, long / 2));
          if (!thumb) throw new HttpError(404, 'No thumbnail.');
          return sendFile(req, res, thumb, { cache: true });
        }
        return sendJson(res, 200, await media.waveform(file));
      }

      // The interface itself.
      let rel = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
      let file = path.join(dist, rel);
      if (file !== dist && !file.startsWith(dist + path.sep)) throw new HttpError(403, 'Forbidden.');
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(dist, 'index.html');
      if (!fs.existsSync(file)) {
        res.writeHead(503, { 'content-type': 'text/plain; charset=utf-8' });
        return res.end('The Montaz interface is not built yet. Run "npm run build" in the Montaz folder.');
      }
      return sendFile(req, res, file, { cache: rel.startsWith('assets/') });
    } catch (e) {
      if (res.headersSent) return res.destroy();
      const status = e.status || 500;
      sendJson(res, status, { error: e.message || String(e), ...(e.extra || {}) });
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  const actual = server.address().port;
  return {
    port: actual,
    token,
    origin: `http://127.0.0.1:${actual}`,
    url: `http://127.0.0.1:${actual}/?token=${token}`,
    /** Opens a .montaz file (double-clicked, or passed on the command line) and tells the window to show it. */
    openFile: async (file) => {
      const p = await bundle.openAny(file);
      broadcast('opened', { id: p.id });
      return p;
    },
    close: () => {
      watcher?.close();
      stopLight();
      stopSurveys();
      for (const c of clients) c.end();
      server.close();
    },
  };
}

// Run directly: node server/index.mjs --port 5177 --token dev
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (name) => {
    const i = process.argv.indexOf('--' + name);
    return i > 0 ? process.argv[i + 1] : undefined;
  };
  const s = await startServer({ port: Number(arg('port') || process.env.PORT || 5177), token: arg('token') });
  console.log(`Montaz server ready: ${s.url}`);
}
