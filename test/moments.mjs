// Finding moments: shots in a made-up recording (wind, a voice, a switch that clicks), the kick of a camera on a gun in
// a film without sound, and the beats of a made-up rhythm. Needs FFmpeg only.
// Run: node test/moments.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'montaz-moments-test-'));
process.env.MONTAZ_HOME = path.join(tmp, 'home');
process.env.MONTAZ_WORKSPACE = path.join(tmp, 'workspace');
const { run, importMedia } = await import('../core/media.mjs');
const store = await import('../core/project.mjs');
const model = await import('../shared/model.js');
const { momentsOf } = await import('../shared/moments.js');
const { beatsIn, findMoments } = await import('../core/moments.mjs');
const ok = (cond, msg) => {
  if (!cond) throw new Error('FAILED: ' + msg);
  console.log('  ok  ' + msg);
};
const ff = async (...args) => {
  const r = await run(['-y', '-v', 'error', ...args]);
  if (r.code) throw new Error(r.stderr.slice(-400));
};
// The same "random" numbers every time.
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
function wav(name, x, rate) {
  const b = Buffer.alloc(44 + x.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40);
  for (let i = 0; i < x.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x[i])) * 32000), 44 + i * 2);
  const file = path.join(tmp, name);
  fs.writeFileSync(file, b);
  return file;
}

// ---------- sound ----------
const R = 24000;
const x = new Float32Array(R * 14);
let wind = 0;
for (let i = 0; i < x.length; i++) {
  wind = 0.995 * wind + 0.02 * rnd(); // deep and strong
  x[i] = wind * (1 + Math.sin(i / R)) + 0.003 * rnd();
}
const shots = [3.2, 3.62, 9.5];
for (const t of shots) for (let i = 0; i < R * 0.6; i++) x[Math.round(t * R) + i] += 1.3 * rnd() * Math.exp(-i / R / 0.06) + 0.1 * rnd() * Math.exp(-i / R / 0.3);
// A voice: syllables that swell in 40 ms, not at once. And a switch: loud, over in 3 ms.
for (let t = 5; t < 8; t += 0.24) for (let i = 0; i < R * 0.18; i++) {
  const s = i / R;
  x[Math.round(t * R) + i] += 0.3 * Math.min(1, s / 0.04) * Math.min(1, (0.18 - s) / 0.05) * (Math.sin(2 * Math.PI * 160 * s) + 0.6 * Math.sin(2 * Math.PI * 1100 * s));
}
for (let i = 0; i < R * 0.003; i++) x[Math.round(12 * R) + i] += 0.8 * rnd();
const field = wav('field.wav', x, R);

// ---------- picture ----------
// The scene glides; a quick pan from 1 to 1.6 s; the gun kicks at 2.5 and 4.0 s and comes back down.
const scene = path.join(tmp, 'scene.png');
await ff('-f', 'lavfi', '-i', 'mandelbrot=s=1500x900:maxiter=200:start_scale=0.3', '-frames:v', '1', '-vf', 'gblur=2', scene);
const kick = (t0) => `gte(t,${t0})*170*exp(-(t-${t0})*5)`;
const scope = path.join(tmp, 'scope.mp4');
await ff('-loop', '1', '-framerate', '30', '-t', '6', '-i', scene, '-vf', `crop=640:360:x='200+8*t+260*(0.5-0.5*cos(PI*clip((t-1)/0.6,0,1)))':y='300+6*sin(t*2)-${kick(2.5)}-${kick(4)}',format=yuv420p`, '-c:v', 'libx264', '-crf', '18', '-preset', 'veryfast', '-an', scope);
// A camera on the head: the picture stands nearly still, the gun in it jumps at 2 s, glides aside from 3.6 to 4.6 s, and
// the film gets black at the end.
const head = path.join(tmp, 'head.mp4');
await ff('-loop', '1', '-framerate', '30', '-t', '6', '-i', scene, '-f', 'lavfi', '-i', 'color=0x151515:s=70x200:r=30:d=6', '-filter_complex', `[0:v]crop=640:360:x='300+1.5*sin(t*3)':y=300[s];[s][1:v]overlay=x='280+90*(0.5-0.5*cos(PI*clip(t-3.6,0,1)))':y='190-gte(t,2)*70*exp(-(t-2)*4)':shortest=1,fade=t=out:st=5.7:d=0.1,format=yuv420p`, '-c:v', 'libx264', '-crf', '18', '-preset', 'veryfast', '-an', head);

// ---------- a rhythm ----------
const B = 22050;
const music = new Float32Array(B * 32);
const want = [];
for (let k = 0, t = 0.31; t < 31; k++, t += 60 / 128) {
  want.push(t);
  for (let i = 0; i < B * 0.15; i++) {
    const s = i / B;
    music[Math.round(t * B) + i] += (k % 4 === 0 ? 0.6 * Math.sin(2 * Math.PI * 60 * s) * Math.exp(-s * 18) : 0) + (k % 2 ? 0.3 * rnd() * Math.exp(-s * 45) : 0.3 * Math.sin(2 * Math.PI * 190 * s) * Math.exp(-s * 35));
  }
  // Off the beat, weaker.
  for (let i = 0; i < B * 0.05; i++) music[Math.round((t + 30 / 128) * B) + i] += 0.08 * rnd() * Math.exp(-i / B * 80);
}
for (let i = 0; i < music.length; i++) music[i] += 0.02 * rnd() + 0.05 * Math.sin((2 * Math.PI * 220 * i) / B);
const song = wav('song.wav', music, B);

const { id } = store.createProject('Moments', '16:9');
const [aField, aScope, aSong, aHead] = await importMedia(id, [field, scope, song, head]);
let p = store.loadProject(id);
const cField = model.addClip(p, { assetId: aField.id, start: 10, in: 3 }, 'A1');
const cScope = model.addClip(p, { assetId: aScope.id, start: 0 }, 'V1');
const cSong = model.addClip(p, { assetId: aSong.id, start: 0, in: 2, duration: 20 }, 'A2');
store.saveProject(p, { label: 'test' });

const versions = store.listVersions(id).length;
const [bangs, beats] = [await findMoments(id, [cField.id, cScope.id, aHead.id], 'bangs'), await findMoments(id, [cSong.id, cScope.id], 'beats')];
ok(store.listVersions(id).length === versions + 2, 'several files looked at together: one version to go back to');
p = beats.project;
const heard = p.assets[aField.id].bangs;
console.log('      heard', JSON.stringify(heard), '\n      seen', JSON.stringify(p.assets[aScope.id].bangs));
ok(heard.filter((q) => q.sure).length === 3 && shots.every((t) => heard.some((q) => q.sure && Math.abs(q.t - t) < 0.012)), 'three shots in the wind, the second right after the first, each to a hundredth of a second');
ok(heard.length === 3, 'not the voice, nor the switch');
const seen = p.assets[aScope.id].bangs;
ok(seen.length === 2 && [2.5, 4].every((t, i) => Math.abs(seen[i].t - t) < 0.05) && seen.every((q) => q.by === 'picture' && q.sure), 'a film without sound: both kicks, not the quick pan');
const jumped = p.assets[aHead.id].bangs;
ok(jumped.length === 1 && Math.abs(jumped[0].t - 2) < 0.05, `a gun that jumps in a picture that stands still, not when it is moved aside, nor the end getting black: ${JSON.stringify(jumped)}`);
ok(bangs.assets.length === 3 && beats.skipped[0]?.id === cScope.id && /no sound/.test(beats.skipped[0].why), 'a film without sound has no beats');

const b = p.assets[aSong.id].beats;
const off = want.map((t) => Math.min(...b.times.map((q) => Math.abs(q - t))));
ok(b.clear && Math.abs(b.bpm - 128) < 0.5, `the tempo: ${b.bpm}`);
ok(off.filter((d) => d < 0.02).length >= want.length - 1, `every beat within 20 ms (the worst: ${Math.round(Math.max(...off) * 1000)} ms)`);
const firstStrong = b.times[b.strong];
ok(Math.abs(((firstStrong - 0.31) / (240 / 128)) - Math.round((firstStrong - 0.31) / (240 / 128))) < 0.03, 'the first beat of the bar');
const noise = new Float32Array(B * 20).map(() => 0.2 * rnd());
ok(!(await beatsIn(noise))?.clear, 'noise has no clear beat');

// Seen from the clips.
let f = momentsOf(p, cField);
ok(f.bangs.length === 3 && Math.abs(f.bangs[0].at - 10.2) < 0.02, 'on the timeline: where the clip has it');
f = momentsOf(p, { ...cField, speed: 0.5 });
ok(Math.abs(f.bangs[0].at - 10.4) < 0.03, 'at half speed: twice as far');
f = momentsOf(p, cSong);
ok(f.beats.length >= 42 && f.beats.length <= 43 && f.beats.every((q) => q.local >= 0 && q.local < 20) && f.beats.some((q) => q.strong), 'the beats inside the clip');
p.assets.copy = { ...p.assets[aScope.id], id: 'copy', bangs: undefined, repair: { of: aScope.id, start: 1.5, end: 6, steady: 'medium' } };
f = momentsOf(p, { ...cScope, assetId: 'copy', in: 0.5, duration: 3 });
ok(f.bangs.length === 2 && Math.abs(f.bangs[0].local - 0.5) < 0.05, 'on a repaired copy of a part: the same moments');
const t0 = Date.now();
await findMoments(id, [cField.id, cScope.id], 'bangs');
ok(Date.now() - t0 < 400, 'found before: not looked for again');
let error = '';
await findMoments(id, ['nope'], 'bangs').catch((e) => (error = e.message));
ok(/No clip or file/.test(error), 'a wrong id is refused');
fs.rmSync(tmp, { recursive: true, force: true });
console.log('\nmoments: all good');
