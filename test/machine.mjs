// Looking at the computer before long work (core/machine.mjs): what it has, how busy it is, how long an export takes and
// whether there is room for it. Run: npm run build && node test/machine.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'montaz-machine-'));
process.env.MONTAZ_HOME = path.join(tmp, 'home');
process.env.MONTAZ_WORKSPACE = path.join(tmp, 'workspace');
const machine = await import('../core/machine.mjs');
const { importMedia, run } = await import('../core/media.mjs');
const store = await import('../core/project.mjs');
const model = await import('../shared/model.js');
const jobs = await import('../core/render-client.mjs');
const ok = (cond, msg) => {
  if (!cond) throw new Error('FAILED: ' + msg);
  console.log('  ok  ' + msg);
};

console.log('1. what it is, and how it is now');
let t = Date.now();
const c = await machine.look();
const first = Date.now() - t;
const h = c.hardware;
ok(h.cpu && h.cores > 0 && h.threads >= h.cores && h.memory > 1e9 && h.slowness > 0.05 && h.slowness < 20, `${h.cpu}, ${h.cores} cores, ${machine.gigabytes(h.memory)}, ${h.graphics.join(' + ') || 'no graphics card named'}; ${h.slowness} times what the measure takes`);
ok(c.busy >= 0 && c.busy <= 1 && c.memory > 0 && c.memory <= h.memory && c.disks.length && c.disks.every((d) => d.free > 0), `processor ${Math.round(c.busy * 100)}% in use, ${machine.gigabytes(c.memory)} of memory free, ${c.disks.map((d) => `${machine.gigabytes(d.free)} on ${d.disk}`).join(', ')}`);
t = Date.now();
await machine.look();
ok(Date.now() - t < 2500 && Date.now() - t < first + 200, `${first} ms the first time, ${Date.now() - t} ms after that`);
ok(c.can.length === 2 && c.can[0].plain < c.can[0].drawn && c.can[0].drawn < c.can[1].drawn && ['all', 'hd', 'small'].includes(c.fit), `a finished minute takes ${c.can.map((x) => `${machine.spell(x.plain)} to ${machine.spell(x.drawn)} in ${x.name}`).join(', ')}: fit for "${c.fit}"`);
const like = (cores, gb, slowness) => machine.fitFor({ cores, memory: gb * 1024 ** 3, slowness });
ok(like(8, 16, 1) === 'all' && like(4, 8, 3.5) === 'hd' && like(2, 8, 2) === 'small' && like(4, 4, 1) === 'small' && like(4, 8, 6) === 'small', 'a strong, a middling and three small computers are told apart');
t = Date.now();
const anew = await machine.hardware({ again: true });
ok(anew.at > h.at && anew.slowness > 0.05 && (await machine.hardware()).at === anew.at, `measured again when asked (${Date.now() - t} ms), and that is kept`);
const n = await machine.sideBySide();
ok(n >= 2 && n <= 8, `${n} files at once`);

console.log('2. in words, with what follows from it');
const calm = { hardware: { cpu: 'Test 3000', cores: 8, threads: 16, memory: 32 * 1024 ** 3, graphics: ['Card'], slowness: 1 }, busy: 0.05, memory: 20 * 1024 ** 3, battery: false, disks: [{ disk: 'C:', free: 500 * 1024 ** 3, uses: ['projects'] }], jobs: [], speeds: { factor: null, known: 0 } };
const words = machine.describe(calm);
ok(/8 cores \(16 threads\)/.test(words) && /first guess/.test(words) && !/^!/m.test(words), 'a calm computer: nothing to be careful about');
const care = machine.describe({ ...calm, busy: 0.9, memory: 1024 ** 3, battery: true, disks: [{ disk: 'C:', free: 3 * 1024 ** 3, uses: ['projects'] }] });
ok(['processor busy', 'Little memory', 'Only 3 GB left on C:', 'battery'].every((x) => care.includes(x)), 'a busy one with little room, on battery: all of it is told');
ok(/Running already: an export of "Film" \(40%\)/.test(machine.describe({ ...calm, jobs: [{ type: 'video', name: 'Film', progress: 0.4 }] })), 'an export that is running is named');

console.log('3. how long an export takes');
const clip = path.join(tmp, 'clip.mp4');
await run(['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=1920x1080:r=30:d=12', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', clip]);
const p0 = store.createProject('Film', '16:9', 30);
const [a] = await importMedia(p0.id, [clip]);
const p = store.loadProject(p0.id);
model.addClip(p, { assetId: a.id, start: 0, duration: 12 });
store.saveProject(p);
const out = path.join(tmp, 'film.mp4');
const ask = (q, x = p) => machine.estimateExport(x, model.exportSettings(q, x), out);
const [draft, standard, four] = await Promise.all([ask('draft'), ask('standard'), ask('4k')]);
ok(draft.seconds < standard.seconds && standard.seconds < four.seconds && standard.footage === 1 && standard.length === 12 && !standard.sure, `12 s of footage: draft ${draft.seconds.toFixed(1)} s, standard ${standard.seconds.toFixed(1)} s, 4K ${four.seconds.toFixed(1)} s (a guess)`);
const titled = structuredClone(p);
model.addClip(titled, { type: 'text', text: 'Title', start: 0, duration: 6 }, 'V2');
const half = await ask('standard', titled);
ok(Math.abs(half.footage - 0.5) < 0.02 && half.seconds > standard.seconds, `with a title over half of it ${half.seconds.toFixed(1)} s`);
const st = await jobs.startJob({ type: 'video', projectId: p.id, output: out, ...model.exportSettings('standard', p) }).done;
ok(st.state === 'done', `exported in ${st.seconds} s`);
const learned = await ask('standard');
ok(learned.sure && Math.abs(learned.seconds - st.seconds) < Math.max(1.5, st.seconds * 0.25), `the next guess says ${learned.seconds.toFixed(1)} s, ${machine.gigabytes(learned.bytes)} (it was ${machine.gigabytes(st.bytes)})`);

console.log('4. an export that is running, and one there is no room for');
const long = store.loadProject(p.id);
for (let i = 1; i < 6; i++) model.addClip(long, { assetId: a.id, start: i * 12, duration: 12 });
store.saveProject(long);
const job = jobs.startJob({ type: 'video', projectId: p.id, output: path.join(tmp, 'long.mp4') });
let seen = [];
for (let i = 0; i < 60 && !seen.length; i++) {
  await new Promise((r) => setTimeout(r, 50));
  seen = jobs.runningJobs();
}
ok(seen.length === 1 && seen[0].id === job.id && seen[0].name === 'long', 'it is seen by any program');
jobs.cancelJob(job.id);
await job.done;
ok(!jobs.runningJobs().length, 'and not after it was stopped');
const log = path.join(process.env.MONTAZ_HOME, 'cache', 'machine', 'exports.json');
fs.writeFileSync(log, JSON.stringify([{ at: 1, seconds: 100, bytes: 1e16, work: { straight: 1000, source: 1000, drawn: 0, preset: 'faster' } }])); // as if exports filled every disk
const huge = await ask('standard');
ok(!huge.room.ok && huge.room.need > huge.room.free, 'a film bigger than the disk is told before it is started');
const no = await jobs.startJob({ type: 'video', projectId: p.id, output: path.join(tmp, 'huge.mp4') }).done;
ok(no.state === 'error' && /not enough room/.test(no.error) && !fs.existsSync(path.join(tmp, 'huge.mp4')), `and not started: ${no.error.slice(0, 90)}…`);

fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
console.log('\nAll good.');
