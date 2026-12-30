// The look at a whole folder of footage (core/survey.mjs) with made-up recordings: do the seconds written under the
// pictures belong to them, are copies, pieces, edited films, dark, silent and broken files told, do the numbers stay.
// Run: node test/survey.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'montaz-survey-'));
process.env.MONTAZ_HOME = path.join(tmp, 'home');
process.env.MONTAZ_WORKSPACE = path.join(tmp, 'ws');
const { run } = await import('../core/media.mjs');
const { TILE, closer, fileOf, isFile, lineOf, numbersOf, onDisk, overview, pagesOf, ready, sheetOf, stopSurveys, strips, survey } = await import('../core/survey.mjs');
const { fromJpegs, picturesOf } = await import('../core/sheet.mjs');

const folder = path.join(tmp, 'Διακοπές');
fs.mkdirSync(path.join(folder, 'old film'), { recursive: true });
const at = (name) => path.join(folder, name);
const ff = async (...args) => {
  const r = await run(['-v', 'error', '-y', ...args]);
  assert.equal(r.code, 0, r.stderr);
};
const x264 = (g) => ['-c:v', 'libx264', '-preset', 'ultrafast', '-g', String(g), '-sc_threshold', '0', '-pix_fmt', 'yuv420p'];
// A picture whose brightness tells its second: 16 at 0, 15 more each second. It says whether a time is the right one.
const lamp = (d, s = '640x360') => ['-f', 'lavfi', '-i', `color=black:s=${s}:r=30:d=${d},format=yuv420p,geq=lum='16+15*T':cb=128:cr=128`];
const secondOf = (rgb) => ((rgb[(67 * TILE.width + 120) * 3] * 219) / 255) / 15;
const scene = (d, seed, s = '640x360') => ['-f', 'lavfi', '-i', `gradients=s=${s}:r=30:d=${d}:seed=${seed}:speed=0.02:n=5`];
const tone = (d, f = 330, v = 0.5) => ['-f', 'lavfi', '-i', `sine=frequency=${f}:duration=${d},volume=${v}`];

// ---------- the seconds under the pictures ----------
await ff(...lamp(12), ...x264(15), path.join(tmp, 'often.mp4'));
await ff(...lamp(12), ...x264(250), path.join(tmp, 'seldom.mp4'));
await ff(...lamp(12), ...x264(15), '-f', 'mpegts', path.join(tmp, 'late.ts')); // its clock starts at 1.4 s
await ff('-ss', '3.2', '-i', path.join(tmp, 'often.mp4'), '-c', 'copy', path.join(tmp, 'cut.mp4')); // starts in the middle of a group
for (const [name, d, shift] of [['often.mp4', 12, 0], ['seldom.mp4', 12, 0], ['late.ts', 12, 0], ['cut.mp4', 8.8, 3.2]]) {
  for (const n of [3, 12]) {
    const times = Array.from({ length: n }, (_, i) => (d * (i + 0.5)) / n);
    const r = await picturesOf(path.join(tmp, name), { type: 'video', duration: d }, times, { ...TILE, apart: d / n, out: path.join(tmp, 'x.mjpg') });
    assert.equal(r.pictures.length, n, `${name}: ${r.pictures.length} of ${n} pictures`);
    r.pictures.forEach((p, i) => {
      const really = secondOf(p) - shift;
      assert.ok(Math.abs(really - r.times[i]) < 0.25, `${name}: the picture named ${r.times[i]} s shows ${really.toFixed(2)} s`);
      assert.ok(Math.abs(r.times[i] - times[i]) <= (d / n) * 0.56 + 0.01, `${name}: asked for ${times[i]} s, got ${r.times[i]} s`);
    });
    // What is kept for later is the same pictures.
    const again = await fromJpegs(fs.readFileSync(path.join(tmp, 'x.mjpg')), TILE.width, TILE.height);
    assert.equal(again.length, n);
    again.forEach((p, i) => assert.ok(Math.abs(secondOf(p) - secondOf(r.pictures[i])) < 0.25));
  }
}
console.log('ok  every picture is named with the second it shows');

// ---------- a folder ----------
const gopro = ['-metadata', 'creation_time=2025-08-24T08:00:00Z', '-metadata:s:v', 'handler_name=GoPro AVC', '-fflags', '+bitexact'];
await Promise.all([
  ff(...scene(9, 1), ...tone(9), ...x264(30), '-c:a', 'aac', '-shortest', ...gopro, at('GX010001.MP4')),
  ff(...scene(9, 2), ...tone(9, 500), ...x264(30), '-c:a', 'aac', '-shortest', ...gopro, '-metadata', 'creation_time=2025-08-25T10:00:00Z', at('GX010002.MP4')),
  ff(...scene(6, 3), ...x264(30), '-fflags', '+bitexact', at('VID_20250826_181500.mp4')),
  ff('-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=5', '-f', 'lavfi', '-i', 'anullsrc=d=5', '-vf', 'eq=brightness=-0.4:contrast=0.2:saturation=0.2', ...x264(30), '-c:a', 'aac', '-shortest', '-fflags', '+bitexact', at('20250826_214500.mp4')),
  ff('-f', 'lavfi', '-i', 'color=black:s=640x360:r=30:d=5', ...x264(30), '-fflags', '+bitexact', at('20250826_220000.mp4')),
  ff(...scene(5, 5), ...x264(30), at('lv_0_20250901120000.mp4')),
  ff(...scene(5, 6), ...x264(30), '-metadata', 'comment=Made with Montaz', at('Καλοκαίρι.mp4')),
  ff(...tone(4), at('song.mp3')),
  ff('-f', 'lavfi', '-i', 'smptebars=s=640x360:r=30:d=4', ...x264(30), '-fflags', '+bitexact', at('20250828_090000.mp4')),
  ff(...scene(1, 7, '800x600'), '-frames:v', '1', at('photo.jpg')),
  ff('-f', 'lavfi', '-i', 'mandelbrot=s=1280x720:r=30', '-t', '4', '-vf', "crop=640:360:'320+60*sin(n*2.1)':'180+50*cos(n*2.7)'", ...x264(30), '-fflags', '+bitexact', at('20250827_120000.mp4')),
]);
// The same recording smaller and under another name; cut into pieces for a film; copied byte by byte.
await ff('-i', at('GX010002.MP4'), '-vf', 'scale=320:180', '-c:v', 'libx264', '-crf', '30', '-preset', 'ultrafast', '-c:a', 'aac', at('beach.mp4'));
await ff('-ss', '2', '-t', '3', '-i', at('GX010001.MP4'), '-c:v', 'libx264', '-preset', 'ultrafast', at('old film/01_GX010001_2.mp4'));
await ff('-i', at('GX010001.MP4'), '-c:v', 'libx264', '-preset', 'ultrafast', at('old film/GX010001 graded.mp4'));
fs.copyFileSync(at('GX010001.MP4'), at('GX010001 - Copy.MP4'));
fs.writeFileSync(at('broken.mp4'), Buffer.alloc(30000, 7));
fs.writeFileSync(at('IMG_0001.HEIC'), 'x');
// A photograph as a phone writes it: date, camera, held upright (turned by 90 degrees).
const exif = () => {
  const t = Buffer.alloc(200);
  t.write('II*\0', 0, 'latin1');
  t.writeUInt32LE(8, 4);
  const entry = (i, tag, type, count, value) => (t.writeUInt16LE(tag, 10 + i * 12), t.writeUInt16LE(type, 12 + i * 12), t.writeUInt32LE(count, 14 + i * 12), type === 3 ? t.writeUInt16LE(value, 18 + i * 12) : t.writeUInt32LE(value, 18 + i * 12));
  t.writeUInt16LE(4, 8);
  entry(0, 0x010f, 2, 6, 100), t.write('Acme\0', 100, 'latin1');
  entry(1, 0x0110, 2, 8, 110), t.write('Phone 7\0', 110, 'latin1');
  entry(2, 0x0112, 3, 1, 6);
  entry(3, 0x0132, 2, 20, 120), t.write('2025:08:24 20:15:00\0', 120, 'latin1');
  const head = Buffer.from([0xff, 0xe1, 0, 0]);
  head.writeUInt16BE(2 + 6 + t.length, 2);
  return Buffer.concat([head, Buffer.from('Exif\0\0', 'latin1'), t]);
};
const jpg = fs.readFileSync(at('photo.jpg'));
fs.writeFileSync(at('photo.jpg'), Buffer.concat([jpg.subarray(0, 2), exif(), jpg.subarray(2)]));

const s = await survey(folder);
const by = (name) => s.list.find((x) => x.inside === name);
assert.equal(by('GX010001 - Copy.MP4').copyOf ?? by('GX010001.MP4').copyOf, by('GX010001.MP4').copyOf ? by('GX010001 - Copy.MP4').number : by('GX010001.MP4').number, 'a byte copy');
const first = by('GX010001.MP4').copyOf ? by('GX010001 - Copy.MP4') : by('GX010001.MP4');
assert.ok([by('GX010001.MP4').number, first.number].includes(by('old film/01_GX010001_2.mp4').pieceOf), 'a piece of a recording');
assert.ok(by('old film/GX010001 graded.mp4').copyOf, 'the whole recording saved again under a longer name');
// The limit is for one that never comes: it runs behind everything else, and a busy computer can need minutes.
assert.equal(await ready(s, s.worth, 240000), 0);
assert.equal(by('beach.mp4').copyOf, by('GX010002.MP4').number, 'the same recording, smaller, under another name');
assert.equal(by('GX010002.MP4').copyOf, undefined);
assert.equal(by('GX010002.MP4').facts.date, '2025-08-25T10:00:00');
assert.equal(by('GX010002.MP4').facts.camera, 'GoPro');
assert.equal(by('VID_20250826_181500.mp4').facts.date, '2025-08-26T18:15:00');
assert.equal(by('20250826_214500.mp4').facts.light, 'dark');
assert.equal(by('20250826_220000.mp4').facts.light, 'black');
assert.equal(by('lv_0_20250901120000.mp4').facts.edited, 'CapCut');
assert.equal(by('Καλοκαίρι.mp4').facts.edited, 'Montaz');
assert.equal(by('broken.mp4').facts.type, 'broken');
assert.deepEqual([by('photo.jpg').facts.date, by('photo.jpg').facts.camera, by('photo.jpg').facts.width, by('photo.jpg').facts.height], ['2025-08-24T20:15:00', 'Acme Phone 7', 600, 800]);
assert.match(lineOf(by('20250826_214500.mp4')), /· dark.* · silent/);
assert.match(lineOf(by('VID_20250826_181500.mp4')), /no sound/);
assert.match(lineOf(by('beach.mp4')), /copy of/);
for (const x of s.list) if (x.copyOf || x.pieceOf) assert.equal(s.list.find((y) => y.number === (x.copyOf || x.pieceOf)).copyOf, undefined, `${x.number} names a file that is a copy itself`);
const told = overview(s);
console.log(told.split('\n').slice(1).join('\n'));
for (const word of ['Not counted, copies', 'pieces cut out', 'CapCut', 'Montaz', 'Cannot be read', '1 HEIC', '1 sounds']) assert.ok(told.includes(word), `the overview does not say "${word}"`);
console.log('ok  copies, pieces, edited, dark, silent and broken files, dates and cameras');

// Shake is measured last, in the background.
for (let i = 0; i < 120 && by('20250827_120000.mp4').facts.shake === undefined; i++) await new Promise((r) => setTimeout(r, 250));
assert.match(lineOf(by('20250827_120000.mp4')), /shaky at 0?:?0?2/);
for (let i = 0; i < 120 && by('20250828_090000.mp4').facts.shake === undefined; i++) await new Promise((r) => setTimeout(r, 250));
assert.equal(by('20250828_090000.mp4').facts.shake, 0);
assert.ok(!/shaky/.test(lineOf(by('20250828_090000.mp4'))));
console.log('ok  a recording that shakes is told');

// ---------- pages, numbers, closer ----------
const pages = pagesOf(s.worth);
assert.equal(pages.length, 1);
const sheet = await sheetOf(pages[0]);
assert.equal(sheet.width, 6 * TILE.width + 5 * 4);
assert.ok(sheet.jpeg.length > 5000);
if (process.env.MONTAZ_TEST_OUT) fs.writeFileSync(path.join(process.env.MONTAZ_TEST_OUT, 'survey.jpg'), sheet.jpeg);
const many = pagesOf(Array.from({ length: 90 }, (_, i) => ({ number: `A${i + 1}`, facts: { type: i % 7 ? 'video' : 'image', duration: i % 5 ? 20 : 400 } })));
assert.equal(many.flat().length, 90);
for (const p of many) for (const { x, at: a } of p) assert.ok(a + 1 <= TILE.across * TILE.down && (x.facts.type === 'image' || x.facts.duration > 90 || Math.floor(a / 6) === Math.floor((a + 2) / 6)), 'the pictures of a file stand together');

const before = Object.fromEntries(s.list.map((x) => [x.inside, x.number]));
fs.copyFileSync(path.join(tmp, 'often.mp4'), at('000 new.mp4'));
const t0 = Date.now();
const s2 = await survey(folder);
for (const x of s2.list) if (before[x.inside]) assert.equal(x.number, before[x.inside], 'the numbers stay');
assert.equal(s2.list.find((x) => x.inside === '000 new.mp4').n, Math.max(...s.list.map((x) => x.n)) + 1, 'a new file gets the next number');
assert.equal(s2.letter, 'A');
assert.equal(await ready(s2, s2.worth, 240000), 0);
console.log(`ok  the numbers stay when files are added (the second look took ${Date.now() - t0} ms)`);
assert.equal(fileOf(before['GX010002.MP4'].toLowerCase()), at('GX010002.MP4'));
assert.throws(() => fileOf('B7'), /no file B7/);
assert.ok(isFile(before['GX010002.MP4']) && !isFile('B7') && !isFile('A99'));
const near = await closer(before['GX010002.MP4'], { from: 3, to: 5 });
assert.equal(near.times.length, 15);
assert.ok(near.times[0] >= 3 && near.times.at(-1) <= 5 && near.width === 3 * 480 + 8);
const one = await closer(before['photo.jpg']);
assert.ok(one.jpeg.length > 1000);
// Many at once: a strip for each recording, photographs apart, and a wrong number spoils nothing.
const some = await strips([...s2.worth.filter((x) => x.facts.type === 'video').slice(0, 6).map((x) => x.number), before['photo.jpg'].toLowerCase(), 'A999']);
assert.equal(some.files.length, 8);
assert.match(some.files.at(-1).error, /no file A999/);
assert.ok(some.files.slice(0, 6).every((x) => x.times.length >= 10 && x.times.every((t, i) => !i || t > x.times[i - 1])), JSON.stringify(some.files.map((x) => x.times)));
assert.ok(some.sheets.length >= 3 && some.sheets.every((x) => x.length > 1000), 'five recordings in one picture');
if (process.env.MONTAZ_TEST_OUT) some.sheets.forEach((x, i) => fs.writeFileSync(path.join(process.env.MONTAZ_TEST_OUT, `strips-${i}.jpg`), x));
console.log('ok  closer: one file large, or up to ten side by side');
const other = path.join(tmp, 'second');
fs.mkdirSync(other);
assert.equal((await survey(other)).letter, 'B', 'an empty folder is no reason to stop');
assert.match(overview(await survey(other)), /No videos/);

// Names written the Mac way: accents are letters of their own there. Asked for in the usual way, and opened as they are.
const mac = path.join(tmp, 'Γύλος'.normalize('NFD'));
fs.mkdirSync(mac);
fs.copyFileSync(path.join(tmp, 'often.mp4'), path.join(mac, 'Πρωί.mp4'.normalize('NFD')));
const s3 = await survey(path.join(tmp, 'Γύλος'.normalize('NFC')));
assert.equal(s3.list[0].inside, 'Πρωί.mp4'.normalize('NFC'));
assert.equal(s3.list[0].number, 'B1', 'the empty folder kept no letter');
assert.ok(fs.statSync(fileOf('B1')).size > 1000);
assert.deepEqual(numbersOf([fileOf('B1'), at('GX010002.MP4'), path.join(tmp, 'often.mp4')]), ['B1', before['GX010002.MP4'], null]);
console.log('ok  names written on a Mac');

// Files that OneDrive and the like keep only online.
assert.equal(onDisk('/Users/me/OneDrive - Home/a.mp4', { size: 5e6, blocks: 0 }), false);
assert.equal(onDisk('/Users/me/OneDrive - Home/a.mp4', { size: 5e6, blocks: 9766 }), true);
stopSurveys();
fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
console.log('\nsurvey: all good');
process.exit(0);
