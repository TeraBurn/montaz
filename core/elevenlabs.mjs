// ElevenLabs: voiceover with word timings, transcription, sound effects and music.
// The API key comes from ~/.montaz/config.json or the ELEVENLABS_API_KEY environment variable.
import fs from 'node:fs';
import path from 'node:path';
import { elevenLabsKey, readConfig } from './config.mjs';
import { run, registerMedia } from './media.mjs';
import { sourceFile, loadProject, mediaFile, saveProject } from './project.mjs';
import { wordsFromAlignment } from '../shared/model.js';

// The address can be overridden for tests (test/elevenlabs.mjs runs against a local stand-in).
const API = process.env.MONTAZ_ELEVENLABS_URL || 'https://api.elevenlabs.io';

function key() {
  const k = elevenLabsKey();
  if (!k) throw new Error('No ElevenLabs API key is set. Open Montaz → Settings and paste your key (or set the ELEVENLABS_API_KEY environment variable).');
  return k;
}

async function call(pathname, { method = 'GET', json = null, form = null } = {}) {
  const headers = { 'xi-api-key': key() };
  let body;
  if (json) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(json);
  } else if (form) body = form;
  const res = await fetch(API + pathname, { method, headers, body });
  if (!res.ok) {
    let detail = await res.text();
    try {
      const j = JSON.parse(detail);
      detail = j.detail?.message || j.detail?.status || (typeof j.detail === 'string' ? j.detail : detail);
    } catch {
      /* keep the raw text */
    }
    const err = new Error(`ElevenLabs answered ${res.status}: ${String(detail).slice(0, 400)}`);
    err.status = res.status;
    throw err;
  }
  return res;
}

/**
 * ElevenLabs retires model ids from time to time. Try the newest id we know first and fall back to the
 * older ones (and finally to the endpoint's own default) when the API does not accept it.
 * A model the user chose explicitly is used as it is.
 */
async function withModels(chosen, models, fn) {
  if (chosen) return fn(chosen);
  let last;
  for (const m of models) {
    try {
      return await fn(m);
    } catch (e) {
      last = e;
      if (![400, 404, 422].includes(e.status)) throw e;
    }
  }
  throw last;
}

/**
 * For the status in the app: is the key accepted, and how many characters are left this month?
 * { ok, tier?, used?, limit?, resets? (ISO) } or { ok: false, error }. A key without the "user" permission
 * still works for voice: then only { ok: true } is known.
 */
export async function accountInfo() {
  if (!elevenLabsKey()) return { ok: false, error: 'no key' };
  try {
    const s = await (await call('/v1/user/subscription')).json();
    return { ok: true, tier: s.tier || null, used: s.character_count ?? null, limit: s.character_limit ?? null, resets: s.next_character_count_reset_unix ? new Date(s.next_character_count_reset_unix * 1000).toISOString() : null };
  } catch (e) {
    if (e.status === 401 && /permission|missing/i.test(e.message)) {
      try {
        await call('/v2/voices?page_size=1');
        return { ok: true };
      } catch {
        /* fall through: the key itself is refused */
      }
    }
    return { ok: false, error: e.status === 401 ? 'The key was not accepted.' : e.message };
  }
}

export async function listVoices(search = '') {
  const all = [];
  let pageToken = '';
  for (let page = 0; page < 5; page++) {
    const q = new URLSearchParams({ page_size: '100' });
    if (search) q.set('search', search);
    if (pageToken) q.set('next_page_token', pageToken);
    const data = await (await call(`/v2/voices?${q}`)).json();
    all.push(...(data.voices || []));
    if (!data.has_more || !data.next_page_token) break;
    pageToken = data.next_page_token;
  }
  return all.map((v) => ({
    id: v.voice_id,
    name: v.name,
    category: v.category,
    language: v.labels?.language || v.verified_languages?.map((l) => l.language).join(',') || '',
    description: [v.labels?.gender, v.labels?.age, v.labels?.accent, v.labels?.descriptive || v.labels?.description, v.labels?.use_case].filter(Boolean).join(', '),
    previewUrl: v.preview_url,
  }));
}

/**
 * Text → speech, saved into the project as an audio asset that already carries word timings,
 * so captions work without a transcription step.
 */
export async function generateVoiceover(projectId, { text, voiceId, modelId, languageCode, stability, similarity, style, speed, name }) {
  const cfg = readConfig();
  const voice = voiceId || cfg.defaultVoiceId;
  if (!voice) throw new Error('No voice chosen. Pick one with list_voices (or set a default voice in Montaz → Voice).');
  const model = modelId || cfg.ttsModel || 'eleven_multilingual_v2';
  const body = { text, model_id: model };
  // eleven_multilingual_v2 finds the language by itself and does not take language_code.
  if (languageCode && model !== 'eleven_multilingual_v2') body.language_code = languageCode;
  const vs = {};
  if (stability != null) vs.stability = stability;
  if (similarity != null) vs.similarity_boost = similarity;
  if (style != null) vs.style = style;
  if (speed != null) vs.speed = speed;
  if (Object.keys(vs).length) body.voice_settings = vs;
  const res = await call(`/v1/text-to-speech/${encodeURIComponent(voice)}/with-timestamps?output_format=mp3_44100_128`, { method: 'POST', json: body });
  const data = await res.json();
  const file = mediaFile(projectId, (name || 'voiceover') + '.mp3');
  fs.writeFileSync(file, Buffer.from(data.audio_base64, 'base64'));
  const alignment = data.alignment || data.normalized_alignment;
  const words = alignment ? wordsFromAlignment(alignment) : [];
  return registerMedia(projectId, file, {
    generated: { by: 'elevenlabs-tts', voiceId: voice, model, text },
    transcript: words.length ? { language: languageCode || '', source: 'tts', words } : undefined,
  });
}

/** Speech → text with word timings (ElevenLabs Scribe). The transcript is stored on the asset. */
export async function transcribeAsset(projectId, assetId, { languageCode, modelId } = {}) {
  const p = loadProject(projectId);
  const asset = p.assets[assetId];
  if (!asset) throw new Error(`Unknown asset "${assetId}".`);
  if (asset.type === 'image' || (asset.type === 'video' && !asset.hasAudio)) throw new Error(`"${asset.name}" has no sound to transcribe.`);
  const src = sourceFile(projectId, asset);
  // Send compact mono audio, not the whole video file.
  const tmp = path.join(path.dirname(mediaFile(projectId, 'x.tmp')), `.transcribe-${process.pid}-${Date.now()}.mp3`);
  const r = await run(['-y', '-v', 'error', '-i', src, '-map', '0:a:0', '-ac', '1', '-ar', '16000', '-b:a', '48k', tmp]);
  if (r.code !== 0) throw new Error(`Could not read the audio of "${asset.name}": ${r.stderr.slice(-200)}`);
  try {
    const audio = fs.readFileSync(tmp);
    const data = await withModels(modelId || readConfig().sttModel, ['scribe_v2', 'scribe_v3', 'scribe_v1'], async (model) => {
      const form = new FormData();
      form.set('model_id', model);
      form.set('timestamps_granularity', 'word');
      form.set('tag_audio_events', 'false');
      if (languageCode) form.set('language_code', languageCode);
      form.set('file', new Blob([audio], { type: 'audio/mpeg' }), 'audio.mp3');
      return (await call('/v1/speech-to-text', { method: 'POST', form })).json();
    });
    const words = (data.words || [])
      .filter((w) => (w.type || 'word') === 'word' && w.text && w.text.trim() && w.start != null && w.end != null)
      .map((w) => ({ text: w.text.trim(), start: Math.round(w.start * 1000) / 1000, end: Math.round(w.end * 1000) / 1000 }));
    const fresh = loadProject(projectId);
    fresh.assets[assetId].transcript = { language: data.language_code || languageCode || '', source: 'scribe', words };
    saveProject(fresh);
    return fresh.assets[assetId];
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

/** Voice Isolator: the same sound with only the voice left (music, people, street and echo taken out). */
export async function isolateVoice(audio, filename = 'audio.mp3') {
  const form = new FormData();
  form.set('audio', new Blob([audio], { type: 'audio/mpeg' }), filename);
  const res = await call('/v1/audio-isolation', { method: 'POST', form });
  const out = Buffer.from(await res.arrayBuffer());
  if (out.length < 100) throw new Error('ElevenLabs sent back no sound.');
  return out;
}

export async function generateSound(projectId,{ kind = 'sfx', prompt, duration, name }) {
  let res;
  if (kind === 'music') {
    const body = { prompt, music_length_ms: Math.round(Math.min(600, Math.max(3, duration || 30)) * 1000) };
    res = await withModels(null, ['music_v2_5', 'music_v2', ''], (m) => call('/v1/music?output_format=mp3_44100_128', { method: 'POST', json: m ? { ...body, model_id: m } : body }));
  } else {
    const body = { text: prompt };
    if (duration) body.duration_seconds = Math.min(30, Math.max(0.5, duration));
    res = await withModels(null, ['eleven_text_to_sound_v3', ''], (m) => call('/v1/sound-generation?output_format=mp3_44100_128', { method: 'POST', json: m ? { ...body, model_id: m } : body }));
  }
  const file = mediaFile(projectId, (name || (kind === 'music' ? 'music' : 'sfx')) + '.mp3');
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  return registerMedia(projectId, file, { generated: { by: `elevenlabs-${kind}`, prompt } });
}
