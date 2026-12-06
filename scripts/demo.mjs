// Builds the demo project "Event Horizon" (the video in the README), so there is something to look at on first start:
//   npm run demo
// Everything is made here: the shots are drawn by shaders and exported by Montaz itself, the music is computed.
// The narration is a recording made once with ElevenLabs, so nothing is downloaded and no credits are used. It needs the built interface (npm run build).
import fs from 'node:fs';
import path from 'node:path';
import { importMedia } from '../core/media.mjs';
import { startJob } from '../core/render-client.mjs';
import { APP_ROOT } from '../core/config.mjs';
import * as store from '../core/project.mjs';
import * as m from '../shared/model.js';
import { SHOTS } from './demo/shots.mjs';
import { soundtrack } from './demo/sound.mjs';
import * as g from './demo/graphics.mjs';

let p = store.createProject('Event Horizon (demo)', '16:9', 30);
const dir = path.join(store.projectDir(p.id), 'media');
fs.mkdirSync(dir, { recursive: true });

// 1. The shots: each is a project with one graphic, exported to a video file like any other footage.
for (const shot of SHOTS) {
  const s = store.createProject('demo-shot', '16:9', 30);
  m.addClip(s, { type: 'graphic', start: 0, duration: shot.seconds, html: shot.html });
  store.saveProject(s);
  console.log(`Drawing "${shot.name}"…`);
  const st = await startJob({ type: 'video', projectId: s.id, output: path.join(dir, shot.name), fps: 30, crf: 18, preset: 'medium' }).done;
  fs.rmSync(store.projectDir(s.id), { recursive: true, force: true });
  if (st.state !== 'done') throw new Error(st.error || 'Drawing the shot failed.');
}

// 2. The sound.
const CUTS = [0, 4.4, 8, 15.4, 20];
const END = 23.6;
// The narration (one ElevenLabs recording, voice.mp3): where each line starts on the timeline, and its part of the file.
const LINES = [
  { at: 5.1, from: 0, to: 2.3 },
  { at: 8.7, from: 2.55, to: 5.42 },
  { at: 12, from: 5.55, to: 8 },
  { at: 16, from: 8.19, to: 9.42 },
  { at: 17.7, from: 9.53, to: 11.43 },
];
// Its words with their times in the file, as ElevenLabs returned them: the captions follow these.
const words = `Travel 0 .4|to .48 .56|the .64 .72|heart .88 1.12|of 1.16 1.2|our 1.28 1.36|galaxy. 1.44 2.08
Something 2.64 2.96|there 3.04 3.28|weighs 3.36 3.68|four 3.76 4|million 4.24 4.64|Suns. 4.72 5.26
Its 5.6 5.76|gravity 5.84 6.32|bends 6.48 6.8|light 6.88 7.12|itself. 7.24 7.79
Cross 8.24 8.56|the 8.64 8.72|edge… 8.8 9.26
and 9.6 9.68|not 9.76 9.92|even 10.04 10.16|light 10.24 10.48|comes 10.56 10.8|back. 10.88 11.3`
  .split(/[|\n]/)
  .map((w) => w.split(' '))
  .map(([text, start, end]) => ({ text, start: Number(start), end: Number(end) }));
const voiceFile = path.join(dir, 'Narration.mp3');
fs.copyFileSync(path.join(APP_ROOT, 'scripts', 'demo', 'voice.mp3'), voiceFile);
fs.writeFileSync(path.join(dir, 'Soundtrack.wav'), soundtrack(END, [0.5, ...CUTS.slice(1)], [[2.9, 4.4], [6, 8], [13.4, 15.4], [17.6, 20]], LINES.map((l) => [l.at, l.at + l.to - l.from])));

// 3. The edit.
const assets = await importMedia(p.id, [...SHOTS.map((s) => path.join(dir, s.name)), voiceFile, path.join(dir, 'Soundtrack.wav')]);
p = store.loadProject(p.id);
const track = (id, name) => (m.ensureTrack(p, id, 'visual').name = name);
track('V2', 'Graphics');
track('V3', 'Titles');
track('V4', 'Cinema bars');
SHOTS.forEach((s, i) => m.addClip(p, { assetId: assets[i].id, start: CUTS[i], duration: CUTS[i + 1] - CUTS[i], fadeIn: i ? 0 : 0.8 }, 'V1'));
const [voice, music] = assets.slice(SHOTS.length);
p.assets[voice.id].transcript = { language: 'en', words };
for (const l of LINES) m.addClip(p, { assetId: voice.id, start: l.at, in: l.from, duration: l.to - l.from, fadeIn: 0.02, fadeOut: 0.08 }, 'A1');
m.addClip(p, { assetId: music.id, start: 0 }, 'A2');

const graphic = (name, start, duration, html, t) => m.addClip(p, { type: 'graphic', name, start, duration, html }, t);
graphic('Title: Event Horizon', 0.5, 3.7, g.title, 'V3');
graphic('Counter: distance', 4.75, 3.1, g.counter({ heading: 'Distance from Earth', to: 26000, unit: 'light-years', seconds: 1.7 }), 'V2');
graphic('Counter: mass', 8.3, 2.9, g.counter({ heading: 'Sagittarius A*', to: 4300000, unit: 'times the mass of the Sun', seconds: 1.6, size: '5.6vw', left: '5vw', top: '18vh' }), 'V2');
graphic('Labels on the black hole', 11.4, 3.9, g.callouts({ offset: 3.4, shot: SHOTS[2].seconds }), 'V2');
for (const at of CUTS.slice(1, 4)) graphic('Flash', at - 0.15, 0.6, g.flash, 'V3');
graphic('Cinema bars', 0, 20, g.bars, 'V4');
graphic('End card', 20, END - 20, g.endCard(path.join(APP_ROOT, 'build', 'icon.png')), 'V3');

p.captions = { ...p.captions, ...m.CAPTION_PRESETS.reveal, enabled: true, preset: 'reveal', fontFamily: 'Manrope Variable', fontWeight: 700, fontSize: 46, highlight: '#ffb45e', strokeWidth: 0, shadow: true, y: 0.94, maxWords: 8, maxChars: 44 };
store.saveProject(p, { source: 'user', label: 'demo' });
console.log(`Demo project created: ${store.projectDir(p.id)}`);
