// Importing without converting, and the light copies the window plays instead of what it cannot play (core/light.mjs):
// they must show the same picture at the same moment, in the same colours, and nothing else may ever read them.
// Run: npm run build && node test/light.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'montaz-light-'));
process.env.MONTAZ_HOME = path.join(tmp, 'home');
process.env.MONTAZ_WORKSPACE = path.join(tmp, 'workspace');
const { run, importMedia, probe, thumbnail } = await import('../core/media.mjs');
const { contactSheet } = await import('../core/sheet.mjs');
const { cleanClips } = await import('../core/audioclean.mjs');
const { colourSpace, picturesOf, videoInfo } = await import('../core/frames.mjs');
const { askLight, dropLight, howFar, lightOf, lightState, makeLight } = await import('../core/light.mjs');
const store = await import('../core/project.mjs');
const model = await import('../shared/model.js');
const jobs = await import('../core/render-client.mjs');
const { startServer } = await import('../server/index.mjs');
const ok = (cond, msg) => {
  if (!cond) throw new Error('FAILED: ' + msg);
  console.log('  ok  ' + msg);
};
const at = (name) => path.join(tmp, name);
const make = async (name, ...args) => {
  const r = await run(['-y', '-v', 'error', ...args, at(name)]);
  if (r.code !== 0) throw new Error(`${name}: ${r.stderr.slice(-400)}`);
  return at(name);
};
const picture = (size, rate = 30, d = 2) => ['-f', 'lavfi', '-i', `testsrc2=s=${size}:r=${rate}:d=${d}`];
const tone = ['-f', 'lavfi', '-i', 'sine=d=2'];
const HD = ['-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709'];
const quiet = ['-x265-params', 'log-level=error', '-preset', 'ultrafast'];

console.log('1. every kind of recording goes in at once');
const half = "format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(lt(X,W/2),255,0)'"; // the right half is see-through
const files = Object.fromEntries(await Promise.all([
  ['phone', make('phone.mp4', ...picture('1920x1080'), ...tone, '-c:v', 'libx265', ...quiet, '-pix_fmt', 'yuv420p10le', '-color_primaries', 'bt2020', '-color_trc', 'arib-std-b67', '-colorspace', 'bt2020nc', '-tag:v', 'hvc1', '-c:a', 'aac')],
  ['action', make('action.mp4', ...picture('1280x720', 120, 1), '-vf', 'scale=out_range=pc:out_color_matrix=bt709,format=yuvj420p', '-c:v', 'libx265', ...quiet, ...HD, '-color_range', 'pc')],
  ['camcorder', make('camcorder.mts', ...picture('720x576', 50), ...tone, '-vf', 'tinterlace=interleave_top,fieldorder=tff,setsar=64/45', '-c:v', 'mpeg2video', '-q:v', '3', '-flags', '+ildct+ilme', '-c:a', 'ac3')],
  ['old', make('old.avi', ...picture('640x480'), ...tone, '-c:v', 'mpeg4', '-q:v', '3', '-c:a', 'mp3')],
  ['studio', make('studio.mov', ...picture('640x360'), '-c:v', 'prores_ks', ...HD)],
  ['seethrough', make('overlay.mov', ...picture('640x360'), '-vf', half, '-c:v', 'prores_ks', '-profile:v', '4', '-pix_fmt', 'yuva444p10le', ...HD)],
  ['screen', make('screen.mkv', ...picture('640x360'), '-c:v', 'ffv1', '-pix_fmt', 'gbrp')],
  ['sound', make('sound.wma', ...tone, '-c:a', 'wmav2')],
  ['plain', make('plain.mp4', ...picture('1920x1080'), ...tone, '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', ...HD, '-c:a', 'aac')],
].map(async ([k, f]) => [k, await f])));
const broken = at('broken.mp4');
fs.writeFileSync(broken, 'not a video');

const p0 = store.createProject('Kinds', '16:9', 30);
const list = [...Object.values(files), files.old, broken];
const began = Date.now();
const coming = importMedia(p0.id, list, { skipBad: true });
// The person goes on working while files are looked at.
const other = store.loadProject(p0.id);
other.background = '#c02060';
store.saveProject(other);
const assets = await coming;
let p = store.loadProject(p0.id);
ok(assets.length === 10 && assets.every((a) => p.assets[a.id] && !a.proxy) && !fs.readdirSync(path.join(store.projectDir(p.id), 'media')).length, `${assets.length} files in ${Date.now() - began} ms, nothing converted or copied`);
ok(assets[9].id === assets[3].id && Object.keys(p.assets).length === 9, 'one that is given twice is there once');
ok(Object.keys(p.assets).join() === assets.slice(0, 9).map((x) => x.id).join(), 'they lie in the order they were given, whichever was read first');
ok(assets.skipped.length === 1 && assets.skipped[0].file === broken, `what is not a recording is left out: ${assets.skipped[0].why}`);
ok(p.background === '#c02060', 'a change made meanwhile is kept');
const refused = await importMedia(p.id, [broken]).then(() => '', (e) => e.message);
ok(/broken\.mp4/.test(refused), 'or stops the import, where every file is needed');
const id = Object.fromEntries(Object.keys(files).map((k, i) => [k, assets[i].id]));

console.log('2. the light copies show the same');
// Both files as small RGB pictures, turned upright and to square pixels, each with its own colours.
async function look(file, t, bg) {
  const info = await videoInfo(file);
  const space = colourSpace(info);
  const { rgb, alpha } = picturesOf(info);
  const matrix = { 'bt2020-ncl': 'bt2020' }[space?.matrix] || space?.matrix;
  const read = file.endsWith('.webm') ? ['-c:v', 'libvpx-vp9'] : [];
  const chain = `${info.interlaced ? 'yadif,' : ''}scale=64:36:flags=area+full_chroma_int${rgb ? '' : `:in_color_matrix=${matrix}:in_range=${space.fullRange ? 'pc' : 'tv'}`},format=${alpha ? 'rgba' : 'rgb24'}`;
  const r = await run(['-v', 'error', ...read, '-i', file, '-vf', `fps=50,trim=start=${t},${chain}`, '-frames:v', '1', '-f', 'rawvideo', 'pipe:1'], { binary: true });
  return r.stdout;
}
const wide = { camcorder: 16 / 9 };
for (const [k, file] of Object.entries(files)) {
  if (k === 'plain') continue;
  const copy = await makeLight(file);
  const [a, b] = [await probe(file), await probe(copy)];
  const facts = `${path.basename(file)} → ${path.extname(copy)} ${b.width ? `${b.width}x${b.height} ${b.fps} fps` : ''}, ${b.duration} s`;
  if (Math.abs(a.duration - b.duration) > 0.1 || a.hasAudio !== b.hasAudio) ok(false, `${facts}: the length and the sound must be those of the recording (${a.duration} s)`);
  if (k === 'sound') {
    ok(true, facts);
    continue;
  }
  const shape = wide[k] || a.width / a.height;
  ok(Math.max(b.width, b.height) <= 1280 && Math.abs(b.width / b.height - shape) < 0.02 && b.fps <= 60, facts);
  const [sa, sb] = [colourSpace(await videoInfo(file)), colourSpace(await videoInfo(copy))];
  if (k !== 'screen') ok(sb.matrix === sa.matrix && sb.transfer === sa.transfer && !sb.fullRange, `   it says which colours it has: ${sb.matrix}, ${sb.transfer}`);
  const worst = [];
  for (const t of [0.3, 0.8]) {
    const [x, y] = [await look(file, t), await look(copy, t)];
    let sum = 0;
    for (let i = 0; i < x.length; i++) sum += Math.abs(x[i] - y[i]);
    worst.push(x.length === y.length && x.length ? sum / x.length : 255);
  }
  ok(Math.max(...worst) < 6, `   the same picture at the same moments (difference ${worst.map((v) => v.toFixed(1)).join(', ')} of 255)`);
}
ok((await makeLight(files.old)) === lightOf(files.old), 'made once, then found again');
ok(lightOf(files.plain) === null, 'none for what plays by itself');

console.log('3. stopping, asking again, taking away');
// Something old that cannot be deleted (here a folder; mostly a file that a player holds) does not stop the next copy.
const held = path.join(process.env.MONTAZ_HOME, 'cache', 'light', 'held.mp4');
fs.mkdirSync(held);
fs.utimesSync(held, new Date(0), new Date(0));
const big = await make('big.mkv', ...picture('1920x1080', 30, 20), '-c:v', 'mpeg4', '-q:v', '6');
const settle = async (file, want) => {
  for (let i = 0; i < 400; i++) {
    const s = lightState(file);
    if ((want.includes(s?.state))) return s;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`still ${JSON.stringify(lightState(file))}`);
};
askLight(big);
await settle(big, ['making']);
await new Promise((r) => setTimeout(r, 400));
dropLight(big);
await settle(big, ['stopped']);
ok(!lightOf(big) && !fs.readdirSync(path.join(process.env.MONTAZ_HOME, 'cache', 'light')).some((f) => f.includes('.part')), 'stopped: nothing half-made is left');
askLight(big);
ok(lightState(big).state === 'stopped', 'it is not made again by itself');
askLight(big, { again: true });
const seen = new Set();
for (let s = lightState(big); s.state !== 'ready'; s = lightState(big)) {
  if (s.state === 'failed') throw new Error(s.error);
  seen.add(Math.round(s.progress * 10));
  await new Promise((r) => setTimeout(r, 40));
}
ok(lightOf(big) && seen.size > 1, `but when it is asked for, and its progress is told (${[...seen].map((x) => x * 10 + '%').join(' ')})`);
// FFmpeg's text comes in pieces, cut anywhere: whatever the place, the length and the time are read right.
const said = '  Duration: 00:01:40.00, start: 0.000000, bitrate: 900 kb/s\nframe=   30 fps=0.0 q=0.0 size=       0kB time=N/A bitrate=N/A speed=N/A    \rframe=  750 fps=500 q=28.0 size=    1024kB time=00:00:25.00 bitrate= 335.5kbits/s speed=16.7x    \r';
const wrong = [];
for (let i = 0; i <= said.length; i++) {
  for (const j of [i, Math.min(said.length, i + 3)]) {
    const far = howFar();
    const got = [said.slice(0, i), said.slice(i, j), said.slice(j)].map(far).filter((x) => x != null);
    if (got.at(-1) !== 0.25 || got.some((x) => x !== 0.25)) wrong.push(`${i}: ${got}`);
  }
}
ok(!wrong.length, `also when what FFmpeg says arrives in pieces ${wrong.slice(0, 3).join('; ')}`);
dropLight(big);
ok(!lightOf(big), 'and it can be taken away');
ok(fs.existsSync(held), 'all this with an old copy in the way that cannot be deleted');
askLight(broken);
ok((await settle(broken, ['failed'])).error.length > 5, `what cannot be read says so: ${lightState(broken).error.slice(0, 60)}`);

console.log('4. the window asks for them, exports do not');
const server = await startServer({ port: 0 });
const get = (url, opt = {}) => fetch(server.origin + url, { ...opt, headers: { 'x-montaz-token': server.token, 'content-type': 'application/json' } });
const size = async (url) => (await (await get(url)).arrayBuffer()).byteLength;
let told = await (await get(`/api/projects/${p.id}/light`)).json();
ok(told.copies[id.old]?.state === 'ready' && !told.copies[id.plain], 'it is told which files have one');
ok((await size(`/media/${p.id}/${id.old}`)) === fs.statSync(files.old).size && (await size(`/media/${p.id}/${id.old}?light=1`)) === fs.statSync(lightOf(files.old)).size, 'the recording under its address, the copy when it is asked for');
await get(`/api/projects/${p.id}/light`, { method: 'POST', body: JSON.stringify({ asset: id.plain }) });
await settle(files.plain, ['ready']);
told = await (await get(`/api/projects/${p.id}/light`)).json();
ok(told.copies[id.plain].state === 'ready', 'a heavy file gets one too, when the window asks');
ok((await get(`/api/projects/${p.id}/light`, { method: 'POST', body: JSON.stringify({ asset: 'nothing' }) })).status === 404, 'not for what is not there');
server.close();
// A project of an older version, with a converted copy inside: the window plays it, everything else reads the original.
const older = store.loadProject(p.id);
const inside = path.join(store.projectDir(p.id), 'media', 'old.proxy.mp4');
fs.copyFileSync(lightOf(files.old), inside);
older.assets[id.old].proxy = 'media/old.proxy.mp4';
ok(store.sourceFile(p.id, older.assets[id.old]) === files.old, 'an older project: read from the recording');
older.assets[id.old].path = at('gone.avi');
ok(store.sourceFile(p.id, older.assets[id.old]) === inside, 'and from its copy when the recording is gone');

console.log('5. exports read what no player shows');
p = store.loadProject(p.id);
const show = ['seethrough', 'screen', 'camcorder', 'old', 'phone'];
show.forEach((k, i) => model.addClip(p, { assetId: id[k], start: i, duration: 1 }));
store.saveProject(p);
const shots = await jobs.renderFrames(p.id, show.map((_, i) => i + 0.5), { maxSize: 640 });
const rgb = async (jpeg, x, y) => {
  const f = at('shot.jpg');
  fs.writeFileSync(f, jpeg);
  const r = await run(['-v', 'error', '-i', f, '-vf', `crop=8:8:iw*${x}-4:ih*${y}-4,scale=1:1:flags=area,format=rgb24`, '-f', 'rawvideo', 'pipe:1'], { binary: true });
  return [...r.stdout];
};
const near = (a, b, by = 14) => a.every((v, i) => Math.abs(v - b[i]) <= by);
const through = await rgb(shots[0], 0.75, 0.9);
const solid = await rgb(shots[0], 0.08, 0.9);
ok(near(through, [0xc0, 0x20, 0x60]) && near(solid, [255, 0, 0], 30), `a see-through video lets the background show (${through}) where it should, and is solid elsewhere (${solid})`);
for (const [i, k] of show.entries()) if (i && k !== 'phone') ok(near(await rgb(shots[i], k === 'old' ? 0.08 : 0.08, 0.9), [255, 0, 0], 30), `${path.basename(files[k])}: the red bar is red (${await rgb(shots[i], 0.08, 0.9)})`);

console.log('6. files that are hard to open');
// A camcorder file with one key picture cannot be opened in the middle; a second sound track may be one FFmpeg cannot read.
const lone = await make('lone.mts', ...picture('640x360', 25), ...tone, '-c:v', 'libx264', '-g', '900', '-preset', 'veryfast', '-c:a', 'aac');
ok(await thumbnail(lone, 'video', 1), 'a camcorder file with one key picture has a thumbnail');
const sheet = await contactSheet(lone, await probe(lone), { frames: 4 });
fs.writeFileSync(at('sheet.jpg'), sheet.jpeg);
const seen4 = await run(['-v', 'error', '-i', at('sheet.jpg'), '-vf', 'crop=iw/2:ih/2:0:0,scale=16:9:flags=area,format=gray', '-f', 'rawvideo', 'pipe:1'], { binary: true });
const last4 = await run(['-v', 'error', '-i', at('sheet.jpg'), '-vf', 'crop=iw/2:ih/2:iw/2:ih/2,scale=16:9:flags=area,format=gray', '-f', 'rawvideo', 'pipe:1'], { binary: true });
const apart = seen4.stdout.reduce((s, v, i) => s + Math.abs(v - last4.stdout[i]), 0) / seen4.stdout.length;
ok(sheet.columns === 2 && sheet.rows === 2 && apart > 2 && last4.stdout.some((v) => v > 40), 'and a sheet of four different pictures');
const wmv = await make('old.wmv', ...picture('320x240'), ...tone, '-c:v', 'wmv2', '-c:a', 'wmav2');
const q0 = store.createProject('Clean', '16:9', 30);
const [w] = await importMedia(q0.id, [wmv]);
const q = store.loadProject(q0.id);
const wc = model.addClip(q, { assetId: w.id, start: 0, duration: 2 });
store.saveProject(q);
await cleanClips(q.id, [wc.id], 'crackle');
const q2 = store.loadProject(q.id);
const cleaned = q2.assets[q2.tracks.flatMap((t) => t.clips)[0].assetId];
const kept = await videoInfo(store.sourceFile(q.id, cleaned));
ok(cleaned.clean === 'crackle' && kept.codec === 'wmv2' && cleaned.hasAudio, `the sound of an old file is cleaned, its picture kept as it is (${path.extname(cleaned.name)}, ${kept.codec})`);

fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
console.log('\nAll good.');
