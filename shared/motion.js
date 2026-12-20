// How a picture moves over time: its place and size at several moments, with a smooth way through all of them.
//   motion: { keys: [{ at, x, y, scale }, …], ease: 'linear' (only when the way is to be in straight lines) }
// `at` is a second of the FILE for a video clip (like the points of a speed ramp: they stay on what happens in the
// picture when the clip is trimmed, split, slowed down or given a repaired copy), and a second into the clip for all
// others. x, y, scale mean what they mean on the clip. Before the first and after the last point nothing moves.
// The older kind, { from, to, t0, t1, ease }, is one move and is drawn by transformAt (shared/model.js).
import { localAt, sourceAt } from './speed.js';

const r3 = (n) => Math.round(n * 1000) / 1000;
const NEAR = 0.06; // seconds: closer than this is the same moment
const FIELDS = ['x', 'y', 'scale'];

const baseOf = (clip) => ({ x: clip.x ?? 0.5, y: clip.y ?? 0.5, scale: clip.scale ?? 1 });
/** Seconds into the clip ↔ the time a point is written with. */
export const keyLocal = (clip, at) => (clip.type === 'video' ? localAt(clip, at) : at);
export const keyTime = (clip, local) => r3(clip.type === 'video' ? sourceAt(clip, local) : local);

/** Points checked, filled in from the clip's own place, in order; null when there are none. */
export function normalKeys(clip, keys) {
  if (!Array.isArray(keys)) throw new Error('The points of a motion are a list: [{ at, x, y, scale }, …].');
  const out = [];
  for (const k of keys) {
    const q = { at: Number(k.at), ...baseOf(clip) };
    for (const f of FIELDS) if (k[f] != null) q[f] = Number(k[f]);
    if (![q.at, q.x, q.y, q.scale].every(Number.isFinite)) throw new Error('A motion point needs numbers: at, and any of x, y, scale.');
    q.scale = Math.min(20, Math.max(0.01, q.scale));
    for (const f in q) q[f] = r3(q[f]);
    out.push(q);
  }
  out.sort((a, b) => a.at - b.at);
  // Two points at one moment: the later one in the list counts.
  return out.length ? out.filter((q, i) => !out[i + 1] || out[i + 1].at > q.at) : null;
}

const covers = (q) => q.scale >= 1 && Math.abs(q.x - 0.5) <= (q.scale - 1) / 2 + 0.002 && Math.abs(q.y - 0.5) <= (q.scale - 1) / 2 + 0.002;
/** The place nearest to this one at which the picture still fills the frame. */
const filled = (q) => {
  const m = Math.max(0, (q.scale - 1) / 2);
  return { ...q, x: Math.min(0.5 + m, Math.max(0.5 - m, q.x)), y: Math.min(0.5 + m, Math.max(0.5 - m, q.y)) };
};

/**
 * Where the clip is, `local` seconds into it. Between points the way is a curve that flows through them without ever
 * going past one (Fritsch–Carlson): it starts and ends gently, stands still between two equal points, and does not stop
 * at a point that is on the way.
 */
export function keysAt(clip, local) {
  const { keys, ease } = clip.motion;
  const t = keys.map((k) => keyLocal(clip, k.at));
  const n = keys.length;
  const pick = (k) => ({ x: k.x, y: k.y, scale: k.scale });
  if (local <= t[0]) return pick(keys[0]);
  if (local >= t[n - 1]) return pick(keys[n - 1]);
  let i = 0;
  while (local > t[i + 1]) i++;
  const h = t[i + 1] - t[i];
  const s = (local - t[i]) / h;
  const out = {};
  for (const f of FIELDS) {
    const v = (k) => keys[k][f];
    if (ease === 'linear') {
      out[f] = v(i) + (v(i + 1) - v(i)) * s;
      continue;
    }
    const slope = (k) => (v(k + 1) - v(k)) / (t[k + 1] - t[k]);
    const at = (k) => {
      if (k === 0 || k === n - 1) return 0;
      const a = slope(k - 1), b = slope(k);
      if (a * b <= 0) return 0;
      const wa = 2 * (t[k + 1] - t[k]) + (t[k] - t[k - 1]), wb = t[k + 1] - t[k] + 2 * (t[k] - t[k - 1]);
      return (wa + wb) / (wa / a + wb / b);
    };
    const s2 = s * s, s3 = s2 * s;
    out[f] = (2 * s3 - 3 * s2 + 1) * v(i) + (s3 - 2 * s2 + s) * h * at(i) + (3 * s2 - 2 * s3) * v(i + 1) + (s3 - s2) * h * at(i + 1);
  }
  // Place and size each take their own curve: where both ends fill the frame, the way between them does too.
  return covers(keys[i]) && covers(keys[i + 1]) ? filled(out) : out;
}

/** The points a clip has: its own, or its single move (from, to) written as two. [] when it does not move. */
export function keysOf(clip) {
  const m = clip.motion;
  if (!m) return [];
  if (m.keys) return m.keys;
  const t0 = m.t0 ?? 0, t1 = Math.max(t0 + 0.04, m.t1 ?? clip.duration);
  return normalKeys(clip, [{ at: keyTime(clip, t0), ...(m.from || {}) }, { at: keyTime(clip, t1), ...(m.to || {}) }]);
}

const withKeys = (clip, keys) => ({ keys: normalKeys(clip, keys), ...(clip.motion?.ease === 'linear' && clip.motion.keys ? { ease: 'linear' } : {}) });
const same = (a, b) => FIELDS.every((f) => Math.abs(a[f] - b[f]) < 0.0015);
const hereOf = (clip, keys, local) => (keys.length ? keysAt({ ...clip, motion: { ...clip.motion, keys } }, local) : baseOf(clip));

/** A point added at this moment, where the picture is now. */
export function addKey(clip, local) {
  const keys = keysOf(clip);
  if (keys.some((k) => Math.abs(keyLocal(clip, k.at) - local) < NEAR)) return withKeys(clip, keys);
  return withKeys(clip, [...keys, { at: keyTime(clip, local), ...hereOf(clip, keys, local) }]);
}

/**
 * The motion after the picture was moved or resized by hand at this moment (`patch`: x, y, scale). On a point, that
 * point changes; where the picture stands still, the points on both sides change together, so that it goes on standing
 * still; on the way between two, a new point is made. A picture that fills the frame all along goes on filling it.
 */
export function placeKey(clip, local, patch) {
  const keys = keysOf(clip).map((k) => ({ ...k }));
  if (!keys.length) return null;
  const full = keys.every(covers);
  const put = (k) => {
    // A picture that fills the frame grows around what is in the middle of the view, not around its own middle.
    const grown = full && patch.scale && patch.x == null && patch.y == null ? patch.scale / k.scale : 1;
    Object.assign(k, { x: 0.5 + (k.x - 0.5) * grown, y: 0.5 + (k.y - 0.5) * grown }, patch);
    if (full) Object.assign(k, filled({ ...k, scale: Math.max(1, k.scale) }));
  };
  const t = keys.map((k) => keyLocal(clip, k.at));
  const on = t.findIndex((x) => Math.abs(x - local) < NEAR);
  const after = t.findIndex((x) => x > local);
  const pair = (i) => {
    // Every point of the same standstill.
    let a = i, b = i;
    while (a > 0 && same(keys[a - 1], keys[i])) a--;
    while (b < keys.length - 1 && same(keys[b + 1], keys[i])) b++;
    return keys.slice(a, b + 1);
  };
  if (on >= 0) pair(on).forEach(put);
  else if (after === 0) pair(0).forEach(put);
  else if (after < 0) pair(keys.length - 1).forEach(put);
  else if (same(keys[after - 1], keys[after])) pair(after).forEach(put);
  else {
    const k = { at: keyTime(clip, local), ...keysAt({ ...clip, motion: { ...clip.motion, keys } }, local) };
    put(k);
    keys.push(k);
  }
  return withKeys(clip, keys);
}

/**
 * Closer at some moments, and back: each { local, zoom, x, y, hold, move, stay }. The picture is at its closest from
 * `local` for `hold` seconds; it takes `move` seconds to get there and back. x, y (0–1) is the spot of the frame to look
 * at, as it is seen without zoom. Two moments close together go straight from one to the other; `stay`: no way back.
 */
export function zoomKeys(clip, moments) {
  const whole = baseOf(clip);
  const full = covers(whole);
  const out = [];
  const add = (local, q) => out.push({ at: keyTime(clip, local), ...q });
  const list = [...moments].sort((a, b) => a.local - b.local).map((m) => ({ zoom: 1.6, x: 0.5, y: 0.5, hold: 1.2, move: 0.8, ...m }));
  list.forEach((m, i) => {
    const q = { x: 0.5 - (m.x - whole.x) * m.zoom, y: 0.5 - (m.y - whole.y) * m.zoom, scale: whole.scale * m.zoom };
    const close = full ? filled(q) : q;
    const prev = list[i - 1];
    const before = prev ? prev.local + prev.hold : -Infinity;
    const straight = prev && (prev.stay || m.local - m.move < before + prev.move);
    if (!straight && m.local > NEAR) add(Math.max(0, m.local - m.move), whole);
    else if (straight && m.local - m.move > before) add(m.local - m.move, out[out.length - 1]);
    add(m.local, close);
    const next = list[i + 1];
    const end = next ? Math.min(m.local + m.hold, Math.max(m.local, next.local - 0.2)) : m.local + m.hold;
    if (end > m.local) add(end, close);
    const on = m.stay || (next && next.local - next.move < m.local + m.hold + m.move);
    if (!on) add(m.local + m.hold + m.move, whole);
  });
  return out;
}

/** Closer at one moment and back, put into the motion a clip has already. */
export function zoomMoment(clip, local, { zoom = 1.6, hold = 1.2, move = 0.8 } = {}) {
  const keys = keysOf(clip);
  const a = Math.max(0, local - move), b = local + hold + move;
  const start = hereOf(clip, keys, a), end = hereOf(clip, keys, b), now = hereOf(clip, keys, local);
  const close = { ...now, scale: now.scale * zoom, x: 0.5 + (now.x - 0.5) * zoom, y: 0.5 + (now.y - 0.5) * zoom };
  return withKeys(clip, [
    ...keys.filter((k) => keyLocal(clip, k.at) < a - NEAR || keyLocal(clip, k.at) > b + NEAR),
    ...(local > NEAR ? [{ at: keyTime(clip, a), ...start }] : []),
    { at: keyTime(clip, local), ...close },
    { at: keyTime(clip, local + hold), ...close },
    { at: keyTime(clip, b), ...end },
  ]);
}

/** The same points `by` seconds later (a clip on another file, the right half of a picture that was split). */
export const shiftKeys = (motion, by) => (motion?.keys ? { ...motion, keys: motion.keys.map((k) => ({ ...k, at: r3(k.at + by) })) } : motion);
