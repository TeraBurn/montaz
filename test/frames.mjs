// The pictures an export reads from the recordings (core/frames.mjs, shared/feed.js): the right one for every moment,
// in steady and unsteady recordings, and the right part of it for what a clip shows. Needs FFmpeg, no build.
// Run: node test/frames.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'montaz-frames-'));
process.env.MONTAZ_HOME = path.join(tmp, 'home');
process.env.MONTAZ_WORKSPACE = path.join(tmp, 'workspace');
const { run } = await import('../core/media.mjs');
const { FrameReader, colourSpace, isHdr, parseVideoInfo, videoInfo } = await import('../core/frames.mjs');
const { feedPlan } = await import('../shared/feed.js');
const ok = (cond, msg) => {
  if (!cond) throw new Error('FAILED: ' + msg);
  console.log('  ok  ' + msg);
};
const make = async (...args) => {
  const r = await run(['-y', '-v', 'error', ...args]);
  if (r.code !== 0) throw new Error(r.stderr.slice(-500));
};

console.log('1. what FFmpeg says about a file');
const head = (s) => parseVideoInfo(`Input #0, mov,mp4, from 'x':\n  Duration: 00:00:10.00\n  Stream #0:0[0x1](und): ${s}\n    Metadata:\n      handler_name : x\n  Stream #0:1[0x2](und): Audio: aac (LC), 48000 Hz, stereo, fltp, 189 kb/s (default)\n`);
let i = head('Video: hevc (Main) (hvc1 / 0x31637668), yuvj420p(pc, bt709), 2704x1520 [SAR 1:1 DAR 169:95], 60064 kb/s, 119.88 fps, 119.88 tbr, 120k tbn (default)');
ok(i.codec === 'hevc' && i.width === 2704 && i.height === 1520 && i.fps === 119.88 && i.range === 'pc' && i.matrix === 'bt709' && !isHdr(i), 'an action camera: size, rate, full-range BT.709');
ok(JSON.stringify(colourSpace(i)) === JSON.stringify({ matrix: 'bt709', primaries: 'bt709', transfer: 'bt709', fullRange: true }), 'and its colours in the browser\'s words');
i = head('Video: hevc (Main 10) (hvc1 / 0x31637668), yuv420p10le(tv, bt2020nc/bt2020/arib-std-b67), 1920x1080, 7820 kb/s, 29.86 fps, 30 tbr, 600 tbn (default)\n    Side data:\n      DOVI configuration record: version: 1.0\n      displaymatrix: rotation of -90.00 degrees');
ok(i.width === 1080 && i.height === 1920 && isHdr(i) && i.fps === 29.86 && colourSpace(i).transfer === 'hlg' && colourSpace(i).matrix === 'bt2020-ncl', 'a phone held upright, HDR');
i = head('Video: dvvideo, yuv420p(bottom first), 720x576 [SAR 16:15 DAR 4:3], 25000 kb/s, 25 fps, 25 tbr, 25 tbn');
ok(i.interlaced && Math.abs(i.sar - 16 / 15) < 1e-6 && colourSpace(i).matrix === 'smpte170m', 'an old camcorder: wide pixels, two half pictures, BT.601');
const partly = (size) => colourSpace(head(`Video: h264 (High), yuv420p(tv, bt709/unknown/unknown, progressive), ${size}, 30 fps, 30 tbr`)).matrix;
ok(partly('640x480') === 'smpte170m' && partly('1920x1080') === 'bt709', 'one that says only half of it: by its size, as in the player');
i = head('Video: h264 (High), yuv420p, 848x480, 25 fps, 25 tbr\n    Side data:\n      displaymatrix: rotation of -90.00 degrees');
ok(i.height === 848 && colourSpace(i).matrix === 'smpte170m', 'also when it was filmed upright');
ok(parseVideoInfo('  Stream #0:0: Audio: mp3, 44100 Hz') === null, 'no picture: nothing');

console.log('2. the right picture for every moment');
// Every picture says its number: the left half counts 0–15, the right half how many sixteens.
const COUNT = "geq=lum='20+if(lt(X,W/2),13*mod(N,16),10*floor(N/16))':cb=128:cr=128";
const numberOf = (d, w, h) => {
  const row = (h >> 1) * w;
  return Math.round((d[row + (w >> 2)] - 20) / 13) + 16 * Math.round((d[row + ((w * 3) >> 2)] - 20) / 10);
};
const steady = path.join(tmp, 'steady.mp4');
const fast = path.join(tmp, 'fast.mp4');
const uneven = path.join(tmp, 'uneven.mp4');
const late = path.join(tmp, 'late.mp4');
const count = (rate, n, out, extra = [], more = '') => make('-f', 'lavfi', '-i', `color=black:s=160x90:r=${rate}:d=${n / rate}`, '-vf', `format=yuv420p,${COUNT}${more}`, '-c:v', 'libx264', '-crf', '4', '-g', '40', '-bf', '2', '-pix_fmt', 'yuv420p', ...extra, out);
await Promise.all([
  count(30, 240, steady),
  count(120, 240, fast),
  // Pictures 20–59 missing (more than a second), and every third one after the 100th: a phone in the dark.
  count(30, 240, uneven, ['-fps_mode', 'vfr'], ",select='not(between(n,20,59)+gte(n,100)*eq(mod(n,3),0))'"),
]);
// The first picture comes 0.4 s after the sound.
await make('-f', 'lavfi', '-i', 'sine=d=4', '-itsoffset', '0.4', '-i', steady, '-map', '1:v', '-map', '0:a', '-c:v', 'copy', '-c:a', 'aac', '-t', '4', late);
const read = async (file, moments, opts = {}) => {
  const r = new FrameReader(file, { width: 160, height: 90, ...opts });
  const got = [];
  for (const s of moments) got.push(numberOf((await r.at(s)).data, 160, 90));
  r.close();
  return got;
};
const range = (n, f) => Array.from({ length: n }, (_, k) => f(k));
const same = (a, b) => a.length === b.length && a.every((v, k) => v === b[k]);
const show = (a, b) => a.map((v, k) => (v === b[k] ? null : `${k}: ${v} not ${b[k]}`)).filter(Boolean).slice(0, 6).join(', ');
const check = async (msg, file, moments, want, opts) => {
  const got = await read(file, moments, opts);
  ok(same(got, want), `${msg}${same(got, want) ? '' : ` (${show(got, want)})`}`);
};
await check('from the start, one by one', steady, range(60, (k) => k / 30), range(60, (k) => k), { fps: 30 });
await check('from the middle of a group of pictures', steady, range(40, (k) => 3.1 + k / 30), range(40, (k) => 93 + k), { fps: 30 });
await check('in half speed each one twice, in 2.5x speed some are passed over', steady, [...range(20, (k) => 1 + k / 60), ...range(20, (k) => 2 + (k * 2.5) / 30)], [...range(20, (k) => 30 + Math.floor(k / 2)), ...range(20, (k) => 60 + Math.floor(k * 2.5 + 0.001))], { fps: 30 });
await check('back and far ahead, in any order', steady, [5, 1, 7.5, 0, 7.96, 2.51], [150, 30, 225, 0, 238, 75], { fps: 30 });
await check('past the end the last picture stays', steady, [7.9, 8.4, 30], [237, 239, 239], { fps: 30 });
await check('120 a second shown at 30: every fourth, the others never scaled', fast, range(50, (k) => 0.2 + k / 30), range(50, (k) => 24 + k * 4), { fps: 120, every: { from: 0.2, step: 1 / 30 } });
await check('the same at 29.97, which does not fit evenly', fast, range(50, (k) => k / 29.97), range(50, (k) => Math.floor((k / 29.97) * 120 + 0.18)), { fps: 120, every: { from: 0, step: 1 / 29.97 } });
await check('asked for a moment that was not announced', fast, [0.2, 0.2 + 1 / 30, 0.25, 0.2 + 3 / 30], [24, 28, 30, 36], { fps: 120, every: { from: 0.2, step: 1 / 30 } });
const kept = range(240, (n) => n).filter((n) => !((n >= 20 && n <= 59) || (n >= 100 && n % 3 === 0)));
const shownAt = (s) => kept.filter((n) => n / 30 <= s + 0.0015).at(-1);
await check('an uneven recording: the one on screen, however long ago it began', uneven, range(100, (k) => k / 15), range(100, (k) => shownAt(k / 15)), { fps: 25 });
await check('and opened in the middle of a gap', uneven, [1.7], [19], { fps: 25 });
await check('and with pictures thrown away early', uneven, range(60, (k) => (k * 3) / 30), range(60, (k) => shownAt((k * 3) / 30)), { fps: 25, every: { from: 0, step: 3 / 30 } });
await check('a picture that starts after the sound: the first one until then', late, [0, 0.3, 0.4, 0.5, 1.4], [0, 0, 0, 3, 30], { fps: 30 });
const info = await videoInfo(steady);
ok(info.fps === 30 && info.width === 160, 'read from a real file too');
await read(path.join(tmp, 'none.mp4'), [0]).then(() => ok(false, 'a missing file must fail'), (e) => ok(/No picture could be read/.test(e.message), 'a file that cannot be read says so'));

console.log('3. the part of the picture a clip shows');
const p = { width: 1920, height: 1080, fps: 30, tracks: [{ id: 'V1', kind: 'visual', clips: [] }] };
const plan = (c, size, scale) => {
  const clip = { id: 'c', type: 'video', start: 0, duration: 2, in: 0, ...c };
  p.tracks[0].clips = [clip];
  return feedPlan(p, clip, size, scale);
};
const near = (a, b, e = 0.002) => Math.abs(a - b) <= e;
const full = (b) => near(b.x, 0) && near(b.y, 0) && near(b.w, 1) && near(b.h, 1);
let q = plan({}, { width: 3840, height: 2160 });
ok(q.width === 1920 && q.height === 1080 && full(q.box) && /^scale=1920:1080:flags=bicubic\+accurate_rnd$/.test(q.filter), '4K shown whole in 1080p: read at 1080p');
q = plan({}, { width: 1920, height: 1080 }, 2);
ok(q.width === 3840 && q.height === 2160 && full(q.box) && /lanczos/.test(q.filter), '1080p in a 4K export: enlarged once, with a good filter');
q = plan({}, { width: 1080, height: 1920 });
ok(q.width === 1920 && q.height === 1080 && full(q.box) && /^crop=/.test(q.filter), 'an upright recording filling a wide frame: only the middle of it is read');
q = plan({ fit: 'contain' }, { width: 1080, height: 1920 });
ok(q.height === 1080 && near(q.width, 608, 2) && near(q.box.x, (1920 - 607.5) / 2 / 1920) && near(q.box.w, 607.5 / 1920), 'shown whole: at its place in the middle');
q = plan({ scale: 3, x: 0.5, y: 0.5 }, { width: 3840, height: 2160 });
ok(q.width === 1920 && q.height === 1080 && near(q.box.x, 1 / 3) && near(q.box.w, 1 / 3) && /^crop=1288:728:1276:716,/.test(q.filter), 'three times closer: the middle third, at the full detail of the file');
q = plan({ scale: 2, x: 1, y: 1, flip: true }, { width: 1920, height: 1080 });
ok(near(q.box.x + q.box.w, 1, 0.003) && near(q.box.x, 0.5, 0.003) && near(q.box.y, 0, 0.003) && q.width === 1920, 'mirrored: the other side of it');
q = plan({ scale: 0.3, x: 0.85, y: 0.8 }, { width: 3840, height: 2160 });
ok(q.width === 576 && q.height === 324 && full(q.box), 'a small picture in a corner: read small');
q = plan({ motion: { from: { scale: 1 }, to: { scale: 2 } } }, { width: 3840, height: 2160 });
ok(q.width === 3840 && q.height === 2160 && !q.filter && full(q.box), 'a zoom to twice the size keeps all the detail of a 4K file');
q = plan({ motion: { from: { scale: 1 }, to: { scale: 1.2 } } }, { width: 1280, height: 720 });
ok(q.width > 1280 && q.width <= 2304 && full(q.box), `a small file is enlarged for a zoom (to ${q.width}x${q.height})`);
q = plan({ rotation: 10 }, { width: 1920, height: 1080 });
ok(full(q.box) && q.width >= 1900, 'a tilted one is read whole');
ok(plan({ x: 3 }, { width: 1920, height: 1080 }) === null, 'one that is never in the frame is not read');

console.log('4. a zoomed part is the same part');
{
  // A picture whose brightness says how far across it is; a clip 2.5 times closer, off centre.
  const wide = path.join(tmp, 'wide.mp4');
  await make('-f', 'lavfi', '-i', 'color=black:s=1280x720:r=30:d=0.2', '-vf', "format=yuv420p,geq=lum='16+X*200/W':cb='128':cr='128'", '-c:v', 'libx264', '-crf', '2', '-pix_fmt', 'yuv420p', wide);
  const c = { scale: 2.5, x: 0.9, y: 0.3 };
  const pl = plan(c, { width: 1280, height: 720 });
  const r = new FrameReader(wide, { ...pl, fps: 30 });
  const { data } = await r.at(0);
  r.close();
  let worst = 0;
  for (let k = 1; k < 20; k++) {
    const X = Math.round((pl.width * k) / 20);
    const inBox = pl.box.x + (pl.box.w * (X + 0.5)) / pl.width; // where that pixel is in the clip's box = in the picture
    worst = Math.max(worst, Math.abs(data[(pl.height >> 1) * pl.width + X] - (16 + inBox * 200)));
  }
  ok(worst <= 1.6, `every pixel is where it belongs (within ${worst.toFixed(1)} shades of a ramp of 200)`);
  const left = (0.9 + (pl.box.x - 0.5) * 2.5) * 1920;
  ok(near(left, Math.round(left), 1e-6) && pl.width === 1920, 'and it lies on whole pixels of the frame');
}

console.log('5. many recordings at once');
{
  const { createFeed } = await import('../core/feed.mjs');
  const store = await import('../core/project.mjs');
  const wall = store.createProject('wall', '16:9', 30);
  wall.assets.s = { id: 's', type: 'video', name: 'steady.mp4', path: steady, src: steady, duration: 8, width: 160, height: 90, hasAudio: false };
  const clips = range(10, (k) => ({ id: `c${k}`, type: 'video', assetId: 's', start: 0, in: k / 2, duration: 2, speed: 1, scale: 0.3, x: 0.5, y: 0.5 }));
  wall.tracks = clips.map((c, k) => ({ id: `V${k + 1}`, kind: 'visual', clips: [c] }));
  const { FrameReader: Reader } = await import('../core/frames.mjs');
  const feed = createFeed(wall, { fps: 30 });
  const told = await Promise.all(clips.map((c) => feed.plan(c.id, c.in)));
  ok(told.every((x) => x.kind === 'feed'), 'ten videos on the screen at the same time');
  const begun = Date.now();
  const late = new Promise((_, rej) => setTimeout(rej, 60000, new Error('FAILED: they wait for each other')).unref());
  const wrong = [];
  for (let k = 0; k < 40; k++) {
    const got = await Promise.race([Promise.all(clips.map((c) => feed.frame(c.id, c.in + k / 30))), late]);
    got.forEach((g, n) => Math.abs(g.t - (clips[n].in + k / 30)) > 0.002 && wrong.push(`${n}:${k}`));
  }
  ok(!wrong.length, `each gets its own picture, 40 times over (${((Date.now() - begun) / 1000).toFixed(1)} s)`);
  feed.close();
  const r = new Reader(steady, { width: 160, height: 90, fps: 30 });
  const waiting = [r.at(6), r.at(7)].map((x) => x.then(() => 'a picture', (e) => e.message));
  await new Promise((res) => setImmediate(res));
  r.close();
  ok((await Promise.race([Promise.all(waiting), late])).every((x) => /not read any more/.test(x)), 'closed while pictures are awaited: whoever waits is told');
  // One that has read ahead and rests. Its FFmpeg has to end too: on a Mac it stayed, one for every clip of a film.
  const ahead = new Reader(steady, { width: 160, height: 90, fps: 30 });
  await ahead.at(0);
  const { child } = ahead;
  while (ahead.queue.length < 6) await new Promise((res) => setTimeout(res, 10));
  const ended = new Promise((res) => child.once('exit', () => res(true)));
  ahead.close();
  ok(await Promise.race([ended, new Promise((res) => setTimeout(res, 5000, false).unref())]), 'closed with pictures nobody took: FFmpeg ends as well');
}

console.log('6. for a page without a graphics card');
{
  const { createFeed } = await import('../core/feed.mjs');
  const store = await import('../core/project.mjs');
  const blue = path.join(tmp, 'blue.mp4');
  await make('-f', 'lavfi', '-i', 'color=blue:s=1280x720:r=30:d=1', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-crf', '4', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', blue);
  const p = store.createProject('sky', '16:9', 30);
  p.assets.b = { id: 'b', type: 'video', name: 'blue.mp4', path: blue, src: blue, duration: 1, width: 1280, height: 720, hasAudio: false };
  p.tracks[0].clips = [{ id: 'sky', type: 'video', assetId: 'b', start: 0, in: 0, duration: 1, speed: 1, scale: 1, x: 0.5, y: 0.5 }];
  const feed = createFeed(p, { fps: 30 });
  feed.ahead(0); // opened before the page has told what it can
  const usual = await feed.plan('sky', 0);
  ok(usual.format === 'I420' && (await feed.frame('sky', 0)).data.length === usual.width * usual.height * 1.5, 'one with a card gets the recording\'s own pictures');
  const told = await feed.plan('sky', 0, true);
  const { data } = await feed.frame('sky', 0);
  const [b, g, r] = data.subarray(4 * (told.width * 300 + 500));
  ok(told.format === 'BGRX' && told.space.matrix === 'rgb' && data.length === told.width * told.height * 4, 'one without gets them with their colours made, also when they were opened before');
  ok(b >= 248 && g <= 4 && r <= 4, `pure blue is pure blue (${r}, ${g}, ${b}): such a page would make it 243`);
  feed.close();
}

fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 });
console.log('\nThe pictures for the export are the right ones.');
