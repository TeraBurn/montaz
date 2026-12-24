// The sound of an export (core/mix.mjs): every sound at its place, and a long film mixed in stretches sounds the same
// as one mixed at once. Makes its own recordings; nothing of yours is touched.
//   node test/mix.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'montaz-mix-'));
process.env.MONTAZ_HOME = path.join(root, 'home');
process.env.MONTAZ_WORKSPACE = path.join(root, 'work');
const { run, importMedia } = await import('../core/media.mjs');
const { mixSound } = await import('../core/mix.mjs');
const store = await import('../core/project.mjs');
const m = await import('../shared/model.js');

const fails = [];
const ok = (name, good, detail = '') => {
  console.log(`${good ? '  ok ' : 'FAIL '} ${name}${detail ? `  (${detail})` : ''}`);
  if (!good) fails.push(name);
};
const samples = async (file) => {
  const { stdout } = await run(['-v', 'error', '-i', file, '-f', 'f32le', '-ac', '2', '-ar', '48000', 'pipe:1'], { binary: true });
  return new Float32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + (stdout.length & ~7)));
};
const peak = (v, from, to) => {
  let most = 0;
  for (let i = Math.max(0, Math.round(from * 48000)) * 2; i < Math.min(v.length, Math.round(to * 48000) * 2); i++) most = Math.max(most, Math.abs(v[i]));
  return most;
};

try {
  // A folder with a long name, as synchronised folders have them.
  const dir = path.join(root, 'Recordings of the whole summer and the autumn, from every camera we had with us', 'Κάμερα στο χέρι, όλα τα πλάνα από την αρχή');
  fs.mkdirSync(dir, { recursive: true });
  const tick = path.join(dir, 'a tick every second.wav'); // 5 ms of sound at the start of each second
  const hum = path.join(dir, 'music.wav');
  await run(['-y', '-f', 'lavfi', '-i', "aevalsrc='if(lt(mod(t,1),0.005),0.6*sin(2*PI*1000*t),0)':s=48000:c=stereo:d=30", tick]);
  await run(['-y', '-f', 'lavfi', '-i', 'sine=f=220:r=48000:d=200', '-af', 'volume=4', '-ac', '2', hum]);

  const p = store.createProject('mix', '16:9', 30);
  const [a, b] = await importMedia(p.id, [tick, hum]);
  const q = store.loadProject(p.id);
  const N = 260;
  // Each clip begins a quarter of a second before a tick and lasts half a second.
  for (let i = 0; i < N; i++) m.addClip(q, { type: 'audio', assetId: a.id, trackId: 'A1', start: i * 0.5, duration: 0.5, in: (i % 28) + 0.75 });
  m.addClip(q, { type: 'audio', assetId: b.id, trackId: 'A2', start: 3, duration: 100, in: 0, volume: 0.5, fadeIn: 2, fadeOut: 3 });
  store.saveProject(q);
  const names = m.projectDuration(q) && q.tracks.flatMap((t) => t.clips).length * tick.length;
  ok('there is more than one command line can hold', names > 32767, `${names} characters of names`);

  const at = async (name, how) => {
    const to = path.join(root, name);
    fs.mkdirSync(to, { recursive: true });
    return samples(await mixSound(q, { start: 0, end: 130, dir: to, ...how }));
  };
  const long = await at('long', {});
  ok('a film of 260 sounds is mixed, exactly as long as it is', long.length === 130 * 48000 * 2, `${long.length / 96000} s`);
  let late = 0;
  let quiet = 0;
  for (let i = 0; i < N; i++) {
    const t = i * 0.5 + 0.25;
    if (peak(long, t, t + 0.005) < 0.5) late++;
    if (i < 6 && peak(long, t - 0.2, t - 0.002) > 0.01) quiet++;
  }
  ok('every sound is at its place', late === 0 && quiet === 0, `${late} ticks not where they belong`);
  ok('the music fades in and out', peak(long, 3, 3.1) < 0.05 && peak(long, 50.3, 50.7) > 0.05 && peak(long, 102.95, 103) < 0.02);

  // The same with few sounds, so that one mix can hold them all.
  const few = structuredClone(q);
  few.tracks.find((t) => t.id === 'A1').clips.splice(90);
  const one = path.join(root, 'one');
  const many = path.join(root, 'many');
  for (const d of [one, many]) fs.mkdirSync(d);
  const [x, y] = await Promise.all([[one, 200], [many, 7]].map(async ([d, together]) => samples(await mixSound(few, { start: 1.25, end: 60, dir: d, together }))));
  let most = 0;
  for (let i = 0; i < x.length; i++) most = Math.max(most, Math.abs(x[i] - y[i]));
  ok('mixed in stretches it is the same sound as mixed at once', x.length === y.length && most < 1e-4, `largest difference ${most.toExponential(1)}`);

  const none = structuredClone(q);
  for (const t of none.tracks) t.muted = true;
  ok('nothing is heard: no file is made', (await mixSound(none, { start: 0, end: 5, dir: root })) === null);
  const bad = structuredClone(few);
  const broken = path.join(dir, 'broken.wav');
  fs.writeFileSync(broken, 'not a sound');
  bad.assets[a.id].path = broken;
  if ('src' in bad.assets[a.id]) bad.assets[a.id].src = broken;
  const e = await mixSound(bad, { start: 0, end: 5, dir: root }).then(() => null, (x) => x);
  ok('a sound that cannot be read is told by its name', /could not be mixed/.test(e?.message) && /broken\.wav/.test(e?.message), e?.message.slice(0, 120));
} catch (e) {
  console.error(e);
  fails.push(e.message);
}
fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 });
console.log(fails.length ? `\nmix: ${fails.length} problem(s)` : '\nmix: all good');
process.exit(fails.length ? 1 : 0);
