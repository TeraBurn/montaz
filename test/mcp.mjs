// Talks to the MCP server the way Claude does (stdio), in a throwaway workspace.
// Run: npm run build && node test/mcp.mjs
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'montaz-mcp-'));
const env = { ...process.env, MONTAZ_HOME: path.join(tmp, 'home'), MONTAZ_WORKSPACE: path.join(tmp, 'ws') };
process.env.MONTAZ_HOME = env.MONTAZ_HOME;
const { run } = await import('../core/media.mjs');
const clip = path.join(tmp, 'sea.mp4');
await run(['-y', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30:duration=5', '-f', 'lavfi', '-i', 'sine=frequency=330:duration=2', '-af', 'apad=whole_dur=5', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-t', '5', clip]);

// A local stand-in for ElevenLabs' voice (no key, no credits): an mp3 as long as the text, with letter times.
const tts = [];
const fake = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (d) => (raw += d));
  req.on('end', async () => {
    const m = /^\/v1\/text-to-speech\/([^/]+)\/with-timestamps/.exec(req.url);
    if (!m) return res.writeHead(404).end('{}');
    const body = JSON.parse(raw);
    tts.push({ voice: m[1], ...body });
    const chars = [...body.text];
    const mp3 = path.join(tmp, `tts-${tts.length}.mp3`);
    await run(['-y', '-f', 'lavfi', '-i', `sine=frequency=500:duration=${(chars.length * 0.05 + 0.1).toFixed(2)}`, '-c:a', 'libmp3lame', mp3]);
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ audio_base64: fs.readFileSync(mp3).toString('base64'), alignment: { characters: chars, character_start_times_seconds: chars.map((_, i) => i * 0.05), character_end_times_seconds: chars.map((_, i) => (i + 1) * 0.05) } }));
  });
});
await new Promise((r) => fake.listen(0, '127.0.0.1', r));
Object.assign(env, { MONTAZ_ELEVENLABS_URL: `http://127.0.0.1:${fake.address().port}`, ELEVENLABS_API_KEY: 'test-key' });

const client = new Client({ name: 'montaz-test', version: '1' });
// MONTAZ_TEST_APP=<path to an installed or unpacked Montaz.exe / Montaz.app/Contents/MacOS/Montaz> runs the
// MCP server the way a packaged install does (the app's own runtime in Node mode), instead of this checkout.
const packaged = process.env.MONTAZ_TEST_APP;
const server = packaged
  ? { command: packaged, args: [path.join(path.dirname(packaged), process.platform === 'darwin' ? '../Resources/app' : 'resources/app', 'mcp', 'server.mjs')], env: { ...env, ELECTRON_RUN_AS_NODE: '1' } }
  : { command: process.execPath, args: [path.join(root, 'mcp', 'server.mjs')], env };
if (packaged) console.log('Testing the packaged app:', server.command);
await client.connect(new StdioClientTransport(server));
let listed = new Set();
// Tools that are not listed in full are run through "more", the way Claude reaches them.
const call = async (name, args = {}) => {
  const direct = listed.has(name) || name === 'more';
  const r = await client.callTool(direct ? { name, arguments: args } : { name: 'more', arguments: { tool: name, args } }, undefined, { timeout: 240000 });
  const txt = r.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
  const imgs = r.content.filter((c) => c.type === 'image');
  console.log(`\n> ${name}${r.isError ? '  [ERROR]' : ''}\n${txt.split('\n').slice(0, 14).join('\n')}${imgs.length ? `\n[${imgs.length} image(s), ${imgs.map((i) => Math.round(i.data.length * 0.75 / 1024) + ' KB').join(', ')}]` : ''}`);
  if (r.isError && !args.__expectError) throw new Error(txt);
  return { txt, imgs };
};

const tools = await client.listTools();
listed = new Set(tools.tools.map((t) => t.name));
console.log(`${tools.tools.length} tools: ${[...listed].join(', ')}`);
// What every message carries: the listed tools and the instructions. Keep it small (it was ~43,000 characters, then
// ~20,300; 17,900 since the ready commands took over what a new video needs).
const carried = JSON.stringify(tools.tools).length + (client.getInstructions() || '').length;
console.log(`Tool list + instructions: ${carried} characters`);
if (!packaged && (carried > 18500 || tools.tools.length > 16)) throw new Error(`The tool list grew to ${carried} characters / ${tools.tools.length} tools`);
// Some AI apps read the first 512 characters of the instructions and no more: they must say where to begin.
if (!/start_video[\s\S]*"more"/.test((client.getInstructions() || '').slice(0, 512))) throw new Error('The first 512 characters of the instructions should name start_video and more');
if (!packaged) {
  const help = await call('more', { tool: 'save_look' });
  if (!/args:\n- name: string/.test(help.txt) || !/- base\?/.test(help.txt)) throw new Error('more without args should list the parameters');
  const bad = await call('more', { tool: 'split_clip', args: { at: 'x' }, __expectError: true });
  if (!/Wrong args/.test(bad.txt)) throw new Error('more should check the args');
}
await call('create_project', { name: 'Ψάρια του Κόσμου', format: '9:16' });
const imp = await call('import_media', { paths: [clip] });
const asset = imp.txt.match(/- (a\w+) \|/)[1];
await call('look_at_media', { asset, frames: 4 });
await call('add_clips', { clips: [{ asset, duration: 5, motion: { from: { scale: 1 }, to: { scale: 1.2 } } }, { type: 'text', text: 'Ο Ροφός', preset: 'title', start: 0.3, duration: 2.5, y: 0.2, anim: 'pop' }, { type: 'graphic', start: 2, duration: 3, html: '<div style="position:absolute;left:6vw;bottom:22vh;font:700 5vw system-ui;color:#fff;background:#0e7490;padding:2vw 4vw;border-radius:2vw;animation:a .5s both"><style>@keyframes a{from{opacity:0;transform:translateY(40px)}}</style>Epinephelus marginatus</div>' }] });
await call('remove_silences', {});
const proj = await call('get_project');
const textId = proj.txt.match(/- (t\w+) \| text/)[1];
const pid = proj.txt.match(/\(id: ([^)]+)\)/)[1];
await call('update_clips', { updates: [{ id: textId, style: { color: '#ffd60a' }, y: 0.25 }] });
// Transitions: pictures, videos, graphics and animations take one; text does not.
const noTx = await call('update_clips', { updates: [{ id: textId, transition: 'crossfade' }], __expectError: true });
if (!/cannot have a transition/.test(noTx.txt)) throw new Error('a text clip took a transition');
const gid = proj.txt.match(/- (g\w+) \| graphic/)[1];
await call('update_clips', { updates: [{ id: gid, transition: { kind: 'wipe-up', duration: 0.4 } }] });
if (!/transition=wipe-up 0\.4s/.test((await call('get_project')).txt)) throw new Error('the transition is not in the project');
await call('update_clips', { updates: [{ id: gid, transition: null }] });
// Ready graphics: listed in the guide, added and changed by their fields, refused with the reason.
{
  const guide = (await call('guide', { about: 'graphics' })).txt;
  if (!/- \*\*counter\*\*/.test(guide) || /\{\{/.test(guide)) throw new Error('the guide does not list the ready graphics');
  const added = await call('add_clips', { clips: [{ piece: { id: 'place', title: 'Old harbour' }, start: 2, track: 'V6' }] });
  const id = added.txt.match(/- (g\w+) .*place "Old harbour"/)?.[1];
  if (!id) throw new Error('the ready graphic is not told: ' + added.txt);
  await call('update_clips', { updates: [{ id, piece: { sub: 'May' } }] });
  if (!/piece=\{"id":"place","title":"Old harbour","sub":"May"\}/.test((await call('get_project')).txt)) throw new Error('get_project does not show the piece');
  const lost = await call('add_clips', { clips: [{ piece: { id: 'route', stops: ['Rhodes', 'Nowhere hut'] } }], __expectError: true });
  if (!/does not know "Nowhere hut"/.test(lost.txt)) throw new Error('a place the map does not know was taken: ' + lost.txt);
  const wrong = await call('update_clips', { updates: [{ id, piece: { colour: 'red' } }], __expectError: true });
  if (!/has no "colour"\. It takes: title/.test(wrong.txt)) throw new Error('an unknown field was taken: ' + wrong.txt);
  if (/route/.test((await call('get_project')).txt)) throw new Error('the refused graphic is in the project');
  await call('remove_clips', { ids: [id] });
}
await call('set_captions', { enabled: true, preset: 'karaoke' });
await call('get_transcript');
const fr = await call('render_frames', { times: [1, 2.8] });
fs.writeFileSync(path.join(process.env.MONTAZ_TEST_OUT || tmp, 'mcp-frame.jpg'), Buffer.from(fr.imgs[1].data, 'base64'));
await call('list_voices', { __expectError: true }).catch(() => {});
const pc = await call('check_computer', { project: pid, quality: 'draft' });
if (!/cores/.test(pc.txt) || !/Export of ".+" \(draft\): about \d+ s for 0:0\d/.test(pc.txt)) throw new Error('check_computer does not say what the computer is and how long the export takes');
const ex = await call('export_video', { quality: 'draft' });
const exported = ex.txt.match(/(?:[A-Za-z]:\\|\/)[^\n]*?\.mp4/)?.[0];
if (exported) console.log(`exported file: ${exported} (${fs.existsSync(exported) ? fs.statSync(exported).size + ' bytes' : 'MISSING'})`);
// Subtitles and project files.
const srtText = '1\n00:00:00,500 --> 00:00:02,000\nΟ ροφός ζει στα βράχια.\n\n2\n00:00:02,200 --> 00:00:04,000\nΤρώει χταπόδια και ψάρια.\n';
await call('import_subtitles', { text: srtText });
await call('set_captions', { preset: 'boxed', wordPop: true });
const sub = await call('export_subtitles', { format: 'srt', preview: true });
if (!sub.txt.includes('Ο ροφός ζει στα βράχια.')) throw new Error('export_subtitles did not return the imported subtitles');
const srtFile = path.join(tmp, 'roufos.srt');
await call('export_subtitles', { format: 'srt', output: srtFile });
if (!fs.existsSync(srtFile)) throw new Error('export_subtitles did not write the file');
const bundleFile = path.join(tmp, 'Ψάρια.montaz');
await call('save_project_file', { output: bundleFile });
const reopened = await call('open_project_file', { path: bundleFile });
if (!/Opened as project/.test(reopened.txt) || /missing/.test(reopened.txt)) throw new Error('open_project_file did not bring the media along');
await call('duplicate_clips', { project: pid, ids: [textId] });
const versions = await call('list_versions', { project: pid });
await call('restore_version', { project: pid, versionId: versions.txt.match(/- (\S+) —/)[1] });

// A whole video from existing material, in a folder whose name is stored decomposed (NFD), as Macs and
// OneDrive do; the tools are given the composed (NFC) spelling a person would type.
const matDir = path.join(tmp, 'Ψάρια Κόσμου'.normalize('NFD'), 'Γύλος'.normalize('NFD'));
fs.mkdirSync(path.join(matDir, 'Φωνή'.normalize('NFD')), { recursive: true });
const voiceFile = path.join(matDir, 'Φωνή'.normalize('NFD'), 'αφήγηση Short.mp3'.normalize('NFD'));
await run(['-y', '-f', 'lavfi', '-i', 'sine=frequency=220:duration=9', '-c:a', 'libmp3lame', '-q:a', '6', voiceFile]);
for (const [i, c] of ['orange', 'yellow', 'red'].entries()) {
  // A coloured "fish" on a transparent canvas, like a cut-out photo.
  await run(['-y', '-f', 'lavfi', '-i', `color=c=${c}:size=160x280,format=rgba,pad=600:400:220:60:color=black@0`, '-frames:v', '1', path.join(matDir, `gylos-${i}.png`)]);
}
const fishSrt = [[0.4, 2.2, 'Ο γύλος ζει στα βράχια.'], [2.2, 4.6, 'Είναι πολύχρωμος και γρήγορος.'], [4.6, 6.8, 'Τρώει μικρά καβουράκια.'], [6.8, 8.6, 'Μάθε κι άλλα στην εφαρμογή.']]
  .map(([a, b, t], i) => `${i + 1}\n00:00:0${Math.floor(a)},${String(Math.round((a % 1) * 1000)).padStart(3, '0')} --> 00:00:0${Math.floor(b)},${String(Math.round((b % 1) * 1000)).padStart(3, '0')}\n${t}\n`).join('\n');
fs.writeFileSync(path.join(matDir, 'Γύλος – Short υπότιτλοι.srt'.normalize('NFD')), fishSrt);
const typed = path.join(tmp, 'Ψάρια Κόσμου', 'Γύλος'); // NFC, as typed
const found = await call('find_material', { folder: path.join(tmp, 'Ψάρια Κόσμου'), match: 'γύλος' });
if (!found.txt.includes('Γύλος – Short υπότιτλοι.srt') || !found.txt.includes('gylos-2.png')) throw new Error('find_material did not list the NFD-named material');
const read = await call('read_subtitles', { path: path.join(typed, 'Γύλος – Short υπότιτλοι.srt') });
if (!read.txt.includes('2.2–4.6s  Είναι πολύχρωμος')) throw new Error('read_subtitles did not give times and text');
await call('save_look', { name: 'Ψάρια', base: 'sea', brand: 'Τα Ψάρια του Κόσμου', endCard: { title: 'Τα Ψάρια του Κόσμου', pill: 'Δωρεάν εφαρμογή', url: 'example.org' } });
const lk = await call('list_looks');
if (!/Ψάρια \(based on sea\)/.test(lk.txt)) throw new Error('save_look / list_looks failed');
const made = await call('make_narrated_video', {
  name: 'Γύλος – Short', format: '9:16', look: 'Ψάρια',
  narration: path.join(typed, 'Φωνή', 'αφήγηση Short.mp3'),
  subtitles: path.join(typed, 'Γύλος – Short υπότιτλοι.srt'),
  photos: [0, 1, 2].map((i) => path.join(typed, `gylos-${i}.png`)),
  title: { text: 'Το πιο πολύχρωμο ψάρι;' },
  labels: [{ start: 2.2, text: 'πολύχρωμος' }, { start: 4.6, text: 'καβουράκια', color: 'dark' }],
  scenes: [{ start: 0 }, { start: 2.2, photo: 1 }, { start: 4.6, photo: 2 }],
  subject: { text: 'Γύλος', latin: 'Coris julis', start: 4.6 },
  endCard: { start: 6.8 },
});
if (!/Built "Γύλος – Short".*9\.\d+s/.test(made.txt) || !/Closing card from 6\.8s/.test(made.txt) || !/gylos-2\.png/.test(made.txt) || /Note:/.test(made.txt)) throw new Error('make_narrated_video result unexpected');
const gp = await call('get_project', { project: 'Γύλος – Short' });
for (const want of ['Τα Ψάρια του Κόσμου', 'Το πιο πολύχρωμο ψάρι;', 'πολύχρωμος', 'Coris julis', 'Δωρεάν εφαρμογή', 'Μάθε κι άλλα στην εφαρμογή.']) if (!gp.txt.includes(want)) throw new Error(`built project lacks "${want}"`);
const gf = await call('render_frames', { project: 'Γύλος – Short', times: [1, 3, 5.5, 8] });
gf.imgs.forEach((im, i) => fs.writeFileSync(path.join(process.env.MONTAZ_TEST_OUT || tmp, `mcp-narrated-${i}.jpg`), Buffer.from(im.data, 'base64')));
await call('make_narrated_video', { look: 'nope', name: 'x', narration: voiceFile, photos: [voiceFile], __expectError: true }).catch(() => {});

// A story narrated elsewhere (a small stand-in for a story project): scenes as data, labels and rings on words.
const fv = path.join(tmp, 'stories');
const fpub = path.join(fv, 'video', 'public');
for (const d of [path.join(fv, 'video', 'src', 'fish', 'rainbow-wrasse'), path.join(fpub, 'fish', 'rainbow-wrasse', 'short'), path.join(fpub, 'fish', 'rainbow-wrasse', 'photos'), path.join(fpub, 'brand'), path.join(fpub, 'audio'), path.join(fv, 'fish', 'rainbow-wrasse')]) fs.mkdirSync(d, { recursive: true });
const lineTexts = ['Ο γύλος αλλάζει φύλο.', 'Έχει μια μαύρη κηλίδα και μια πορτοκαλί λωρίδα.', 'Τον λένε γύλο, ή αλλιώς ιουλίδα.', 'Μάθε κι άλλα.'];
for (let i = 0; i < 4; i++) await run(['-y', '-f', 'lavfi', '-i', `sine=frequency=${300 + i * 60}:duration=1.6`, path.join(fpub, 'fish', 'rainbow-wrasse', 'short', `s0${i + 1}-l01.wav`)]);
await run(['-y', '-f', 'lavfi', '-i', 'color=c=orange:size=200x120,format=rgba,pad=1200:800:500:340:color=black@0', '-frames:v', '1', path.join(fpub, 'fish', 'rainbow-wrasse', 'photos', 'gilos.png')]);
await run(['-y', '-f', 'lavfi', '-i', 'color=c=pink:size=200x120,format=rgba,pad=1200:800:500:340:color=black@0', '-frames:v', '1', path.join(fpub, 'fish', 'rainbow-wrasse', 'photos', 'Garida.png')]);
await run(['-y', '-f', 'lavfi', '-i', 'color=c=teal:size=256x256', '-frames:v', '1', path.join(fpub, 'brand', 'app_icon_source.png')]);
await run(['-y', '-f', 'lavfi', '-i', 'color=c=navy:size=540x960', '-frames:v', '1', path.join(fpub, 'brand', 'fish_bg.webp')]);
await run(['-y', '-f', 'lavfi', '-i', 'anoisesrc=d=3:a=0.02', '-c:a', 'libmp3lame', path.join(fpub, 'audio', 'underwater-ambience.mp3')]);
fs.writeFileSync(path.join(fv, 'fish', 'rainbow-wrasse', 'data.json'), JSON.stringify({ name: { el: 'Γύλος', en: 'Rainbow wrasse' }, scientific_name: 'Coris julis' }));
fs.writeFileSync(path.join(fv, 'fish', 'rainbow-wrasse', 'script-short.json'), JSON.stringify({ voice: { name: 'Sofia', id: 'v-sofia' }, scenes: [] }));
const W = (w, f) => ({ w, f });
const tl = {
  fish: 'rainbow-wrasse', video: 'short', fps: 30, durationInFrames: 270,
  scenes: [
    { id: 'hook', from: 0, durationInFrames: 60, lines: [{ text: lineTexts[0], src: 'fish/rainbow-wrasse/short/s01-l01.wav', from: 6, durationInFrames: 45, words: [W('ο', 0), W('γυλος', 6), W('αλλαζει', 20), W('φυλο', 34)] }] },
    { id: 'marks', from: 60, durationInFrames: 90, lines: [{ text: lineTexts[1], src: 'fish/rainbow-wrasse/short/s02-l01.wav', from: 6, durationInFrames: 75, words: [W('εχει', 0), W('μια', 8), W('μαυρη', 14), W('κηλιδα', 24), W('και', 40), W('μια', 46), W('πορτοκαλι', 52), W('λωριδα', 66)] }] },
    { id: 'reveal', from: 150, durationInFrames: 60, lines: [{ text: lineTexts[2], src: 'fish/rainbow-wrasse/short/s03-l01.wav', from: 6, durationInFrames: 48 }] },
    { id: 'cta', from: 210, durationInFrames: 60, lines: [{ text: lineTexts[3], src: 'fish/rainbow-wrasse/short/s04-l01.wav', from: 6, durationInFrames: 40 }] },
  ],
  cues: lineTexts.map((text, i) => ({ text, from: [6, 66, 156, 216][i], to: [51, 141, 204, 256][i] })),
};
fs.writeFileSync(path.join(fv, 'video', 'src', 'fish', 'rainbow-wrasse', 'short.timeline.json'), JSON.stringify(tl));
await call('save_look', { name: 'Ωκεανός', base: 'ocean', brand: 'Τα Ψάρια', endCard: { title: 'Τα Ψάρια', pill: 'Δωρεάν', url: 'example.org' } });
const story = await call('make_story', {
  name: 'Ιστορία γύλου', look: 'Ωκεανός',
  fishVideos: { root: fv, fish: 'rainbow-wrasse', video: 'short' },
  scenes: [
    { id: 'hook', headline: { text: 'Αλλάζει φύλο!' } },
    { id: 'marks', mood: 'warm', seabed: 'posidonia+rocks', chips: [{ text: 'μαύρη κηλίδα', at: 'κηλιδα', until: 'πορτοκαλι' }, { text: 'πορτοκαλί λωρίδα', at: 'πορτοκαλι', color: 'accent' }], rings: [{ x: 600, y: 400, r: 120, at: 'μαυρη' }] },
  ],
});
if (!/Built "Ιστορία γύλου".*1080x1920, 9s/.test(story.txt) || !/marks 2–5s fish: 1 photo, 2 labels, 1 ring/.test(story.txt) || !/reveal .*name/.test(story.txt) || /Notes:/.test(story.txt)) throw new Error('make_story result unexpected');
{
  // Patch one scene: a photo by file name that swims in, kept at the width asked (its visible part is small), and a seabed placed lower.
  const pt = await call('make_story', { project: 'Ιστορία γύλου', patch: true, scenes: [{ id: 'hook', seabed: { kind: 'sand', y: 1240 }, fish: [{ photo: 'gilos.png', x: 540, y: 900, width: 1000, from: { x: 900, y: 900 }, moveAt: '+0.2', moveUntil: '+1', until: '+1.8' }] }] });
  if (!/marks 2–5s fish: 1 photo, 2 labels, 1 ring/.test(pt.txt) || /Notes:/.test(pt.txt)) throw new Error('patch should keep the other scenes and the width asked: ' + pt.txt);
  const pj = JSON.parse(fs.readFileSync(path.join(env.MONTAZ_WORKSPACE, 'projects', pt.txt.match(/\(id: ([^)]+)\)/)[1], 'project.json'), 'utf8'));
  const gil = Object.values(pj.assets).find((a) => a.name === 'gilos.png');
  if (!gil?.content || Math.abs(gil.content.w - 1 / 6) > 0.01) throw new Error('the visible part of a cut-out photo was not measured: ' + JSON.stringify(gil?.content));
  const pics = pj.tracks.flatMap((t) => t.clips).filter((c) => c.type === 'image' && pj.assets[c.assetId]?.name.match(/gilos|Garida/));
  const hook = pics.find((c) => c.start < 0.5);
  if (!hook || hook.assetId !== gil.id || !hook.motion?.from || hook.motion.t1 == null) throw new Error('the hook photo should swim in');
  if (pics.some((c) => pj.assets[c.assetId].name === 'Garida.png')) throw new Error('a scene with no photo given showed the prey, not the fish');
  if (pj.tracks.some((t) => t.clips.some((c) => c.name === 'Sea'))) throw new Error('a fish story should have no sea sound under the voice');
}
const sp = await call('get_project', { project: 'Ιστορία γύλου' });
for (const want of ['Αλλάζει φύλο!', 'μαύρη κηλίδα', 'ή αλλιώς ιουλίδα', 'Coris julis', 'Τα Ψάρια', 'example.org', '| ring', 'Ocean (warm, posidonia+rocks)']) if (!sp.txt.includes(want)) throw new Error(`story lacks "${want}"`);
const lay = await call('check_layout', { project: 'Ιστορία γύλου' });
if (!/Checked \d+ moments/.test(lay.txt) || /overlap|covers/.test(lay.txt)) throw new Error('check_layout found labels on top of each other or on the fish');
const sheet = await call('render_frames', { project: 'Ιστορία γύλου', times: [1, 3.5, 5.5, 8], sheet: true });
if (sheet.imgs.length !== 1) throw new Error('render_frames sheet should give one picture');
fs.writeFileSync(path.join(process.env.MONTAZ_TEST_OUT || tmp, 'mcp-story-sheet.jpg'), Buffer.from(sheet.imgs[0].data, 'base64'));
const onWord = await call('add_clips', { project: 'Ιστορία γύλου', clips: [{ type: 'text', text: 'λωρίδα', word: 'λωριδα', duration: 1, track: 'V6' }] });
if (!/ 4\.4→/.test(onWord.txt)) throw new Error('add_clips with a word did not start on the word (4.4s)');
// The look's text styles came with the project: a label in the look's yellow by name, on a word.
if (!/TEXT STYLES \(use as preset\): label, label-yellow/.test(sp.txt) || !/group=cta/.test(sp.txt) || !/style=label-yellow/.test(sp.txt)) throw new Error('story lacks its styles, presets or card group');
const yel = await call('add_clips', { project: 'Ιστορία γύλου', clips: [{ type: 'text', text: 'κίτρινη', preset: 'label-yellow', word: 'κηλιδα', duration: 1, track: 'V6' }] });
const yid = yel.txt.match(/- (\w+) \(text\)/)[1];
const after = await call('get_project', { project: 'Ιστορία γύλου' });
if (!new RegExp(`${yid} \\| text .*style=label-yellow`).test(after.txt)) throw new Error('preset label-yellow was not applied');
await call('update_clips', { project: 'Ιστορία γύλου', updates: [{ id: yid, preset: 'headline' }] });
const typo = await call('update_clips', { project: 'Ιστορία γύλου', updates: [{ id: yid, style: { fontSzie: 40 } }], __expectError: true });
if (!/fontSzie/.test(typo.txt)) throw new Error('a misspelt style field should be named in the error');
const nope = await call('add_clips', { project: 'Ιστορία γύλου', clips: [{ type: 'text', text: 'x', preset: 'nope' }], __expectError: true });
if (!/Unknown text style "nope".*label-yellow/.test(nope.txt)) throw new Error('an unknown preset should list the styles');
// Without a story project: a narration and its subtitles, scenes started by a spoken word.
const plain = await call('make_story', {
  name: 'Απλή ιστορία', look: 'Ωκεανός', narration: voiceFile, subtitles: path.join(typed, 'Γύλος – Short υπότιτλοι.srt'), photos: [0, 1].map((i) => path.join(typed, `gylos-${i}.png`)),
  scenes: [{ start: 0, headline: { text: 'Γεια!' } }, { at: 'ειναι', chips: [{ text: 'πολύχρωμος', at: 'πολυχρωμος' }] }],
});
if (!/Built "Απλή ιστορία"/.test(plain.txt) || !/1 label/.test(plain.txt)) throw new Error('make_story from a narration failed');
// A map of the Mediterranean: places by Greek name on their words, a route, and a place it does not know.
const mapped = await call('make_story', {
  project: 'Απλή ιστορία', look: 'Ωκεανός', narration: voiceFile, subtitles: path.join(typed, 'Γύλος – Short υπότιτλοι.srt'), photos: [path.join(typed, 'gylos-0.png')],
  scenes: [{ start: 0 }, { at: 'ειναι', id: 'map', map: { labels: ['Μεσόγειος', { text: 'Κρήτη', at: 'πολυχρωμος' }, 'Ατλαντίδα'], route: { points: ['Γιβραλτάρ', 'Σικελία', 'Κρήτη'] } } }],
});
if (!/map: map, 2 places, route/.test(mapped.txt) || !/No place called "Ατλαντίδα"/.test(mapped.txt)) throw new Error(`make_story map scene unexpected:\n${mapped.txt}`);
const mapSheet = await call('render_frames', { project: 'Απλή ιστορία', times: [4.4], sheet: true });
fs.writeFileSync(path.join(process.env.MONTAZ_TEST_OUT || tmp, 'mcp-map.jpg'), Buffer.from(mapSheet.imgs[0].data, 'base64'));
// Drawn pieces: a card with a thermometer, a darker tint on a word, a school behind the photo, a glow on the fish.
const drawn = await call('make_story', {
  project: 'Απλή ιστορία', look: 'Ωκεανός', narration: voiceFile, subtitles: path.join(typed, 'Γύλος – Short υπότιτλοι.srt'), photos: [path.join(typed, 'gylos-0.png')],
  scenes: [
    { start: 0, tint: { opacity: 0.3, at: 'ειναι' }, draw: [{ kind: 'shoal', x: 540, y: 1100, count: 40 }], glows: [{ points: [[300, 380], [600, 360], [900, 400]], at: 'ειναι' }] },
    { at: 'ειναι', fish: [], panels: [{ y: 400, big: '~45 °C', small: 'πολύ ζεστό νερό', row: true, gauge: { kind: 'thermometer', size: 300 } }], draw: [{ kind: 'redlist', x: 120, y: 900, category: 'VU', litAt: 'πολυχρωμος' }] },
  ],
});
if (!/tint, 1 photo, 1 glow, 1 drawing \(shoal\)/.test(drawn.txt) || !/1 drawing \(redlist\), 1 card/.test(drawn.txt) || /Notes:/.test(drawn.txt)) throw new Error(`make_story drawn pieces unexpected:\n${drawn.txt}`);
const drawnSheet = await call('render_frames', { project: 'Απλή ιστορία', times: [1.5, 4.5], sheet: true });
fs.writeFileSync(path.join(process.env.MONTAZ_TEST_OUT || tmp, 'mcp-drawn.jpg'), Buffer.from(drawnSheet.imgs[0].data, 'base64'));
// export_video into a folder: named after the project, never over a file that is there.
const deliver = path.join(tmp, 'Παράδοση');
fs.mkdirSync(deliver, { recursive: true });
fs.writeFileSync(path.join(deliver, 'Απλή ιστορία (draft).mp4'), 'keep me');
const toFolder = await call('export_video', { project: 'Απλή ιστορία', quality: 'draft', output: deliver });
const wait = toFolder.txt.match(/jobId "([^"]+)"/) ? await call('export_status', { jobId: toFolder.txt.match(/jobId "([^"]+)"/)[1], wait: 55 }) : toFolder;
if (!/Export finished: .*Παράδοση[\\/]Απλή ιστορία \(draft\) \(2\)\.mp4/.test(wait.txt) || fs.readFileSync(path.join(deliver, 'Απλή ιστορία (draft).mp4'), 'utf8') !== 'keep me') throw new Error(`export to a folder unexpected:\n${wait.txt}`);
// The voice check hears the narration (here plain tones) against the subtitles' punctuation.
const voice = await call('check_voice', { project: 'Ιστορία γύλου' });
if (!/^Voice: [\d.]+s in \d+ sentences?, \d+ words/.test(voice.txt)) throw new Error(`check_voice result unexpected:\n${voice.txt}`);
// Background noise on the voice track (here steady tones: no pauses to measure in), and cleaning it and back.
const noise = await call('check_noise', { project: 'Ιστορία γύλου' });
if (!/never pauses|clean|Background noise found/.test(noise.txt)) throw new Error(`check_noise result unexpected:\n${noise.txt}`);
const cleaned = await call('clean_audio', { project: 'Ιστορία γύλου', preset: 'hiss' });
if (!/^Cleaned with "hiss": \d+ clip\(s\), \d+ file\(s\)\. The originals are kept/.test(cleaned.txt)) throw new Error(`clean_audio result unexpected:\n${cleaned.txt}`);
const back = await call('clean_audio', { project: 'Ιστορία γύλου', preset: 'original' });
if (!/^Back to the original sound: \d+ clip/.test(back.txt)) throw new Error(`clean_audio original unexpected:\n${back.txt}`);
// A still at the end of every sentence (a story project's stills.mjs), in sheets.
const ends = await call('render_frames', { project: 'Ιστορία γύλου', times: 'sentences' });
if (!/^\d+ sentence ends\. At [\d., ]+ s /.test(ends.txt) || !ends.imgs.length) throw new Error(`render_frames sentences unexpected:\n${ends.txt}`);
// deliver: nothing while the voice check lists a cut or a run-through; else the files as a story project's deliver.mjs leaves them.
const handed = await call('deliver', { projects: ['Ιστορία γύλου'], folder: path.join(tmp, 'Ψάρια Κόσμου – Βίντεο'), quality: 'draft', __expectError: true });
if (/Cuts:|read straight through/.test(voice.txt)) {
  if (!/^Not delivered/.test(handed.txt) || fs.existsSync(path.join(tmp, 'Ψάρια Κόσμου – Βίντεο'))) throw new Error(`deliver should refuse with these voice faults:\n${handed.txt}`);
} else {
  const job = handed.txt.match(/jobId "([^"]+)"/);
  const done = job ? await call('export_status', { jobId: job[1], wait: 55 }) : handed;
  const dir = handed.txt.match(/^Delivering "([^"]+)" into (.+)$/m);
  for (const f of [`${dir?.[1]} – Short.mp4`, `${dir?.[1]} – Short υπότιτλοι.srt`, `Φωνή/${dir?.[1]} – αφήγηση Short.mp3`, 'Φωνή/Κείμενο αφήγησης Short.txt'])
    if (!dir || !fs.existsSync(path.join(dir[2], f))) throw new Error(`deliver did not write "${f}":\n${handed.txt}\n${done.txt}`);
}

// The same story in English: read again sentence by sentence with the original's voice, the same scenes on the new words.
const enScenes = [
  { id: 'hook', lines: ['The rainbow wrasse | changes sex.'], headline: { text: 'It changes sex!' } },
  { id: 'marks', lines: ['It has a black spot and an orange stripe.'], chips: [{ text: 'black spot', at: 'spot', until: 'orange' }, { text: 'orange stripe', at: 'orange' }], rings: [{ at: 'black' }] },
  { id: 'reveal', lines: ['They call it the rainbow wrasse, or julida.'], alt: 'or julida' },
  { id: 'cta', lines: ['Learn more.'], title: 'The Fish', pill: 'Free' },
];
const dry = await call('translate_story', { project: 'Ιστορία γύλου', language: 'en', scenes: enScenes, dryRun: true });
if (!/4 scenes, 4 sentences, 126 characters/.test(dry.txt) || !/Sofia \(as in the original\)/.test(dry.txt) || tts.length) throw new Error(`translate_story dry run unexpected:\n${dry.txt}`);
const short = await call('translate_story', { project: 'Ιστορία γύλου', language: 'en', scenes: enScenes.slice(1), __expectError: true });
if (!/spoken in the original but have no sentences: hook/.test(short.txt)) throw new Error('a scene without sentences should be named');
const en = await call('translate_story', { project: 'Ιστορία γύλου', language: 'en', scenes: enScenes });
if (!/Built "Γύλος – Short \(EN\)"/.test(en.txt) || !/marks [\d.]+–[\d.]+s fish: 1 photo, 2 labels, 1 ring/.test(en.txt) || /Notes:/.test(en.txt)) throw new Error(`translate_story result unexpected:\n${en.txt}`);
if (tts.length !== 4 || tts.some((b) => b.voice !== 'v-sofia' || b.language_code !== 'en' || b.model_id !== 'eleven_v3') || tts[0].text !== 'The rainbow wrasse changes sex.') throw new Error(`voice requests unexpected: ${JSON.stringify(tts)}`);
const enp = await call('get_project', { project: 'Γύλος – Short (EN)' });
for (const want of ['It changes sex!', 'black spot', 'orange stripe', 'Rainbow wrasse', 'or julida', 'Coris julis', 'The Fish', 'Ocean (warm, posidonia+rocks)', '| ring']) if (!enp.txt.includes(want)) throw new Error(`English story lacks "${want}"`);
if (/Αλλάζει φύλο|μαύρη κηλίδα|ιουλίδα/.test(enp.txt)) throw new Error('Greek texts were left in the English story');
const enSub = await call('export_subtitles', { project: 'Γύλος – Short (EN)', format: 'srt', preview: true });
// Burned in: split where the sentence has "|"; the .srt for YouTube: whole sentences from the voice's words.
if (!enp.txt.includes('text="The rainbow wrasse"') || !enp.txt.includes('text="changes sex."')) throw new Error('burned-in English subtitles should break at "|"');
if (!/\nThe rainbow wrasse changes sex\.\n/.test(enSub.txt.replace(/\r/g, '')) || /μαύρη|Ο γύλος/.test(enSub.txt)) throw new Error(`English subtitles unexpected:\n${enSub.txt}`);
const enSheet = await call('render_frames', { project: 'Γύλος – Short (EN)', times: [1, 4], sheet: true });
fs.writeFileSync(path.join(process.env.MONTAZ_TEST_OUT || tmp, 'mcp-english.jpg'), Buffer.from(enSheet.imgs[0].data, 'base64'));

// A cut moved to the end of a sentence, sound that gets quieter under the voice.
await call('create_project', { name: 'Ταξίδι', format: '16:9' });
const tripImp = await call('import_media', { paths: [clip, path.join(tmp, 'nothing-here.mp4')] });
if (!/Imported 1 file\(s\)/.test(tripImp.txt) || !/Not imported: File not found/.test(tripImp.txt)) throw new Error('a missing file should be told, and the rest imported');
const partId = tripImp.txt.match(/- (\S+) \| video/)[1];
const vo = await call('generate_voiceover', { project: 'Ταξίδι', text: 'Πάμε για μπάνιο. Το νερό είναι κρύο.', voiceId: 'test-voice', start: 0 });
const voClip = vo.txt.match(/as clip (\S+) /)[1];
await call('update_clips', { project: 'Ταξίδι', updates: [{ id: voClip, duration: 1.2 }] });
const snappedVo = await call('more', { tool: 'snap_to_speech', args: { project: 'Ταξίδι', ids: [voClip] } });
if (!/1 of 1 clip\(s\) changed/.test(snappedVo.txt) || !/out 1\.2 → 0\.8 \(before "Το νερό/.test(snappedVo.txt)) throw new Error('the cut should go back to the end of the first sentence');
await call('add_clips', { project: 'Ταξίδι', clips: [{ asset: partId, start: 0, volume: 0.3, duck: 0.35 }] });
if (!/duck=0\.35 under speech/.test((await call('get_project', { project: 'Ταξίδι' })).txt)) throw new Error('the project should say the music ducks');
const duckEx = await call('export_video', { project: 'Ταξίδι', quality: 'draft' });
const duckJob = duckEx.txt.match(/jobId "([^"]+)"/);
const duckDone = duckJob ? await call('export_status', { jobId: duckJob[1], wait: 55 }) : duckEx;
if (!/\.mp4/.test(duckDone.txt) || /fail|error/i.test(duckDone.txt)) throw new Error('the export with ducked music should work');

// Colour correction: the same for several clips, a LUT from its path, a field through update_clips, back to the original.
const cubeFile = path.join(tmp, 'look.cube');
fs.writeFileSync(cubeFile, 'LUT_3D_SIZE 2\n0 0 0\n1 0 0\n0 1 0\n1 1 0\n0 0 1\n1 0 1\n0 1 1\n1 1 1\n');
const filmed = (await call('add_clips', { project: 'Ταξίδι', clips: [{ asset: partId, start: 2, grade: { exposure: 0.3 } }, { asset: partId, start: 4 }] })).txt.match(/c\w+(?= \(video\))/g);
const gradedTwo = await call('grade_clips', { project: 'Ταξίδι', ids: filmed, contrast: 0.2, temperature: -0.4, lut: cubeFile, lutAmount: 0.5 });
if (!/"exposure":0\.3,"contrast":0\.2/.test(gradedTwo.txt) || (gradedTwo.txt.match(/"lut":"a/g) || []).length !== 2) throw new Error('both clips should have the correction, the first with its own exposure too');
await call('update_clips', { project: 'Ταξίδι', updates: [{ id: filmed[0], grade: { contrast: null } }] });
if (!/grade=\{exposure:0\.3,temperature:-0\.4/.test((await call('get_project', { project: 'Ταξίδι' })).txt)) throw new Error('one setting should be gone, the rest kept');
await call('render_frames', { project: 'Ταξίδι', times: [2.5, 4.5], sheet: true });
if (!/original colours/.test((await call('grade_clips', { project: 'Ταξίδι', ids: filmed, reset: true })).txt)) throw new Error('reset should bring the original colours back');
const matched = await call('match_color', { project: 'Ταξίδι', ids: filmed });
if (!/Matched 2 clip\(s\) to a common look/.test(matched.txt)) throw new Error('both clips should be matched');
await call('match_color', { project: 'Ταξίδι', ids: [filmed[1]], reference: filmed[0], strength: 0.5 });
// Speed along a clip: slow at one moment, described, refused outside the clip, taken off again.
const slow = await call('speed_ramp', { project: 'Ταξίδι', id: filmed[1], moments: [{ at: 1, speed: 0.25, hold: 0.2, ease: 0.2 }] });
if (!/Longer by 1\.2s; later clips/.test(slow.txt)) throw new Error('the clip should get longer by the slow moment');
if (!/ramp\(source s:speed\)/.test((await call('get_project', { project: 'Ταξίδι' })).txt)) throw new Error('the ramp should be in the project description');
if (!/is not in this clip/.test((await call('speed_ramp', { project: 'Ταξίδι', id: filmed[1], moments: [{ at: 999 }], __expectError: true })).txt)) throw new Error('a moment outside the clip should be an error');
// In-between pictures for it, and back.
const smooth = await call('smooth_motion', { project: 'Ταξίδι', ids: [filmed[1], filmed[0]] });
if (!/smooth, 4 pictures for each/.test(smooth.txt) || !/left as it is, its file has enough/.test(smooth.txt)) throw new Error('only the slow clip should get in-between pictures');
if (!/back on the original file/.test((await call('smooth_motion', { project: 'Ταξίδι', ids: [filmed[1]], mode: 'original' })).txt)) throw new Error('original should bring the file back');
// A still clip keeps its picture; a shaky one gets a steady copy, and goes back.
if (!/left as it is, it hardly shakes/.test((await call('repair_picture', { project: 'Ταξίδι', ids: [filmed[0]], steady: 'medium' })).txt)) throw new Error('a still clip should keep its picture');
const shakyFile = path.join(tmp, 'shaky.mp4');
await run(['-y', '-v', 'error', '-f', 'lavfi', '-t', '1.5', '-i', 'mandelbrot=s=1000x500:maxiter=200:start_scale=0.3:end_scale=0.3:r=30', '-vf', "crop=640:360:x='100+8*sin(n*0.9)':y='60+7*sin(n*0.7+1)',format=yuv420p", shakyFile]);
const shakyAsset = (await call('import_media', { project: 'Ταξίδι', paths: [shakyFile] })).txt.match(/\ba[a-z0-9]{6}\b/)[0];
const shakyId = (await call('add_clips', { project: 'Ταξίδι', clips: [{ asset: shakyAsset, start: 12 }] })).txt.match(/c\w+(?= \(video\))/)[0];
if (!/repaired \(steady light\); shake [\d.]+ → [\d.]+, enlarged by/.test((await call('repair_picture', { project: 'Ταξίδι', ids: [shakyId], steady: 'light' })).txt)) throw new Error('the clip should be made steady');
if (!/back on the original picture/.test((await call('repair_picture', { project: 'Ταξίδι', ids: [shakyId], steady: 'off' })).txt)) throw new Error('off should bring the original picture back');
if (!/one speed/.test((await call('speed_ramp', { project: 'Ταξίδι', id: filmed[1], clear: true })).txt)) throw new Error('clear should bring one speed back');
// Closer at one moment and back, kept through a split, refused outside the clip, taken off again.
const closer = await call('move_picture', { project: 'Ταξίδι', id: filmed[1], moments: [{ at: 1, zoom: 2, x: 0.7, y: 0.4, hold: 0.3, move: 0.4 }] });
if (!/\(1\): x 0\.1, y 0\.7, scale 2;/.test(closer.txt)) throw new Error('the spot should be in the middle at second 1 of the file');
if (!/motion\(source s:x,y,scale\)=/.test((await call('get_project', { project: 'Ταξίδι' })).txt)) throw new Error('the motion should be in the project description');
await call('render_frames', { project: 'Ταξίδι', times: [2.5, 4.5], sheet: true });
if (!/is not in this clip/.test((await call('move_picture', { project: 'Ταξίδι', id: filmed[1], moments: [{ at: 999 }], __expectError: true })).txt)) throw new Error('a zoom outside the clip should be an error');
if (!/no motion/.test((await call('move_picture', { project: 'Ταξίδι', id: filmed[1], clear: true })).txt)) throw new Error('clear should take the motion off');
// Moments: none in a quiet test clip, the beats of a made-up rhythm, and a wrong id.
const rhythm = path.join(tmp, 'rhythm.wav');
await run(['-y', '-v', 'error', '-f', 'lavfi', '-i', "aevalsrc='0.7*sin(2*PI*90*mod(t,0.5))*exp(-18*mod(t,0.5))':d=12", rhythm]);
const rhythmAsset = (await call('import_media', { project: 'Ταξίδι', paths: [rhythm] })).txt.match(/\ba[a-z0-9]{6}\b/)[0];
const beats = await call('find_moments', { project: 'Ταξίδι', ids: [rhythmAsset], kind: 'beats' });
if (!/(119\.\d|120(\.\d)?) beats a minute/.test(beats.txt)) throw new Error('the rhythm has 120 beats a minute');
if (!/none/.test((await call('find_moments', { project: 'Ταξίδι', ids: [filmed[0]], kind: 'bangs' })).txt)) throw new Error('there is no shot in the test clip');
if (!/No clip or file/.test((await call('find_moments', { project: 'Ταξίδι', ids: ['nope'], kind: 'bangs', __expectError: true })).txt)) throw new Error('a wrong id should be an error');
const badGrade = await call('update_clips', { project: 'Ταξίδι', updates: [{ id: filmed[0], grade: { brightnes: 1 } }], __expectError: true });
if (!/Unknown colour setting/.test(badGrade.txt)) throw new Error('a wrong colour setting should be an error');

await client.close();
fake.close();
console.log('\nMCP test finished.');
