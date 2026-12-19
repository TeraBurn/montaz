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

console.log('6. 4K settings, map places, voice check');
const k4 = model.exportSettings('4k', { width: 1080, height: 1920 });
ok(k4.scale === 2 && model.exportSettings('draft', p).scale === 0.5, '4K draws a 1080×1920 project at 2× (2160×3840)');
const maps = await import('../shared/maps.js');
const crete = maps.resolveLabel({ text: 'κρητη' });
ok(crete.kind === 'pin' && Math.abs(crete.lonlat[0] - 24.9) < 0.5, 'a place by name, accents and case ignored');
ok(/No place called "Ατλαντίδα"/.test(maps.resolveLabel({ text: 'Ατλαντίδα' }).error || ''), 'an unknown place is an error with the list');
const cam = maps.fitCamera([maps.findPlace('Γιβραλτάρ')[1], maps.findPlace('Κρήτη')[1]], 9 / 16);
ok(cam.lon > 5 && cam.lon < 15 && cam.zoom > 0.2, `camera fitted between Gibraltar and Crete: ${JSON.stringify(cam)}`);
const looks = await import('../shared/looks.js');
ok(/posidonia|blades/.test(looks.oceanBackHtml('shallow', 'posidonia+rocks')) && looks.oceanBackHtml('shallow', 'posidonia+rocks').length > looks.oceanBackHtml('shallow').length, 'ocean with a Posidonia seabed');
const vc = await import('../core/voicecheck.mjs');
// Tones with a few harmonics stand in for a voice: the first sentence falls at its end, the second rises,
// there is a gap where the text has no comma, and a short click after the voice stops.
const R = vc.RATE;
const voiceBuf = new Float32Array(R * 6);
let vph = 0;
const voiceTone = (a, b, f0, f1, amp = 0.2) => {
  for (let i = Math.round(a * R); i < Math.round(b * R); i++) {
    const k = Math.max(0, Math.min(1, (i / R - (b - 0.4)) / 0.4));
    vph += (2 * Math.PI * (f0 + (f1 - f0) * k)) / R;
    voiceBuf[i] = amp * (Math.sin(vph) + 0.5 * Math.sin(2 * vph) + 0.3 * Math.sin(3 * vph));
  }
};
voiceTone(0.2, 1.8, 200, 90);
voiceTone(2.3, 3.6, 160, 160);
voiceTone(4.0, 5.0, 160, 230);
voiceTone(5.3, 5.36, 300, 300, 0.3);
const vwords = [['Ένα', 0.2], ['δύο', 0.7], ['τρία.', 1.2], ['Τέσσερα', 2.3], ['πέντε', 3.0], ['έξι', 4.0], ['εφτά.', 4.5]].map(([text, t]) => ({ text, t }));
const heard = vc.analyzeVoice({ samples: voiceBuf, words: vwords, clips: [{ start: 0, end: 2, name: 'one' }, { start: 2.2, end: 5.5, name: 'two' }] });
ok(heard.issues.rising.length === 1 && heard.issues.rising[0].t === 2.2, `the rising statement is found, measured over its whole clip as fish-videos does (${JSON.stringify(heard.issues.rising)})`);
ok(heard.issues.pauses.length === 1 && heard.issues.pauses[0].word === 'πέντε', 'the pause without a comma is found');
ok(heard.issues.bursts.length === 1, 'the click after the voice is found');
ok(/Endings that go UP/.test(vc.describeVoice(heard, 'test')), 'the report names the problem');
// The fish-videos limits (gaps.mjs, pick-take.mjs): a comma and a «·» read straight through, a yes/no question that
// falls, a question with a question word that falls like a statement (fine), a lone dash as a pause mark.
voiceBuf.fill(0);
voiceTone(0.2, 1.7, 160, 160);
voiceTone(2.2, 3.4, 200, 90);
voiceTone(4.0, 5.2, 200, 90);
const vw2 = [['Ψάρι,', 0.2], ['θάλασσα·', 0.6], ['βυθός', 1.0], ['—', 1.05], ['άμμος.', 1.3], ['Το', 2.2], ['ήξερες;', 2.6], ['Τι', 4.0], ['τρώει;', 4.4]].map(([text, t]) => ({ text, t }));
const h2 = vc.analyzeVoice({ samples: voiceBuf, words: vw2, clips: [{ start: 0, end: 1.9, name: 'a' }, { start: 2.1, end: 3.6, name: 'b' }, { start: 3.9, end: 5.4, name: 'c' }] });
ok(h2.issues.through.length === 2 && h2.issues.through.every((x) => x.mark === 'comma'), `a comma and a «·» read through are found (the dash is a pause mark, not checked) (${JSON.stringify(h2.issues.through)})`);
ok(h2.issues.questions.length === 1 && /ήξερες/.test(h2.issues.questions[0].text), `a yes/no question must rise; «Τι τρώει;» may fall (${JSON.stringify(h2.issues.questions)})`);
ok(vc.blocksDelivery(h2) === 2 && vc.blocksDelivery({ issues: { pauses: [], through: [] } }) === 0, 'cuts and run-throughs block delivery');

console.log('7. drawn pieces: cards, gauges, tint, surface, school, glow');
const gfx = await import('../shared/gfx.js');
const { buildStory } = await import('../shared/story.js');
// Run a graphic's script on a stand-in page: it must draw at t = 0 and later without throwing.
const runGraphic = (html, ts = [0, 0.5, 3]) => {
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((x) => x[1]);
  const els = {};
  const node = () => ({ style: {}, setAttribute() {}, appendChild(c) { return c; } });
  const document = { getElementById: (id) => els[id] || (els[id] = node()), createElementNS: node, createElement: node };
  const win = {};
  for (const js of scripts) new Function('window', 'document', 'innerWidth', 'innerHeight', js)(win, document, 1080, 1920);
  for (const t of ts) win.onFrame(t, 5);
  return true;
};
const gctx = gfx.makeCtx(true, looks.resolveLook('ocean'));
for (const kind of gfx.DRAW_KINDS) ok(runGraphic(gfx.drawHtml({ kind, active: [5, 6], category: 'EN', mark: 100, svg: '<svg></svg><script>window.onFrame=function(t){window.seen=t}</script>' }, gctx)), `drawing "${kind}" runs`);
ok(runGraphic(gfx.panelHtml({ x: 70, y: 400, w: 940, h: 380 }, gctx)) && runGraphic(gfx.tintHtml({ opacity: 0.3, at: 1 }, gctx)), 'a card and a tint run');
ok(!/url\(/.test(gfx.tintHtml({ color: 'url(http://x)' }, gctx)), 'a colour cannot smuggle in a url()');
const sp = { width: 1080, height: 1920, fps: 30, tracks: [], assets: { f: { id: 'f', type: 'image', name: 'fish', width: 1200, height: 800 } } };
const built = buildStory(sp, {
  look: looks.resolveLook('ocean'), duration: 10, words: [{ w: 'ζεστο', t: 2 }, { w: 'μιση', t: 6 }], assets: sp.assets,
  scenes: [
    { start: 0, fish: [{ assetId: 'f' }], tint: { opacity: 0.3, at: 'ζεστο' }, surface: 300, glows: [{ points: [[236, 294], [266, 268], [300, 244]], at: 'ζεστο' }], draw: [{ kind: 'shoal', x: 540, y: 1100 }, { kind: 'depth', x: 80, y: 500, h: 600, to: 150, max: 300 }] },
    { start: 5, panels: [{ y: 400, big: '~45 °C', small: 'πολύ ζεστό νερό', row: true, gauge: { kind: 'thermometer', size: 300 } }, { y: 830, at: 'μιση', big: 'Κινδυνεύον', gauge: { kind: 'redlist', category: 'EN' } }] },
  ],
});
const all = sp.tracks.flatMap((t) => t.clips.map((c) => ({ ...c, track: t.id })));
const glow = all.find((c) => c.type === 'ring' && c.points);
ok(glow && glow.points.length === 3 && glow.start === 2 && Math.abs(glow.x - 267.33 / 1200) < 0.001, 'a glow is a ring with points on the photo, on its word');
ok(all.some((c) => c.name === 'Tint' && c.track === 'V1') && all.some((c) => c.name === 'Surface' && c.track === 'V1'), 'tint and surface are drawn over the water, under the photos');
const shoalClip = all.find((c) => c.name === 'Shoal');
const fishClip = all.find((c) => c.assetId === 'f');
const v2 = sp.tracks.find((t) => t.id === 'V2').clips.map((c) => c.id);
ok(shoalClip.track === 'V2' && v2.indexOf(shoalClip.id) < v2.indexOf(fishClip.id), 'a school swims behind the photo');
const cards = all.filter((c) => c.group && c.group.startsWith('card-'));
ok(new Set(cards.map((c) => c.group)).size === 2 && cards.filter((c) => c.type === 'text').length === 3 && cards.some((c) => c.preset === 'panel-big'), 'two cards, each one group: card, gauge and editable texts');
ok(cards.filter((c) => c.group === 'card-2-2').every((c) => c.start === 6), 'the second card rises on its word');
ok(built.scenes[0].made.includes('tint') && built.scenes[1].made.includes('2 cards'), 'the report lists what was drawn');
const pr = { width: 1080, height: 1920, tracks: [], assets: {} };
const rc = model.addClip(pr, { type: 'ring', start: 0, points: [[0, 0], ['x', 1], [1, 1]] }, 'V3');
model.updateClip(pr, rc.id, { points: 'nonsense' });
ok(!('points' in rc), 'glow points are checked: bad pairs dropped, nonsense removed');


console.log('8. transitions and Lottie animations');
// The colour of one pixel of a rendered frame (JPEG), as [r, g, b].
const pixel = async (jpeg, x, y) => {
  const f = path.join(tmp, `px-${Math.random().toString(36).slice(2)}.jpg`);
  fs.writeFileSync(f, jpeg);
  const { stdout } = await run(['-v', 'error', '-i', f, '-vf', `crop=2:2:${x}:${y},scale=1:1`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], { binary: true });
  return [...stdout.subarray(0, 3)];
};
const red = path.join(tmp, 'red.png');
const blue = path.join(tmp, 'blue.png');
await run(['-y', '-f', 'lavfi', '-i', 'color=c=0xff0000:s=640x360', '-frames:v', '1', red]);
await run(['-y', '-f', 'lavfi', '-i', 'color=c=0x0000ff:s=640x360', '-frames:v', '1', blue]);
const anim = {
  v: '5.7.4', fr: 30, ip: 0, op: 60, w: 400, h: 400, nm: 'box', ddd: 0, assets: [],
  layers: [{ ddd: 0, ind: 1, ty: 4, nm: 'box', sr: 1, ao: 0, ip: 0, op: 60, st: 0, bm: 0,
    ks: { o: { a: 0, k: 100 }, r: { a: 0, k: 0 }, p: { a: 1, k: [{ t: 0, s: [50, 200, 0], i: { x: 1, y: 1 }, o: { x: 0, y: 0 } }, { t: 59, s: [350, 200, 0] }] }, a: { a: 0, k: [0, 0, 0] }, s: { a: 0, k: [100, 100, 100] } },
    shapes: [{ ty: 'gr', nm: 'g', it: [
      { ty: 'rc', d: 1, nm: 'r', s: { a: 0, k: [80, 80] }, p: { a: 0, k: [0, 0] }, r: { a: 0, k: 0 } },
      { ty: 'fl', nm: 'f', c: { a: 0, k: [0, 1, 0, 1] }, o: { a: 0, k: 100 }, r: 1 },
      { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 }, sk: { a: 0, k: 0 }, sa: { a: 0, k: 0 } },
    ] }] }],
};
const lottieFile = path.join(tmp, 'box.json');
fs.writeFileSync(lottieFile, JSON.stringify(anim));
let tp = store.createProject('Transitions', '16:9', 30);
const [ra, ba, la] = await importMedia(tp.id, [red, blue, lottieFile]);
ok(la.type === 'lottie' && la.duration === 2 && la.width === 400, 'a Lottie .json is imported as an animation');
tp = store.loadProject(tp.id);
model.addClip(tp, { assetId: ra.id, start: 0, duration: 2 }, 'V1');
const into = model.addClip(tp, { assetId: ba.id, start: 2, duration: 2, transition: 'crossfade' }, 'V1');
ok(into.transition.kind === 'crossfade' && into.transition.duration === 0.5, 'a crossfade, 0.5 s by default');
let refused = '';
try { model.addClip(tp, { type: 'text', text: 'x', start: 0, duration: 1, transition: 'dip' }); } catch (e) { refused = e.message; }
ok(/cannot have a transition/.test(refused), 'text cannot have a transition');
model.addClip(tp, { assetId: la.id, start: 4 }, 'V1');
model.addClip(tp, { assetId: ra.id, start: 6, duration: 1, transition: { kind: 'wipe-right', duration: 1 } }, 'V1');
store.saveProject(tp);
ok(/transition=crossfade 0\.5s/.test(model.describeProject(tp)), 'Claude reads the transition in the project description');
const tf = await jobs.renderFrames(tp.id, [1.9, 2.25, 2.6, 4, 5.95, 6.5], { maxSize: 640 });
const [before, mid, after] = await Promise.all([pixel(tf[0], 320, 180), pixel(tf[1], 320, 180), pixel(tf[2], 320, 180)]);
ok(before[0] > 200 && before[2] < 60 && after[2] > 200 && after[0] < 60, `before red, after blue (${before} → ${after})`);
ok(mid[0] > 70 && mid[0] < 190 && mid[2] > 70 && mid[2] < 190, `halfway through the crossfade both show (${mid})`);
const [boxStart, boxEnd, boxEndLeft] = await Promise.all([pixel(tf[3], 184, 180), pixel(tf[4], 452, 180), pixel(tf[4], 184, 180)]);
ok(boxStart[1] > 180 && boxStart[0] < 80 && boxEnd[1] > 180 && boxEndLeft[1] < 60, `the animation plays: its box moves from left to right (${boxStart} / ${boxEnd} / ${boxEndLeft})`);
const [wipeLeft, wipeRight] = await Promise.all([pixel(tf[5], 100, 180), pixel(tf[5], 540, 180)]);
ok(wipeLeft[0] > 200 && wipeRight[0] < 60, `a wipe from the left: the new clip on the left half only (${wipeLeft} / ${wipeRight})`);

console.log('9. sentences, music under speech, parts of long recordings');
const W = (text, start, end) => ({ text, start, end });
const said = [W('Πάμε', 1, 1.3), W('για', 1.35, 1.5), W('μπάνιο.', 1.55, 2.1), W('Το', 3.5, 3.6), W('νερό', 3.65, 3.9), W('είναι', 3.95, 4.2), W('κρύο.', 4.25, 4.8), W('Έλα', 6, 6.3), W('γρήγορα!', 6.35, 7)];
const ss = model.sentencesOf(said);
ok(ss.length === 3 && ss[1].text === 'Το νερό είναι κρύο.', `three sentences (${ss.map((s) => s.text).join(' | ')})`);
let sn = model.snapToSentences(said, 3.8, 5.5);
ok(sn.in === 3.35 && sn.out === 5.5, `a cut in mid-sentence goes back to its start, one in a pause stays (${sn.in}–${sn.out})`);
sn = model.snapToSentences(said, 0, 4.6);
ok(sn.in === 0 && sn.out === 5.1, `an out point just before a sentence ends goes to its end (${sn.out})`);
sn = model.snapToSentences(said, 0, 3.7);
ok(sn.out === 2.4, `an out point just after a sentence starts goes back before it (${sn.out})`);
sn = model.snapToSentences(said, 0, 3.7, { maxShift: 0.5 });
ok(sn.out === 3.7 && !sn.moved.length, 'no further than maxShift');
const noisy = [...said, W('Υπότιτλοι', 8.5, 9.3), W('AUTHORWAVE', 9.3, 10), W('Ευχαριστώ.', 12, 12.6), W('Έλα', 14.5, 14.8), W('γρήγορα!', 14.85, 15), W('Έλα', 16, 16.3), W('γρήγορα!', 16.35, 17)];
const dp = model.dropPhantoms(noisy);
ok(dp.words.length === said.length + 2 && dp.dropped.length === 3 && dp.dropped[0] === 'Υπότιτλοι AUTHORWAVE', `made-up lines are left out (${dp.dropped.join(' | ')})`);
ok(model.dropPhantoms(said).words === said, 'real speech is left alone');

let talk = store.createProject('Speech cuts', '16:9', 30);
const [speech] = await importMedia(talk.id, [video]);
talk = store.loadProject(talk.id);
talk.assets[speech.id].transcript = { language: 'el', words: said.filter((w) => w.end < 6) };
const c1 = model.addClip(talk, { assetId: speech.id, start: 0, in: 0, duration: 4 }, 'V1');
const c2 = model.addClip(talk, { assetId: speech.id, start: 4, in: 5, duration: 1 }, 'V1');
const snapped = model.snapClipToSpeech(talk, c1.id, { ripple: true });
ok(snapped.clip.duration === 5.1 && snapped.delta === 1.1 && model.findClip(talk, c2.id).clip.start === 5.1, `the clip ends after its sentence and the next one moves along (${snapped.moved.join('; ')})`);

const duckRanges = model.speechRanges(talk);
ok(duckRanges.length === 2 && duckRanges[0].start === 1 && duckRanges[1].end === 4.8, `speech from 1 to 2.1 and 3.5 to 4.8 s (${JSON.stringify(duckRanges)})`);
const [bed] = await importMedia(talk.id, [tone]);
talk.assets[bed.id] = bed;
const music = model.addClip(talk, { assetId: bed.id, start: 0, volume: 0.3, duck: 0.35 }, 'A2');
ok(model.speechRanges(talk).length === 2, 'music that ducks is not speech itself');
const g = (t) => Math.round(model.duckGain(music, duckRanges, t) * 1000) / 1000;
ok(g(0.2) === 1 && g(0.75) === 0.675 && g(2) === 0.35 && g(5.05) === 0.675 && g(5.6) === 1, `the music goes down over 0.5 s, stays down, comes back (${[0.2, 0.75, 2, 5.05, 5.6].map(g)})`);
// The same curve as FFmpeg draws it at export: a steady tone, measured every 0.1 s.
const expr = model.duckExpression(music, duckRanges, 0, 6);
r = await run(['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=6', '-af', `volume='${expr}':eval=frame`, '-f', 's16le', '-ac', '1', 'pipe:1'], { binary: true });
const rms = (t) => {
  const a = Math.round(t * 48000), b = a + 4800;
  let s = 0;
  for (let i = a; i < b; i++) s += r.stdout.readInt16LE(i * 2) ** 2;
  return Math.sqrt(s / (b - a));
};
const full = rms(0.1);
const ratio = (t) => Math.round((rms(t) / full) * 100) / 100;
ok(r.code === 0 && Math.abs(ratio(2) - 0.35) < 0.03 && Math.abs(ratio(5.7) - 1) < 0.03 && ratio(0.7) > 0.5 && ratio(0.7) < 0.9, `FFmpeg follows it (${[0.7, 2, 5.7].map(ratio)})`);

const parts = await importMedia(talk.id, [video], { ranges: [{ start: 1, end: 2.5 }, { start: 3, end: 5 }] });
ok(parts.length === 2 && Math.abs(parts[0].duration - 1.5) < 0.1 && Math.abs(parts[1].duration - 2) < 0.1 && parts[1].source.start === 3, `two parts of a recording, each its own asset (${parts.map((a) => a.name).join(', ')})`);
const again = await importMedia(talk.id, [video], { ranges: [{ start: 3, end: 5 }] });
ok(again[0].id === parts[1].id, 'the same part is not converted twice');
// A conversion stopped half way: FFmpeg ends at once and leaves nothing behind.
const slow = path.join(tmp, 'slow.avi');
r = await run(['-y', '-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=30:duration=40', '-c:v', 'mpeg4', '-q:v', '8', slow]);
ok(r.code === 0, 'a file that needs converting');
const stopper = new AbortController();
setTimeout(() => stopper.abort(), 400);
const stopAt = Date.now();
let stopped = '';
try { await importMedia(talk.id, [slow], { signal: stopper.signal }); } catch (e) { stopped = e.message; }
const left = fs.readdirSync(path.join(store.projectDir(talk.id), 'media')).filter((f) => f.startsWith('slow'));
ok(/stopped/.test(stopped) && Date.now() - stopAt < 5000 && !left.length && !Object.values(store.loadProject(talk.id).assets).some((a) => a.name === 'slow.avi'), `a cancelled import stops within moments and deletes its half-made copy (${Date.now() - stopAt} ms)`);

console.log(`\nAll good. Output in ${out} (job ${id})`);
