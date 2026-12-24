// The ready commands: the kinds of video and what they know, a person's own notes, the folder made ready for Claude and
// ChatGPT, the links that open them, and that nothing of anybody's is in the texts that everybody gets.
//   node test/kinds.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'montaz-kinds-'));
process.env.MONTAZ_HOME = path.join(tmp, 'home');
const { HOW, KINDS, findKind, guideOf } = await import('../shared/kinds.js');
const kinds = await import('../core/kinds.mjs');
const { MARK, appLink, isAppLink, codexConfig, commandFiles, commands, isReady, keepReady, makeReady } = await import('../core/assistants.mjs');
const { CHOICES, orderOf, pointerOf, wishesOf } = await import('../shared/request.js');
const root = path.resolve(import.meta.dirname, '..');
const ok = (m) => console.log(`ok  ${m}`);

// Every kind says everything, briefly enough to be read at the start of each video.
for (const k of KINDS) {
  for (const part of ['id', 'icon', 'look', 'leave', 'build', 'pace', 'picture', 'sound', 'check', 'care']) assert.ok(k[part]?.length > 1, `${k.id}: ${part}`);
  for (const both of ['name', 'film', 'what']) for (const lang of ['en', 'el']) assert.ok(k[both][lang]?.length > 1, `${k.id}: ${both}.${lang}`);
  assert.ok(k.ask.length >= 2 && k.say.length >= 3, k.id);
  assert.match(k.id, /^[a-z]+$/);
  assert.ok(guideOf(k).length < 3400, `${k.id} is told in ${guideOf(k).length} characters`);
}
assert.ok(HOW.join('\n').length < 2000);
ok(`${KINDS.length} kinds, each with its whole guide`);

// The words people use, in English and in Greek, with and without accents.
for (const [words, id] of [
  ['hunting', 'hunting'], ['Κυνήγι', 'hunting'], ['βίντεο κυνηγιού με τον σκύλο', 'hunting'], ['our woodcock hunt last week', 'hunting'],
  ['family', 'family'], ['ΟΙΚΟΓΕΝΕΙΑ', 'family'], ['τα παιδιά στον κήπο', 'family'], ['οι διακοπές μας', 'travel'], ['ταξιδι στην Ιταλια', 'travel'],
  ['η βάφτιση', 'event'], ['the wedding of my sister', 'event'], ['ski', 'action'], ['skin care', null], ['ψαροντούφεκο', 'fishing'], ['ένα short με αφήγηση', 'short'],
  ['a short ad for my shop', 'ad'], ['διαφήμιση για το μαγαζί', 'ad'], ['παλιές φωτογραφίες', 'photos'], ['συνέντευξη', 'talking'], ['', null], ['something else entirely', null],
]) assert.equal(findKind(words)?.id ?? null, id, `"${words}"`);
ok('the kind is found from the words people use');

// Notes stay on the computer, in ~/.montaz, are told with the kind, and are not written twice.
kinds.addNote('hunting', 'Όχι πολλά μικρά πουλιά στη σειρά');
kinds.addNote('hunting', '- όχι πολλά μικρά πουλια στη σειρα');
kinds.addNote(kinds.ALL, 'Never bouncy music');
assert.equal(kinds.notesOf('hunting').split('\n').length, 1);
const brief = kinds.briefOf(kinds.whichKind('κυνήγι'));
assert.match(brief, /What this person likes[\s\S]*Never bouncy music[\s\S]*μικρά πουλιά/);
assert.doesNotMatch(kinds.briefOf(kinds.whichKind('family')), /μικρά πουλιά/);
assert.ok(fs.existsSync(path.join(process.env.MONTAZ_HOME, 'kinds', 'hunting.md')));
const mine = kinds.newKind('Μελίσσια', 'Close-ups of the bees');
assert.equal(kinds.whichKind('βίντεο με τα μελισσια').id, mine);
assert.match(kinds.kindList(), /Μελίσσια/);
assert.throws(() => kinds.newKind('Κυνήγι'), /has that kind already/);
assert.throws(() => kinds.setNotes('../config', 'x'), /not a kind/);
assert.throws(() => kinds.setNotes('family', 'x'.repeat(7000)), /characters/);
kinds.removeKind(mine);
assert.throws(() => kinds.removeKind('hunting'), /your own/);
ok('own notes and own kinds');

// A video prepared in the window: what was chosen, in words; what was left alone is not mentioned.
for (const c of CHOICES) assert.equal(c.options[0].id, '');
const r = { kind: 'hunting', footage: [path.join(tmp, 'Κυνήγι 2025')], length: '5', music: '', audience: 'public', format: '', wishes: 'Βάλε και τις αστοχίες' };
assert.equal(wishesOf(r, 'el'), 'Διάρκεια: Γύρω στα 5 λεπτά\nΓια: Δημοσίευση (YouTube, social media)\nΒάλε και τις αστοχίες');
assert.match(orderOf(r, 'el'), /φτιάξε μου ένα βίντεο κυνηγιού[\s\S]*start_video[\s\S]*Κυνήγι 2025[\s\S]*αστοχίες/);
assert.match(orderOf({ kind: 'family' }, 'en'), /make me a family video/);
kinds.saveRequest({ ...r, wishes: wishesOf(r, 'el') });
assert.deepEqual(kinds.readRequest().footage, r.footage);
fs.writeFileSync(path.join(process.env.MONTAZ_HOME, 'request.json'), JSON.stringify({ ...kinds.readRequest(), time: Date.now() - 30 * 36e5 }));
assert.equal(kinds.readRequest(), null);
ok('a video prepared in the window, forgotten after a day');

// The links: short enough for Windows, everything in them encoded, only these two apps.
for (const app of ['claude', 'chatgpt']) {
  const link = appLink(app, { message: pointerOf({ kind: 'talking' }, 'el'), folder: 'C:\\Users\\Όνομα Επώνυμο\\Montaz & more' });
  assert.ok(link.length < 2000, `${link.length}`);
  assert.match(link, /^[\x21-\x7e]+$/);
  assert.equal(link.split('&').length, 2);
}
assert.match(appLink('claude', { message: 'a', folder: 'b' }), /^claude:\/\/code\/new\?q=a&folder=b$/);
assert.match(appLink('chatgpt', { message: 'a', folder: 'b' }), /^codex:\/\/new\?prompt=a&path=b$/);
assert.throws(() => appLink('file', { message: 'a', folder: 'b' }));
assert.throws(() => appLink('claude', { message: 'x'.repeat(3000), folder: 'b' }), /too long/);
ok('the links that open Claude and ChatGPT');

// The folder: everything is written once, what somebody else wrote stays, what is left over from an older version goes.
const dir = path.join(tmp, 'Montaz');
fs.mkdirSync(path.join(dir, '.agents', 'skills', 'old-video'), { recursive: true });
fs.writeFileSync(path.join(dir, '.agents', 'skills', 'old-video', 'SKILL.md'), `<!-- ${MARK} -->`);
fs.mkdirSync(path.join(dir, '.claude', 'skills', 'mine'), { recursive: true });
fs.writeFileSync(path.join(dir, '.claude', 'skills', 'mine', 'SKILL.md'), 'my own');
fs.writeFileSync(path.join(dir, 'AGENTS.md'), 'my own words');
fs.writeFileSync(path.join(dir, '.mcp.json'), JSON.stringify({ mcpServers: { other: { command: 'x' } }, more: 1 }));
const mcp = { command: 'C:\\Program Files\\Montaz\\Montaz.exe', args: ['C:\\Program Files\\Montaz\\resources\\app\\mcp\\server.mjs'], env: { ELECTRON_RUN_AS_NODE: '1' } };
assert.equal(isReady(dir), false);
keepReady(dir, mcp);
assert.equal(fs.existsSync(path.join(dir, 'CLAUDE.md')), false, 'a folder nobody made ready is left alone');
const first = makeReady(dir, mcp);
assert.deepEqual(first.kept, ['AGENTS.md']);
assert.equal(first.written.length, commandFiles().length + 3);
assert.deepEqual(makeReady(dir, mcp), { written: [], kept: ['AGENTS.md'] });
assert.equal(isReady(dir), true);
assert.equal(fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8'), 'my own words');
assert.equal(fs.readFileSync(path.join(dir, '.claude', 'skills', 'mine', 'SKILL.md'), 'utf8'), 'my own');
assert.equal(fs.existsSync(path.join(dir, '.agents', 'skills', 'old-video')), false);
const json = JSON.parse(fs.readFileSync(path.join(dir, '.mcp.json'), 'utf8'));
assert.deepEqual(json, { mcpServers: { other: { command: 'x' }, montaz: mcp }, more: 1 });
keepReady(dir, { ...mcp, command: 'D:\\Montaz\\Montaz.exe' });
assert.equal(JSON.parse(fs.readFileSync(path.join(dir, '.mcp.json'), 'utf8')).mcpServers.montaz.command, 'D:\\Montaz\\Montaz.exe', 'the program moved');
fs.writeFileSync(path.join(dir, '.mcp.json'), '{ broken');
assert.deepEqual(makeReady(dir, mcp).kept, ['AGENTS.md', '.mcp.json']);
assert.equal(fs.readFileSync(path.join(dir, '.mcp.json'), 'utf8'), '{ broken');
assert.match(codexConfig(mcp), /^\[mcp_servers\.montaz\]\ncommand = "C:\\\\Program Files\\\\Montaz\\\\Montaz\.exe"$/m);
assert.match(codexConfig(mcp), /\[mcp_servers\.montaz\.env\]\nELECTRON_RUN_AS_NODE = "1"/);
ok('the projects\' folder made ready for both apps, without touching what is there');

// The heads of the command files are what the apps read: a name like its folder, one line each.
for (const { file, text } of commandFiles()) {
  const name = file.split('/').at(-2);
  const head = /^---\n([\s\S]*?)\n---\n/.exec(text)?.[1].split('\n');
  assert.equal(head[0], `name: ${name}`);
  assert.match(name, /^[a-z-]{2,40}$/);
  for (const line of head.slice(1)) assert.ok(typeof JSON.parse(line.slice(line.indexOf(':') + 1)) === 'string' && line.length < 420, line);
  assert.equal(text.includes('$ARGUMENTS'), file.startsWith('.claude') && name !== 'montaz-editor', file);
}
assert.equal(new Set(commands('chatgpt').map((c) => c.name)).size, KINDS.length + 2);
ok('the command files');

// The repository has what the program writes: otherwise run "npm run skills".
for (const { file, text } of commandFiles()) assert.equal(fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n'), text, `${file} is out of date: npm run skills`);
ok('the commands in the repository are up to date');

// Everybody gets these texts: no addresses of people, no folders of anybody's computer, no keys.
const all = [...KINDS.map(guideOf), ...HOW, ...commandFiles().map((f) => f.text), ...fs.readdirSync(path.join(root, 'mcp', 'guides')).map((f) => fs.readFileSync(path.join(root, 'mcp', 'guides', f), 'utf8'))].join('\n');
for (const [what, re] of [['a mail address', /[\w.+-]+@[\w-]+\.\w+/], ['a folder of a user', /[A-Z]:\\+Users\\+|\/Users\/\w|\/home\/\w/i], ['a key', /\bsk[-_][A-Za-z0-9]{12}/], ['a telephone number', /\+?\d{10,}/]]) assert.doesNotMatch(all, re, what);
ok('nothing of anybody\'s in the texts that everybody gets');

// The window where a video is ordered: the same things over the local server, with stand-ins for the desktop app.
process.env.MONTAZ_WORKSPACE = path.join(tmp, 'My videos');
fs.mkdirSync(process.env.MONTAZ_WORKSPACE);
const { startServer } = await import('../server/index.mjs');
const { run } = await import('../core/media.mjs');
const { readRequest } = await import('../core/kinds.mjs');
const opened = [];
const srv = await startServer({ token: 't', native: { assistants: async () => ({ claude: true, chatgpt: false }), openAssistant: async ({ link }) => opened.push(link) } });
const ask = async (method, at, body, s = srv) => {
  const r = await fetch(`${s.origin}/api/${at}`, { method, headers: { 'x-montaz-token': 't', 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  return { status: r.status, ...(await r.json()) };
};
const listed = (await ask('GET', 'kinds')).kinds;
assert.deepEqual(listed.filter((k) => !k.own).map((k) => k.id), KINDS.map((k) => k.id));
assert.ok(listed.every((k) => k.icon && k.name.en && k.name.el));
await ask('PUT', 'kinds/hunting', { notes: 'Few titles.' });
const bees = (await ask('POST', 'kinds', { name: 'Beehives', notes: 'Close to the bees.' })).id;
let kindsNow = (await ask('GET', 'kinds')).kinds;
assert.equal(kindsNow.find((k) => k.id === 'hunting').notes, 'Few titles.');
assert.deepEqual([kindsNow.at(-1).id, kindsNow.at(-1).own, kindsNow.at(-1).notes], [bees, true, 'Close to the bees.']);
await ask('DELETE', `kinds/${bees}`);
kindsNow = (await ask('GET', 'kinds')).kinds;
assert.equal(kindsNow.some((k) => k.own), false);
assert.ok((await ask('DELETE', 'kinds/hunting')).error, 'a kind of Montaz stays');

const footage = path.join(tmp, 'Out there');
fs.mkdirSync(footage);
await run(['-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=25', '-t', '2', '-pix_fmt', 'yuv420p', path.join(footage, 'a.mp4')]);
fs.copyFileSync(path.join(footage, 'a.mp4'), path.join(footage, 'a (1).mp4'));
const facts = await ask('POST', 'footage', { path: footage });
assert.deepEqual([facts.videos, facts.photos, facts.copies, facts.seconds], [1, 0, 1, 2], JSON.stringify(facts));
assert.equal((await ask('DELETE', 'footage')).status, 200);
for (const wrong of ['', 'here', path.join(tmp, 'nowhere')]) assert.equal((await ask('POST', 'footage', { path: wrong })).status, 400);

const how = await ask('GET', 'assistants');
assert.deepEqual(how.apps, { claude: true, chatgpt: false });
assert.equal(how.folder, process.env.MONTAZ_WORKSPACE);
assert.match(how.codex, /^\[mcp_servers\.montaz\]/);
assert.match(how.claudeCommand, /^claude mcp add --scope user montaz -- node .*server\.mjs"?$/);
assert.ok((await ask('POST', 'assistants/open', { app: 'notepad' })).error);
assert.equal(isReady(how.folder), false, 'nothing is written for an app Montaz does not know');
assert.equal((await ask('POST', 'assistants/open', { app: 'chatgpt', lang: 'el', request: { kind: 'hunting', footage: [footage], length: '5', wishes: 'Πρώτα ο σκύλος' } })).status, 200);
const link = new URL(opened[0]);
assert.equal(link.searchParams.get('path'), how.folder);
assert.match(link.searchParams.get('prompt'), /βίντεο κυνηγιού.*start_video/);
assert.equal(isReady(how.folder), true);
const kept = readRequest();
assert.deepEqual([kept.kind, kept.footage, kept.wishes], ['hunting', [footage], 'Διάρκεια: Γύρω στα 5 λεπτά\nΠρώτα ο σκύλος']);
await ask('POST', 'assistants/open', { app: 'claude', lang: 'en' });
assert.match(new URL(opened[1]).searchParams.get('q'), /Montaz projects/);
assert.ok(opened.length === 2 && opened.every(isAppLink));
for (const no of ['https://example.com', 'claude://settings', 'claude://code/new', 'codex://settings', 'file:///C:/x.exe', 'claude://code/new?q=a b', 'x claude://code/new?q=a']) assert.equal(isAppLink(no), false, no);
srv.close();

const web = await startServer({ token: 't' }); // in a browser nothing can be opened: the message is copied
assert.equal((await ask('GET', 'assistants', null, web)).apps, null);
assert.equal((await ask('POST', 'assistants/open', { app: 'claude' }, web)).status, 404);
web.close();
ok('the window: kinds and notes, a folder in numbers, Claude or ChatGPT opened with the order kept');

fs.rmSync(tmp, { recursive: true, force: true });
console.log('\nkinds: all good');
