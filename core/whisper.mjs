// Free transcription on this computer: whisper.cpp (MIT, ggml-org) with an OpenAI Whisper model (MIT).
// Nothing leaves the computer. The program and the model are downloaded once, into ~/.montaz/whisper, and each
// download is checked against its known SHA-256 before it is used. On a Mac the program comes from Homebrew.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HOME_DIR, elevenLabsKey, readConfig } from './config.mjs';
import { readZipFiles } from './bundle.mjs';
import * as eleven from './elevenlabs.mjs';
import { run } from './media.mjs';
import { sourceFile, loadProject, mediaFile, saveProject } from './project.mjs';
import { dropPhantoms } from '../shared/model.js';

/** whisper.cpp's own Windows builds (release v1.9.6 = nightly b5907 of github.com/ggml-org/whisper.cpp). */
const BUILDS = {
  'win32-x64': { url: 'https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-x64.zip', size: 9168428, sha256: 'ecca07b277d943e9b9f4712856a144b857271a6b333104e511e1988e80db582b' },
  'win32-arm64': { url: 'https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-win-cpu-arm64.zip', size: 4379517, sha256: '4e522946827dcbc517d3cd7ee8d6cfe760e8143076924ac8513622694aa3ccfd' },
};

/** The models (huggingface.co/ggerganov/whisper.cpp). turbo: much better for Greek; small: a third of the size. */
export const MODELS = {
  turbo: { file: 'ggml-large-v3-turbo-q5_0.bin', size: 574041195, sha256: '394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2', dtw: 'large.v3.turbo' },
  small: { file: 'ggml-small-q5_1.bin', size: 190085487, sha256: 'ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb', dtw: 'small' },
};
const modelUrl = (file) => `https://huggingface.co/ggerganov/whisper.cpp/resolve/main/${file}`;

const EXE = process.platform === 'win32' ? 'whisper-cli.exe' : 'whisper-cli';
const dir = (...p) => path.join(HOME_DIR, 'whisper', ...p);

/** What is happening now in this process (a download or a transcription), for the progress bar. */
let progress = null;
let lastError = '';
const inflight = new Map();

function onPath(name) {
  for (const d of (process.env.PATH || '').split(path.delimiter)) {
    if (!d) continue;
    const f = path.join(d, name);
    if (fs.existsSync(f)) return f;
  }
  return null;
}

/** The whisper.cpp program to run, or null when it still has to be installed. */
export function findProgram() {
  const own = process.env.MONTAZ_WHISPER || readConfig().whisperPath;
  if (own) return fs.existsSync(own) ? own : null;
  const ours = dir('bin', EXE);
  if (fs.existsSync(ours)) return ours;
  if (process.platform === 'darwin') {
    for (const f of ['/opt/homebrew/bin/whisper-cli', '/usr/local/bin/whisper-cli']) if (fs.existsSync(f)) return f;
  }
  return onPath(EXE);
}

const buildHere = () => BUILDS[`${process.platform}-${process.arch}`] || null;

function modelKey(key) {
  const k = key || readConfig().whisperModel || 'turbo';
  if (!MODELS[k]) throw new Error(`Unknown speech model "${k}". Choose one of: ${Object.keys(MODELS).join(', ')}.`);
  return k;
}

function modelFile(key) {
  if (process.env.MONTAZ_WHISPER_MODEL) return process.env.MONTAZ_WHISPER_MODEL;
  return dir('models', MODELS[modelKey(key)].file);
}

/** What the settings show: is it ready, what would be downloaded, and how far a download has got. */
export function whisperStatus(key) {
  const k = modelKey(key);
  const program = findProgram();
  const build = buildHere();
  const model = modelFile(k);
  return {
    model: k,
    modelReady: fs.existsSync(model),
    modelSize: MODELS[k].size,
    program: !!program,
    canInstallProgram: !program && !!build,
    programSize: program ? 0 : build?.size || 0,
    // Without a build for this computer (a Mac), the program comes from elsewhere.
    howToInstall: program || build ? '' : process.platform === 'darwin' ? 'brew install whisper-cpp' : 'Build whisper.cpp (github.com/ggml-org/whisper.cpp) and put whisper-cli on the PATH.',
    progress,
    error: lastError,
  };
}

/** Downloads a file, checking its size and SHA-256; a wrong file is deleted and never used. */
export async function download(url, dest, { sha256, size, label = path.basename(dest) } = {}) {
  if (inflight.has(dest)) return inflight.get(dest);
  const job = (async () => {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const part = `${dest}.${process.pid}.part`;
    let out = null;
    try {
      const res = await fetch(url, { redirect: 'follow', headers: { 'user-agent': 'Montaz' } });
      if (!res.ok || !res.body) throw new Error(`Could not download ${label} (HTTP ${res.status}).`);
      const total = Number(res.headers.get('content-length')) || size || 0;
      const hash = crypto.createHash('sha256');
      out = fs.createWriteStream(part);
      progress = { stage: 'download', label, done: 0, total };
      for await (const chunk of res.body) {
        hash.update(chunk);
        progress.done += chunk.length;
        if (!out.write(chunk)) await once(out, 'drain');
      }
      await new Promise((resolve, reject) => out.end((e) => (e ? reject(e) : resolve())));
      const got = hash.digest('hex');
      if (size && progress.done !== size) throw new Error(`The download of ${label} was cut short (${progress.done} of ${size} bytes). Try again.`);
      if (sha256 && got !== sha256) throw new Error(`The downloaded ${label} is not the expected file (checksum mismatch), so it was not used.`);
      try {
        fs.renameSync(part, dest);
      } catch (e) {
        if (!fs.existsSync(dest)) throw e; // another Montaz finished the same download first
      }
      return dest;
    } catch (e) {
      out?.destroy();
      throw e;
    } finally {
      fs.rmSync(part, { force: true });
      progress = null;
    }
  })();
  inflight.set(dest, job);
  try {
    return await job;
  } finally {
    inflight.delete(dest);
  }
}

/** The program, downloaded (Windows) the first time; an error that says what to do where there is no download. */
export async function ensureProgram() {
  const found = findProgram();
  if (found) return found;
  const build = buildHere();
  if (!build) {
    if (process.platform === 'darwin') throw new Error('Free transcription on a Mac uses whisper.cpp from Homebrew. Install it once in Terminal with: brew install whisper-cpp  (Homebrew itself: brew.sh). Then try again.');
    throw new Error('Free transcription needs whisper.cpp: build it (github.com/ggml-org/whisper.cpp) and put whisper-cli on the PATH, or set MONTAZ_WHISPER to it.');
  }
  const zip = dir('download', path.basename(build.url));
  await download(build.url, zip, { sha256: build.sha256, size: build.size, label: 'whisper.cpp' });
  try {
    const files = await readZipFiles(zip, (n) => /(^|\/)(whisper-cli\.exe|[^/]+\.dll)$/i.test(n), 256 * 1024 * 1024);
    const tmp = dir(`bin-${process.pid}`);
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.mkdirSync(tmp, { recursive: true });
    for (const [name, data] of files) fs.writeFileSync(path.join(tmp, path.posix.basename(name)), data);
    if (!fs.existsSync(path.join(tmp, EXE))) throw new Error('The whisper.cpp download has no whisper-cli in it.');
    fs.rmSync(dir('bin'), { recursive: true, force: true });
    fs.renameSync(tmp, dir('bin'));
  } finally {
    fs.rmSync(zip, { force: true });
  }
  return dir('bin', EXE);
}

export async function ensureModel(key) {
  const k = modelKey(key);
  const file = modelFile(k);
  if (fs.existsSync(file)) return file;
  const m = MODELS[k];
  return download(modelUrl(m.file), file, { sha256: m.sha256, size: m.size, label: `the speech model (${k})` });
}

/** Installs what is missing, in the background; whisperStatus() follows it. */
export function installInBackground(key) {
  lastError = '';
  const job = (async () => {
    await ensureProgram();
    await ensureModel(key);
  })();
  job.catch((e) => (lastError = e.message));
  return job;
}

const ISO3 = { ell: 'el', gre: 'el', eng: 'en', deu: 'de', ger: 'de', fra: 'fr', fre: 'fr', spa: 'es', ita: 'it', por: 'pt', rus: 'ru', tur: 'tr', ara: 'ar', zho: 'zh', cmn: 'zh', chi: 'zh', jpn: 'ja', kor: 'ko', nld: 'nl', dut: 'nl', pol: 'pl', ron: 'ro', rum: 'ro', bul: 'bg', srp: 'sr', sqi: 'sq', alb: 'sq', ukr: 'uk', swe: 'sv', nor: 'no', dan: 'da', fin: 'fi', ces: 'cs', cze: 'cs', hun: 'hu', heb: 'he', hin: 'hi' };
const lang2 = (code) => {
  const c = String(code || '').toLowerCase().trim();
  if (/^[a-z]{2}$/.test(c)) return c;
  return ISO3[c] || 'auto';
};

/**
 * Words from whisper.cpp's JSON (one segment per word: -ml 1 -sow; -ojf -dtw for token times). Punctuation stays
 * with its word.
 * A word starts at the DTW time of its first token: within a tenth of a second of the voice on a real narration,
 * where the segment times alone drift by up to two seconds inside a sentence. It ends where the next word starts,
 * or shortly after its own last syllable when a pause follows, so pauses are not counted as speech.
 */
export function wordsFromWhisper(json) {
  const words = [];
  const r3 = (v) => Math.round(v * 1000) / 1000;
  const segs = [];
  for (const s of json.transcription || []) {
    const text = String(s.text || '').trim();
    const from = Number(s.offsets?.from) / 1000;
    const to = Number(s.offsets?.to) / 1000;
    if (!text || !Number.isFinite(from) || !Number.isFinite(to)) continue;
    if (/^\[[^\]]*\]$|^\([^)]*\)$|^\*[^*]*\*$/.test(text)) continue; // [Music], (applause)
    if (/^[\p{P}\p{S}]+$/u.test(text)) {
      if (segs.length) segs[segs.length - 1].text += text;
      continue;
    }
    const toks = (s.tokens || []).filter((t) => !/^\[_/.test(String(t.text)) && Number(t.t_dtw) >= 0 && /[\p{L}\p{N}]/u.test(String(t.text)));
    const first = toks.length ? toks[0].t_dtw / 100 : null;
    const last = toks.length ? toks[toks.length - 1].t_dtw / 100 : null;
    segs.push({ text, start: first ?? from, ownEnd: last != null ? Math.max(last + 0.15, to) : to });
  }
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const prev = words[words.length - 1];
    const start = Math.max(s.start, prev ? prev.start + 0.01 : 0);
    const next = segs[i + 1];
    // Up to the next word when they run together; after its own last syllable when a real pause (0.3 s+) follows.
    const end = Math.max(next ? (next.start - s.ownEnd < 0.3 ? next.start : s.ownEnd) : s.ownEnd, start + 0.05);
    // A segment with more than one word: share its time out by length.
    const parts = s.text.split(/\s+/);
    const total = parts.reduce((n, w) => n + w.length, 0) || 1;
    let at = start;
    for (const w of parts) {
      const len = ((end - start) * w.length) / total;
      words.push({ text: w, start: r3(at), end: r3(Math.max(at + len, at + 0.02)) });
      at += len;
    }
  }
  return words;
}

/** Runs the program on a 16 kHz WAV; resolves with its JSON. */
function runWhisper(program, args) {
  return new Promise((resolve, reject) => {
    const script = /\.(m?js)$/i.test(program);
    const child = spawn(script ? process.execPath : program, script ? [program, ...args] : args, {
      windowsHide: true,
      env: script ? { ...process.env, ELECTRON_RUN_AS_NODE: '1' } : process.env,
      cwd: path.dirname(program),
    });
    let err = '';
    const onData = (d) => {
      const s = d.toString();
      if (err.length < 200000) err += s;
      const m = [...s.matchAll(/progress\s*=\s*(\d+)%/g)].pop();
      if (m && progress) progress.done = Number(m[1]);
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('error', (e) => reject(new Error(`whisper.cpp could not be started (${e.message}).`)));
    child.on('close', (code) => {
      if (code === 0) return resolve();
      // 0xC0000135: a DLL is missing, nearly always Microsoft's Visual C++ runtime.
      if (code === 3221225781 || code === -1073741515) return reject(new Error('whisper.cpp needs Microsoft\'s Visual C++ runtime, which this computer does not have. Install "Visual C++ Redistributable" (x64) from microsoft.com, then try again.'));
      reject(new Error(`whisper.cpp stopped (code ${code}): ${err.trim().split('\n').slice(-3).join(' ').slice(-300)}`));
    });
  });
}

/** Transcribes an asset's sound on this computer, with word timings, and keeps it on the asset. */
export async function transcribeLocal(projectId, assetId, { languageCode, model } = {}) {
  const p = loadProject(projectId);
  const asset = p.assets[assetId];
  if (!asset) throw new Error(`Unknown asset "${assetId}".`);
  if (asset.type === 'image' || asset.type === 'lottie' || asset.type === 'lut' || (asset.type === 'video' && !asset.hasAudio)) throw new Error(`"${asset.name}" has no sound to transcribe.`);
  const k = modelKey(model);
  const program = await ensureProgram();
  const weights = await ensureModel(k);
  const base = path.join(path.dirname(mediaFile(projectId, 'x.tmp')), `.whisper-${process.pid}-${Date.now()}`);
  const wav = base + '.wav';
  const r = await run(['-y', '-v', 'error', '-i', sourceFile(projectId, asset), '-map', '0:a:0', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wav]);
  if (r.code !== 0) throw new Error(`Could not read the audio of "${asset.name}": ${r.stderr.slice(-200)}`);
  const threads = Math.max(1, Math.min(8, os.availableParallelism?.() || os.cpus().length || 4));
  progress = { stage: 'transcribe', label: asset.name, done: 0, total: 100 };
  try {
    // -ml 1 -sow: one segment per word. -dtw: word times from the attention (needs flash attention off, -nfa);
    // the same speed on an 8-core PC.
    const plain = ['-m', weights, '-f', wav, '-l', lang2(languageCode), '-t', String(threads), '-ml', '1', '-sow', '-sns', '-pp', '-oj', '-of', base];
    try {
      await runWhisper(program, [...plain, '-nfa', '-dtw', MODELS[k].dtw, '-ojf']);
    } catch (e) {
      // An older whisper.cpp (no -nfa), or a model of your own (MONTAZ_WHISPER_MODEL) that the alignment does not
      // fit: once more without it, with whisper's own, rougher word times.
      if (/could not be started|Visual C\+\+/.test(e.message)) throw e;
      await runWhisper(program, plain);
    }
    const json = JSON.parse(fs.readFileSync(base + '.json', 'utf8'));
    const language = json.result?.language || lang2(languageCode).replace('auto', '');
    // Lines made up from wind or silence ("Υπότιτλοι AUTHORWAVE", a lone "Ευχαριστώ.") are left out.
    const { words, dropped } = dropPhantoms(wordsFromWhisper(json));
    // Greek asks with ";", whisper writes "?".
    if (language === 'el') for (const w of words) w.text = w.text.replace(/\?/g, ';');
    const fresh = loadProject(projectId);
    fresh.assets[assetId].transcript = { language, source: 'whisper', model: k, words, ...(dropped.length ? { dropped } : {}) };
    saveProject(fresh);
    return fresh.assets[assetId];
  } finally {
    progress = null;
    for (const f of [wav, base + '.json']) fs.rmSync(f, { force: true });
  }
}

/** Which engine transcribes: asked for, else the setting, else ElevenLabs when there is a key and this computer otherwise. */
export function transcribeEngine(requested) {
  if (requested === 'local' || requested === 'elevenlabs') return requested;
  const c = readConfig().transcribeEngine;
  if (c === 'local' || c === 'elevenlabs') return c;
  return elevenLabsKey() ? 'elevenlabs' : 'local';
}

export async function transcribe(projectId, assetId, { engine, languageCode } = {}) {
  if (transcribeEngine(engine) === 'local') return transcribeLocal(projectId, assetId, { languageCode });
  return eleven.transcribeAsset(projectId, assetId, { languageCode });
}
