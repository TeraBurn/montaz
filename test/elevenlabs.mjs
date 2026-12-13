// Checks the ElevenLabs module against a local stand-in for the API (no account, no credits):
// request shapes, fallback when a model id is refused, and what ends up in the project.
// Run: node test/elevenlabs.mjs
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'montaz-el-'));
process.env.MONTAZ_HOME = path.join(tmp, 'home');
process.env.MONTAZ_WORKSPACE = path.join(tmp, 'workspace');
process.env.ELEVENLABS_API_KEY = 'test-key';

const { run } = await import('../core/media.mjs');
const ok = (cond, msg) => {
  if (!cond) throw new Error('FAILED: ' + msg);
  console.log('  ok  ' + msg);
};

const mp3 = path.join(tmp, 'tone.mp3');
const r = await run(['-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-c:a', 'libmp3lame', mp3]);
ok(r.code === 0, 'test sound generated');
const audio = fs.readFileSync(mp3);

const seen = [];
const server = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const raw = Buffer.concat(chunks);
    const url = new URL(req.url, 'http://x');
    const type = req.headers['content-type'] || '';
    const body = type.includes('json') ? JSON.parse(raw.toString() || '{}') : raw.toString('latin1');
    seen.push({ method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), key: req.headers['xi-api-key'], body });
    const json = (code, data) => (res.writeHead(code, { 'content-type': 'application/json' }), res.end(JSON.stringify(data)));
    if (url.pathname === '/v1/user/subscription') {
      const k = req.headers['xi-api-key'];
      if (k === 'bad') return json(401, { detail: { status: 'invalid_api_key', message: 'Invalid API key' } });
      if (k === 'limited') return json(401, { detail: { status: 'missing_permissions', message: 'The API key you used is missing the permission user_read to execute this operation.' } });
      return json(200, { tier: 'starter', character_count: 1200, character_limit: 30000, next_character_count_reset_unix: 1767225600 });
    }
    if (url.pathname === '/v2/voices') {
      const second = url.searchParams.get('next_page_token') === 'p2';
      return json(200, {
        voices: [{ voice_id: second ? 'v2' : 'v1', name: second ? 'Nikos' : 'Eleni', category: 'premade', labels: { gender: 'female', language: 'el' }, preview_url: 'http://x/p.mp3' }],
        has_more: !second,
        next_page_token: second ? null : 'p2',
      });
    }
    if (/^\/v1\/text-to-speech\/[^/]+\/with-timestamps$/.test(url.pathname)) {
      const characters = [...body.text];
      return json(200, {
        audio_base64: audio.toString('base64'),
        alignment: { characters, character_start_times_seconds: characters.map((_, i) => i * 0.05), character_end_times_seconds: characters.map((_, i) => (i + 1) * 0.05) },
      });
    }
    if (url.pathname === '/v1/speech-to-text') {
      // Refuse the first model id that is tried, as the real API does for a retired one.
      const model = /name="model_id"\r\n\r\n([^\r]+)/.exec(body)?.[1];
      if (model === 'scribe_v2') return json(400, { detail: { status: 'invalid_model', message: 'Unknown model' } });
      return json(200, {
        language_code: 'el',
        text: 'Ο ροφός',
        words: [
          { text: 'Ο', type: 'word', start: 0.1, end: 0.3 },
          { text: ' ', type: 'spacing', start: 0.3, end: 0.35 },
          { text: 'ροφός', type: 'word', start: 0.35, end: 0.9 },
          { text: '(κύμα)', type: 'audio_event', start: 1, end: 1.5 },
        ],
      });
    }
    if (url.pathname === '/v1/audio-isolation') {
      if (!/name="audio"; filename=/.test(body)) return json(422, { detail: 'audio missing' });
      res.writeHead(200, { 'content-type': 'audio/mpeg' });
      return res.end(audio);
    }
    if (url.pathname === '/v1/sound-generation' || url.pathname === '/v1/music') {
      res.writeHead(200, { 'content-type': 'audio/mpeg' });
      return res.end(audio);
    }
    json(404, { detail: 'not found' });
  });
});
await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
process.env.MONTAZ_ELEVENLABS_URL = `http://127.0.0.1:${server.address().port}`;

const el = await import('../core/elevenlabs.mjs');
const store = await import('../core/project.mjs');
const p = store.createProject('ElevenLabs test');
const last = (pathPart) => seen.filter((s) => s.path.includes(pathPart)).at(-1);

try {
  console.log('voices');
  const voices = await el.listVoices();
  ok(voices.length === 2 && voices[0].id === 'v1' && voices[1].name === 'Nikos', 'both pages of voices are read');
  ok(last('/v2/voices').key === 'test-key', 'the key is sent in the xi-api-key header');

  console.log('voiceover');
  const vo = await el.generateVoiceover(p.id, { text: 'Ο ροφός ζει στα βράχια.', voiceId: 'v1', languageCode: 'el' });
  ok(vo.type === 'audio' && vo.duration > 1.5, `voiceover saved as an audio asset (${vo.duration}s)`);
  ok(vo.transcript.words.length === 5 && vo.transcript.words[1].text === 'ροφός', 'word timings come from the alignment');
  ok(!('language_code' in last('with-timestamps').body), 'language_code is left out for eleven_multilingual_v2');
  await el.generateVoiceover(p.id, { text: 'Καλημέρα', voiceId: 'v1', languageCode: 'el', modelId: 'eleven_v3', speed: 1.1, name: 'second' });
  const b = last('with-timestamps').body;
  ok(b.language_code === 'el' && b.model_id === 'eleven_v3' && b.voice_settings.speed === 1.1, 'other models get language_code and voice settings');

  console.log('transcription');
  const before = seen.length;
  const tr = await el.transcribeAsset(p.id, vo.id, { languageCode: 'el' });
  ok(seen.length - before === 2, 'a refused model id is retried with the next one');
  ok(tr.transcript.source === 'scribe' && tr.transcript.words.length === 2 && tr.transcript.words[1].start === 0.35, 'only spoken words are kept, with their times');

  console.log('sound and music');
  const sfx = await el.generateSound(p.id, { kind: 'sfx', prompt: 'waves', duration: 4 });
  ok(sfx.type === 'audio' && last('sound-generation').body.duration_seconds === 4 && last('sound-generation').body.model_id === 'eleven_text_to_sound_v3', 'sound effect saved');
  const music = await el.generateSound(p.id, { kind: 'music', prompt: 'calm', duration: 20 });
  ok(music.type === 'audio' && last('/v1/music').body.music_length_ms === 20000, 'music saved');
  ok(Object.keys(store.loadProject(p.id).assets).length === 4, 'four assets in the project');


  console.log('voice isolation (clean sound: voice only)');
  const { addClip } = await import('../shared/model.js');
  const { cleanClips } = await import('../core/audioclean.mjs');
  const withClip = store.loadProject(p.id);
  const clip = addClip(withClip, { assetId: vo.id, start: 0 }, 'A1');
  store.saveProject(withClip);
  const iso = await cleanClips(p.id, [clip.id], 'isolate');
  const isoAsset = iso.project.assets[iso.project.tracks.find((t) => t.id === 'A1').clips[0].assetId];
  ok(last('/v1/audio-isolation').method === 'POST' && iso.changed === 1, 'the sound is sent to the Voice Isolator and the clip switches');
  ok(isoAsset.cleanOf === vo.id && isoAsset.clean === 'isolate' && Math.abs(isoAsset.duration - vo.duration) < 0.05 && isoAsset.transcript?.words.length === iso.project.assets[vo.id].transcript.words.length, 'the voice comes back as a copy of the same length, with the word timings');
  const again = seen.length;
  await cleanClips(p.id, [clip.id], 'original');
  await cleanClips(p.id, [clip.id], 'isolate');
  ok(seen.length === again, 'switching back and forth does not send it again (no credits twice)');

  console.log('account (the status in the app)');
  const acc = await el.accountInfo();
  ok(acc.ok && acc.limit === 30000 && acc.used === 1200 && acc.tier === 'starter' && acc.resets.startsWith('2026-01-01'), 'characters left and the plan are read');
  process.env.ELEVENLABS_API_KEY = 'limited';
  const lim = await el.accountInfo();
  ok(lim.ok && lim.limit == null, 'a key without the user permission still counts as working');
  process.env.ELEVENLABS_API_KEY = 'bad';
  const bad = await el.accountInfo();
  ok(!bad.ok && /not accepted/.test(bad.error), 'a refused key is reported');
  process.env.ELEVENLABS_API_KEY = 'test-key';

  console.log('errors');
  let message = '';
  process.env.ELEVENLABS_API_KEY = '';
  try {
    await el.listVoices();
  } catch (e) {
    message = e.message;
  }
  ok(/No ElevenLabs API key/.test(message), 'a missing key gives a clear message');
  console.log('\nElevenLabs module OK (against a local stand-in, not the real service).');
} finally {
  server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
