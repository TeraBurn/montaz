// Background noise: finding it in a recording (analyzeNoise) and taking it out (cleanClips).
// A cleaned sound is a new file in the project. The clips switch to it and the original stays (asset.cleanOf),
// so "original" brings it back, and the preview and the export hear the same thing.
import fs from 'node:fs';
import path from 'node:path';
import { run, registerMedia } from './media.mjs';
import { sourceFile, loadProject, mediaFile, saveProject } from './project.mjs';
import { isolateVoice } from './elevenlabs.mjs';
import { findClip } from '../shared/model.js';
import { CLEAN_IDS, CLEAN_PRESETS } from '../shared/clean.js';

export const RATE = 24000;
const FRAME = 480; // 20 ms
const N = 4096; // FFT: 5.9 Hz a bin, enough to tell 50 Hz hum from 60 Hz
const MAX_SECONDS = 600;

/** The sound of a file as mono samples at RATE (the first ten minutes at most). */
export async function readSamples(file, { from = 0, duration = MAX_SECONDS } = {}) {
  // 16-bit, not float: to 16 bits FFmpeg averages the channels of a stereo file; to float it adds them at 0.707 each,
  // which puts a voice that is the same on both sides 3 dB too high (and a full-scale mix "over" full scale).
  const r = await run(['-hide_banner', '-loglevel', 'error', '-ss', String(from), '-t', String(duration), '-i', file, '-map', '0:a:0', '-ac', '1', '-ar', String(RATE), '-f', 's16le', '-'], { binary: true });
  if (r.code !== 0) throw new Error(`Could not read the sound of "${path.basename(file)}": ${r.stderr.slice(-300)}`);
  const n = Math.floor(r.stdout.length / 2);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = r.stdout.readInt16LE(i * 2) / 32768;
  return out;
}

const HANN = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));

/** Power spectrum (bins 0…N/2) of N samples from `at`. */
function power(x, at) {
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  for (let i = 0; i < N; i++) re[i] = x[at + i] * HANN[i];
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j]] = [re[j], re[i]];
  }
  for (let len = 2; len <= N; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < N; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
  const out = new Float64Array(N / 2 + 1);
  for (let i = 0; i <= N / 2; i++) out[i] = re[i] * re[i] + im[i] * im[i];
  return out;
}

const dB = (v) => 10 * Math.log10(v + 1e-15);
const median = (a) => {
  if (!a.length) return 0;
  const s = Float64Array.from(a).sort();
  return s[Math.floor(s.length / 2)];
};

/**
 * What is under a voice, measured in its pauses: { duration, voiceDb, floorDb, snr, pauseSeconds, digitalSilence,
 * hum (50|60|null), hiss, rumble, clicksPerMin, crackle, clipped, findings: [...], advice: preset id or null }.
 */
export function analyzeNoise(x) {
  const duration = x.length / RATE;
  const frames = Math.floor(x.length / FRAME);
  if (frames < 25) return { duration, empty: true, findings: [], advice: null };
  // Two levels a frame: its loudness (db), and its steady level (lev: the median of its twenty 1 ms pieces), which a
  // click does not lift, so a pause with clicks in it still counts as a pause.
  const db = new Float64Array(frames);
  const lev = new Float64Array(frames);
  const ms = new Float64Array(20);
  for (let f = 0; f < frames; f++) {
    let s = 0;
    for (let k = 0; k < 20; k++) {
      let q = 0;
      for (let i = f * FRAME + k * 24; i < f * FRAME + (k + 1) * 24; i++) q += x[i] * x[i];
      ms[k] = q / 24;
      s += q;
    }
    db[f] = dB(s / FRAME);
    lev[f] = dB(median(ms));
  }
  const live = Array.from(db).filter((d) => d > -90).sort((a, b) => a - b);
  if (live.length < 25) return { duration, empty: true, findings: [], advice: null };
  const voiceDb = live[Math.floor(0.95 * live.length)];
  const digitalSilence = 1 - live.length / frames;
  const quantile = (arr, q) => arr[Math.min(arr.length - 1, Math.floor(q * arr.length))];
  const sorted = (arr) => Array.from(arr).filter((d) => d > -90).sort((x, y) => x - y);

  // The floor: the quietest sound that is not digital silence (generated voices have exact zeros between lines; those
  // are no noise). The pauses: runs of at least 160 ms within 6 dB of it. A steady noise fills them; a clean voice has
  // only its fades there, so its floor is very low.
  const pausesIn = (lv) => {
    const thr = Math.min(voiceDb - 12, quantile(sorted(lv), 0.03) + 6);
    const found = [];
    for (let f = 0; f < frames; ) {
      if (lv[f] > -90 && lv[f] < thr) {
        let g = f;
        while (g < frames && lv[g] > -90 && lv[g] < thr) g++;
        if (g - f >= 8) found.push([f, g]);
        f = g;
      } else f++;
    }
    return found;
  };
  let runs = pausesIn(lev);
  // A low rumble swings so much from one 20 ms frame to the next that its pauses break up: then look again with the
  // level over 100 ms (the median of five frames). The same when the pieces are too short to take a spectrum of. Not when the sound stops in digital silence: there the quiet
  // frames are a clean voice's fades and breaths, which the longer view would take for noise.
  const spectra = (found) => found.reduce((n, [x, y]) => n + Math.max(0, Math.floor(((y - x) * FRAME - N) / (N / 2)) + 1), 0);
  if ((runs.reduce((n, [x, y]) => n + y - x, 0) < 25 || spectra(runs) < 2) && digitalSilence <= 0.02) {
    const sm = new Float64Array(frames);
    for (let f = 0; f < frames; f++) sm[f] = median([lev[f - 2], lev[f - 1], lev[f], lev[f + 1], lev[f + 2]].filter((v) => v !== undefined && v > -90));
    runs = pausesIn(sm);
  }
  const pct = (q) => quantile(sorted(lev), q);
  const pauseFrames = runs.flatMap(([a, b]) => Array.from({ length: b - a }, (_, i) => lev[a + i]));
  const pauseSeconds = (pauseFrames.length * FRAME) / RATE;
  // Without pauses there is nothing to measure the noise in, unless the voice stops in digital silence (a clean,
  // generated voice); then the floor is that silence.
  const measured = pauseSeconds >= 0.5 || digitalSilence > 0.02;
  const floorDb = pauseSeconds >= 0.5 ? median(pauseFrames) : digitalSilence > 0.02 ? -96 : pct(0.03);
  const snr = voiceDb - floorDb;
  const audible = pauseSeconds >= 0.5 && floorDb > -66 && snr > 6;

  // The spectrum of the pauses.
  const spec = new Float64Array(N / 2 + 1);
  let windows = 0;
  for (const [a, b] of runs) {
    for (let at = a * FRAME; at + N <= b * FRAME && windows < 400; at += N / 2) {
      const pw = power(x, at);
      for (let i = 0; i < spec.length; i++) spec[i] += pw[i];
      windows++;
    }
  }
  const df = RATE / N;
  const bin = (f) => Math.round(f / df);
  let hum = null;
  let hiss = false;
  let rumble = false;
  if (windows >= 2 && audible) {
    const humScore = (f0) => {
      let count = 0;
      for (let k = 1; k * f0 < 1000; k++) {
        const c = bin(k * f0);
        const peak = Math.max(spec[c - 1], spec[c], spec[c + 1]);
        const ref = [];
        for (let i = bin(k * f0 - 40); i <= bin(k * f0 + 40); i++) if (Math.abs(i * df - k * f0) >= 16) ref.push(spec[i]);
        if (dB(peak) - dB(median(ref)) > 10) count++;
      }
      return count;
    };
    const s50 = humScore(50);
    const s60 = humScore(60);
    if (Math.max(s50, s60) >= 2) hum = s60 > s50 ? 60 : 50;
    // The rest of the noise, without the hum's harmonics (and the spread of the window around them).
    const near = (i) => hum && Math.abs(i * df - hum * Math.round((i * df) / hum)) < 20 && i * df < 1000;
    let low = 0;
    let mid = 0;
    let high = 0;
    let total = 0;
    for (let i = bin(20); i <= bin(11500); i++) {
      total += spec[i];
      if (near(i)) continue;
      const f = i * df;
      if (f < 120) low += spec[i];
      else if (f < 4000) mid += spec[i];
      else high += spec[i];
    }
    const all = low + mid + high || 1;
    // When the hum is nearly all of the noise, what is left is only its spread: no rumble or hiss to report.
    if (!hum || all / (total || 1) > 0.25) {
      rumble = low / all > 0.6;
      hiss = high / all > 0.3;
    }
  }

  // Clicks in the pauses: a burst of at most a millisecond or two whose sharpness (second difference) stands far above
  // the 20 ms around it. Speech, breath and steady noise never do that; a click or a crackle does.
  let jumps = 0;
  const B = 24; // 1 ms
  for (const [ra, rb] of runs) {
    const from = ra * FRAME + 1;
    const blocks = Math.floor((rb * FRAME - 1 - from) / B);
    const en = new Float64Array(blocks);
    for (let k = 0; k < blocks; k++) {
      let s2 = 0;
      for (let i = from + k * B; i < from + (k + 1) * B; i++) {
        const e = x[i] - 0.5 * (x[i - 1] + x[i + 1]);
        s2 += e * e;
      }
      en[k] = s2 / B;
    }
    let last = -1e9;
    for (let k = 20; k < blocks - 20; k++) {
      if (en[k] < 1e-6 || k - last < 5) continue;
      const around = [];
      for (let j = k - 20; j <= k + 20; j++) if (Math.abs(j - k) > 2) around.push(en[j]);
      if (en[k] > 25 * median(around)) {
        jumps++;
        last = k;
      }
    }
  }
  const clicksPerMin = pauseSeconds > 1 ? (jumps / pauseSeconds) * 60 : 0;
  const crackle = clicksPerMin > 20 && jumps >= 4;

  // Clipping: the wave cut flat at full scale.
  let clipped = 0;
  for (let i = 0, run = 0; i < x.length; i++) {
    if (Math.abs(x[i]) >= 0.995) run++;
    else {
      if (run >= 4) clipped++;
      run = 0;
    }
  }

  const findings = [];
  if (hum) findings.push('hum');
  if (hiss) findings.push('hiss');
  if (rumble) findings.push('rumble');
  if (crackle) findings.push('crackle');
  if (audible && !findings.length && floorDb > -62) findings.push('noise');
  if (clipped > 3) findings.push('clipping');
  const fixable = findings.filter((f) => f !== 'clipping');
  let advice = null;
  if (audible && floorDb > -35 && snr < 15) advice = 'isolate';
  else if (fixable.length > 1) advice = 'strong';
  else if (fixable.length === 1) advice = { hum: 'hum', hiss: 'hiss', rumble: 'rumble', crackle: 'crackle', noise: 'hiss' }[fixable[0]];
  else if (audible) advice = 'voice';
  const r1 = (n) => Math.round(n * 10) / 10;
  return { duration: r1(duration), measured, voiceDb: r1(voiceDb), floorDb: r1(floorDb), snr: r1(snr), pauseSeconds: r1(pauseSeconds), digitalSilence: r1(digitalSilence), hum, hiss, rumble, clicksPerMin: Math.round(clicksPerMin), crackle, clipped, findings, advice };
}

const rootOf = (p, a) => (a?.cleanOf && p.assets[a.cleanOf]) || a;
const hasSound = (a) => a && (a.type === 'audio' || (a.type === 'video' && a.hasAudio));

/** The clips of a list (or of a track) that carry sound. */
export function soundClips(p, clipIds) {
  return clipIds.map((id) => findClip(p, id)?.clip).filter((c) => c && (c.type === 'audio' || c.type === 'video') && hasSound(p.assets[c.assetId]));
}

/** One report per file the given clips play (a cleaned copy where they use one: { clean: preset, original: name }). */
export async function checkNoise(projectId, clipIds) {
  const p = loadProject(projectId);
  const files = new Map();
  for (const c of soundClips(p, clipIds)) files.set(c.assetId, p.assets[c.assetId]);
  if (!files.size) throw new Error('None of these clips has sound.');
  const out = [];
  for (const a of files.values()) {
    const r = analyzeNoise(await readSamples(sourceFile(projectId, a)));
    out.push({ assetId: a.id, name: a.name, ...(a.cleanOf ? { clean: a.clean, original: rootOf(p, a).name } : {}), ...r });
  }
  return out;
}

const NAMES = { hum: 'mains hum', hiss: 'hiss', rumble: 'low rumble (wind, traffic)', crackle: 'crackle and clicks', noise: 'steady noise', clipping: 'clipping (recorded too loud: noise cleaning cannot repair it)' };

/** The report Claude reads. */
export function describeNoise(reports) {
  if (!reports.length) return '';
  const clean = reports.filter((r) => !r.empty && r.measured && !r.findings.length && !r.advice);
  const lines = reports
    .filter((r) => !clean.includes(r))
    .map((r) => {
      if (r.empty) return `- ${r.name}: no sound.`;
      if (!r.measured) return `- ${r.name}: the sound never pauses, so the noise under it cannot be measured.`;
      const what = r.findings.map((f) => (f === 'hum' ? `${NAMES.hum} ${r.hum} Hz` : f === 'crackle' ? `${NAMES.crackle} (${r.clicksPerMin}/min)` : NAMES[f]));
      const already = r.clean ? ` (already cleaned with "${r.clean}")` : '';
      return `- ${r.name}${already}: ${what.length ? what.join(', ') : 'a faint noise'}; noise ${r.floorDb} dB, ${Math.round(r.snr)} dB under the voice${r.pauseSeconds < 1 ? ' (hardly any pauses to measure in)' : ''}${r.advice ? ` → clean_audio preset "${r.advice}"${r.clean ? ' (made from the original)' : ''}` : ''}.`;
    });
  if (!lines.length) return `${reports.length === 1 ? 'The sound is' : `All ${reports.length} files are`} clean: noise under ${Math.max(...clean.map((r) => r.floorDb)).toFixed(0)} dB in the pauses. Nothing to do.`;
  const head = clean.length ? `${clean.length} of ${reports.length} file(s) are clean. ` : '';
  return `${head}Background noise found:\n${lines.join('\n')}${reports.some((r) => r.advice === 'isolate') ? '\n"isolate" (ElevenLabs Voice Isolator) costs about 1,000 credits a minute: ask the person first; "strong" is the free alternative.' : ''}`;
}

/**
 * The FFmpeg filters of a preset, tuned with what analyzeNoise found. afftdn's noise floor (nf) is per frequency band,
 * about 15 dB above the level measured over the whole band; its own tracking (tn) undid the reduction in tests.
 * Mains hum: narrow notches (Q 30) on six harmonics, which leave the voice almost untouched.
 */
export function filterFor(preset, a = null) {
  const nf = Math.round(Math.min(-20, Math.max(-80, (a?.floorDb ?? -60) + 15)));
  const notches = (f0) => Array.from({ length: 6 }, (_, i) => `bandreject=f=${f0 * (i + 1)}:width_type=q:width=30`).join(',');
  switch (preset) {
    case 'voice': return `highpass=f=70,adeclick,afftdn=nr=12:nf=${nf}`;
    case 'hiss': return `highpass=f=60,afftdn=nr=24:nf=${nf}`;
    case 'hum': return `highpass=f=70,${notches(a?.hum || 50)}`;
    case 'crackle': return 'adeclick=window=55:overlap=75:threshold=2';
    case 'rumble': return `highpass=f=100,highpass=f=100,afftdn=nr=20:nf=${nf}`;
    case 'strong': return ['highpass=f=80', a?.hum ? notches(a.hum) : null, 'adeclick', `afftdn=nr=30:nf=${nf}`].filter(Boolean).join(',');
    default: throw new Error(`Unknown cleaning "${preset}". Choose one of: ${CLEAN_IDS.join(', ')}.`);
  }
}

/** A cleaned copy of an asset (made once per preset; later calls reuse it). */
export async function cleanAsset(projectId, assetId, preset) {
  const p = loadProject(projectId);
  const root = rootOf(p, p.assets[assetId]);
  if (!hasSound(root)) throw new Error(`"${root?.name || assetId}" has no sound.`);
  if (preset === 'original') return root;
  const made = Object.values(p.assets).find((a) => a.cleanOf === root.id && a.clean === preset && fs.existsSync(sourceFile(projectId, a)));
  if (made) return made;
  const src = sourceFile(projectId, root);
  const label = CLEAN_PRESETS.find((x) => x.id === preset)?.label || preset;
  const stem = path.basename(root.name, path.extname(root.name));
  // The picture is copied as it is: a kind of file that .mp4 cannot hold (WMV, old AVI) goes into .mkv, which holds all.
  const ext = root.type === 'video' ? (/\.(mp4|m4v|mov|mkv|webm)$/i.exec(src)?.[0].toLowerCase() || '.mkv') : '.wav';
  const out = mediaFile(projectId, `${stem}-${preset}${ext}`);
  const audioCodec = ext === '.wav' ? ['-c:a', 'pcm_s16le'] : ext === '.webm' ? ['-c:a', 'libopus', '-b:a', '160k'] : ['-c:a', 'aac', '-b:a', '256k'];
  const tmp = [];
  try {
    let args;
    if (preset === 'isolate') {
      // ElevenLabs Voice Isolator: the sound goes out as compact mono MP3, the voice comes back.
      const send = path.join(path.dirname(out), `.isolate-${process.pid}-${Date.now()}.mp3`);
      const back = send.replace(/\.mp3$/, '-back.mp3');
      tmp.push(send, back);
      const r = await run(['-y', '-v', 'error', '-i', src, '-map', '0:a:0', '-ac', '1', '-ar', '44100', '-b:a', '160k', send]);
      if (r.code !== 0) throw new Error(`Could not read the sound of "${root.name}": ${r.stderr.slice(-200)}`);
      fs.writeFileSync(back, await isolateVoice(fs.readFileSync(send), 'audio.mp3'));
      const dur = String(root.duration || MAX_SECONDS);
      args = root.type === 'video'
        ? ['-y', '-v', 'error', '-i', src, '-i', back, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-af', 'apad', '-t', dur, ...audioCodec, '-movflags', '+faststart', out]
        : ['-y', '-v', 'error', '-i', back, '-af', 'apad', '-t', dur, ...audioCodec, out];
    } else {
      const needs = preset !== 'crackle';
      const a = needs ? analyzeNoise(await readSamples(src)) : null;
      const af = filterFor(preset, a);
      args = root.type === 'video'
        ? ['-y', '-v', 'error', '-i', src, '-map', '0:v:0', '-map', '0:a:0', '-c:v', 'copy', '-af', af, ...audioCodec, '-movflags', '+faststart', out]
        : ['-y', '-v', 'error', '-i', src, '-map', '0:a:0', '-af', af, ...audioCodec, out];
    }
    const r = await run(args);
    if (r.code !== 0) {
      fs.rmSync(out, { force: true });
      throw new Error(`Cleaning "${root.name}" failed: ${r.stderr.slice(-300)}`);
    }
  } finally {
    for (const f of tmp) fs.rmSync(f, { force: true });
  }
  return registerMedia(projectId, out, { name: `${stem} (${label})${ext}`, cleanOf: root.id, clean: preset, ...(root.transcript ? { transcript: root.transcript } : {}),
    // The picture is the same, so what is known about it still holds.
    ...(root.repair ? { repair: root.repair } : {}), ...(root.smooth ? { smooth: root.smooth } : {}) });
}

/** Switch clips to a cleaned copy of their sound (or back to the original). One version, undoable. */
export async function cleanClips(projectId, clipIds, preset, { source = 'user' } = {}) {
  if (!CLEAN_IDS.includes(preset)) throw new Error(`Unknown cleaning "${preset}". Choose one of: ${CLEAN_IDS.join(', ')}.`);
  const before = loadProject(projectId);
  const clips = soundClips(before, clipIds);
  if (!clips.length) throw new Error('None of these clips has sound.');
  const made = new Map();
  for (const c of clips) {
    const root = rootOf(before, before.assets[c.assetId]);
    if (!made.has(root.id)) made.set(root.id, (await cleanAsset(projectId, root.id, preset)).id);
  }
  const p = loadProject(projectId);
  let changed = 0;
  for (const c of soundClips(p, clipIds)) {
    const to = made.get(rootOf(p, p.assets[c.assetId]).id);
    if (to && to !== c.assetId) {
      c.assetId = to;
      changed++;
    }
  }
  if (changed) saveProject(p, { source, label: preset === 'original' ? 'original sound' : `clean sound: ${preset}` });
  return { project: loadProject(projectId), changed, files: made.size };
}
