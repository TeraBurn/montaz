// Builds the demo project "Event Horizon" (the video in the README), so there is something to look at on first start:
//   npm run demo
// Everything is made here: the shots are drawn by shaders and exported by Montaz itself, the sound is computed.
// Nothing is downloaded and no ElevenLabs credits are used. It needs the built interface (npm run build).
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

// 2. The sound, with the words of the captions and when they come.
const CUTS = [0, 4.4, 8, 15.4, 20];
const END = 23.6;
fs.writeFileSync(path.join(dir, 'Soundtrack.wav'), soundtrack(END, [0.5, ...CUTS.slice(1)], [[2.9, 4.4], [6, 8], [13.4, 15.4], [17.6, 20]]));
const LINES = [
  [4.9, 7.5, 'Travel to the heart of our galaxy.'],
  [8.6, 11, 'Something there weighs four million Suns.'],
  [12, 14.9, 'Its gravity bends light itself.'],
  [15.9, 17.1, 'Cross the edge…'],
  [17.6, 19.5, 'and not even light comes back.'],
];
const words = LINES.flatMap(([from, to, text]) => {
  const list = text.split(' ');
  const total = list.reduce((s, w) => s + w.length + 2, 0);
  let t = from;
  return list.map((w) => {
    const start = t;
    t += ((to - from) * (w.length + 2)) / total;
    return { text: w, start: Math.round(start * 1000) / 1000, end: Math.round(t * 1000) / 1000 };
  });
});

// 3. The edit.
const assets = await importMedia(p.id, [...SHOTS.map((s) => path.join(dir, s.name)), path.join(dir, 'Soundtrack.wav')]);
p = store.loadProject(p.id);
const track = (id, name) => (m.ensureTrack(p, id, 'visual').name = name);
track('V2', 'Graphics');
track('V3', 'Titles');
track('V4', 'Cinema bars');
p.tracks = p.tracks.filter((t) => t.id !== 'A1'); // no narration in this one
SHOTS.forEach((s, i) => m.addClip(p, { assetId: assets[i].id, start: CUTS[i], duration: CUTS[i + 1] - CUTS[i], fadeIn: i ? 0 : 0.8 }, 'V1'));
const sound = assets[SHOTS.length];
p.assets[sound.id].transcript = { language: 'en', words };
m.addClip(p, { assetId: sound.id, start: 0 }, 'A2');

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
