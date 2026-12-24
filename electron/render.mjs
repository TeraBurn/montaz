// The export engine. The timeline is drawn by the very same page that the editor previews with,
// in an offscreen window, one frame at a time; FFmpeg encodes the frames and mixes the sound.
import { BrowserWindow } from 'electron';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadProject, sourceFile } from '../core/project.mjs';
import { openEncoder, planExport } from '../core/direct.mjs';
import { createFeed } from '../core/feed.mjs';
import { ffmpegPath } from '../core/media.mjs';
import { clipEnd, duckExpression, speechRanges } from '../shared/model.js';
import { clipSound } from '../core/stretch.mjs';
import { cancelJob, readStatus, startJob } from '../core/render-client.mjs';
import { costOf, estimate, gigabytes, noteExport, partsFor, roomFor } from '../core/machine.mjs';

async function audioPlan(p, projectId, start, end, tmp) {
  const inputs = [];
  const filters = [];
  let n = 0;
  for (const track of p.tracks) {
    if (track.muted) continue;
    for (const c of track.clips) {
      if (c.type !== 'audio' && c.type !== 'video') continue;
      const asset = p.assets[c.assetId];
      if (!asset || c.muted || !(c.volume > 0)) continue;
      if (c.type === 'video' && !asset.hasAudio) continue;
      const a = Math.max(c.start, start);
      const b = Math.min(clipEnd(c), end);
      if (b - a < 0.01) continue;
      const file = sourceFile(projectId, asset);
      if (!fs.existsSync(file)) continue;
      const sound = await clipSound(file, c, a - c.start, b - c.start, () => tmp, `sound${n}`);
      inputs.push(...sound.input);
      const idx = n + 1; // input 0 is the picture
      const f = ['aformat=sample_rates=48000:channel_layouts=stereo'];
      f.push(...sound.filters);
      if (c.volume !== 1) f.push(`volume=${c.volume}`);
      // Music that gets quieter while someone speaks: a gain that follows the transcripts, worked out per audio frame.
      const duck = c.duck != null ? duckExpression(c, speechRanges(p, c.duckRamp > 0 ? c.duckRamp : 0.5), a, b - a) : null;
      if (duck) f.push(`volume='${duck}':eval=frame`);
      if (c.fadeIn > 0 && a === c.start) f.push(`afade=t=in:st=0:d=${c.fadeIn}`);
      if (c.fadeOut > 0 && b === clipEnd(c)) f.push(`afade=t=out:st=${Math.max(0, b - a - c.fadeOut)}:d=${c.fadeOut}`);
      const delay = Math.round((a - start) * 1000);
      if (delay > 0) f.push(`adelay=${delay}:all=1`);
      filters.push(`[${idx}:a:0]${f.join(',')}[a${n}]`); // :0, an iPhone adds a second track FFmpeg cannot read
      n++;
    }
  }
  if (!n) return { inputs: ['-f', 'lavfi', '-t', String(end - start), '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000'], filter: null, map: '1:a' };
  const labels = Array.from({ length: n }, (_, i) => `[a${i}]`).join('');
  // An optional loudness target (e.g. -14 LUFS for YouTube) evens out the whole mix.
  const loud = Number(p.loudness) < 0 ? `,loudnorm=I=${Math.max(-40, Number(p.loudness))}:TP=-1.5:LRA=11,aresample=48000` : '';
  filters.push(n === 1 ? `${labels}${loud ? loud.slice(1) + ',' : ''}apad[aout]` : `${labels}amix=inputs=${n}:normalize=0:dropout_transition=0${loud},alimiter=limit=0.97,apad[aout]`);
  return { inputs, filter: filters.join(';'), map: '[aout]' };
}


// The page is the stage plus a thin strip below it. The strip's colour encodes a frame counter, so a captured
// picture can be proven to belong to the frame that was asked for (the compositor may still hold an older one).
const STRIP = 4;

/**
 * An offscreen window showing the stage, drawn `scale` times larger than the project's size. The page keeps its
 * layout (CSS pixels are the project's pixels) and the browser draws text, shapes and pictures at the higher
 * resolution, so 4K is really drawn in 4K, not stretched afterwards.
 */
async function openStage({ W, H, scale, baseUrl, token, projectId }) {
  const ww = Math.round(W * scale);
  const wh = Math.round((H + STRIP) * scale);
  const win = new BrowserWindow({
    show: false,
    width: ww,
    height: wh,
    useContentSize: true,
    frame: false,
    enableLargerThanScreen: true,
    // An in-memory session of its own: the zoom used for 4K must not stick to the editor's window.
    webPreferences: { offscreen: true, backgroundThrottling: false, zoomFactor: scale, partition: 'montaz-render' },
  });
  const wc = win.webContents;
  wc.setAudioMuted(true);
  wc.setFrameRate(240);
  win.setContentSize(ww, wh);

  // Every picture the compositor makes is looked at; the one that shows the counter being waited for is taken.
  let wanted = null; // { r, g, done, last }
  wc.on('paint', (_e, _dirty, image) => {
    if (!wanted) return;
    wanted.last = image;
    const size = image.getSize();
    const k = size.height / (H + STRIP);
    const px = image.crop({ x: Math.round(6 * k), y: Math.round((H + STRIP / 2) * k), width: 1, height: 1 }).toBitmap();
    if (Math.abs(px[2] - wanted.r) <= 12 && Math.abs(px[1] - wanted.g) <= 12) wanted.done(image);
  });
  wc.on('console-message', (e) => {
    if (e.level === 'error' || e.level === 3) console.log('[page]', e.message);
  });

  await wc.loadURL(`${baseUrl}/?token=${token}&render=1&project=${encodeURIComponent(projectId)}`);
  if (scale !== 1) wc.setZoomFactor(scale);
  await wc.executeJavaScript(`new Promise((res, rej) => { const t0 = Date.now(); const t = () => (window.__montaz && window.__montaz.ready) ? res(true) : (Date.now() - t0 > 30000 ? rej(new Error('The render page did not start.')) : setTimeout(t, 30)); t(); })`);

  /** The picture with this counter: { image, ok }. After 4 s without it, the last one there was (ok: false). */
  const picture = (r, g) =>
    new Promise((resolve) => {
      const until = Date.now() + 4000;
      const finish = (image, ok) => {
        clearInterval(nudge);
        wanted = null;
        resolve({ image, ok });
      };
      wanted = { r, g, last: null, done: (image) => finish(image, true) };
      // The strip changes with every frame, so a picture comes by itself; ask for one when it does not.
      const nudge = setInterval(() => (Date.now() > until ? finish(wanted.last, false) : wc.invalidate()), 60);
    });

  let seq = 0;
  let unverified = 0;
  const grab = async (t, next = null) => {
    seq++;
    // Waiting starts first: the picture can be there before the page's answer is. The counter has 64 values, so one
    // left over from the frame before is never taken for this one.
    const shot = picture((seq % 8) * 32 + 16, ((seq >> 3) % 8) * 32 + 16);
    await wc.executeJavaScript(`window.__montaz.seek(${t}, ${seq}, ${next})`);
    let { image, ok } = await shot;
    if (!image) image = await wc.capturePage();
    if (!ok) unverified++;
    if (process.env.MONTAZ_DEBUG) {
      const inPage = await wc.executeJavaScript(`(() => { const c = document.querySelector('#stage canvas'); if (!c) return null; const d = c.getContext('2d').getImageData(c.width>>1, c.height>>1, 1, 1).data; return [d[0], d[1], d[2]]; })()`);
      const sz = image.getSize();
      const cap = image.crop({ x: sz.width >> 1, y: Math.round(sz.height * 0.4), width: 1, height: 1 }).toBitmap();
      console.log('grab', seq, 't', t.toFixed(3), 'verified', ok, 'canvas', JSON.stringify(inPage), 'captured', [cap[2], cap[1], cap[0]].join(','));
    }
    const size = image.getSize();
    const stageH = Math.round((size.height * H) / (H + STRIP));
    const stage = image.crop({ x: 0, y: 0, width: size.width, height: stageH });
    return { image: stage, size: { width: size.width, height: stageH } };
  };

  return {
    wc,
    grab,
    unverified: () => unverified,
    close: () => {
      if (!win.isDestroyed()) win.destroy();
    },
  };
}

/**
 * How many processes draw at once. One export keeps about six cores busy (drawing, copying, encoding), so a part
 * of its own pays off only on bigger machines: 1 up to 11 cores, then one more per 6 cores, at most 4 (2 for 4K).
 */
export function workersFor(totalFrames, scale = 1, requested) {
  if (requested) return Math.max(1, Math.min(8, Math.floor(requested), Math.ceil(totalFrames / 30)));
  if (totalFrames < 240) return 1;
  const cores = os.cpus()?.length || 2;
  return Math.max(1, Math.min(scale > 1.5 ? 2 : 4, Math.floor(cores / 6), Math.floor(totalFrames / 120)));
}

/** Frames [from, to) of the export, drawn by the page, into a video-only file. */
async function drawPiece({ stage, from, to, file, start, fps, outW, outH, job, onFrame, stop }) {
  let out = null;
  let fw = 0;
  let fh = 0;
  for (let f = from; f < to; f++) {
    if (stop.error) break;
    const frame = await stage.grab(start + f / fps, f + 1 < to ? start + (f + 1) / fps : null);
    if (!out) {
      fw = frame.size.width;
      fh = frame.size.height;
      out = openEncoder({ file, width: fw, height: fh, pixFmt: 'bgra', outW, outH, fps, frames: to - from, crf: job.crf ?? 18, preset: job.preset || 'medium', stop });
    }
    let buf = frame.image.toBitmap();
    if (frame.size.width !== fw || frame.size.height !== fh) buf = frame.image.resize({ width: fw, height: fh }).toBitmap();
    if (!(await out.write(buf))) break;
    onFrame();
  }
  await out?.end();
}

/** Shares the frames to draw out over `n` processes: for each, its pieces { from, to }. */
function shareOut(pieces, n) {
  const total = pieces.reduce((s, x) => s + x.to - x.from, 0);
  const shares = Array.from({ length: n }, () => []);
  let done = 0;
  for (const x of pieces) {
    for (let from = x.from; from < x.to; ) {
      const i = Math.min(n - 1, Math.floor((done * n) / total));
      const to = i === n - 1 ? x.to : Math.min(x.to, from + Math.max(1, Math.ceil((total * (i + 1)) / n) - done));
      shares[i].push({ from, to });
      done += to - from;
      from = to;
    }
  }
  return shares.filter((s) => s.length);
}

const TMP = 'montaz-export-';

/** Takes a folder of an export's pieces away. An antivirus may still hold a file in it: the export is no worse for it. */
function tidy(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 });
  } catch {
    /* the next export tries again */
  }
}

/** A folder for the pieces of an export; those of exports that were stopped more than a day ago are taken away. */
function pieceFolder() {
  const all = os.tmpdir();
  for (const name of fs.readdirSync(all)) {
    if (!name.startsWith(TMP)) continue;
    const dir = path.join(all, name);
    if (Date.now() - (fs.statSync(dir, { throwIfNoEntry: false })?.mtimeMs ?? Infinity) > 86_400_000) tidy(dir);
  }
  return fs.mkdtempSync(path.join(all, TMP));
}

/** Names of files the timeline shows or plays that are not where they were: their clips stay empty. */
function missingFiles(p) {
  const used = p.tracks.filter((t) => !t.hidden || t.kind === 'audio').flatMap((t) => t.clips.map((c) => p.assets[c.assetId]));
  const names = [...new Set(used.filter((a) => a?.missing).map((a) => a.name))];
  return names.length ? names : undefined;
}

/** Does one job. `shown` is what the page can see: the project, and the pictures of its videos (core/feed.mjs). */
export async function runJob(job, baseUrl, token, shown) {
  const status = (s) => fs.writeFileSync(job.statusFile, JSON.stringify({ id: job.id, type: job.type, output: job.output, ...s }));
  // The parts of an export all draw the project as it was when the export started.
  const p = job.snapshot ? JSON.parse(fs.readFileSync(job.snapshot, 'utf8')) : loadProject(job.projectId);
  const W = p.width;
  const H = p.height;
  status({ state: 'preparing', progress: 0 });
  shown.project = p;
  const open = async (scale, { fps = 0, start = 0 } = {}) => {
    shown.feed = createFeed(p, { scale, fps, start });
    const stage = await openStage({ W, H, scale, baseUrl, token, projectId: job.projectId });
    return { ...stage, close: () => (stage.close(), shown.feed.close()) };
  };

  if (job.type === 'frames' || job.type === 'layout') {
    const stage = await open(1);
    try {
      if (job.type === 'frames') {
        for (let i = 0; i < job.times.length; i++) {
          const { image, size } = await stage.grab(job.times[i]);
          const max = job.maxSize || 720;
          const k = Math.min(1, max / Math.max(size.width, size.height));
          const out = k < 1 ? image.resize({ width: Math.round(size.width * k), quality: 'good' }) : image;
          fs.writeFileSync(job.outputs[i], out.toJPEG(82));
        }
        status({ state: 'done', progress: 1, outputs: job.outputs });
      } else {
        // Where every visible piece is at each time (boxes in frame pixels), for the layout check.
        const samples = [];
        let seq = 1000;
        for (const t of job.times) {
          await stage.wc.executeJavaScript(`window.__montaz.seek(${t}, ${++seq})`);
          samples.push({ t, items: await stage.wc.executeJavaScript('window.__montaz.layout()') });
        }
        fs.writeFileSync(job.output, JSON.stringify({ width: W, height: H, samples }));
        status({ state: 'done', progress: 1, output: job.output });
      }
    } finally {
      stage.close();
    }
    return;
  }

  const stop = { error: null, kill: [] };

  if (job.type === 'chunk') {
    // One share of a bigger export, started by the export's own process: pieces { from, to, file } to draw, each into
    // a video-only file. It stops by itself if that process goes away (the export was cancelled).
    const watch = setInterval(() => {
      try {
        process.kill(job.parentPid, 0);
      } catch (e) {
        if (e.code !== 'EPERM') {
          stop.error = new Error('The export that started this part has stopped.');
          stop.kill.forEach((k) => k());
        }
      }
    }, 1000);
    const stage = await open(job.scale || 1, { fps: job.fps, start: job.start });
    let done = 0;
    try {
      for (const piece of job.pieces) await drawPiece({ stage, ...piece, start: job.start, fps: job.fps, outW: job.outW, outH: job.outH, job, stop, onFrame: () => ++done % 5 === 0 && status({ state: 'rendering', frame: done }) });
      if (stop.error) throw stop.error;
      status({ state: 'done', progress: 1, frame: done, unverifiedFrames: stage.unverified() || undefined });
    } finally {
      clearInterval(watch);
      stage.close();
    }
    return;
  }

  const t0 = Date.now();
  const tmp = pieceFolder();
  const snapshot = path.join(tmp, 'project.json');
  fs.writeFileSync(snapshot, JSON.stringify(p));
  // Where one video fills the frame and nothing lies on it, its pictures go straight from the recording to the
  // encoder; the page draws the rest, at the same time. Big machines draw in several parts, each by its own Montaz
  // process (one process hands over its frames one at a time, so more windows in one process would not be faster).
  // The pieces are joined without encoding again, and the sound is mixed over the whole.
  const plan = await planExport(p, job, tmp).catch((e) => (tidy(tmp), Promise.reject(e)));
  const { fps, start, end, total, scale, outW, outH, pieces, direct, work } = plan;
  const room = roomFor(estimate(work, null).bytes, job.output);
  if (!room.ok) {
    tidy(tmp);
    throw new Error(`There is not enough room on ${room.disk} for this export: about ${gigabytes(room.need)} is needed and ${gigabytes(room.free)} is free. Make some room, choose a folder on another disk, or export a draft.`);
  }
  const footage = pieces.filter((x) => x.parts);
  const drawn = pieces.filter((x) => !x.parts);
  const toDraw = drawn.reduce((s, x) => s + x.to - x.from, 0);
  const shares = toDraw ? shareOut(drawn, await partsFor(workersFor(toDraw, scale, job.workers), outW * outH)) : [];
  const n = Math.max(1, shares.length);
  const parts = [...footage, ...shares.flat()].sort((a, b) => a.from - b.from);
  parts.forEach((x, i) => (x.file = path.join(tmp, `part${i}.mp4`)));
  // Footage is made faster than what is drawn: progress and the time left go by what the frames cost, not their number.
  const cost = costOf(work);
  const made = { footage: 0, drawn: 0 };
  let others = [];
  let stage = null;
  let unverified = 0;
  const progress = () => {
    const drawnNow = made.drawn + others.reduce((s, o) => s + (readStatus(o.id).frame || 0), 0);
    const done = made.footage + drawnNow;
    const share = ((total > toDraw ? (made.footage / (total - toDraw)) * cost.footage : 0) + (toDraw ? (drawnNow / toDraw) * cost.drawn : 0)) / (cost.footage + cost.drawn || 1);
    const elapsed = (Date.now() - t0) / 1000;
    status({ state: 'rendering', progress: Math.min(1, share), frame: done, total, eta: done && share > 0 ? Math.round(elapsed * (1 / share - 1)) : null, workers: n });
  };
  const ticker = setInterval(progress, 700);
  try {
    others = shares.slice(1).map((share) => startJob({ type: 'chunk', projectId: job.projectId, snapshot, output: share[0].file, pieces: share, start, fps, outW, outH, scale, crf: job.crf, preset: job.preset, parentPid: process.pid }));
    const failed = (e) => {
      stop.error = stop.error || e;
    };
    const draw = async () => {
      stage = await open(scale, { fps, start });
      for (const piece of shares[0]) await drawPiece({ stage, ...piece, start, fps, outW, outH, job, stop, onFrame: () => made.drawn++ });
    };
    const copy = async () => {
      for (const piece of footage) await direct.make(piece, { crf: job.crf, preset: job.preset, stop, onFrame: () => made.footage++ });
    };
    const [, ...results] = await Promise.all([
      Promise.all([shares.length && draw().catch(failed), copy().catch(failed)]),
      ...others.map((o) =>
        o.done.then((st) => {
          if (st.state !== 'done') stop.error = stop.error || new Error(st.error || `A part of the export stopped (${st.state}).`);
          return st;
        }),
      ),
    ]);
    if (stop.error) throw stop.error;
    unverified = (stage?.unverified() || 0) + results.reduce((s, st) => s + (st?.unverifiedFrames || 0), 0);
    stage?.close();
    clearInterval(ticker);

    status({ state: 'rendering', progress: 1, frame: total, total, eta: 0, workers: n, step: 'sound' });
    const list = path.join(tmp, 'parts.txt');
    fs.writeFileSync(list, parts.map((x) => `file '${x.file.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'));
    const audio = job.audio === false ? null : await audioPlan(p, job.projectId, start, end, tmp);
    fs.mkdirSync(path.dirname(job.output), { recursive: true });
    const args = ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list];
    if (audio) args.push(...audio.inputs);
    if (audio?.filter) {
      // A long mix (many ducked stretches) goes in a file: Windows cuts command lines at 32 000 characters.
      if (audio.filter.length > 6000) {
        const script = path.join(tmp, 'mix.txt');
        fs.writeFileSync(script, audio.filter);
        args.push('-filter_complex_script', script);
      } else args.push('-filter_complex', audio.filter);
    }
    args.push('-map', '0:v');
    if (audio) args.push('-map', audio.map, '-c:a', 'aac', '-b:a', '192k', '-ar', '48000');
    args.push('-c:v', 'copy', '-t', String(total / fps), '-metadata', 'comment=Made with Montaz', '-movflags', '+faststart', job.output);
    const ff = spawn(ffmpegPath(), args, { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    let fferr = '';
    ff.stderr.on('data', (d) => (fferr = (fferr + d).slice(-2000)));
    const [code] = await once(ff, 'close');
    if (code !== 0) throw new Error(`FFmpeg failed while joining the parts and mixing the sound (code ${code}): ${fferr.slice(-600)}`);
    const size = fs.statSync(job.output).size;
    if (job.direct !== false && !(job.crf < 12)) noteExport({ work, seconds: (Date.now() - t0) / 1000, bytes: size });
    status({ state: 'done', progress: 1, frame: total, total, duration: total / fps, width: outW, height: outH, bytes: size, seconds: Math.round((Date.now() - t0) / 100) / 10, workers: n, unverifiedFrames: unverified || undefined, missing: missingFiles(p) });
  } finally {
    clearInterval(ticker);
    if (stage) stage.close();
    if (others.length) {
      for (const o of others) cancelJob(o.id);
    }
    tidy(tmp);
  }
}
