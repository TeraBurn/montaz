// The export engine. The timeline is drawn by the very same page that the editor previews with,
// in an offscreen window, one frame at a time; FFmpeg encodes the frames and mixes the sound.
import { BrowserWindow } from 'electron';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { assetPath, loadProject } from '../core/project.mjs';
import { ffmpegPath } from '../core/media.mjs';
import { clipEnd, duckExpression, projectDuration, speechRanges } from '../shared/model.js';
import { cancelJob, readStatus, startJob } from '../core/render-client.mjs';

const even = (n) => Math.max(2, Math.round(n / 2) * 2);

function audioPlan(p, projectId, start, end) {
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
      const speed = c.speed || 1;
      const file = assetPath(projectId, asset);
      if (!fs.existsSync(file)) continue;
      inputs.push('-ss', String((c.in || 0) + (a - c.start) * speed), '-t', String((b - a) * speed), '-i', file);
      const idx = n + 1; // input 0 is the picture
      const f = ['aformat=sample_rates=48000:channel_layouts=stereo'];
      let s = speed;
      while (s < 0.5) (f.push('atempo=0.5'), (s /= 0.5));
      while (s > 2) (f.push('atempo=2'), (s /= 2));
      if (Math.abs(s - 1) > 0.001) f.push(`atempo=${s}`);
      if (c.volume !== 1) f.push(`volume=${c.volume}`);
      // Music that gets quieter while someone speaks: a gain that follows the transcripts, worked out per audio frame.
      const duck = c.duck != null ? duckExpression(c, speechRanges(p, c.duckRamp > 0 ? c.duckRamp : 0.5), a, b - a) : null;
      if (duck) f.push(`volume='${duck}':eval=frame`);
      if (c.fadeIn > 0 && a === c.start) f.push(`afade=t=in:st=0:d=${c.fadeIn}`);
      if (c.fadeOut > 0 && b === clipEnd(c)) f.push(`afade=t=out:st=${Math.max(0, b - a - c.fadeOut)}:d=${c.fadeOut}`);
      const delay = Math.round((a - start) * 1000);
      if (delay > 0) f.push(`adelay=${delay}:all=1`);
      filters.push(`[${idx}:a]${f.join(',')}[a${n}]`);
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

  let waiter = null;
  wc.on('paint', (_e, _dirty, image) => {
    if (!waiter) return;
    const w = waiter;
    waiter = null;
    w(image);
  });
  wc.on('console-message', (e) => {
    if (e.level === 'error' || e.level === 3) console.log('[page]', e.message);
  });

  await wc.loadURL(`${baseUrl}/?token=${token}&render=1&project=${encodeURIComponent(projectId)}`);
  if (scale !== 1) wc.setZoomFactor(scale);
  await wc.executeJavaScript(`new Promise((res, rej) => { const t0 = Date.now(); const t = () => (window.__montaz && window.__montaz.ready) ? res(true) : (Date.now() - t0 > 30000 ? rej(new Error('The render page did not start.')) : setTimeout(t, 30)); t(); })`);

  const nextPaint = () =>
    new Promise((resolve) => {
      waiter = resolve;
      wc.invalidate();
      setTimeout(() => {
        if (waiter === resolve) {
          waiter = null;
          resolve(null);
        }
      }, 300);
    });

  let seq = 0;
  let unverified = 0;
  const grab = async (t) => {
    seq++;
    await wc.executeJavaScript(`window.__montaz.seek(${t}, ${seq})`);
    const r = (seq % 8) * 32 + 16;
    const g = ((seq >> 3) % 8) * 32 + 16;
    let image = null;
    let ok = false;
    // Keep taking pictures until one shows this frame's counter. invalidate() can hand back the picture the
    // compositor already had, so a mismatch just means "not drawn yet": wait a moment and look again.
    const deadline = Date.now() + 4000;
    while (!ok && Date.now() < deadline) {
      const painted = await nextPaint();
      if (painted) {
        image = painted;
        const size = image.getSize();
        const k = size.height / (H + STRIP);
        const px = image.crop({ x: Math.round(6 * k), y: Math.round((H + STRIP / 2) * k), width: 1, height: 1 }).toBitmap();
        ok = Math.abs(px[2] - r) <= 12 && Math.abs(px[1] - g) <= 12;
      }
      if (!ok) await new Promise((res) => setTimeout(res, 5));
    }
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

/** Frames [from, to) of the export into a video-only file. */
async function renderChunk({ stage, from, to, start, fps, outW, outH, job, file, onFrame, stop }) {
  let ff = null;
  let fferr = '';
  let ffClosed = false;
  let closed = null;
  let fw = 0;
  let fh = 0;
  for (let f = from; f < to; f++) {
    if (stop.error) break;
    const frame = await stage.grab(start + f / fps);
    if (!ff) {
      fw = frame.size.width;
      fh = frame.size.height;
      const args = ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'bgra', '-s', `${fw}x${fh}`, '-r', String(fps), '-i', 'pipe:0'];
      if (fw !== outW || fh !== outH) args.push('-vf', `scale=${outW}:${outH}:flags=lanczos`);
      args.push('-c:v', 'libx264', '-preset', job.preset || 'medium', '-crf', String(job.crf ?? 18), '-pix_fmt', 'yuv420p', '-r', String(fps), '-frames:v', String(to - from), file);
      ff = spawn(ffmpegPath(), args, { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] });
      ff.stderr.on('data', (d) => (fferr = (fferr + d).slice(-2000)));
      closed = new Promise((res) => ff.on('close', (code) => ((ffClosed = true), res(code))));
      ff.stdin.on('error', () => {});
      stop.kill.push(() => ff.kill());
    }
    if (ffClosed) break;
    let buf = frame.image.toBitmap();
    if (frame.size.width !== fw || frame.size.height !== fh) buf = frame.image.resize({ width: fw, height: fh }).toBitmap();
    try {
      // The next frame is drawn while FFmpeg takes this one; wait only when three frames are queued.
      ff.stdin.write(buf);
      if (ff.stdin.writableLength > 3 * buf.length) await Promise.race([once(ff.stdin, 'drain'), closed]);
    } catch {
      break; // FFmpeg went away; its own message is reported below
    }
    onFrame();
  }
  if (!ff) return;
  ff.stdin.end();
  const code = await closed;
  if (code !== 0 && !stop.error) throw new Error(`FFmpeg failed while encoding (code ${code}, frames ${fw}x${fh}): ${fferr.slice(-600)}`);
}

export async function runJob(job, baseUrl, token) {
  const status = (s) => fs.writeFileSync(job.statusFile, JSON.stringify({ id: job.id, type: job.type, output: job.output, ...s }));
  const p = loadProject(job.projectId);
  const W = p.width;
  const H = p.height;
  status({ state: 'preparing', progress: 0 });
  const open = (scale) => openStage({ W, H, scale, baseUrl, token, projectId: job.projectId });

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
    // One part of a bigger export, started by the export's own process: frames [from, to) into a video-only file.
    // It stops by itself if that process goes away (the export was cancelled).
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
    const stage = await open(job.scale || 1);
    let done = 0;
    try {
      await renderChunk({ stage, from: job.from, to: job.to, start: job.start, fps: job.fps, outW: job.outW, outH: job.outH, job, file: job.output, stop, onFrame: () => ++done % 5 === 0 && status({ state: 'rendering', frame: done, total: job.to - job.from }) });
      if (stop.error) throw stop.error;
      status({ state: 'done', progress: 1, frame: done, total: job.to - job.from, unverifiedFrames: stage.unverified() || undefined });
    } finally {
      clearInterval(watch);
      stage.close();
    }
    return;
  }

  const fps = job.fps || p.fps || 30;
  const duration = projectDuration(p);
  if (duration <= 0) throw new Error('The timeline is empty, so there is nothing to export.');
  const start = Math.max(0, job.start || 0);
  const end = Math.min(duration, job.end || duration);
  const total = Math.max(1, Math.round((end - start) * fps));
  const scale = Math.min(4, Math.max(0.25, Number(job.scale) || 1));
  const outW = even(W * scale);
  const outH = even(H * scale);

  // Long videos are drawn in parts at the same time, each by its own Montaz process (one process hands over
  // its frames one at a time, so more windows in one process would not be faster). The parts are joined without
  // encoding again, and the sound is mixed over the whole.
  const n = workersFor(total, scale, job.workers);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'montaz-export-'));
  const parts = Array.from({ length: n }, (_, i) => ({ from: Math.round((total * i) / n), to: Math.round((total * (i + 1)) / n), file: path.join(tmp, `part${i}.mp4`) }));
  const t0 = Date.now();
  let mine = 0;
  let others = [];
  let stage = null;
  let unverified = 0;
  const progress = () => {
    const done = mine + others.reduce((s, o) => s + (readStatus(o.id).frame || 0), 0);
    const elapsed = (Date.now() - t0) / 1000;
    status({ state: 'rendering', progress: Math.min(1, done / total), frame: done, total, eta: done ? Math.round((elapsed / done) * (total - done)) : null, workers: n });
  };
  const ticker = setInterval(progress, 700);
  try {
    if (n > 1) {
      others = parts.slice(1).map((part) => ({ part, ...startJob({ type: 'chunk', projectId: job.projectId, output: part.file, from: part.from, to: part.to, start, fps, outW, outH, scale, crf: job.crf, preset: job.preset, parentPid: process.pid }) }));
    }
    stage = await open(scale);
    const results = await Promise.all([
      renderChunk({ stage, ...parts[0], start, fps, outW, outH, job, stop, onFrame: () => mine++ }).catch((e) => {
        stop.error = stop.error || e;
      }),
      ...others.map((o) =>
        o.done.then((st) => {
          if (st.state !== 'done') stop.error = stop.error || new Error(st.error || `A part of the export stopped (${st.state}).`);
          return st;
        }),
      ),
    ]);
    if (stop.error) throw stop.error;
    unverified = stage.unverified() + results.slice(1).reduce((s, st) => s + (st?.unverifiedFrames || 0), 0);
    stage.close();
    clearInterval(ticker);

    status({ state: 'rendering', progress: 1, frame: total, total, eta: 0, workers: n, step: 'sound' });
    const list = path.join(tmp, 'parts.txt');
    fs.writeFileSync(list, parts.map((x) => `file '${x.file.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'));
    const audio = job.audio === false ? null : audioPlan(p, job.projectId, start, end);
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
    args.push('-c:v', 'copy', '-t', String(total / fps), '-movflags', '+faststart', job.output);
    const ff = spawn(ffmpegPath(), args, { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    let fferr = '';
    ff.stderr.on('data', (d) => (fferr = (fferr + d).slice(-2000)));
    const [code] = await once(ff, 'close');
    if (code !== 0) throw new Error(`FFmpeg failed while joining the parts and mixing the sound (code ${code}): ${fferr.slice(-600)}`);
    const size = fs.statSync(job.output).size;
    status({ state: 'done', progress: 1, frame: total, total, duration: total / fps, width: outW, height: outH, bytes: size, seconds: Math.round((Date.now() - t0) / 100) / 10, workers: n, unverifiedFrames: unverified || undefined });
  } finally {
    clearInterval(ticker);
    if (stage) stage.close();
    if (others.length) {
      for (const o of others) cancelJob(o.id);
    }
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
