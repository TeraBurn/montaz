// End-to-end check of the engine, with no account or key needed:
// makes test media with FFmpeg, builds a project through the same functions the MCP tools use,
// renders still frames and exports a video, then checks the result.
// Run: npm run build && npm test
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'montaz-test-'));
process.env.MONTAZ_HOME = path.join(tmp, 'home');
process.env.MONTAZ_WORKSPACE = path.join(tmp, 'workspace');

const { run, importMedia, probe, detectSilences, contactSheet } = await import('../core/media.mjs');
const store = await import('../core/project.mjs');
const model = await import('../shared/model.js');
const jobs = await import('../core/render-client.mjs');

const ok = (cond, msg) => {
  if (!cond) throw new Error('FAILED: ' + msg);
  console.log('  ok  ' + msg);
};

console.log('1. test media');
const video = path.join(tmp, 'clip.mp4');
const tone = path.join(tmp, 'tone.wav');
// A clip that prints its own timestamp, so frame accuracy can be read off the export.
let r = await run(['-y', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30:duration=6', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', video]);
ok(r.code === 0, 'video generated');
// 1s tone, 1.5s silence, 1s tone
r = await run(['-y', '-f', 'lavfi', '-i', 'sine=frequency=660:duration=1', '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono', '-f', 'lavfi', '-i', 'sine=frequency=660:duration=1', '-filter_complex', '[1:a]atrim=0:1.5[s];[0:a][s][2:a]concat=n=3:v=0:a=1[a]', '-map', '[a]', tone]);
ok(r.code === 0, 'audio generated');

console.log('2. probe / silences / contact sheet');
const info = await probe(video);
ok(info.width === 1280 && info.height === 720 && Math.abs(info.duration - 6) < 0.1 && info.hasAudio && info.videoCodec === 'h264', `probe: ${JSON.stringify(info)}`);
const sil = await detectSilences(tone, { minSilence: 0.4 });
ok(sil.length === 1 && Math.abs(sil[0].start - 1) < 0.1 && Math.abs(sil[0].end - 2.5) < 0.1, `silence found at ${JSON.stringify(sil)}`);
const sheet = await contactSheet(video, 'video', info.duration, { frames: 6 });
ok(sheet.jpeg.length > 5000 && sheet.times.length === 6, `contact sheet ${sheet.jpeg.length} bytes`);

console.log('3. project + edits');
let p = store.createProject('Smoke Test — Ψάρια', '9:16', 30);
const [va, aa] = await importMedia(p.id, [video, tone]);
p = store.loadProject(p.id);
aa.transcript = { language: 'el', words: [{ text: 'Καλημέρα', start: 0.1, end: 0.5 }, { text: 'ψάρια', start: 0.55, end: 0.95 }, { text: 'της', start: 2.55, end: 2.7 }, { text: 'Μεσογείου', start: 2.75, end: 3.4 }] };
p.assets[aa.id] = aa;
model.addClip(p, { assetId: va.id, start: 0, duration: 4, motion: { from: { scale: 1 }, to: { scale: 1.25 } } });
model.addClip(p, { assetId: va.id, start: 4, in: 1, duration: 2, fit: 'contain' });
model.addClip(p, { assetId: aa.id, start: 0 });
model.addClip(p, { type: 'text', text: 'Τίτλος δοκιμής', start: 0.5, duration: 2.5, y: 0.18, anim: 'pop' });
model.addClip(p, { type: 'graphic', start: 3, duration: 2.5, html: '<style>.b{position:absolute;left:8vw;bottom:30vh;padding:3vw 5vw;background:#2dd4bf;color:#042f2e;font:800 6vw system-ui;border-radius:2vw;animation:in .6s both}@keyframes in{from{transform:translateX(-120%)}to{transform:none}}</style><div class="b">Motion graphic</div>' });
p.captions.enabled = true;
store.saveProject(p, { source: 'ai', label: 'build' });
ok(model.projectDuration(p) === 6, 'duration is 6s');
const words = model.timelineWords(p);
ok(words.length === 4 && words[3].text === 'Μεσογείου', 'transcript maps to the timeline');
ok(model.upper('ψάρια της Μεσογείου') === 'ΨΑΡΙΑ ΤΗΣ ΜΕΣΟΓΕΙΟΥ', 'Greek capitals drop the tonos');

// Cut the silence out of the timeline and check that everything ripples.
p = store.loadProject(p.id);
const cut = model.cutRanges(p, [{ start: 1.1, end: 2.4 }]);
store.saveProject(p, { source: 'ai', label: 'cut silence' });
ok(Math.abs(model.projectDuration(p) - 4.7) < 0.01, `ripple cut removed ${cut.removed}s → ${model.projectDuration(p)}s`);
ok(store.listVersions(p.id).length >= 2, 'versions were kept for undo');
console.log(model.describeProject(p).split('\n').map((l) => '      ' + l).join('\n'));

console.log('4. still frames (headless renderer)');
const t0 = Date.now();
const frames = await jobs.renderFrames(p.id, [0.9, 2.4, 3.6], { maxSize: 960 });
const out = process.env.MONTAZ_TEST_OUT || tmp;
fs.mkdirSync(out, { recursive: true });
frames.forEach((f, i) => fs.writeFileSync(path.join(out, `frame-${i}.jpg`), f));
ok(frames.length === 3 && frames.every((f) => f.length > 3000), `3 frames in ${((Date.now() - t0) / 1000).toFixed(1)}s (${frames.map((f) => f.length).join(', ')} bytes)`);

console.log('5. export');
const output = path.join(out, 'smoke.mp4');
const { id, done } = jobs.startJob({ type: 'video', projectId: p.id, output });
const st = await done;
ok(st.state === 'done', `export finished: ${JSON.stringify(st)}`);
const exported = await probe(output);
ok(exported.width === 1080 && exported.height === 1920, `size ${exported.width}x${exported.height}`);
ok(Math.abs(exported.duration - 4.7) < 0.15, `duration ${exported.duration}s`);
ok(exported.hasAudio, 'has sound');
console.log(`\nAll good. Output in ${out} (job ${id})`);
