// A new video the way the ready commands make one (/hunting and the others): what start_video answers, a folder seen in
// one picture, clips named by their numbers, the check, every shot in one picture, the draft and a look at the finished
// file, and a taste that is remembered for the next video. Over stdio, as an AI app does it, in a throwaway folder.
//   npm run build && node test/newvideo.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const root = path.resolve(import.meta.dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'montaz-new-'));
const env = { ...process.env, MONTAZ_HOME: path.join(tmp, 'home'), MONTAZ_WORKSPACE: path.join(tmp, 'ws') };
Object.assign(process.env, { MONTAZ_HOME: env.MONTAZ_HOME, MONTAZ_WORKSPACE: env.MONTAZ_WORKSPACE });
const { run } = await import('../core/media.mjs');
const kinds = await import('../core/kinds.mjs');
const ok = (m) => console.log(`ok  ${m}`);

// Four recordings of different length and look, and a copy of one of them under another name.
const folder = path.join(tmp, 'Κυνήγι 2025');
fs.mkdirSync(folder);
const shoot = (name, video, when, seconds = 8) => run(['-y', '-f', 'lavfi', '-i', `${video}=size=1280x720:rate=30`, '-f', 'lavfi', '-i', `sine=frequency=300:duration=${seconds}`, '-c:v', 'libx264', '-preset', 'veryfast', '-g', '30', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-t', String(seconds), '-metadata', `creation_time=${when}T08:00:00Z`, path.join(folder, name)]);
await Promise.all([
  shoot('DJI_0001.mp4', 'testsrc2', '2025-10-04'),
  shoot('DJI_0002.mp4', 'mandelbrot', '2025-10-05', 10),
  shoot('DJI_0003.mp4', 'smptehdbars', '2025-11-01'),
  shoot('DJI_0004.mp4', 'testsrc', '2025-11-02', 6),
]);
fs.copyFileSync(path.join(folder, 'DJI_0001.mp4'), path.join(folder, 'copy of 1.mp4'));
const quiet = path.join(tmp, 'Scope');
fs.mkdirSync(quiet);
await run(['-y', '-i', path.join(folder, 'DJI_0004.mp4'), '-an', '-c:v', 'copy', path.join(quiet, 'silent.mp4')]);

const packaged = process.env.MONTAZ_TEST_APP;
const server = packaged
  ? { command: packaged, args: [path.join(path.dirname(packaged), process.platform === 'darwin' ? '../Resources/app' : 'resources/app', 'mcp', 'server.mjs')], env: { ...env, ELECTRON_RUN_AS_NODE: '1' } }
  : { command: process.execPath, args: [path.join(root, 'mcp', 'server.mjs')], env };
const client = new Client({ name: 'codex-mcp-client', version: '1' });
await client.connect(new StdioClientTransport(server));
const listed = new Set((await client.listTools()).tools.map((t) => t.name));
const call = async (name, args = {}) => {
  const r = await client.callTool(listed.has(name) ? { name, arguments: args } : { name: 'more', arguments: { tool: name, args } }, undefined, { timeout: 180000 });
  const txt = r.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
  if (r.isError) throw new Error(`${name}: ${txt}`);
  return { txt, imgs: r.content.filter((c) => c.type === 'image') };
};

// Beginning: the kind from the person's words, the computer, the folder.
const begun = await call('start_video', { kind: 'κυνήγι', footage: [`${folder} γύρω στα 3 λεπτά`] });
assert.match(begun.txt, /^Hunting\.[\s\S]*Settle first[\s\S]*How to go about it[\s\S]*This computer\n.*cores[\s\S]*Their footage/);
assert.match(begun.txt, /survey_footage \{"folder"/);
assert.match(begun.txt, /4 videos[\s\S]*copies of the same recording: A\d = A\d/);
assert.match(begun.txt, /likes: nothing is known yet[\s\S]*Behind the folder they wrote "γύρω στα 3 λεπτά": that is their wish[\s\S]*All landscape: a 16:9 project/);
assert.match(begun.txt, /\nSound: Keep the bell/);
const mute = await call('start_video', { kind: 'hunting', footage: [quiet] });
assert.match(mute.txt, /\nSound: their files have none[\s\S]*NO SOUND in any of these files/);
ok('start_video: the kind, the way, the computer and the folder in one answer; a wish written behind the folder; files without sound');

// Every file in one picture, the copy left out.
const seen = await call('survey_footage', { folder });
assert.equal(seen.imgs.length, 1);
assert.ok(seen.imgs[0].data.length > 20000);
assert.match(seen.txt, /A\d+[\s\S]*DJI_0001\.mp4/);
assert.doesNotMatch(seen.txt, /copy of 1/);
const numberOf = Object.fromEntries([...seen.txt.matchAll(/(A\d+)\b[^\n]*?(DJI_000\d)\.mp4/g)].map((x) => [x[2], x[1]]));
assert.equal(Object.keys(numberOf).length, 4, seen.txt);
const close = await call('survey_footage', { closer: [numberOf.DJI_0002] });
assert.equal(close.imgs.length, 1);
const beside = await call('survey_footage', { closer: [...Object.values(numberOf), 'A999'] });
assert.equal(beside.imgs.length, 1);
assert.match(beside.txt, /DJI_0001\.mp4\n[\s\S]*DJI_0004\.mp4\nA999: There is no file A999/);
ok('survey_footage: the whole folder in one picture, one file closer, four side by side');

// The film, from the numbers of the survey. A hole is left in it on purpose.
await call('create_project', { name: 'Κυνήγι', format: '16:9' });
const added = await call('add_clips', { clips: [
  { asset: numberOf.DJI_0001, start: 0, in: 1, duration: 4 },
  { asset: numberOf.DJI_0002, start: 4, in: 2, duration: 4, transition: 'crossfade' },
  { asset: numberOf.DJI_0003, start: 9, in: 0, duration: 3 },
  { type: 'text', text: 'Κυνήγι 2025', preset: 'title', start: 0.5, duration: 2.5 },
] });
assert.match(added.txt, new RegExp(`\\(video\\) 0→4s ${numberOf.DJI_0001} from 1\n[\\s\\S]*\\(text\\) 0.5→3s "Κυνήγι 2025"`));
// The numbers of the survey go on being names of the files; of one that is not in the project the way in is told.
assert.match((await call('look_at_media', { asset: numberOf.DJI_0001.toLowerCase(), frames: 4 })).txt, /DJI_0001/);
assert.match((await call('find_moments', { ids: [numberOf.DJI_0002], kind: 'bangs' })).txt, /DJI_0002/);
await assert.rejects(call('look_at_media', { asset: numberOf.DJI_0004 }), /A\d is a file of survey_footage that is not in this project yet: import_media takes the number/);
await assert.rejects(call('look_at_media', { asset: 'A77' }), /Unknown asset "A77"\.$/);
const checked = await call('check_video');
assert.match(checked.txt, /Put right \(1\)[\s\S]*nothing on the screen until 0:09/);
const project = (await call('get_project')).txt;
const clipOf = (n) => new RegExp(`- (\\w+) \\| video \\|[^\\n]*asset=${numberOf[n]}\\b`).exec(project)?.[1];
assert.match(project, new RegExp(`Footage on the timeline \\(number, seconds\\): ${numberOf.DJI_0001} 8[\\d.]*, `));
const clip = clipOf('DJI_0003');
// Another order and back: the others make room, and what lies on other tracks is told.
const moved = await call('update_clips', { updates: [{ id: clip, before: clipOf('DJI_0001') }] });
assert.match(moved.txt, /\(video\) 0→3s A\d from 0\nThe other clips of V1 moved as well.* Not moved: later clips on V2 \(1\)/);
await call('update_clips', { updates: [{ id: clip, before: 'end' }] });
const placed = await call('update_clips', { updates: [{ id: clip, start: 9 }] });
assert.match(placed.txt, /9→12s/);
assert.match((await call('check_video')).txt, /nothing on the screen until 0:09/);
await call('update_clips', { updates: [{ id: clip, start: 8 }] });
assert.match((await call('check_video')).txt, /nothing wrong found/);
ok('check_video: the hole is found, and gone when it is filled');

const shots = await call('render_frames', { times: 'shots' });
assert.equal(shots.imgs.length, 1);
assert.match(shots.txt, /1[\s\S]*DJI_0001[\s\S]*2[\s\S]*DJI_0002[\s\S]*3[\s\S]*DJI_0003/);
const cuts = await call('render_frames', { times: 'cuts' });
assert.equal(cuts.imgs.length, 1);
assert.match(cuts.txt, /how it begins[\s\S]*1[\s\S]*DJI_0001[\s\S]*3[\s\S]*DJI_0003/);
if (process.env.MONTAZ_TEST_OUT) fs.writeFileSync(path.join(process.env.MONTAZ_TEST_OUT, 'cuts.jpg'), Buffer.from(cuts.imgs[0].data, 'base64'));
const ten = await call('render_frames', { times: Array.from({ length: 14 }, (_, i) => 0.1 + i * 0.7) });
assert.equal(ten.imgs.length, 2);
assert.match(ten.txt, /^At 0\.1, 0\.8, 1\.5, [\d., ]+ s \(written over each\):\nAt 8\.5, 9\.2 s/);
ok('render_frames: every shot of the film in one picture; many moments in sheets');

// The draft, looked at by itself when it is ready.
let out = await call('export_video', { quality: 'draft' });
for (let i = 0; i < 40 && /jobId "/.test(out.txt); i++) out = await call('export_status', { jobId: /jobId "([^"]+)"/.exec(out.txt)[1], wait: 50 });
assert.match(out.txt, /Export finished: .+\.mp4/);
assert.match(out.txt, /The finished file is in order: 0:11/);
ok('export_video: the draft, and a look at the finished file');
// Exported again to the same file, now without sound: what is told is about the new one.
const film = /Export finished: (.+\.mp4)/.exec(out.txt)[1];
await call('update_clips', { updates: ['DJI_0001', 'DJI_0002', 'DJI_0003'].map((n) => ({ id: clipOf(n), muted: true })) });
let again = await call('export_video', { quality: 'draft', output: film });
for (let i = 0; i < 40 && /jobId "/.test(again.txt); i++) again = await call('export_status', { jobId: /jobId "([^"]+)"/.exec(again.txt)[1], wait: 50 });
assert.match(again.txt, /Export finished[\s\S]*NO SOUND/);
ok('exported again to the same file: it is looked at again');

// More shots than one picture holds: the next answer goes on with the ones that are left.
await call('create_project', { name: 'Πολλά πλάνα', format: '16:9' });
await call('add_clips', { clips: Array.from({ length: 50 }, (_, i) => ({ asset: numberOf[i % 2 ? 'DJI_0001' : 'DJI_0002'], start: i * 0.7, in: (i % 5) + 0.1, duration: 0.7 })) });
const most = await call('render_frames', { times: 'shots' });
const goOn = /The first 48 of 50 shots; the rest: from (\d+(?:\.\d+)?)/.exec(most.txt);
assert.ok(goOn, most.txt);
const rest = await call('render_frames', { times: 'shots', from: +goOn[1] });
assert.match(rest.txt, /^2 shots of [\s\S]*\n1 33\.6 [\s\S]*\n2 34\.3 /);
ok('a film of 50 shots: 48, and then the last two');

// What is learned stays for the next video of the kind, on this computer.
await call('remember', { kind: 'hunting', note: 'Πιο αργές μεταβάσεις' });
assert.match((await call('start_video', { kind: 'hunting' })).txt, /What this person likes[\s\S]*Πιο αργές μεταβάσεις/);
assert.equal(kinds.notesOf('hunting'), '- Πιο αργές μεταβάσεις');

// Prepared in the window: start_video without a word knows it; /hunting without a folder too; another kind does not.
kinds.saveRequest({ kind: 'hunting', footage: [folder], wishes: 'Διάρκεια: Γύρω στα 3 λεπτά' });
for (const args of [{}, { kind: 'hunting' }]) assert.match((await call('start_video', args)).txt, /^Hunting\.[\s\S]*prepared this in the Montaz window[\s\S]*3 λεπτά[\s\S]*DJI|recordings|videos/);
assert.doesNotMatch((await call('start_video', { kind: 'family' })).txt, /prepared this/);
ok('a taste is remembered; a video prepared in the window is known');

// The same as ready requests, for AI apps that show them; and the guides.
const { prompts } = await client.listPrompts();
assert.ok(prompts.length >= 10 && prompts.some((p) => p.name === 'family'));
const asked = await client.getPrompt({ name: 'hunting', arguments: { footage: folder } });
assert.ok(asked.messages[0].content.text.includes(folder));
for (const about of ['speech', 'effects', 'graphics', 'narration', 'stories', 'formats']) assert.match((await call('guide', { about })).txt, /^# /);
ok('ready requests and guides');

await client.close();
fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
console.log('\nnew video: all good');
