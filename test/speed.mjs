// Speed ramps: the sums, cutting and trimming a ramped clip, and an export in which every picture must be the right
// frame of a 120 fps file and every sound must be heard when it should. Needs FFmpeg and a build.
// Run: npm run build && node test/speed.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'montaz-speed-'));
process.env.MONTAZ_HOME = path.join(tmp, 'home');
process.env.MONTAZ_WORKSPACE = path.join(tmp, 'workspace');
const { run, importMedia } = await import('../core/media.mjs');
const store = await import('../core/project.mjs');
const model = await import('../shared/model.js');
const sp = await import('../shared/speed.js');
const jobs = await import('../core/render-client.mjs');
const ok = (cond, msg) => {
  if (!cond) throw new Error('FAILED: ' + msg);
  console.log('  ok  ' + msg);
};
const near = (a, b, e = 0.002) => Math.abs(a - b) <= e;

console.log('1. the sums');
const plain = { in: 2, speed: 2, duration: 3 };
ok(sp.sourceAt(plain, 1) === 4 && sp.localAt(plain, 4) === 1 && sp.sourceLength(plain) === 6, 'without a ramp: start and speed, as before');
const c = { in: 1, speed: 1, duration: 4, ramp: sp.rampMoment(null, { at: 3, speed: 0.25, hold: 0.5, ease: 0.3 }) };
ok(JSON.stringify(c.ramp) === JSON.stringify([{ at: 2.45, speed: 1 }, { at: 2.75, speed: 0.25 }, { at: 3.25, speed: 0.25 }, { at: 3.55, speed: 1 }]), `a slow moment: ${c.ramp.map((q) => `${q.at}s ${q.speed}x`).join(', ')}`);
// 1.45 s at 1x, 0.3 s easing (on average 2.5 times longer), 0.5 s at a quarter, easing again.
ok(near(sp.localAt(c, 3.55), 1.45 + 0.75 + 2 + 0.75, 1e-6), `it lasts ${sp.localAt(c, 3.55).toFixed(3)} s, as worked out by hand`);
let worst = 0, rising = true, before = -1, sum = 0;
for (let t = 0; t < 8; t += 0.001) {
  const s = sp.sourceAt(c, t);
  worst = Math.max(worst, Math.abs(sp.localAt(c, s) - t));
  if (s <= before) rising = false;
  before = s;
  sum += sp.speedAtSource(c, s) * 0.001;
}
ok(worst < 1e-5 && rising, 'time to file and back gives the same time, and it never goes backwards');
ok(near(sum, sp.sourceAt(c, 8) - 1, 0.01), 'the speed added up gives the part of the file that was shown');
ok(sp.normalRamp([]) === null && sp.normalRamp([{ at: 3, speed: 99 }, { at: 1, speed: 1 }])[1].speed === sp.RAMP_MAX, 'points are put in order and in range');

console.log('2. the sound');
const { stretch } = await import('../core/stretch.mjs');
{
  const tone = new Int16Array(48000 * 2 * 4);
  for (let i = 0; i < tone.length; i += 2) tone[i] = tone[i + 1] = 12000 * Math.sin((2 * Math.PI * 440 * i) / 2 / 48000);
  const q = { in: 0, speed: 1, ramp: [{ at: 1, speed: 1 }, { at: 1.5, speed: 0.3 }, { at: 2, speed: 2.5 }] };
  const len = sp.localAt(q, 3.8);
  const t0 = Date.now();
  const res = stretch(tone, (t) => sp.sourceAt(q, t), len);
  const ms = Date.now() - t0;
  let turns = 0, low = Infinity;
  const loud = [];
  for (let i = 2; i < res.length; i += 2) if (res[i - 2] < 0 && res[i] >= 0) turns++;
  for (let i = 4800; i + 960 < res.length - 4800; i += 960) {
    let e = 0;
    for (let k = 0; k < 960; k += 2) e = Math.max(e, Math.abs(res[i + k]));
    loud.push(e);
    low = Math.min(low, e);
  }
  ok(res.length / 2 === Math.round(len * 48000) && Math.abs(turns / len - 440) < 3, `a 440 Hz tone from 0.3x to 2.5x is still ${(turns / len).toFixed(1)} Hz`);
  ok(low > 11000 && Math.max(...loud) < 12600, `and as loud as it was, without holes (${len.toFixed(1)} s worked out in ${ms} ms)`);
}

console.log('3. a project');
// 120 fps, 3 s: the left half counts 0–15, the right half how many sixteens. A beep every 0.25 s.
const file = path.join(tmp, 'count.mp4');
let r = await run(['-y', '-f', 'lavfi', '-i', "color=black:s=320x180:r=120:d=3,format=gray,geq=lum='20+if(lt(X,W/2),13*mod(N,16),10*floor(N/16))',format=yuv420p", '-f', 'lavfi', '-i', "aevalsrc='0.6*sin(2*PI*1500*t)*lt(mod(t,0.25),0.02)':s=48000:d=3", '-c:v', 'libx264', '-crf', '4', '-g', '60', '-c:a', 'aac', '-b:a', '256k', file]);
if (r.code) throw new Error(r.stderr.slice(-400));
let p = store.createProject('Speed', '16:9', 30);
const [a] = await importMedia(p.id, [file]);
p = store.loadProject(p.id);
ok(a.fps === 120, 'a 120 fps file keeps its frames');
const one = model.addClip(p, { assetId: a.id, start: 0, in: 0.1, duration: 2.6 }, 'V1');
const two = model.addClip(p, { assetId: a.id, start: 2.6, duration: 0.5 }, 'V1');
const { delta } = model.rampClip(p, one.id, sp.rampMoment(null, { at: 1.2, speed: 0.25, hold: 0.4, ease: 0.2 }));
ok(near(sp.sourceAt(one, one.duration), 2.7) && near(two.start, 2.6 + delta) && near(delta, 1.2 + 0.6, 0.005), `the clip shows the same part of the file, ${delta} s longer, and the next one moves with it`);
ok(/ramp\(source s:speed\)=0\.8:1 1:0\.25/.test(model.describeProject(p)), 'Claude reads it in the project description');
// Cut in two in the middle of the slow part: nothing shown may change.
const cut = structuredClone(p);
const at = one.start + sp.localAt(one, 1.15);
const [x, y] = model.splitClip(cut, one.id, at);
ok([0.1, 1, 1.4, 2.2, 3.5].every((t) => near(sp.sourceAt(t < at ? x : y, t - (t < at ? 0 : y.start)), sp.sourceAt(one, t))), 'split in the slow part: every moment shows the same picture');
const holes = structuredClone(p);
model.cutRanges(holes, [{ start: 0, end: 0.3 }, { start: 1.5, end: 1.8 }]);
const left = holes.tracks.find((t) => t.id === 'V1').clips;
ok(near(left[0].in, sp.sourceAt(one, 0.3)) && near(left[1].in, sp.sourceAt(one, 1.8)), 'stretches cut out of it: the pieces start at the right second of the file');
const long = structuredClone(p);
ok(near(sp.sourceAt(model.updateClip(long, one.id, { duration: 99 }), model.findClip(long, one.id).clip.duration), 3, 0.005), 'it cannot be pulled past the end of the file');
ok(near(model.rampClip(long, one.id, null).clip.duration, 2.9, 0.01) && !one.ramp === false, 'back to one speed: the length of the file again');
const { voiceSamples } = await import('../core/voicecheck.mjs');
const spoken = structuredClone(p);
model.addClip(spoken, { assetId: a.id, type: 'audio', start: 0, in: 0.1, duration: 2.6, ramp: one.ramp }, 'A1');
const heard = await voiceSamples(p.id, spoken);
ok(heard.samples.some((v) => Math.abs(v) > 0.1), 'the voice check reads a ramped clip too');
store.saveProject(p);

console.log('4. the export');
const out = path.join(tmp, 'out.mp4');
const st = await jobs.startJob({ type: 'video', projectId: p.id, output: out, workers: 1 }).done;
ok(st.state === 'done', st.error || `exported in ${st.seconds}s`);
const { stdout } = await run(['-v', 'error', '-i', out, '-vf', 'scale=2:1:flags=area', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], { binary: true });
const total = Math.round(model.projectDuration(p) * 30);
let wrong = 0;
const shown = [];
for (let f = 0; f < Math.min(total, stdout.length / 6); f++) {
  const t = f / 30;
  const clip = t < two.start - 1e-6 ? one : two;
  const n = Math.round((stdout[f * 6] - 20) / 13) + 16 * Math.round((stdout[f * 6 + 3] - 20) / 10);
  const exact = sp.sourceAt(clip, t - clip.start) * 120;
  if (clip === one) shown.push(n);
  // The right frame is the one on screen at that moment; on the border between two, either.
  if (n !== Math.floor(exact + 0.2) && n !== Math.floor(exact - 0.05)) {
    if (wrong++ < 5) console.log(`      frame ${f}: shows ${n}, should show ${exact.toFixed(2)}`);
  }
}
ok(Math.abs(stdout.length / 6 - total) <= 1 && wrong === 0, `${total} frames, ${wrong} wrong`);
ok(new Set(shown).size === shown.length, 'no picture is shown twice, also in the slow part: 120 fps has frames to spare');
const RATE = 8000;
const pcm = (await run(['-v', 'error', '-i', out, '-vn', '-ac', '1', '-ar', String(RATE), '-f', 's16le', 'pipe:1'], { binary: true })).stdout;
const onsets = [];
let quiet = 1;
for (let i = 0; i + 40 < pcm.length / 2; i += 40) {
  let e = 0;
  for (let k = 0; k < 40; k++) e = Math.max(e, Math.abs(pcm.readInt16LE((i + k) * 2)));
  if (e > 2500 && quiet > 0.03) onsets.push(i / RATE);
  quiet = e > 2500 ? 0 : quiet + 40 / RATE;
}
let off = 0;
const beeps = [];
for (let s = 0.25; s < 2.7; s += 0.25) beeps.push(sp.localAt(one, s));
for (const b of beeps) off = Math.max(off, Math.min(...onsets.map((o) => Math.abs(o - b))));
ok(off < 0.03, `${beeps.length} beeps, each at most ${Math.round(off * 1000)} ms from its picture`);
fs.rmSync(tmp, { recursive: true, force: true });
console.log('\nspeed: all good');
