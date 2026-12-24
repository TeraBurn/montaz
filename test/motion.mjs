// Motion through several points: the curve, points that stay on the picture through cuts and speed changes, zooms, and
// changes made by hand. It is sums only, so it takes a moment.
// Run: node test/motion.mjs
import * as m from '../shared/model.js';
import { addKey, keyLocal, keysAt, placeKey, zoomKeys, zoomMoment } from '../shared/motion.js';
import { moveClipTo } from '../shared/smooth.js';
import { onUntouched } from '../shared/repair.js';
import { rampMoment, sourceAt } from '../shared/speed.js';

const ok = (cond, msg) => {
  if (!cond) throw new Error('FAILED: ' + msg);
  console.log('  ok  ' + msg);
};
const near = (a, b, d = 0.002) => Math.abs(a - b) <= d;
const alike = (a, b, d) => ['x', 'y', 'scale'].every((f) => near(a[f], b[f], d));
const steps = (a, b, n = 200) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

const p = m.newProject ? m.newProject({ name: 'Motion' }) : m.createProject('Motion');
p.assets.v = { id: 'v', type: 'video', name: 'v.mp4', path: 'v.mp4', duration: 30, width: 1920, height: 1080, fps: 30, hasAudio: true };
p.assets.i = { id: 'i', type: 'image', name: 'i.png', path: 'i.png', duration: 0, width: 1920, height: 1080 };
const find = (id) => m.findClip(p, id).clip;
const at = (id, time) => { const c = find(id); return m.transformAt(c, time - c.start); };

// The curve.
const v = m.addClip(p, { assetId: 'v', start: 2, in: 5, duration: 10, motion: { keys: [{ at: 9, x: 0.5, scale: 1 }, { at: 6, x: 0.2 }, { at: 7, x: 0.3 }, { at: 8, x: 0.5 }] } }, 'V1');
ok(v.motion.keys.map((k) => k.at).join() === '6,7,8,9' && v.motion.keys[0].y === 0.5, 'points are put in order and filled in');
ok([[6, 0.2], [7, 0.3], [8, 0.5], [9, 0.5]].every(([s, x]) => near(at(v.id, s - 5 + 2).x, x)), 'it is at each point at its moment (seconds of the file)');
ok(at(v.id, 2).x === 0.2 && at(v.id, 12).x === 0.5, 'before the first and after the last it stands still');
const xs = steps(2, 12).map((t) => at(v.id, t).x);
ok(xs.every((x, i) => !i || x >= xs[i - 1] - 1e-9) && Math.max(...xs) <= 0.5 + 1e-9, 'it never goes back or past a point');
const speed = (t) => (at(v.id, t + 0.001).x - at(v.id, t - 0.001).x) / 0.002;
ok(speed(4) > 0.08 && near(speed(3.01), 0, 0.02) && near(speed(5.5), 0, 1e-6) && Math.abs(speed(3.99) - speed(4.01)) < 0.02, 'it starts gently, flows through a point on the way, and stands still between two equal ones');
m.updateClip(p, v.id, { motion: { keys: [{ at: 6, x: 0 }, { at: 8, x: 1 }], ease: 'linear' } });
ok(near(at(v.id, 3.5).x, 0.25) && near(at(v.id, 4).x, 0.5), 'linear: an even pace');

// It stays on the picture: the same moment of the file is seen at the same place.
const path = [{ at: 6, x: 0.5, y: 0.5, scale: 1 }, { at: 8, x: 0.3, y: 0.6, scale: 1.8 }, { at: 10, x: 0.3, y: 0.6, scale: 1.8 }, { at: 12, x: 0.5, y: 0.5, scale: 1 }];
m.updateClip(p, v.id, { motion: { keys: path } });
const seen = (id, s) => { const c = find(id); for (let t = 0; t <= c.duration; t += 0.0005) if (sourceAt(c, t) >= s) return m.transformAt(c, t); return null; };
const was = [6.5, 7.5, 9, 10.8].map((s) => seen(v.id, s));
const [left, right] = m.splitClip(p, v.id, 4.7);
ok(alike(m.transformAt(left, left.duration), m.transformAt(right, 0)) && [6.5, 7.5].every((s, i) => alike(seen(left.id, s), was[i])) && [9, 10.8].every((s, i) => alike(seen(right.id, s), was[i + 2])), 'split: both halves go on as before');
m.updateClip(p, right.id, { speed: 0.5 });
ok([9, 10.8].every((s, i) => alike(seen(right.id, s), was[i + 2], 0.004)), 'half speed: the move takes twice as long, on the same pictures');
m.rampClip(p, right.id, rampMoment(null, { at: 9, speed: 0.25, hold: 0.4, ease: 0.2 }));
ok([9, 10.8].every((s, i) => alike(seen(right.id, s), was[i + 2], 0.004)), 'a speed ramp: the same');
const w = m.addClip(p, { assetId: 'v', start: 60, in: 5, duration: 10, motion: { keys: path } }, 'V1');
m.cutRanges(p, [{ start: 61, end: 62 }]);
const pieces = p.tracks.find((t) => t.id === 'V1').clips.filter((c) => c.start >= 59.9);
ok(pieces.length === 2 && alike(m.transformAt(pieces[1], 0), was[1].scale ? m.transformAt({ ...w, in: 5, duration: 10 }, 2) : {}), 'a piece cut out: the rest keeps its place');

// A copy that holds only a part of the file, and back.
p.assets.r = { ...p.assets.v, id: 'r', repair: { of: 'v', start: 4.5, end: 16 } };
const c0 = structuredClone(w);
moveClipTo(w, onUntouched(p, w), 'r', 4.5);
ok(near(w.motion.keys[0].at, 1.5) && [0.2, 0.9].every((t) => alike(m.transformAt(w, t), m.transformAt(c0, t))), 'on a repaired copy: the same moves');
const o = onUntouched(p, w);
moveClipTo(w, o, 'v', 0);
ok(JSON.stringify(w.motion) === JSON.stringify(c0.motion), 'and back to the original');

// Pictures: seconds into the clip.
const i = m.addClip(p, { assetId: 'i', start: 100, duration: 6, motion: { keys: [{ at: 1, x: 0.2 }, { at: 5, x: 0.8 }] } }, 'V2');
const mid = at(i.id, 103);
const [, i2] = m.splitClip(p, i.id, 103);
ok(near(m.transformAt(i2, 0).x, mid.x) && near(m.transformAt(i2, 2).x, 0.8), 'a photo that is split goes on from where it was');
m.cutRanges(p, [{ start: 103, end: 104 }]);
ok(near(m.transformAt(find(i2.id), 1).x, 0.8), 'a cut at its start moves its points along');

// Later clips follow, on one track or on all; and clips in another order.
{
  const q = m.newProject('order', '16:9');
  q.assets.v = { id: 'v', type: 'video', name: 'v.mp4', duration: 60, width: 1920, height: 1080, hasAudio: false };
  const [a, b, c] = [0, 4, 8].map((start, k) => m.addClip(q, { assetId: 'v', start, in: k * 10, duration: 4 }, 'V1'));
  const title = m.addClip(q, { type: 'text', text: 'x', start: 5, duration: 2 }, 'V2');
  const music = m.addClip(q, { assetId: 'v', type: 'audio', start: 0, duration: 12 }, 'A2');
  const starts = () => [a, b, c, title, music].map((x) => x.start).join();
  m.changeClip(q, a.id, { duration: 3 }, { ripple: true });
  ok(starts() === '0,3,7,5,0', 'a shorter clip: the later ones of its track close up');
  m.changeClip(q, a.id, { duration: 4 }, { ripple: 'all' });
  ok(starts() === '0,4,8,6,0', '"all": the later title as well, not the music that began before');
  m.changeClip(q, a.id, { duration: 2 });
  ok(starts() === '0,4,8,6,0', 'without it nothing else moves');
  m.updateClip(q, a.id, { duration: 4 });
  m.orderClip(q, c.id, a.id);
  ok(starts() === '4,8,0,6,0' && q.tracks.find((t) => t.id === 'V1').clips.map((x) => x.id).join() === [c.id, a.id, b.id].join(), 'the last clip put first: the others make room');
  m.orderClip(q, a.id, 'end');
  ok(starts() === '8,4,0,6,0', 'and one put last: its place closes');
  m.orderClip(q, c.id, b.id);
  ok(starts() === '8,4,0,6,0', 'where it is already: nothing changes');
  let why = '';
  try { m.orderClip(q, music.id, a.id); } catch (e) { why = e.message; }
  ok(/one is sound, the other picture/.test(why), 'a sound does not go between pictures');
  m.removeClips(q, [c.id], { ripple: 'all' });
  ok(starts() === '4,0,0,2,0', 'a clip taken away, "all": every track closes up');
}
{
  // Several clips taken away with "all": the time they covered goes once.
  const film = () => {
    const q = m.newProject('gaps', '16:9');
    q.assets.v = { id: 'v', type: 'video', name: 'v.mp4', duration: 60, width: 1920, height: 1080, hasAudio: false };
    const shots = [0, 4, 8, 12].map((start) => m.addClip(q, { assetId: 'v', start, duration: 4 }, 'V1'));
    const titles = [[4, 4], [13, 2]].map(([start, duration]) => m.addClip(q, { type: 'text', text: 'x', start, duration }, 'V2'));
    const music = m.addClip(q, { assetId: 'v', type: 'audio', start: 0, duration: 12 }, 'A2');
    const left = () => q.tracks.flatMap((t) => t.clips).filter((c) => c.type !== 'audio').map((c) => c.start).sort((x, y) => x - y).join();
    return { q, shots, titles, music, left };
  };
  let f = film();
  m.removeClips(f.q, [f.shots[1].id, f.titles[0].id], { ripple: 'all' });
  ok(f.left() === '0,4,8,9', 'a shot and the title on it, "all": the gap closes once');
  f = film();
  m.removeClips(f.q, [f.shots[2].id, f.shots[1].id], { ripple: 'all' });
  ok(f.left() === '0,4,4,5', 'two shots in a row, "all": both gaps close, in any order');
  f = film();
  m.removeClips(f.q, [f.shots[1].id, f.music.id], { ripple: 'all' });
  ok(f.left() === '0,4,4,8,9', 'a shot and the music under the film, "all": no shot lands on another');
}

// Zooms.
const z = { type: 'video', start: 0, in: 0, duration: 20, speed: 1 };
const go = (moments) => ({ ...z, motion: { keys: zoomKeys(z, moments) } });
const spot = (q, px) => q.x + (px - 0.5) * q.scale; // where a spot of the picture is seen
let c = go([{ local: 5, zoom: 2, x: 0.7, y: 0.4, hold: 1, move: 1 }]);
ok(near(spot(keysAt(c, 5), 0.7), 0.5) && near(spot(keysAt(c, 5.7), 0.7), 0.5) && keysAt(c, 3.9).scale === 1 && keysAt(c, 7.1).scale === 1, 'a zoom brings the spot to the middle, holds, and goes back');
const fills = (q) => Math.abs(q.x - 0.5) <= (q.scale - 1) / 2 + 1e-6 && Math.abs(q.y - 0.5) <= (q.scale - 1) / 2 + 1e-6;
c = go([{ local: 5, zoom: 2, x: 0.98, y: 0.02 }, { local: 6.6, zoom: 3, x: 0.1, y: 0.9 }, { local: 12, zoom: 1.5, stay: true }]);
ok(steps(0, 20, 2000).every((t) => fills(keysAt(c, t))), 'no edge of the picture is ever seen, also for a spot in the corner');
ok(steps(5, 6.6).every((t) => keysAt(c, t).scale >= 2 - 1e-6) && keysAt(c, 10).scale === 1 && keysAt(c, 20).scale === 1.5, 'two moments close together: straight from one to the other; the last one stays');

// By hand.
c = { ...z, motion: zoomMoment(z, 5) };
ok(near(keysAt(c, 5.5).scale, 1.6) && keysAt(c, 4).scale === 1 && c.motion.keys.length === 4, 'zoom here and back');
const moved = { ...c, motion: placeKey(c, 5.5, { x: 0.7 }) };
ok(moved.motion.keys.length === 4 && keysAt(moved, 5).x === keysAt(moved, 6.2).x && near(keysAt(moved, 5.4).x, 0.7), 'dragged while it stands still: it goes on standing still, at the new place');
ok(near(keysAt({ ...c, motion: placeKey(c, 5.5, { x: 1.4 }) }, 5.5).x, 0.8), 'it cannot be dragged off the frame');
const bigger = { ...c, motion: placeKey(moved, 5.5, { scale: 2 }) };
ok(near(spot(keysAt(bigger, 5.5), 0.375), spot(keysAt(moved, 5.5), 0.375), 0.001), 'made bigger: what is in the middle stays in the middle');
ok(placeKey(c, 4.6, { x: 0.52 }).keys.length === 5, 'on the way between two points a new one is made');
ok(addKey(c, 10).keys.length === 5 && addKey(c, 5.02).keys.length === 4, 'a point is added, but not twice at one moment');
const ken = { ...z, motion: { from: { scale: 1 }, to: { scale: 1.2 } } };
ok(near(keysAt({ ...ken, motion: addKey(ken, 10) }, 10).scale, 1.1, 0.01), 'a simple zoom becomes points');
let error = '';
try { m.updateClip(p, i.id, { motion: { keys: [{ at: 'x' }] } }); } catch (e) { error = e.message; }
ok(/needs numbers/.test(error), 'a point without a time is refused');
m.updateClip(p, i.id, { motion: { keys: [] } });
ok(!find(i.id).motion, 'no points: no motion');
ok(keyLocal({ type: 'image' }, 3) === 3, 'photos count from their own start');
console.log('\nmotion: all good');
