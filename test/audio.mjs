// Background noise: does check_noise find hum, hiss, rumble and clicks under a voice (and nothing under a clean one),
// and does cleaning take them out without touching the voice or its length? Runs on made-up sounds, no files needed.
// Run: node test/audio.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'montaz-audio-'));
process.env.MONTAZ_HOME = path.join(tmp, 'home');
process.env.MONTAZ_WORKSPACE = path.join(tmp, 'workspace');

const { run, registerMedia } = await import('../core/media.mjs');
const store = await import('../core/project.mjs');
const clean = await import('../core/audioclean.mjs');
const m = await import('../shared/model.js');

const ok = (cond, msg) => {
  if (!cond) throw new Error('FAILED: ' + msg);
  console.log('  ok  ' + msg);
};

// A voice-like sound: a 140 Hz voice with its harmonics, in phrases of 1.2 s with 0.6 s pauses, for 18 s.
const D = 18;
const voice = "0.25*(sin(2*PI*140*t)+0.6*sin(2*PI*280*t)+0.4*sin(2*PI*420*t)+0.25*sin(2*PI*700*t)+0.15*sin(2*PI*1400*t))*(1+0.3*sin(2*PI*5*t))*between(mod(t,1.8),0.1,1.3)";
const make = async (name, noise = null, extra = []) => {
  const file = path.join(tmp, name);
  const inputs = ['-f', 'lavfi', '-t', String(D), '-i', `aevalsrc='${voice}':s=48000`];
  const args = noise
    ? ['-y', '-v', 'error', ...inputs, '-f', 'lavfi', '-t', String(D), '-i', noise, '-filter_complex', '[1:a]aformat=channel_layouts=mono[n];[0:a][n]amix=inputs=2:normalize=0[out]', '-map', '[out]', ...extra, file]
    : ['-y', '-v', 'error', ...inputs, ...extra, file];
  const r = await run(args);
  if (r.code) throw new Error(`${name}: ${r.stderr}`);
  return file;
};
const files = {
  clean: await make('clean.wav'),
  hum: await make('hum.wav', "aevalsrc='0.006*sin(2*PI*50*t)+0.003*sin(2*PI*100*t)+0.002*sin(2*PI*150*t)':s=48000"),
  hiss: await make('hiss.wav', 'anoisesrc=c=white:a=0.02:r=48000:s=1,highpass=f=3000'),
  // Made the same on every run (s is the seed). In the second one the rumble breaks nearly every pause into short pieces.
  rumble: await make('rumble.wav', 'anoisesrc=c=brown:a=1:r=48000:s=1,lowpass=f=90,volume=0.15'),
  gusts: await make('gusts.wav', 'anoisesrc=c=brown:a=1:r=48000:s=49,lowpass=f=90,volume=0.15'),
  clicks: await make('clicks.wav', "aevalsrc='if(lt(random(0),0.00004),0.3*(random(1)-0.5),0)+0.0005*(random(2)-0.5)':s=48000"),
};

try {
  console.log('finding the noise');
  const an = {};
  for (const [k, f] of Object.entries(files)) an[k] = clean.analyzeNoise(await clean.readSamples(f));
  ok(an.clean.measured && !an.clean.findings.length && an.clean.advice === null, `a voice that pauses in digital silence (generated) is clean`);
  const quiet = clean.analyzeNoise(await clean.readSamples(await make('quiet.wav', 'anoisesrc=c=pink:a=0.0007:r=48000:s=1')));
  ok(quiet.pauseSeconds > 3 && !quiet.findings.length && quiet.advice === null, `a quiet room under a voice is clean (noise ${quiet.floorDb} dB)`);
  const steady = new Float32Array(48000 * 4).map((_, i) => 0.3 * Math.sin((2 * Math.PI * 140 * i) / 24000));
  const ns = clean.analyzeNoise(steady);
  ok(!ns.measured && !ns.findings.length && ns.advice === null, 'a sound that never pauses is not called noisy');
  ok(an.hum.hum === 50 && an.hum.advice === 'hum', `50 Hz mains hum is found (${an.hum.findings})`);
  ok(an.hiss.hiss && an.hiss.advice === 'hiss', `hiss is found (${an.hiss.findings})`);
  ok(an.rumble.rumble && an.rumble.advice === 'rumble', `low rumble is found (${an.rumble.findings})`);
  ok(an.gusts.rumble && an.gusts.advice === 'rumble', `and when it breaks the pauses into short pieces (${an.gusts.findings})`);
  ok(an.clicks.crackle && an.clicks.advice === 'crackle', `clicks are found (${an.clicks.clicksPerMin} a minute)`);
  ok(!an.hum.crackle && !an.hiss.crackle && !an.rumble.crackle && !an.clean.crackle, 'steady noises and the voice are not taken for clicks');

  console.log('taking it out');
  for (const k of ['hum', 'hiss', 'rumble', 'clicks']) {
    const out = path.join(tmp, `${k}-clean.wav`);
    const r = await run(['-y', '-v', 'error', '-i', files[k], '-af', clean.filterFor(an[k].advice, an[k]), '-c:a', 'pcm_s16le', out]);
    ok(r.code === 0, `${k}: the "${an[k].advice}" filters run`);
    const x = await clean.readSamples(out);
    const after = clean.analyzeNoise(x);
    const flag = { hum: 'hum', hiss: 'hiss', rumble: 'rumble', clicks: 'crackle' }[k];
    ok(!after[flag] && (k === 'clicks' || after.floorDb < an[k].floorDb - 15), `${k}: gone afterwards (noise ${an[k].floorDb} → ${after.floorDb} dB)`);
    ok(Math.abs(after.voiceDb - an[k].voiceDb) < 1.5, `${k}: the voice keeps its level (${an[k].voiceDb} → ${after.voiceDb} dB)`);
    ok(Math.abs(x.length - (await clean.readSamples(files[k])).length) <= 1, `${k}: same length, so the timeline stays in sync`);
  }

  console.log('in a project');
  const p = store.createProject('Noise test');
  const hum = await registerMedia(p.id, files.hum);
  let pj = store.loadProject(p.id);
  const a = m.addClip(pj, { assetId: hum.id, start: 0, in: 2, duration: 10 }, 'A1');
  const b = m.addClip(pj, { assetId: hum.id, start: 12, in: 0, duration: 3 }, 'A1');
  store.saveProject(pj);
  const reports = await clean.checkNoise(p.id, [a.id, b.id]);
  ok(reports.length === 1 && reports[0].advice === 'hum', 'two clips of one file: one report');
  ok(/mains hum 50 Hz.*clean_audio preset "hum"/.test(clean.describeNoise(reports)), 'the report names the hum and the preset');
  let r = await clean.cleanClips(p.id, [a.id, b.id], 'hum');
  const cleaned = r.project.assets[m.findClip(r.project, a.id).clip.assetId];
  ok(r.changed === 2 && r.files === 1 && cleaned.cleanOf === hum.id && cleaned.clean === 'hum', 'both clips switch to one cleaned copy; the original is kept');
  ok(m.findClip(r.project, a.id).clip.in === 2 && m.findClip(r.project, a.id).clip.duration === 10, 'the clips keep their place in the sound');
  ok((await clean.checkNoise(p.id, [a.id]))[0].clean === 'hum' && !(await clean.checkNoise(p.id, [a.id]))[0].findings.length, 'checking again: the cleaned copy is clean');
  ok(store.listVersions(p.id).some((v) => /clean sound:? hum/.test(v.label)), 'cleaning is a version (undo)');
  r = await clean.cleanClips(p.id, [a.id], 'original');
  ok(m.findClip(r.project, a.id).clip.assetId === hum.id && m.findClip(r.project, b.id).clip.assetId === cleaned.id, '"original" switches back only the clips asked');
  const count = Object.keys(r.project.assets).length;
  r = await clean.cleanClips(p.id, [a.id], 'hum');
  ok(Object.keys(r.project.assets).length === count && m.findClip(r.project, a.id).clip.assetId === cleaned.id, 'the same cleaning again reuses the copy');
  r = await clean.cleanClips(p.id, [a.id], 'strong');
  ok(r.project.assets[m.findClip(r.project, a.id).clip.assetId].cleanOf === hum.id, 'another cleaning is made from the original, not on top of the first');

  console.log('a video with sound');
  const mp4 = path.join(tmp, 'talk.mp4');
  const v = await run(['-y', '-v', 'error', '-f', 'lavfi', '-t', '4', '-i', 'testsrc=size=320x240:rate=25', '-i', files.hiss, '-t', '4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', mp4]);
  ok(v.code === 0, 'test video made');
  const vid = await registerMedia(p.id, mp4);
  pj = store.loadProject(p.id);
  const vc = m.addClip(pj, { assetId: vid.id, start: 0 }, 'V1');
  store.saveProject(pj);
  r = await clean.cleanClips(p.id, [vc.id], 'hiss');
  const va = r.project.assets[m.findClip(r.project, vc.id).clip.assetId];
  ok(va.type === 'video' && va.hasAudio && va.cleanOf === vid.id && Math.abs(va.duration - vid.duration) < 0.1 && va.width === 320, 'the picture is kept as it is and only the sound is cleaned');

  console.log('swapping a file in a clip');
  pj = store.loadProject(p.id);
  m.updateClip(pj, b.id, { assetId: hum.id });
  ok(m.findClip(pj, b.id).clip.assetId === hum.id, 'assetId swaps the file and keeps the clip');
  let msg = '';
  try {
    m.updateClip(pj, b.id, { assetId: vid.id });
  } catch (e) {
    msg = e.message;
  }
  ok(/audio clip needs an audio file; ".*" is a video/.test(msg), 'a file of another kind is refused');

  console.log('\nBackground noise OK.');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
