// The export engine. The timeline is drawn by the very same page that the editor previews with,
// in an offscreen window, one frame at a time; FFmpeg encodes the frames and mixes the sound.
import { BrowserWindow } from 'electron';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { assetPath, loadProject } from '../core/project.mjs';
import { ffmpegPath } from '../core/media.mjs';
import { clipEnd, projectDuration } from '../shared/model.js';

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

export async function runJob(job, baseUrl, token) {
  const status = (s) => fs.writeFileSync(job.statusFile, JSON.stringify({ id: job.id, type: job.type, output: job.output, ...s }));
  const p = loadProject(job.projectId);
  const W = p.width;
  const H = p.height;
  status({ state: 'preparing', progress: 0 });

  // The page is the stage plus a thin strip below it. The strip's colour encodes a frame counter, so a captured
  // picture can be proven to belong to the frame that was asked for (the compositor may still hold an older one).
  const STRIP = 4;
  const win = new BrowserWindow({
    show: false,
    width: W,
    height: H + STRIP,
    useContentSize: true,
    frame: false,
    enableLargerThanScreen: true,
    webPreferences: { offscreen: true, backgroundThrottling: false },
  });
  const wc = win.webContents;
  wc.setAudioMuted(true);
  wc.setFrameRate(60);
  win.setContentSize(W, H + STRIP);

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

  await wc.loadURL(`${baseUrl}/?token=${token}&render=1&project=${encodeURIComponent(job.projectId)}`);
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

  try {
    if (job.type === 'frames') {
      for (let i = 0; i < job.times.length; i++) {
        const { image, size } = await grab(job.times[i]);
        const max = job.maxSize || 720;
        const k = Math.min(1, max / Math.max(size.width, size.height));
        const out = k < 1 ? image.resize({ width: Math.round(size.width * k), quality: 'good' }) : image;
        fs.writeFileSync(job.outputs[i], out.toJPEG(82));
      }
      status({ state: 'done', progress: 1, outputs: job.outputs });
      return;
    }
    if (job.type === 'layout') {
      // Where every visible piece is at each time (boxes in frame pixels), for the layout check.
      const samples = [];
      for (const t of job.times) {
        await wc.executeJavaScript(`window.__montaz.seek(${t}, ${++seq})`);
        samples.push({ t, items: await wc.executeJavaScript('window.__montaz.layout()') });
      }
      fs.writeFileSync(job.output, JSON.stringify({ width: W, height: H, samples }));
      status({ state: 'done', progress: 1, output: job.output });
      return;
    }

    const fps = job.fps || p.fps || 30;
    const duration = projectDuration(p);
    if (duration <= 0) throw new Error('The timeline is empty, so there is nothing to export.');
    const start = Math.max(0, job.start || 0);
    const end = Math.min(duration, job.end || duration);
    const total = Math.max(1, Math.round((end - start) * fps));
    const scale = job.scale || 1;
    const outW = even(W * scale);
    const outH = even(H * scale);

    const first = await grab(start);
    const { width: fw, height: fh } = first.size;
    const audio = job.audio === false ? null : audioPlan(p, job.projectId, start, end);
    fs.mkdirSync(path.dirname(job.output), { recursive: true });
    const args = ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'bgra', '-s', `${fw}x${fh}`, '-r', String(fps), '-i', 'pipe:0'];
    if (audio) args.push(...audio.inputs);
    const vf = fw !== outW || fh !== outH ? `[0:v]scale=${outW}:${outH}:flags=lanczos[vout]` : null;
    const fc = [vf, audio && audio.filter].filter(Boolean).join(';');
    if (fc) args.push('-filter_complex', fc);
    args.push('-map', vf ? '[vout]' : '0:v');
    if (audio) args.push('-map', audio.map, '-c:a', 'aac', '-b:a', '192k', '-ar', '48000');
    args.push('-c:v', 'libx264', '-preset', job.preset || 'medium', '-crf', String(job.crf ?? 18), '-pix_fmt', 'yuv420p', '-r', String(fps), '-t', String(total / fps), '-movflags', '+faststart', job.output);

    const ff = spawn(ffmpegPath(), args, { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] });
    let fferr = '';
    ff.stderr.on('data', (d) => (fferr = (fferr + d).slice(-2000)));
    let ffClosed = false;
    const closed = new Promise((res) => ff.on('close', (code) => ((ffClosed = true), res(code))));
    ff.stdin.on('error', () => {});

    const t0 = Date.now();
    for (let f = 0; f < total; f++) {
      const frame = f === 0 ? first : await grab(start + f / fps);
      if (ffClosed) break;
      let buf = frame.image.toBitmap();
      if (frame.size.width !== fw || frame.size.height !== fh) buf = frame.image.resize({ width: fw, height: fh }).toBitmap();
      try {
        if (!ff.stdin.write(buf)) await Promise.race([once(ff.stdin, 'drain'), closed]);
      } catch {
        break; // FFmpeg went away; its own message is reported below
      }
      if (f % 5 === 0 || f === total - 1) {
        const elapsed = (Date.now() - t0) / 1000;
        status({ state: 'rendering', progress: (f + 1) / total, frame: f + 1, total, eta: Math.round((elapsed / (f + 1)) * (total - f - 1)) });
      }
    }
    ff.stdin.end();
    const code = await closed;
    if (code !== 0) throw new Error(`FFmpeg failed while encoding (code ${code}, first frame ${fw}x${fh}): ${fferr.slice(-600)}`);
    const size = fs.statSync(job.output).size;
    status({ state: 'done', progress: 1, frame: total, total, duration: total / fps, width: outW, height: outH, bytes: size, seconds: Math.round((Date.now() - t0) / 100) / 10, unverifiedFrames: unverified || undefined });
  } finally {
    if (!win.isDestroyed()) win.destroy();
  }
}
