// Talks to the MCP server the way Claude does (stdio), in a throwaway workspace.
// Run: npm run build && node test/mcp.mjs
import fs from 'node:fs';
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

const client = new Client({ name: 'montaz-test', version: '1' });
// MONTAZ_TEST_APP=<path to an installed or unpacked Montaz.exe / Montaz.app/Contents/MacOS/Montaz> runs the
// MCP server the way a packaged install does (the app's own runtime in Node mode), instead of this checkout.
const packaged = process.env.MONTAZ_TEST_APP;
const server = packaged
  ? { command: packaged, args: [path.join(path.dirname(packaged), process.platform === 'darwin' ? '../Resources/app' : 'resources/app', 'mcp', 'server.mjs')], env: { ...env, ELECTRON_RUN_AS_NODE: '1' } }
  : { command: process.execPath, args: [path.join(root, 'mcp', 'server.mjs')], env };
if (packaged) console.log('Testing the packaged app:', server.command);
await client.connect(new StdioClientTransport(server));
const call = async (name, args = {}) => {
  const r = await client.callTool({ name, arguments: args });
  const txt = r.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
  const imgs = r.content.filter((c) => c.type === 'image');
  console.log(`\n> ${name}${r.isError ? '  [ERROR]' : ''}\n${txt.split('\n').slice(0, 14).join('\n')}${imgs.length ? `\n[${imgs.length} image(s), ${imgs.map((i) => Math.round(i.data.length * 0.75 / 1024) + ' KB').join(', ')}]` : ''}`);
  if (r.isError && !args.__expectError) throw new Error(txt);
  return { txt, imgs };
};

const tools = await client.listTools();
console.log(`${tools.tools.length} tools: ${tools.tools.map((t) => t.name).join(', ')}`);
await call('create_project', { name: 'Ψάρια της Μεσογείου', format: '9:16' });
const imp = await call('import_media', { paths: [clip] });
const asset = imp.txt.match(/- (a\w+) \|/)[1];
await call('look_at_media', { asset, frames: 4 });
await call('add_clips', { clips: [{ asset, duration: 5, motion: { from: { scale: 1 }, to: { scale: 1.2 } } }, { type: 'text', text: 'Ο Ροφός', preset: 'title', start: 0.3, duration: 2.5, y: 0.2, anim: 'pop' }, { type: 'graphic', start: 2, duration: 3, html: '<div style="position:absolute;left:6vw;bottom:22vh;font:700 5vw system-ui;color:#fff;background:#0e7490;padding:2vw 4vw;border-radius:2vw;animation:a .5s both"><style>@keyframes a{from{opacity:0;transform:translateY(40px)}}</style>Epinephelus marginatus</div>' }] });
await call('remove_silences', {});
const proj = await call('get_project');
const textId = proj.txt.match(/- (t\w+) \| text/)[1];
const pid = proj.txt.match(/\(id: ([^)]+)\)/)[1];
await call('update_clips', { updates: [{ id: textId, style: { color: '#ffd60a' }, y: 0.25 }] });
await call('set_captions', { enabled: true, preset: 'karaoke' });
await call('get_transcript');
const fr = await call('render_frames', { times: [1, 2.8] });
fs.writeFileSync(path.join(process.env.MONTAZ_TEST_OUT || tmp, 'mcp-frame.jpg'), Buffer.from(fr.imgs[1].data, 'base64'));
await call('list_voices', { __expectError: true }).catch(() => {});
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
const matDir = path.join(tmp, 'Ψάρια Μεσογείου'.normalize('NFD'), 'Γύλος'.normalize('NFD'));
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
const typed = path.join(tmp, 'Ψάρια Μεσογείου', 'Γύλος'); // NFC, as typed
const found = await call('find_material', { folder: path.join(tmp, 'Ψάρια Μεσογείου'), match: 'γύλος' });
if (!found.txt.includes('Γύλος – Short υπότιτλοι.srt') || !found.txt.includes('gylos-2.png')) throw new Error('find_material did not list the NFD-named material');
const read = await call('read_subtitles', { path: path.join(typed, 'Γύλος – Short υπότιτλοι.srt') });
if (!read.txt.includes('2.2–4.6s  Είναι πολύχρωμος')) throw new Error('read_subtitles did not give times and text');
await call('save_look', { name: 'Ψάρια', base: 'sea', brand: 'Τα Ψάρια της Μεσογείου', endCard: { title: 'Τα Ψάρια της Μεσογείου', pill: 'Δωρεάν εφαρμογή', url: 'example.org' } });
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
for (const want of ['Τα Ψάρια της Μεσογείου', 'Το πιο πολύχρωμο ψάρι;', 'πολύχρωμος', 'Coris julis', 'Δωρεάν εφαρμογή', 'Μάθε κι άλλα στην εφαρμογή.']) if (!gp.txt.includes(want)) throw new Error(`built project lacks "${want}"`);
const gf = await call('render_frames', { project: 'Γύλος – Short', times: [1, 3, 5.5, 8] });
gf.imgs.forEach((im, i) => fs.writeFileSync(path.join(process.env.MONTAZ_TEST_OUT || tmp, `mcp-narrated-${i}.jpg`), Buffer.from(im.data, 'base64')));
await call('make_narrated_video', { look: 'nope', name: 'x', narration: voiceFile, photos: [voiceFile], __expectError: true }).catch(() => {});

await client.close();
console.log('\nMCP test finished.');
