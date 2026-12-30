// Footage sent straight from the recording to the encoder (core/direct.mjs, shared/plain.js): only where the page would
// show nothing else, and with the very same picture, so nobody sees where one way takes over from the other.
// Run: npm run build && node test/direct.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'montaz-direct-'));
process.env.MONTAZ_HOME = path.join(tmp, 'home');
process.env.MONTAZ_WORKSPACE = path.join(tmp, 'workspace');
const { run, importMedia } = await import('../core/media.mjs');
const store = await import('../core/project.mjs');
const model = await import('../shared/model.js');
const { exportPieces, fillsFrame, plainFrames } = await import('../shared/plain.js');
const jobs = await import('../core/render-client.mjs');
const ok = (cond, msg) => {
  if (!cond) throw new Error('FAILED: ' + msg);
  console.log('  ok  ' + msg);
};

console.log('1. which moments are just footage');
{
  const assets = { wide: { id: 'wide', type: 'video', width: 1920, height: 1080, duration: 60 }, tall: { id: 'tall', type: 'video', width: 1080, height: 1920, duration: 60 }, photo: { id: 'photo', type: 'image', width: 1920, height: 1080 }, gone: { id: 'gone', type: 'video', width: 1920, height: 1080, missing: true } };
  const clip = (c) => ({ id: 'c', type: 'video', assetId: 'wide', start: 0, duration: 4, in: 0, x: 0.5, y: 0.5, scale: 1, opacity: 1, fit: 'cover', ...c });
  const p = { width: 1920, height: 1080, fps: 10, assets, tracks: [] };
  ok(fillsFrame(p, clip({})) && fillsFrame(p, clip({ assetId: 'tall' })) && fillsFrame(p, clip({ scale: 2, x: 0.9, y: 0.4, flip: true, grade: { exposure: 1 } })), 'one that fills the frame: as it is, cut to fit, closer and off centre, mirrored, with corrected colours');
  const not = { 'with bars at its sides': { assetId: 'tall', fit: 'contain' }, smaller: { scale: 0.9 }, 'moved to the side': { x: 0.6 }, 'half gone': { opacity: 0.5 }, tilted: { rotation: 2 }, 'with round corners': { radius: 20 }, 'moving in': { motion: { from: { scale: 1 }, to: { scale: 1.2 } } }, 'a picture': { type: 'image', assetId: 'photo' }, 'a missing file': { assetId: 'gone' } };
  for (const [what, c] of Object.entries(not)) if (fillsFrame(p, clip(c))) ok(false, `${what} must be drawn`);
  ok(true, `not: ${Object.keys(not).join(', ')}`);

  const map = (tracks, more = {}) => plainFrames({ ...p, ...more, tracks }, { fps: 10, total: 40 }).map((id) => (id ? id : '-')).join('');
  const visual = (...clips) => ({ kind: 'visual', clips });
  const a = clip({ id: 'a', duration: 2 });
  const b = clip({ id: 'b', start: 2, duration: 2 });
  const over = clip({ id: 't', type: 'text', assetId: undefined, start: 1, duration: 0.5 });
  const at = (s, from, to, x) => s.slice(0, from) + x.repeat(to - from) + s.slice(to);
  const all = 'a'.repeat(20) + 'b'.repeat(20);
  ok(map([visual(a, b)]) === all, 'two clips, one after the other');
  ok(map([visual(over), visual(a, b)]) === at(all, 10, 15, '-'), 'not while a title is on a track above');
  ok(map([visual(a, b), visual(over)]) === all, 'a title below is hidden: that is footage');
  ok(map([{ ...visual(over), hidden: true }, visual(a, b)]) === all, 'and so is a hidden track');
  ok(map([visual(a, { ...b, transition: { kind: 'crossfade', duration: 0.5 } })]) === at(all, 20, 25, '-'), 'not during a transition');
  ok(map([visual({ ...a, fadeOut: 0.4 }, { ...b, fadeIn: 0.3 })]) === at(all, 16, 23, '-'), 'not during a fade');
  ok(map([visual({ ...a, duration: 1.5 }, b)]) === at(all, 15, 20, '-'), 'not in a gap: the page draws the background');
  const said = { ...assets, wide: { ...assets.wide, transcript: { words: [{ text: 'one', start: 0.5, end: 0.9 }] } } };
  const heard = map([visual(a)], { assets: said, captions: { enabled: true, assets: ['wide'] } });
  ok(/^a{4,5}-+a+-{20}$/.test(heard) && heard.indexOf('-') <= 5, 'not while a caption is on: ' + heard.slice(0, 20));

  const F = (s) => exportPieces([...s].map((x) => (x === '-' ? null : x)), 4).map((x) => (x.parts ? `[${x.parts.map((y) => `${y.clipId}${y.from}-${y.to}`).join(' ')}]` : `${x.from}-${x.to}`)).join(' ');
  ok(F('aaaabbbb--aa--bbbb') === '[a0-4 b4-8] 8-14 [b14-18]', 'clips in a row make one piece, a short one joins what is drawn around it: ' + F('aaaabbbb--aa--bbbb'));
  ok(F('aa') === '[a0-2]' && F('--') === '0-2', 'a video shorter than that is a piece all the same');
}

console.log('2. the same picture both ways');
{
  const make = async (name, size, colours, args) => {
    const file = path.join(tmp, name + '.mp4');
    const r = await run(['-y', '-v', 'error', '-f', 'lavfi', '-i', `testsrc2=s=${size}:r=30:d=0.7`, '-vf', `gblur=sigma=2,${colours}`, ...args, '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', file]);
    if (r.code !== 0) throw new Error(r.stderr.slice(-500));
    return file;
  };
  const to = (range, format) => `scale=out_color_matrix=bt709:out_range=${range},format=${format}`;
  const x264 = ['-c:v', 'libx264', '-crf', '8', '-preset', 'veryfast'];
  const cube = path.join(tmp, 'look.cube');
  const N = 9;
  let look = `LUT_3D_SIZE ${N}\n`;
  for (let b = 0; b < N; b++) for (let g = 0; g < N; g++) for (let r = 0; r < N; r++) look += [r, g * 0.9 + 0.4, b * 0.7 + r * 0.2].map((v) => (v / (N - 1)).toFixed(5)).join(' ') + '\n';
  fs.writeFileSync(cube, look);
  const files = await Promise.all([
    make('hd', '1920x1080', to('tv', 'yuv420p'), [...x264, '-color_range', 'tv']),
    make('full', '1280x720', to('pc', 'yuv420p'), [...x264, '-color_range', 'pc']),
    make('uhd', '3840x2160', to('tv', 'yuv420p'), [...x264, '-color_range', 'tv']),
    // An action camera's way: HEVC, ten bits, full range.
    make('ten', '2704x1520', to('pc', 'yuv420p10le'), ['-c:v', 'libx265', '-crf', '10', '-preset', 'ultrafast', '-x265-params', 'range=full:log-level=error', '-color_range', 'pc', '-tag:v', 'hvc1']),
  ]);
  const p = store.createProject('both', '16:9', 30);
  const [hd, full, uhd, ten, lut] = (await importMedia(p.id, [...files, cube])).map((a) => a.id);
  const clips = [
    ['as it is', hd, {}],
    ['full range of values, enlarged', full, {}],
    ['4K made smaller', uhd, {}],
    ['ten bits, full range', ten, {}],
    ['closer, off centre', hd, { scale: 1.7, x: 0.3, y: 0.62 }],
    ['4K, one to one', uhd, { scale: 2, x: 0.8 }],
    ['mirrored', full, { flip: true, scale: 1.3 }],
    ['corrected colours', hd, { grade: { exposure: 0.35, contrast: 0.15, temperature: 0.3, saturation: 1.2 } }],
    ['other corrected colours', ten, { grade: { exposure: -0.4, shadows: 0.3 } }],
    ['a LUT, at 70 %', hd, { grade: { lut, lutAmount: 0.7, saturation: 0.8 } }],
  ];
  const q = store.loadProject(p.id);
  const n = 4; // frames of each
  clips.forEach(([, assetId, c], k) => model.addClip(q, { assetId, start: (k * n) / 30, in: 0.2, duration: n / 30, ...c }));
  store.saveProject(q);
  ok(plainFrames(q, { fps: 30, total: clips.length * n }).every(Boolean), `${clips.length} kinds of clips, all of them just footage`);
  const exported = async (name, direct, card = true) => {
    const output = path.join(tmp, `${name}.mp4`);
    const before = process.env.MONTAZ_NO_GPU;
    if (!card) process.env.MONTAZ_NO_GPU = '1';
    const job = jobs.startJob({ type: 'video', projectId: q.id, output, audio: false, crf: 4, direct }); // it starts at once, with the environment as it is now
    if (before === undefined) delete process.env.MONTAZ_NO_GPU;
    const st = await job.done;
    if (st.state !== 'done') throw new Error(JSON.stringify(st));
    return output;
  };
  const [drawn, bare, straight] = await Promise.all([exported('drawn', false), exported('bare', false, false), exported('straight')]);
  const said = await run(['-hide_banner', '-i', straight]);
  ok(/yuv420p\(tv, bt709/.test(said.stderr), 'the file says how its colours are written (BT.709)');
  const planes = async (file) => (await run(['-v', 'error', '-i', file, '-pix_fmt', 'yuv420p', '-f', 'rawvideo', 'pipe:1'], { binary: true, maxBuffer: 1 << 28 })).stdout;
  const [x, z, y] = await Promise.all([drawn, bare, straight].map(planes));
  const size = 1920 * 1080;
  ok(x.length === y.length && z.length === y.length && x.length === clips.length * n * size * 1.5, 'as many pictures');
  const compare = (x, name, k) => {
    const from = (k * n + 1) * size * 1.5;
    let worst = 0;
    const mean = [[0, 1], [1, 1.25], [1.25, 1.5]].map(([a, b]) => {
      let sum = 0;
      let off = 0;
      for (let i = from + a * size; i < from + b * size; i++) {
        const d = x[i] - y[i];
        sum += d;
        off += d * d;
      }
      worst = Math.max(worst, off / ((b - a) * size));
      return Math.abs(sum / ((b - a) * size));
    });
    // On average the same shade, and no edge that has moved or got softer (one pixel gives a spread of 2 and more).
    ok(Math.max(...mean) < 0.7 && worst < 2.5, `${name}: average difference ${Math.max(...mean).toFixed(2)} of 255, spread ${Math.sqrt(worst).toFixed(1)}`);
  };
  clips.forEach(([name], k) => compare(x, name, k));
  console.log('   and drawn without a graphics card');
  clips.forEach(([name], k) => compare(z, name, k));
}
console.log('3. a film that is cut short is never taken for a whole one');
{
  const { openEncoder, wholePiece } = await import('../core/direct.mjs');
  const stop = { error: null, kill: [] };
  let tries = 0;
  // The first `short` tries lose the pipe after 7 of 30 pictures: FFmpeg takes that for the end and is content.
  const piece = (short) => async () => {
    const cut = tries++ < short;
    const out = openEncoder({ file: path.join(tmp, 'piece.mp4'), width: 64, height: 36, pixFmt: 'yuv420p', outW: 64, outH: 36, fps: 30, frames: 30, stop });
    for (let i = 0; i < (cut ? 7 : 30); i++) await out.write(Buffer.alloc(64 * 36 * 1.5, i * 8));
    await out.end();
  };
  let undone = 0;
  await wholePiece(piece(1), () => undone++);
  ok(tries === 2 && undone === 1, 'cut short once: made again');
  tries = 0;
  const said = await wholePiece(piece(2), () => {}).then(() => '', (e) => e.message);
  ok(tries === 2 && /cut short \(7 of 30 pictures\)/.test(said), `cut short twice: ${said}`);
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log('\nFootage goes straight to the encoder where it can, and looks the same.');
process.exit(0);
