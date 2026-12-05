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
await client.close();
console.log('\nMCP test finished.');
