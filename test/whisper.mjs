// Free transcription on this computer (core/whisper.mjs), with no download: a stand-in for whisper.cpp, a made-up
// model file and a local server for the downloader (checksum, cut-short files). Run: node test/whisper.mjs
// MONTAZ_WHISPER_REAL=1 also runs the real program and model if they are already installed in ~/.montaz/whisper.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const realHome = path.join(os.homedir(), '.montaz');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'montaz-whisper-'));
process.env.MONTAZ_HOME = path.join(tmp, 'home');
process.env.MONTAZ_WORKSPACE = path.join(tmp, 'workspace');
delete process.env.ELEVENLABS_API_KEY;

const ok = (cond, msg) => {
  if (!cond) throw new Error('FAILED: ' + msg);
  console.log('  ok  ' + msg);
};
const rejects = async (fn, re, msg) => {
  let err = '';
  try {
    await fn();
  } catch (e) {
    err = e.message;
  }
  ok(re.test(err), `${msg} (${err || 'no error'})`);
};

const whisper = await import('../core/whisper.mjs');
const { writeConfig } = await import('../core/config.mjs');
const store = await import('../core/project.mjs');
const media = await import('../core/media.mjs');

console.log('1. the downloader');
const payload = crypto.randomBytes(300000);
const sha = crypto.createHash('sha256').update(payload).digest('hex');
const server = http.createServer((req, res) => {
  if (req.url === '/file') return res.writeHead(200, { 'content-length': payload.length }).end(payload);
  if (req.url === '/redirect') return res.writeHead(302, { location: '/file' }).end();
  if (req.url === '/short') return res.writeHead(200).end(payload.subarray(0, 1000));
  res.writeHead(404).end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const dl = path.join(tmp, 'dl');
const good = await whisper.download(`${base}/redirect`, path.join(dl, 'good.bin'), { sha256: sha, size: payload.length });
ok(fs.readFileSync(good).equals(payload), 'a file is downloaded through a redirect and its checksum matches');
await rejects(() => whisper.download(`${base}/file`, path.join(dl, 'bad.bin'), { sha256: '0'.repeat(64) }), /checksum mismatch/, 'a file with the wrong checksum is refused');
ok(!fs.existsSync(path.join(dl, 'bad.bin')), 'and it is not kept');
await rejects(() => whisper.download(`${base}/short`, path.join(dl, 'short.bin'), { size: payload.length }), /cut short/, 'a download that stops early is refused');
await rejects(() => whisper.download(`${base}/missing`, path.join(dl, 'none.bin'), {}), /HTTP 404/, 'a missing file says so');
ok(fs.readdirSync(dl).every((f) => !f.endsWith('.part')), 'no half-downloaded files are left behind');
server.close();

console.log('2. reading whisper.cpp output');
const seg = (from, to, text) => ({ offsets: { from, to }, text });
const words = whisper.wordsFromWhisper({ transcription: [seg(0, 400, ' Καλημέρα'), seg(400, 450, ','), seg(500, 900, ' ψάρια'), seg(950, 1200, ' [Music]'), seg(1200, 1800, ' της Μεσογείου'), seg(1800, 1850, '.')] });
ok(words.map((w) => w.text).join(' ') === 'Καλημέρα, ψάρια της Μεσογείου.', `words and punctuation: ${words.map((w) => w.text).join(' | ')}`);
ok(words[0].start === 0 && words[0].end === 0.5 && words[1].start === 0.5, 'word times in seconds; words that run together touch');
ok(words[2].start === 1.2 && words[3].end === 1.8 && words[2].end < words[3].start + 0.001, 'two words in one piece share its time');
// With -dtw each token has a time of its own (hundredths of a second): it wins over the segment's.
const tok = (text, t_dtw) => ({ text, t_dtw });
const dtw = whisper.wordsFromWhisper({ transcription: [
  { offsets: { from: 0, to: 300 }, text: ' Αυτό', tokens: [tok('[_BEG_]', -1), tok(' Α', 42), tok('υτό', 50)] },
  { offsets: { from: 300, to: 310 }, text: ' το', tokens: [tok(' το', 80)] },
  { offsets: { from: 310, to: 900 }, text: ' ψάρι.', tokens: [tok(' ψ', 95), tok('άρι', 110), tok('.', 190)] },
  { offsets: { from: 900, to: 950 }, text: ' Ναι', tokens: [tok(' Ναι', 260)] },
] });
ok(dtw[0].start === 0.42 && dtw[1].start === 0.8 && dtw[2].start === 0.95 && dtw[3].start === 2.6, `words start at their DTW times: ${dtw.map((w) => w.start)}`);
ok(dtw[0].end === 0.8 && dtw[2].end === 1.25, `a word ends where the next starts, or after its last syllable before a pause, not at its punctuation (${dtw.map((w) => w.end)})`);

console.log('3. which engine');
ok(whisper.transcribeEngine() === 'local', 'no ElevenLabs key: on this computer');
process.env.ELEVENLABS_API_KEY = 'x';
ok(whisper.transcribeEngine() === 'elevenlabs', 'with a key and no choice made: ElevenLabs');
writeConfig({ transcribeEngine: 'local' });
ok(whisper.transcribeEngine() === 'local', 'the setting wins over the key');
ok(whisper.transcribeEngine('elevenlabs') === 'elevenlabs', 'and a tool call can still ask for ElevenLabs');
delete process.env.ELEVENLABS_API_KEY;

console.log('4. status');
let st = whisper.whisperStatus();
ok(st.model === 'turbo' && !st.modelReady && st.modelSize > 5e8, 'turbo is the default model, not yet downloaded');
ok(process.platform !== 'win32' || (!st.program && st.canInstallProgram && st.programSize > 1e6), 'on Windows the program can be downloaded');
writeConfig({ whisperModel: 'small' });
ok(whisper.whisperStatus().model === 'small' && whisper.whisperStatus().modelSize < 2e8, 'the smaller model can be chosen');

console.log('5. a transcription with a stand-in for whisper.cpp');
const fake = path.join(tmp, 'fake-whisper.mjs');
fs.writeFileSync(fake, `import fs from 'node:fs';
const a = process.argv.slice(2);
const arg = (k) => a[a.indexOf(k) + 1];
const wav = fs.readFileSync(arg('-f'));
const rate = wav.readUInt32LE(24), channels = wav.readUInt16LE(22);
if (rate !== 16000 || channels !== 1) { console.error('not 16 kHz mono: ' + rate + ' ' + channels); process.exit(3); }
if (!fs.existsSync(arg('-m'))) { console.error('no model'); process.exit(4); }
for (const k of ['-ml', '-sow', '-oj', '-ojf', '-dtw', '-nfa']) if (!a.includes(k)) { console.error('missing ' + k); process.exit(5); }
console.error('whisper_print_progress_callback: progress =  50%');
const words = [[0, 300, ' Γεια'], [300, 340, ','], [400, 900, ' σου'], [900, 950, '?']];
fs.writeFileSync(arg('-of') + '.json', JSON.stringify({ result: { language: arg('-l') === 'auto' ? 'el' : arg('-l') }, transcription: words.map(([f, t, text]) => ({ offsets: { from: f, to: t }, text })) }));
`);
const model = path.join(tmp, 'model.bin');
fs.writeFileSync(model, 'not really a model');
process.env.MONTAZ_WHISPER = fake;
process.env.MONTAZ_WHISPER_MODEL = model;
st = whisper.whisperStatus();
ok(st.program && st.modelReady, 'the stand-in program and model are found');
const wav = path.join(tmp, 'voice.m4a');
const r = await media.run(['-y', '-f', 'lavfi', '-i', 'sine=frequency=300:duration=1.5:sample_rate=48000', '-ac', '2', '-c:a', 'aac', wav]);
ok(r.code === 0, 'test sound made (48 kHz stereo)');
const p = store.createProject('Whisper', '9:16');
const [asset] = await media.importMedia(p.id, [wav]);
const done = await whisper.transcribe(p.id, asset.id, { engine: 'local' });
ok(done.transcript.source === 'whisper' && done.transcript.language === 'el' && done.transcript.model === 'small', `kept as a whisper transcript: ${JSON.stringify({ ...done.transcript, words: undefined })}`);
ok(done.transcript.words.map((w) => w.text).join(' ') === 'Γεια, σου;', `words, with the Greek question mark: ${JSON.stringify(done.transcript.words)}`);
ok(store.loadProject(p.id).assets[asset.id].transcript.words.length === 2, 'saved in the project');
const left = fs.readdirSync(path.join(store.projectDir(p.id), 'media')).filter((f) => f.startsWith('.whisper'));
ok(!left.length, 'no temporary files left in the project');
await whisper.transcribe(p.id, asset.id, { engine: 'local', languageCode: 'ell' }).then((a) => ok(a.transcript.language === 'el', 'an ISO 639-3 code ("ell") becomes "el" for whisper.cpp'));
// An older whisper.cpp that does not know -nfa / -dtw: transcribed again without them.
const tried = path.join(tmp, 'tried.txt');
fs.writeFileSync(fake, `import fs from 'node:fs';
const a = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(tried)}, a.includes('-dtw') ? 'dtw ' : 'plain ');
if (a.includes('-nfa')) { console.error('error: unknown argument: -nfa'); process.exit(1); }
fs.writeFileSync(a[a.indexOf('-of') + 1] + '.json', JSON.stringify({ result: { language: 'el' }, transcription: [{ offsets: { from: 0, to: 500 }, text: ' Καλά' }] }));
`);
const older = await whisper.transcribe(p.id, asset.id, { engine: 'local' });
ok(older.transcript.words.map((w) => w.text).join(' ') === 'Καλά' && fs.readFileSync(tried, 'utf8') === 'dtw plain ', `an older whisper.cpp still transcribes, without the exact word times (${fs.readFileSync(tried, 'utf8')})`);
fs.writeFileSync(fake, `console.error('boom: something broke'); process.exit(7);`);
await rejects(() => whisper.transcribe(p.id, asset.id, { engine: 'local' }), /stopped \(code 7\).*boom/, 'a failing program reports its last words');

if (process.env.MONTAZ_WHISPER_REAL) {
  console.log('6. the real whisper.cpp');
  delete process.env.MONTAZ_WHISPER;
  delete process.env.MONTAZ_WHISPER_MODEL;
  process.env.MONTAZ_HOME = realHome;
  const real = whisper.whisperStatus(process.env.MONTAZ_WHISPER_REAL === 'small' ? 'small' : 'turbo');
  ok(real.program && real.modelReady, 'installed');
  const said = path.join(tmp, 'said.m4a');
  fs.copyFileSync(process.env.MONTAZ_WHISPER_AUDIO, said);
  const q = store.createProject('Whisper real', '9:16');
  const [sa] = await media.importMedia(q.id, [said]);
  const t0 = Date.now();
  const res = await whisper.transcribeLocal(q.id, sa.id, { model: real.model, languageCode: process.env.MONTAZ_WHISPER_LANG });
  console.log(`      ${((Date.now() - t0) / 1000).toFixed(1)}s for ${sa.duration.toFixed(1)}s of sound: ${res.transcript.words.map((w) => w.text).join(' ')}`);
  ok(res.transcript.words.length > 3, 'words came back');
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log('whisper: all good');
