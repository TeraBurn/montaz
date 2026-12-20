// Smooth slow motion: in-between pictures for a 30 fps file, compared with a 120 fps recording of the same movement
// that the file was made from. Needs FFmpeg only.
// Run: node test/smooth.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'montaz-smooth-test-'));
process.env.MONTAZ_HOME = path.join(tmp, 'home');
process.env.MONTAZ_WORKSPACE = path.join(tmp, 'workspace');
const { run, importMedia } = await import('../core/media.mjs');
const store = await import('../core/project.mjs');
const model = await import('../shared/model.js');
const sp = await import('../shared/speed.js');
const sm = await import('../shared/smooth.js');
const { exactRate } = await import('../core/copies.mjs');
const { smoothClips } = await import('../core/smooth.mjs');
const ok = (cond, msg) => {
  if (!cond) throw new Error('FAILED: ' + msg);
  console.log('  ok  ' + msg);
};
const ff = async (...args) => {
  const r = await run(['-y', '-v', 'error', ...args]);
  if (r.code) throw new Error(r.stderr.slice(-400));
};
ok(exactRate(29.97).join() === '30000,1001' && exactRate(30).join() === '30,1' && exactRate(59.94).join() === '60000,1001' && exactRate(12.5).join() === '12500,1000', 'frame rates stay exact');

// A still picture that moves past, with another one crossing it: 120 pictures a second, and every fourth of them.
const W = 480, H = 270;
const still = path.join(tmp, 'still.png');
const truth = path.join(tmp, 'truth.mp4');
const file = path.join(tmp, 'thirty.mp4');
await ff('-f', 'lavfi', '-i', 'mandelbrot=s=1300x500:maxiter=200:start_scale=0.3,gblur=1', '-frames:v', '1', still);
await ff('-loop', '1', '-framerate', '120', '-t', '3', '-i', still, '-loop', '1', '-framerate', '120', '-t', '3', '-i', still, '-filter_complex', `[0]crop=${W}:${H}:x='n*2':y=40[a];[1]scale=120:-2,hue=h=120[b];[a][b]overlay=x='10+n*3':y='20+n',format=yuv420p`, '-c:v', 'libx264', '-crf', '6', '-preset', 'veryfast', truth);
await ff('-i', truth, '-f', 'lavfi', '-t', '3', '-i', 'sine=440:r=48000', '-vf', "select='not(mod(n,4))',setpts=N/30/TB", '-r', '30', '-c:v', 'libx264', '-crf', '6', '-preset', 'veryfast', '-c:a', 'aac', file);

let p = store.createProject('Smooth', '16:9', 30);
const [a] = await importMedia(p.id, [file]);
p = store.loadProject(p.id);
p.assets[a.id].transcript = { words: [{ text: 'before', start: 0.1, end: 0.2 }, { text: 'shot', start: 1.5, end: 1.7 }] };
const c = model.addClip(p, { assetId: a.id, start: 1, in: 0.8, duration: 1.6 }, 'V1');
const plain = model.addClip(p, { assetId: a.id, start: 'end', duration: 1 }, 'V1');
ok(sm.smoothState(p, c) === 'unneeded', 'at normal speed nothing is missing');
model.rampClip(p, c.id, sp.rampMoment(null, { at: 1.6, speed: 0.25, hold: 0.3, ease: 0.15 }));
ok(sm.smoothState(p, c) === 'off', 'slowed down, 30 fps has too few pictures');
const was = structuredClone(c);
store.saveProject(p);

let r = await smoothClips(p.id, [c.id, plain.id], 'smooth');
console.log('      ' + JSON.stringify(r.done));
p = r.project;
const now = model.findClip(p, c.id).clip;
const copy = p.assets[now.assetId];
ok(r.done.length === 1 && r.skipped.length === 1 && r.skipped[0].id === plain.id, 'the slow clip gets a copy, the other one is left alone');
ok(copy.smooth.of === a.id && copy.smooth.times === 4 && Math.round(copy.fps) === 120 && copy.width === W && copy.hasAudio, `the copy has ${copy.fps} pictures a second and the sound`);
ok(now.start === was.start && Math.abs(now.duration - was.duration) < 0.002 && sm.smoothState(p, now) === 'on', 'the clip keeps its place, length and speed');
ok([0, 0.5, 1.2, 2].every((t) => Math.abs(sp.sourceAt(now, t) + copy.smooth.start - sp.sourceAt(was, t)) < 0.003), 'and shows the same moment all along');
ok(copy.transcript.words.length === 1 && Math.abs(copy.transcript.words[0].start + copy.smooth.start - 1.5) < 0.002, 'its words come along');

// Each picture of the copy against the real one of that moment.
const pictures = async (f, from, n) => {
  const { stdout } = await run(['-v', 'error', '-i', f, '-vf', `trim=start_frame=${from}:end_frame=${from + n},setpts=PTS-STARTPTS,format=gray`, '-fps_mode', 'passthrough', '-f', 'rawvideo', 'pipe:1'], { binary: true });
  return stdout;
};
const N = W * H;
const total = Math.round((copy.smooth.end - copy.smooth.start) * 120);
const first = Math.round(copy.smooth.start * 120);
const [made, real] = await Promise.all([pictures(path.join(store.projectDir(p.id), copy.path), 0, total + 10), pictures(truth, first, total)]);
ok(made.length / N === total, `${total} pictures, none missing or extra`);
const off = (x, i, y, k) => {
  let s = 0;
  for (let q = 0; q < N; q += 3) s += (x[i * N + q] - y[k * N + q]) ** 2;
  return 10 * Math.log10((255 ** 2) / (s / (N / 3) + 0.01));
};
const [s0, s1] = copy.smooth.slow[0].map((s) => Math.round((s - copy.smooth.start) * 120));
let between = 0, held = 0, count = 0, low = Infinity, kept = Infinity;
for (let i = 0; i < total; i++) {
  const db = off(made, i, real, i);
  if (i % 4 === 0) kept = Math.min(kept, db);
  else if (i > s0 && i < s1) {
    between += db;
    held += off(real, i - (i % 4), real, i);
    low = Math.min(low, db);
    count++;
  }
}
ok(kept > 32, `the file's own pictures are where they were (at least ${kept.toFixed(1)} dB)`);
ok(between / count > held / count + 5, `the ${count} in between are ${(between / count).toFixed(1)} dB like the real ones (worst ${low.toFixed(1)}); repeating pictures gives ${(held / count).toFixed(1)}`);

r = await smoothClips(p.id, [c.id], 'original');
const back = model.findClip(r.project, c.id).clip;
ok(back.assetId === a.id && Math.abs(back.in - was.in) < 0.002 && JSON.stringify(back.ramp) === JSON.stringify(was.ramp) && back.duration === was.duration, 'back to the original file: as it was');
const t0 = Date.now();
r = await smoothClips(p.id, [c.id], 'smooth');
ok(Date.now() - t0 < 1500 && r.done.length === 1 && Object.keys(r.project.assets).length === 2, 'the same again uses the copy that is there');
p = r.project;
model.updateClip(p, c.id, { ramp: [{ at: 0.1, speed: 0.2 }] });
ok(sm.smoothState(p, model.findClip(p, c.id).clip) === 'stale', 'another slow part: the copy does not cover it');

model.updateClip(p, plain.id, { speed: 0.25 });
store.saveProject(p);
const stop = new AbortController();
setTimeout(() => stop.abort(), 400);
const files = () => fs.readdirSync(path.join(store.projectDir(p.id), 'media')).length;
const filesBefore = files();
const error = await smoothClips(p.id, [plain.id], 'smooth', { signal: stop.signal }).then(() => '', (e) => e.message);
ok(/^Stopped/.test(error) && files() === filesBefore && model.findClip(store.loadProject(p.id), plain.id).clip.assetId === a.id, 'stopped half way: nothing changed and nothing left behind');
fs.rmSync(tmp, { recursive: true, force: true });
console.log('\nsmooth: all good');
