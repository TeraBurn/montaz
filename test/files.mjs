// Subtitles in and out, .montaz project files, and the local server's safety checks.
// No account, key or built interface needed. Run: node test/files.mjs
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'montaz-files-'));
process.env.MONTAZ_HOME = path.join(tmp, 'home');
process.env.MONTAZ_WORKSPACE = path.join(tmp, 'workspace');

const { run, importMedia } = await import('../core/media.mjs');
const store = await import('../core/project.mjs');
const model = await import('../shared/model.js');
const subs = await import('../shared/subtitles.js');
const bundle = await import('../core/bundle.mjs');
const { startServer } = await import('../server/index.mjs');

const ok = (cond, msg) => {
  if (!cond) throw new Error('FAILED: ' + msg);
  console.log('  ok  ' + msg);
};
const throws = async (fn, re, msg) => {
  try {
    await fn();
  } catch (e) {
    return ok(!re || re.test(e.message), `${msg} (${e.message})`);
  }
  throw new Error('FAILED: expected an error: ' + msg);
};

console.log('1. a project with a transcript');
const video = path.join(tmp, 'clip.mp4');
const r = await run(['-y', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=4', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', video]);
ok(r.code === 0, 'test video generated');
let p = store.createProject('Ψάρια του Κόσμου', '16:9', 30);
const [asset] = await importMedia(p.id, [video], { copy: true });
p = store.loadProject(p.id);
const said = 'Καλημέρα. Σήμερα βλέπουμε τα ψάρια της Μεσογείου, τον σαργό και τη μέλανουρα, κοντά στα βράχια.'.split(' ');
p.assets[asset.id].transcript = { language: 'el', words: said.map((text, i) => ({ text, start: 0.2 + i * 0.25, end: 0.2 + i * 0.25 + 0.2 })) };
model.addClip(p, { assetId: asset.id, start: 0 }, 'V1');
store.saveProject(p);

console.log('2. subtitles out');
const cues = subs.subtitleCues(p);
ok(cues.length >= 2 && cues[0].text.startsWith('Καλημέρα.'), `cues from the transcript (${cues.length}), the first ends at the full stop`);
ok(cues.every((c) => c.text.split('\n').every((l) => l.length <= 44)), 'lines stay around 42 characters');
ok(cues.every((c, i) => c.end > c.start && (!cues[i + 1] || c.end <= cues[i + 1].start)), 'cues do not overlap');
const srt = subs.toSRT(cues);
ok(/^1\n00:00:00,200 --> 00:00:0\d,\d{3}\nΚαλημέρα\./.test(srt), 'SRT numbering and comma times');
const vtt = subs.toVTT(cues);
ok(vtt.startsWith('WEBVTT\n\n00:00:00.200 --> '), 'WebVTT header and dot times');
ok(subs.toText(p).includes('Καλημέρα. Σήμερα'), 'plain text transcript');
const cut = structuredClone(p);
model.cutRanges(cut, [{ start: 0, end: 0.45 }]);
ok(subs.subtitleCues(cut)[0].text.startsWith('Σήμερα') && subs.subtitleCues(cut)[0].start < 0.2, 'subtitles follow a cut');

console.log('3. subtitles in');
const back = subs.parseSubtitles(srt);
ok(back.length === cues.length && back[0].text === cues[0].text && Math.abs(back[1].start - cues[1].start) < 0.002, 'SRT round trip');
ok(subs.parseSubtitles(vtt).length === cues.length, 'WebVTT round trip');
const odd = subs.parseSubtitles('﻿WEBVTT\r\n\r\nNOTE hi\r\n\r\nintro\r\n00:01.500 --> 00:03.000 align:start\r\n<i>Hello</i> {\\an8}there\r\nsecond line\r\n');
ok(odd.length === 1 && odd[0].start === 1.5 && odd[0].text === 'Hello there\nsecond line', 'BOM, CRLF, cue ids, short times and tags handled');
await throws(() => subs.parseSubtitles('just some text'), /No subtitles/, 'non-subtitle text is refused');
const q = structuredClone(p);
const res = subs.importSubtitles(q, back, { offset: 1 });
const st = model.getTrack(q, 'S1');
ok(res.count === back.length && st.role === 'subtitles' && q.tracks[0] === st && st.clips[0].start === r3(back[0].start + 1), 'import makes text clips on a Subtitles track on top');
q.assets[asset.id].transcript = null;
ok(subs.subtitleCues(q)[0].text === back[0].text, 'with no transcript, the Subtitles track is exported');

console.log('4. correcting captions by hand');
const w = structuredClone(p);
const line = model.captionLines(w)[1];
model.rewriteWords(w, line.words, 'σωστές λέξεις');
const after = model.captionLines(w)[1];
ok(after.text.startsWith('σωστές λέξεις') && Math.abs(after.start - line.start) < 0.01, 'rewriteWords keeps the timing');
const n = model.rewriteTranscriptRange(w, 0, 0.45, 'Γεια');
ok(n === 1 && model.timelineWords(w)[0].text === 'Γεια', 'rewriteTranscriptRange');
const dup = model.duplicateClips(w, [w.tracks.find((t) => t.id === 'V1').clips[0].id]);
ok(dup.length === 1 && dup[0].start === 4, 'duplicateClips puts the copy after the original');

console.log('5. .montaz files');
const out = path.join(tmp, 'out', 'Ψάρια');
const saved = await bundle.saveBundle(p.id, out, { includeMedia: true });
ok(saved.file.endsWith('.montaz') && saved.mediaFiles >= 1 && fs.existsSync(saved.file), `saved ${(saved.bytes / 1024).toFixed(0)} KB with ${saved.mediaFiles} media file(s)`);
const opened = await bundle.openAny(saved.file);
ok(opened.id !== p.id && opened.name === p.name, `opened as a new project (${opened.id})`);
ok(Object.values(opened.assets).every((a) => !a.missing && !path.isAbsolute(a.path)), 'media inside the new project, relative paths');
ok(opened.assets[asset.id].transcript.words.length === said.length, 'transcript kept');
ok(store.listVersions(opened.id).length >= 0, 'versions readable');
const small = await bundle.saveBundle(p.id, path.join(tmp, 'small.montaz'), { includeMedia: false });
ok(small.mediaFiles === 0 && small.bytes < saved.bytes, 'small copy without media');
const opened2 = await bundle.openAny(small.file);
ok(Object.values(opened2.assets).every((a) => !a.missing && path.isAbsolute(a.path)), 'small copy points at the original media on this computer');
const folder = bundle.openFolder(store.projectDir(p.id));
ok(folder.id !== p.id && !Object.values(folder.assets).some((a) => a.missing), 'a project folder opens too');

console.log('6. hostile project files');
// Hand-made ZIP: an entry that climbs out of the folder, and a network path for a media file.
const entries = [
  ['montaz.json', JSON.stringify({ format: 'montaz-project', version: 1 })],
  ['project.json', JSON.stringify({ name: 'evil', tracks: [], assets: { a1: { id: 'a1', type: 'video', name: 'x', path: '\\\\attacker\\share\\x.mp4' }, a2: { id: 'a2', type: 'video', name: 'y', path: '../../../../outside.mp4' } } })],
  ['media/../../escaped.txt', 'gotcha'],
  ['../escaped2.txt', 'gotcha'],
];
const evil = path.join(tmp, 'evil.montaz');
fs.writeFileSync(evil, makeZip(entries));
const ev = await bundle.openAny(evil);
const evDir = store.projectDir(ev.id);
ok(!fs.existsSync(path.join(store.projectsDir(), 'escaped.txt')) && !fs.existsSync(path.join(tmp, 'escaped2.txt')) && !fs.existsSync(path.join(store.projectsDir(), 'escaped2.txt')), 'entries with ".." are not unpacked');
ok(!ev.assets.a1.path.startsWith('\\\\') && ev.assets.a1.missing, 'network paths become missing files');
ok(path.resolve(evDir, ev.assets.a2.path).startsWith(evDir + path.sep), 'relative paths stay inside the project');
fs.writeFileSync(path.join(tmp, 'broken.montaz'), 'not a zip at all');
await throws(() => bundle.openAny(path.join(tmp, 'broken.montaz')), /not a Montaz project/, 'a file that is not a ZIP is refused');
await throws(() => store.loadProject('..'), /not a valid project id/, 'project id ".." is refused');
await throws(() => store.loadProject('a/../../b'), /not a valid project id/, 'project ids with separators are refused');

console.log('7. the local server');
const srv = await startServer({ token: 'test-token-123' });
const url = (u) => srv.origin + u;
const H = { 'x-montaz-token': 'test-token-123', 'content-type': 'application/json' };
let res2 = await fetch(url('/api/state'));
ok(res2.status === 401, 'no token: 401');
res2 = await fetch(url('/api/state?token=test-token-123'));
ok(res2.status === 200 && res2.headers.get('referrer-policy') === 'no-referrer', 'token in the query works for reading, with no-referrer');
res2 = await fetch(url(`/api/projects?token=test-token-123`), { method: 'POST', body: JSON.stringify({ name: 'x' }), headers: { 'content-type': 'text/plain' } });
ok(res2.status === 401, 'token in the query is not enough to change anything');
// fetch() would tidy the ".." away; a raw request sends it as it is.
const raw = await new Promise((resolve, reject) => {
  const rq = http.request(url('/api/projects/x%2F..%2F..'), { method: 'DELETE', headers: H }, (rs) => {
    let body = '';
    rs.on('data', (d) => (body += d));
    rs.on('end', () => resolve({ status: rs.statusCode, body }));
  });
  rq.on('error', reject);
  rq.end();
});
ok(raw.status >= 400 && /not a valid project id/.test(raw.body) && fs.existsSync(store.projectsDir()), 'a project id that hides a path ("x/../..") is refused');
res2 = await fetch(url(`/api/projects/${p.id}/export`), { method: 'POST', headers: H, body: JSON.stringify({ output: path.join(tmp, 'evil.bat') }) });
ok(res2.status === 400, 'export only writes .mp4');
res2 = await fetch(url(`/api/projects/${p.id}/subtitles`), { method: 'POST', headers: H, body: JSON.stringify({ format: 'srt' }) });
ok((await res2.json()).text.startsWith('1\n00:00:00,200'), 'subtitles over the API');
res2 = await fetch(url(`/api/projects/${p.id}/subtitles`), { method: 'POST', headers: H, body: JSON.stringify({ format: 'srt', output: path.join(tmp, 'x.exe') }) });
ok(res2.status === 400, 'subtitles only write .srt/.vtt/.txt');
res2 = await fetch(url('/api/jobs/..%2F..%2Fx'), { headers: H });
ok((await res2.json()).state === 'unknown', 'job ids cannot be paths');
// "Claude connected": a running MCP server leaves a file with its process id; the app's status lists it while it runs.
res2 = await fetch(url('/api/status'));
ok(res2.status === 401, 'the status needs the token');
const { spawn } = await import('node:child_process');
const fake = spawn(process.execPath, ['-e', `import('${new URL('../core/presence.mjs', import.meta.url).href}').then((p) => { p.announce('claude-code'); p.touch('make_story'); console.log('up'); setInterval(() => {}, 1000); })`], { env: process.env, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((r) => fake.stdout.once('data', r));
let cst = await (await fetch(url('/api/status'), { headers: H })).json();
ok(cst.claude.length === 1 && cst.claude[0].client === 'Claude Code' && cst.claude[0].tool === 'make_story' && cst.elevenLabs.hasKey === false, 'a connected Claude session shows, with its last tool');
fake.kill();
await new Promise((r) => fake.once('exit', r));
cst = await (await fetch(url('/api/status'), { headers: H })).json();
ok(cst.claude.length === 0 && !fs.readdirSync(path.join(process.env.MONTAZ_HOME, 'clients')).length, 'when it stops it is gone, its file too');
srv.close();

console.log('\n6. names in another Unicode form, looks and scenes');
{
  const { resolvePath, listMaterial, placeAndRest } = await import('../core/paths.mjs');
  const nfd = path.join(tmp, 'Ψάρια'.normalize('NFD'), 'Γόπα'.normalize('NFD'));
  fs.mkdirSync(nfd, { recursive: true });
  fs.writeFileSync(path.join(nfd, 'Γόπα – Short.srt'.normalize('NFD')), '1\n00:00:00,000 --> 00:00:01,000\nΓεια\n');
  const typed = path.join(tmp, 'Ψάρια', 'Γόπα', 'Γόπα – Short.srt');
  ok(fs.existsSync(resolvePath(typed)), 'a path typed composed (NFC) opens a file stored decomposed (NFD)');
  ok(resolvePath(path.join(tmp, 'nothing', 'here.srt')) === path.join(tmp, 'nothing', 'here.srt'), 'a missing path comes back unchanged');
  const place = path.join(tmp, 'Ψάρια', 'Γόπα');
  const apart = (s) => { const x = placeAndRest(s); return [path.relative(tmp, x.at).normalize('NFC'), x.rest]; };
  const there = path.join('Ψάρια', 'Γόπα');
  const told = [apart(place), apart(`${place} έως 3 λεπτά`), apart(`"${place}" ήρεμο`), apart(`${typed}, μόνο αυτό`)];
  ok(JSON.stringify(told) === JSON.stringify([[there, ''], [there, 'έως 3 λεπτά'], [there, 'ήρεμο'], [path.join(there, 'Γόπα – Short.srt'), 'μόνο αυτό']]), 'a folder and the wish written behind it are told apart');
  fs.mkdirSync(path.join(tmp, 'Old'));
  ok(placeAndRest(path.join(tmp, 'Old 2025', 'clips')).at === path.join(tmp, 'Old 2025', 'clips') && placeAndRest('calm music').at === 'calm music', 'a folder that is missing is not taken for another one');
  fs.mkdirSync(path.join(tmp, 'Old - Firm'));
  const lost = [path.join(tmp, 'Old - Firm', 'typo'), `${tmp}/Old - Firm/typo`];
  ok(lost.every((x) => placeAndRest(x).at === x && !placeAndRest(x).rest), 'also when its name goes on after a space');
  ok(placeAndRest(`${path.join(tmp, 'Old')} for Reels/TikTok`).rest === 'for Reels/TikTok', 'a wish may have a slash in it');
  const lm = listMaterial(path.join(tmp, 'Ψάρια'), { match: 'γόπα' });
  ok(lm.files.length === 1 && lm.files[0].name === path.join('Γόπα', 'Γόπα – Short.srt'), 'listMaterial finds it, shown composed, matching case-insensitively');
  const { autoScenes, buildNarratedVideo } = await import('../shared/recipes.js');
  const { resolveLook } = await import('../shared/looks.js');
  const cues = [0, 2, 4, 6, 8, 10, 12, 14].map((s) => ({ start: s + 0.3, end: s + 2, text: 'x' }));
  const sc = autoScenes(cues, 16);
  ok(sc[0].start === 0 && sc.every((s, i) => i === 0 || cues.some((c) => c.start === s.start)) && sc[sc.length - 1].end === 16 && sc.every((s) => s.end - s.start >= 2.5), `autoScenes starts on subtitles and keeps scenes ≥ 2.5s (${sc.map((s) => s.start).join(', ')})`);
  const look = resolveLook('mine', { mine: { base: 'sea', brand: { text: 'Κανάλι' } } });
  ok(look.brand.text === 'Κανάλι' && look.background.html.includes('blade'), 'a saved look keeps the built-in parts it does not change');
  const q = model.newProject('t', '16:9');
  q.assets.v = { id: 'v', type: 'audio', name: 'v.mp3', path: 'v.mp3', duration: 9 };
  q.assets.i = { id: 'i', type: 'image', name: 'i.png', path: 'i.png', width: 10, height: 10 };
  const res = buildNarratedVideo(q, { look, voice: { assetId: 'v', duration: 9 }, cues: cues.slice(0, 4), photos: ['i'], title: { text: 'T' }, labels: [{ start: 2.3, text: 'L' }], name: { text: 'N', start: 4.3, end: 6 }, endCard: { start: 7, title: 'E' } });
  const at = (track) => q.tracks.find((t) => t.id === track)?.clips || [];
  ok(at('V1')[0]?.type === 'graphic' && at('S1').length === 4 && at('A1').length === 1, 'background, subtitles and voice placed');
  ok(at('V2').every((c) => c.type !== 'image' || model.clipEnd(c) <= 7.001), 'pictures stop where the closing card starts');
  const top = at('V3').map((c) => [c.start, model.clipEnd(c), c.text]);
  ok(top.every(([a, b], i) => top.every(([c, d], j) => i === j || b <= c + 0.001 || d <= a + 0.001)), `title, label, name and end title never overlap (${top.map((t) => t.join('–')).join(' | ')})`);
  ok(res.duration === 9.8 && q.tracks[0].id === 'S1' && q.tracks.findIndex((t) => t.id === 'V6') < q.tracks.findIndex((t) => t.id === 'V1'), 'subtitles on top, background at the bottom');
}

console.log('\n8. stories: words in time, swimming, rings, the layout check');
{
  const { buildStory } = await import('../shared/story.js');
  const { BUILTIN_LOOKS } = await import('../shared/looks.js');
  const { layoutIssues } = await import('../shared/layout.js');
  ok(model.normWord('Θηλυκά,') === 'θηλυκα', 'words are matched without accents or punctuation');
  const est = model.wordsFromCues([{ start: 1, end: 3, text: 'Ζει σε μικρά κοπάδια, και τα μικρά μεγαλώνουν.' }]);
  ok(est.length === 8 && est[0].t === 1 && est.every((w, i) => !i || w.t > est[i - 1].t), 'subtitles give an estimated time to every word');
  ok(model.wordTime(est, 'μικρα') < model.wordTime(est, 'μικρα', model.wordTime(est, 'κοπαδια')), 'a word said twice is found again after a given time');
  ok(model.wordTime(est, 'τα μικρ') === model.wordTime(est, 'τα') && model.wordTime(est, 'σε κοπαδια') === null, 'a few words are found together, in order');
  ok(model.wordTime(est, 'καρχαρίας') === null, 'a word that is not said is not found');
  const sw = model.swimAt({ id: 'x', swim: 1 }, 2);
  ok(JSON.stringify(sw) === JSON.stringify(model.swimAt({ id: 'x', swim: 1 }, 2)) && Math.abs(sw.dx) <= 14 && Math.abs(sw.rot) <= 1.6, 'swimming is the same at the same moment, and gentle');
  const pr = model.pictureRect({ width: 1200, height: 800 }, 'contain', 1080, 1920);
  ok(pr.w === 1080 && pr.h === 720 && pr.y === 600, 'a 3:2 photo shown whole sits in the middle of a vertical frame');

  // A story on a vertical project: two scenes, a ring on the photo, labels on words, the app card.
  const sp = model.newProject('Story', '9:16');
  sp.id = 'story';
  sp.assets = { ph: { id: 'ph', type: 'image', name: 'fish.png', width: 3600, height: 2400 }, ic: { id: 'ic', type: 'image', name: 'icon.png', width: 512, height: 512 }, vo: { id: 'vo', type: 'audio', name: 'v.wav', duration: 6 } };
  const words = model.wordsFromCues([{ start: 0.5, end: 2.5, text: 'Έχει δύο μαύρες λωρίδες.' }, { start: 3, end: 5, text: 'Μάθε κι άλλα στην εφαρμογή.' }]);
  const look = { ...BUILTIN_LOOKS.ocean, brand: { ...BUILTIN_LOOKS.ocean.brand, text: 'Brand' }, endCard: { ...BUILTIN_LOOKS.ocean.endCard, default: { title: 'App', pill: 'Free', url: 'example.org' } } };
  const res = buildStory(sp, {
    look, duration: 6, words, cues: [{ start: 0.5, end: 2.5, text: 'Έχει δύο μαύρες λωρίδες.' }], audio: [{ assetId: 'vo', start: 0 }], assets: sp.assets, brand: { text: 'Brand', icon: 'ic' },
    scenes: [
      { start: 0, mood: 'deep', fish: [{ assetId: 'ph' }], chips: [{ text: 'δύο λωρίδες', at: 'δυο', color: 'accent' }], rings: [{ x: 280, y: 330, rx: 60, ry: 180, at: 'λωριδ' }] },
      { start: 3, kind: 'cta', lineAt: 3 },
    ],
  });
  ok(!res.warnings.length, 'every word was found');
  const all = model.allClips(sp).map((x) => ({ ...x.clip, track: x.track.id }));
  const photo = all.find((c) => c.assetId === 'ph');
  const ring = all.find((c) => c.type === 'ring');
  const chip = all.find((c) => c.text === 'δύο λωρίδες');
  ok(photo.fit === 'contain' && photo.swim > 0 && Math.abs(photo.scale - 900 / 1080) < 0.002 && photo.end !== 0, 'the photo is 900 px wide (the whole fish in the frame) and swims');
  ok(ring.target === photo.id && Math.abs(ring.x - 280 / 1200) < 0.001 && Math.abs(ring.ry - 180 / 1200) < 0.001, 'the ring sits on the photo, in 1200-wide photo pixels');
  ok(Math.abs(chip.start - model.wordTime(words, 'δυο')) < 0.001 && chip.anim === 'chip' && chip.style.background === look.colors.accent, 'the label pops in on its word, in the accent colour');
  ok(Math.abs(model.clipEnd(photo) - 3.5) < 0.001 && photo.fadeOut === 0.5, 'a scene runs half a second into the next and fades out under it');
  ok(all.some((c) => c.type === 'graphic' && /#14678e/.test(c.html)) && all.some((c) => c.name === 'App: link' && c.text === 'example.org'), 'the deep ocean and the app card are there');
  const ids = sp.tracks.map((t) => t.id);
  ok(ids[0] === 'S1' && ids.indexOf('V7') < ids.indexOf('V3') && ids.indexOf('V3') < ids.indexOf('V2') && sp.loudness === -14, 'subtitles on top, brand over labels over rings over photos; sound to −14 LUFS');

  const issues = layoutIssues({ width: 1080, height: 1920, samples: [{ t: 2, items: [
    { id: 'a', type: 'text', name: 'Α', box: [100, 300, 400, 80] },
    { id: 'b', type: 'text', name: 'Β', box: [300, 320, 400, 80] },
    { id: 'c', type: 'text', name: 'Γ', box: [900, 1000, 300, 80] },
    { id: 'd', type: 'text', name: 'Δ', box: [200, 1700, 300, 80] },
    { id: 'e', type: 'text', name: 'Ε', box: [300, 600, 200, 60] },
    { id: 'p', type: 'picture', name: 'fish', box: [0, 500, 1080, 720], solid: [-60, 560, 900, 300] },
  ] }] });
  const kinds = issues.map((i) => i.kind).join(',');
  ok(kinds === 'out,cut,overlap,covers,safe', `the layout check finds each kind of problem (${kinds})`);
}

console.log(`\nAll good. (${tmp})`);

function r3(n) {
  return Math.round(n * 1000) / 1000;
}

function makeZip(list) {
  const parts = [];
  const central = [];
  let pos = 0;
  for (const [name, text] of list) {
    const data = Buffer.from(text);
    const nameB = Buffer.from(name);
    const crc = zlib.crc32(data) >>> 0;
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0);
    h.writeUInt16LE(20, 4);
    h.writeUInt32LE(crc, 14);
    h.writeUInt32LE(data.length, 18);
    h.writeUInt32LE(data.length, 22);
    h.writeUInt16LE(nameB.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(data.length, 20);
    c.writeUInt32LE(data.length, 24);
    c.writeUInt16LE(nameB.length, 28);
    c.writeUInt32LE(pos, 42);
    central.push(Buffer.concat([c, nameB]));
    parts.push(h, nameB, data);
    pos += 30 + nameB.length + data.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(list.length, 8);
  end.writeUInt16LE(list.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(pos, 16);
  return Buffer.concat([...parts, cd, end]);
}
