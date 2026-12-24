// The check of a film before it is shown: mistakes put into a timeline on purpose are found and told, a film that is in
// order is left in peace, and a finished file with black, silence and the wrong length is noticed.
//   node test/check.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as m from '../shared/model.js';
import { checkTimeline, describeFindings, isHeard, shotsOf, tellFinding } from '../shared/check.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'montaz-check-'));
process.env.MONTAZ_HOME = path.join(tmp, 'home');
const ok = (s) => console.log(`ok  ${s}`);
const film = () => {
  const p = m.newProject('Test', '16:9', 30);
  const video = (id, more = {}) => (p.assets[id] = { id, type: 'video', name: `${id}.mp4`, path: `${id}.mp4`, duration: 60, width: 1920, height: 1080, fps: 30, hasAudio: true, ...more });
  for (const id of ['sea', 'dog', 'walk', 'table']) video(id);
  p.assets.song = { id: 'song', type: 'audio', name: 'song.mp3', path: 'song.mp3', duration: 180, hasAudio: true };
  p.assets.photo = { id: 'photo', type: 'image', name: 'photo.jpg', path: 'photo.jpg', width: 3000, height: 2000 };
  return p;
};
const kindsOf = (p) => checkTimeline(p).map((f) => f.kind);

// In order: nothing is said about it.
{
  const p = film();
  m.addClip(p, { assetId: 'sea', start: 0, in: 2, duration: 5 }, 'V1');
  m.addClip(p, { assetId: 'dog', start: 5, in: 10, duration: 4, transition: { kind: 'crossfade', duration: 0.5 } }, 'V1');
  m.addClip(p, { assetId: 'photo', start: 9, duration: 5, motion: { from: { scale: 1 }, to: { scale: 1.1 } } }, 'V1');
  m.addClip(p, { assetId: 'walk', start: 14, in: 0, duration: 6 }, 'V1');
  m.addClip(p, { type: 'text', text: 'Autumn', start: 0.5, duration: 3 }, 'V2');
  m.addClip(p, { assetId: 'song', start: 0, duration: 20, volume: 0.25, duck: 0.35, fadeOut: 2 }, 'A2');
  assert.deepEqual(checkTimeline(p), []);
  assert.match(describeFindings([]), /nothing wrong/);
  assert.deepEqual(shotsOf(p).map((s) => [s.from, s.to]), [[0, 5], [5, 9], [9, 14], [14, 20]]);
  ok('a film in order is left in peace');
}

// One of each mistake.
{
  const p = film();
  p.assets.sea.transcript = { language: 'en', words: [{ text: 'wonderful', start: 6.6, end: 7.4 }, { text: 'day', start: 7.5, end: 7.9 }] };
  m.addClip(p, { assetId: 'sea', start: 0, in: 2, duration: 5 }, 'V1'); // ends inside "wonderful"
  m.addClip(p, { assetId: 'dog', start: 6, in: 10, duration: 4, transition: 'crossfade' }, 'V1'); // a hole before it: no crossfade either
  m.addClip(p, { assetId: 'dog', start: 10, in: 11, duration: 3 }, 'V1'); // the same moment again
  m.addClip(p, { assetId: 'table', start: 13, in: 0, duration: 0.1 }, 'V1'); // a blink
  m.addClip(p, { assetId: 'photo', start: 13.1, duration: 12 }, 'V1'); // stands still
  m.addClip(p, { assetId: 'walk', start: 25.1, in: 0, duration: 4, speed: 8, scale: 2 }, 'V1'); // fast with its sound, enlarged
  m.addClip(p, { type: 'text', text: 'Eleven words that nobody is able to read in half a second', start: 1, duration: 0.6 }, 'V2');
  m.addClip(p, { assetId: 'song', start: 0, duration: 12 }, 'A2'); // stops early, cut off
  const found = checkTimeline(p);
  for (const kind of ['empty', 'transition', 'twice', 'blink', 'still', 'fastsound', 'enlarged', 'reading', 'musicends', 'abrupt', 'word']) assert.ok(found.some((f) => f.kind === kind), `${kind} is found`);
  const hole = found.find((f) => f.kind === 'empty');
  assert.deepEqual([hole.at, hole.to, hole.sure], [5, 6, true]);
  assert.equal(found.find((f) => f.kind === 'word').text, 'wonderful');
  assert.ok(found.find((f) => f.kind === 'twice').seconds >= 2.9);
  assert.ok(found.every((f, i) => !i || f.at >= found[i - 1].at));
  const words = describeFindings(found);
  assert.match(words, /Put right \(\d+\):[\s\S]*nothing on the screen until 0:06[\s\S]*Worth a look/);
  for (const f of found) for (const lang of ['en', 'el']) assert.doesNotMatch(tellFinding(f, lang), /undefined|NaN|null/);
  assert.match(tellFinding(hole, 'el'), /άδεια οθόνη ως το 0:06/);
  ok(`${found.length} mistakes put in on purpose are found and told`);
}

// Files that are gone, a long row from one recording, slow motion of 30 fps, the picture over before the sound.
{
  const p = film();
  for (let i = 0; i < 6; i++) m.addClip(p, { assetId: 'sea', start: i * 3, in: i * 6, duration: 3 }, 'V1');
  m.addClip(p, { assetId: 'dog', start: 18, in: 0, duration: 4, speed: 0.4 }, 'V1');
  m.addClip(p, { assetId: 'walk', start: 22, in: 0, duration: 3 }, 'V1');
  m.addClip(p, { assetId: 'song', start: 0, duration: 40, fadeOut: 1, volume: 0.2 }, 'A2');
  p.assets.walk.missing = true;
  const found = checkTimeline(p);
  for (const kind of ['missing', 'jerky', 'soundonly']) assert.ok(found.some((f) => f.kind === kind), kind);
  p.assets.walk.missing = false;
  assert.ok(kindsOf(p).includes('alike'));
  ok('files that are gone, rows of alike clips, jerky slow motion, sound without a picture');
}

// Without a sound: said once, and nothing about a video track that is only quiet for a while.
{
  const p = film();
  m.addClip(p, { assetId: 'sea', start: 0, duration: 8, muted: true }, 'V1');
  assert.equal(isHeard(p), false);
  assert.deepEqual(kindsOf(p), ['nosound']);
  m.updateClip(p, m.allClips(p)[0].clip.id, { muted: false });
  assert.equal(isHeard(p), true);
  assert.deepEqual(kindsOf(p), []);
  ok('a film without any sound');
}

// One recording cut into many pieces (a talk) is not a row of alike clips, and a pause cut out is not a word cut in two.
{
  const p = film();
  p.assets.sea.transcript = { language: 'en', words: Array.from({ length: 20 }, (_, i) => ({ text: `w${i}`, start: i * 2 + 0.2, end: i * 2 + 1.2 })) };
  for (let i = 0; i < 8; i++) m.addClip(p, { assetId: 'sea', start: i * 1.4, in: i * 2, duration: 1.4 }, 'V1');
  assert.deepEqual(kindsOf(p), []);
  ok('a talk with its pauses cut out is in order');
}

// The finished file.
{
  const { run } = await import('../core/media.mjs');
  const { lookAtFilm, tellFilm } = await import('../core/filmcheck.mjs');
  const make = (name, video, audio) => run(['-y', '-f', 'lavfi', '-i', video, ...(audio ? ['-f', 'lavfi', '-i', audio] : []), '-c:v', 'libx264', '-preset', 'ultrafast', '-g', '15', '-pix_fmt', 'yuv420p', ...(audio ? ['-c:a', 'aac'] : []), path.join(tmp, name)]).then(() => path.join(tmp, name));
  const bad = await make('bad.mp4', "testsrc2=s=640x360:r=30:d=14,drawbox=t=fill:c=black:enable='between(t,5,7)'", "sine=f=440:d=14,volume=0.5:enable='lt(t,8)',volume=0:enable='gte(t,8)'");
  const good = await make('good.mp4', 'testsrc2=s=640x360:r=30:d=6', 'sine=f=440:d=6,volume=1.6');
  const mute = await make('mute.mp4', 'testsrc2=s=640x360:r=30:d=6');
  const x = await lookAtFilm(bad);
  assert.ok(x.black.length && x.black.every((t) => t >= 4.9 && t <= 7.1), `black at ${x.black}`);
  assert.match(tellFilm(x, { length: 20 }), /it is 0:14\.\d+ long, the timeline 0:20[\s\S]*black at 0:0[567][\s\S]*silent at 0:08/);
  assert.match(tellFilm(await lookAtFilm(good), { length: 6 }), /in order/);
  const quiet = await lookAtFilm(mute);
  assert.match(tellFilm(quiet), /it has no sound/);
  assert.match(tellFilm(quiet, { quiet: true }), /nothing black in it\. It has NO SOUND/);
  assert.doesNotMatch(tellFilm(quiet, { quiet: true }), /in order/);
  ok('a finished file: length, black, silence, no sound at all');
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log('\ncheck: all good');
