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
import { addClip } from '../shared/model.js';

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

export async function startServer({ port = 0, token = crypto.randomBytes(18).toString('hex'), native = {} } = {}) {
  const dist = path.join(APP_ROOT, 'dist');
  const clients = new Set();
  const liveJobs = new Map();
  const broadcast = (event, data) => {
    const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const c of clients) c.write(msg);
  };

  // Tell the open window when a project file changes on disk (that is how Claude's edits show up live).
  const timers = new Map();
  let watcher = null;
  try {
    watcher = fs.watch(store.projectsDir(), { recursive: true }, (_ev, filename) => {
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

    if (is('GET', 'state')) return sendJson(res, 200, { config: publicConfig(), projects: store.listProjects(), native: Object.keys(native), appRoot: APP_ROOT, mcp: mcpConfig() });
    if (is('POST', 'config')) {
      const b = await readJson(req);
      const patch = {};
      for (const k of ['elevenLabsKey', 'defaultVoiceId', 'defaultVoiceName', 'ttsModel', 'language']) if (k in b) patch[k] = b[k];
      writeConfig(patch);
      return sendJson(res, 200, { config: publicConfig() });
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
    if (is('GET', 'jobs', '*')) return sendJson(res, 200, jobs.readStatus(seg[1]));
    if (is('POST', 'jobs', '*', 'cancel')) return sendJson(res, 200, { cancelled: jobs.cancelJob(seg[1]) });

    if (seg[0] === 'projects' && seg[1]) {
      const id = seg[1];
      const rest = seg.slice(2);
      const on = (method, ...pattern) => m === method && rest.length === pattern.length && pattern.every((x, i) => x === rest[i]);
      if (on('GET')) return sendJson(res, 200, { project: store.loadProject(id) });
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
        const assets = await media.importMedia(id, b.paths || [], { copy: !!b.copy });
        return sendJson(res, 200, { assets, project: store.loadProject(id) });
      }
      if (on('PUT', 'upload')) {
        const file = store.mediaFile(id, url.searchParams.get('name') || 'upload.bin');
        await pipeline(req, fs.createWriteStream(file));
        const assets = await media.importMedia(id, [file]);
        return sendJson(res, 200, { assets, project: store.loadProject(id) });
      }
      if (on('GET', 'versions')) return sendJson(res, 200, { versions: store.listVersions(id) });
      if (on('POST', 'restore')) return sendJson(res, 200, { project: store.restoreVersion(id, (await readJson(req)).versionId) });
      if (on('POST', 'transcribe')) {
        const b = await readJson(req);
        await eleven.transcribeAsset(id, b.assetId, { languageCode: b.languageCode });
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
      if (on('POST', 'export')) {
        const b = await readJson(req);
        const p = store.loadProject(id);
        const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
        const output = b.output || path.join(workspaceDir(), 'exports', `${id}-${stamp}.mp4`);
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
      const authed = req.headers['x-montaz-token'] === token || url.searchParams.get('token') === token;

      if (url.pathname.startsWith('/api/')) {
        if (!authed) throw new HttpError(401, 'Missing or wrong token.');
        return await api(req, res, url);
      }
      if (url.pathname.startsWith('/media/') || url.pathname.startsWith('/thumb/') || url.pathname.startsWith('/wave/')) {
        if (!authed) throw new HttpError(401, 'Missing or wrong token.');
        const [kind, id, assetId] = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
        const p = store.loadProject(id);
        const asset = p.assets[assetId];
        if (!asset) throw new HttpError(404, 'Unknown asset.');
        const file = store.assetPath(id, asset);
        if (kind === 'media') return sendFile(req, res, file);
        if (kind === 'thumb') {
          const thumb = await media.thumbnail(file, asset.type, Math.min(1, (asset.duration || 0) / 2));
          if (!thumb) throw new HttpError(404, 'No thumbnail.');
          return sendFile(req, res, thumb, { cache: true });
        }
        return sendJson(res, 200, await media.waveform(file));
      }

      // The interface itself.
      let rel = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
      let file = path.join(dist, rel);
      if (!file.startsWith(dist)) throw new HttpError(403, 'Forbidden.');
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
    close: () => {
      watcher?.close();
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
