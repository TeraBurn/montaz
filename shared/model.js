// Montaz project model — pure, isomorphic (runs in Node, in the MCP server and in the browser UI).
// A project is plain JSON. Every edit, by a person or by an AI, is one of the functions below.

import { normalGrade } from './colour.js';
import { localAt, normalRamp, sourceAt } from './speed.js';
import { PIECES, normalPiece, pieceDuration } from './graphics.js';
import { addKey, keysAt, normalKeys, placeKey, shiftKeys, zoomMoment } from './motion.js';

export const FORMATS = {
  '9:16': [1080, 1920],
  '16:9': [1920, 1080],
  '1:1': [1080, 1080],
  '4:5': [1080, 1350],
};

export const CAPTION_PRESETS = {
  bold: { fontFamily: 'Manrope Variable', fontWeight: 800, fontSize: 68, color: '#ffffff', highlight: '#ffd60a', stroke: '#000000', strokeWidth: 10, background: '', uppercase: false, mode: 'highlight' },
  clean: { fontFamily: 'Inter Variable', fontWeight: 600, fontSize: 52, color: '#ffffff', highlight: '', stroke: '', strokeWidth: 0, background: 'rgba(0,0,0,0.62)', uppercase: false, mode: 'plain' },
  karaoke: { fontFamily: 'Roboto Condensed Variable', fontWeight: 800, fontSize: 84, color: '#ffffff', highlight: '#2dd4bf', stroke: '#000000', strokeWidth: 12, background: '', uppercase: true, mode: 'highlight' },
  word: { fontFamily: 'Manrope Variable', fontWeight: 800, fontSize: 104, color: '#ffffff', highlight: '', stroke: '#000000', strokeWidth: 12, background: '', uppercase: true, mode: 'word' },
  documentary: { fontFamily: 'Noto Serif Variable', fontWeight: 500, fontSize: 50, color: '#fdf6e3', highlight: '', stroke: '', strokeWidth: 0, background: '', shadow: true, uppercase: false, mode: 'plain' },
  boxed: { fontFamily: 'Manrope Variable', fontWeight: 800, fontSize: 72, color: '#ffffff', highlight: '#7c3aed', highlightStyle: 'box', stroke: '', strokeWidth: 0, background: '', shadow: true, uppercase: false, mode: 'highlight', wordPop: false },
  pop: { fontFamily: 'Roboto Condensed Variable', fontWeight: 800, fontSize: 88, color: '#ffffff', highlight: '#22c55e', highlightStyle: 'color', stroke: '#000000', strokeWidth: 12, background: '', uppercase: true, mode: 'highlight', wordPop: true },
  reveal: { fontFamily: 'Inter Variable', fontWeight: 800, fontSize: 70, color: '#ffffff', highlight: '#fde047', highlightStyle: 'color', stroke: '#000000', strokeWidth: 9, background: '', uppercase: false, mode: 'reveal', wordPop: false },
  neon: { fontFamily: 'Manrope Variable', fontWeight: 800, fontSize: 76, color: '#ecfeff', highlight: '#f472b6', highlightStyle: 'color', stroke: '#0e7490', strokeWidth: 7, background: '', shadow: true, uppercase: true, mode: 'highlight', wordPop: false },
  // Classic film / TV subtitles: two short lines at the bottom, no effects. Matches what an SRT file shows.
  subtitle: { fontFamily: 'Inter Variable', fontWeight: 600, fontSize: 46, color: '#ffffff', highlight: '', stroke: '', strokeWidth: 0, background: 'rgba(0,0,0,0.6)', shadow: false, uppercase: false, mode: 'plain', maxWords: 12, maxChars: 42, y: 0.88 },
};

/** Short descriptions, for the interface and for the AI. */
export const CAPTION_PRESET_NOTES = {
  bold: 'big white words, the spoken word turns yellow',
  clean: 'plain lines on a dark box',
  karaoke: 'large condensed capitals, teal highlight',
  word: 'one big word at a time',
  documentary: 'quiet serif, no effects',
  boxed: 'the spoken word sits on a purple box',
  pop: 'capitals, the spoken word turns green and pops',
  reveal: 'words appear as they are spoken',
  neon: 'light capitals with a teal outline, pink highlight',
  subtitle: 'classic film subtitles: two lines at the bottom, like an SRT',
};

export const TEXT_PRESETS = {
  title: { fontFamily: 'Manrope Variable', fontWeight: 800, fontSize: 110, color: '#ffffff', stroke: '#000000', strokeWidth: 0, shadow: true, align: 'center' },
  subtitle: { fontFamily: 'Inter Variable', fontWeight: 500, fontSize: 56, color: '#ffffff', shadow: true, align: 'center' },
  label: { fontFamily: 'Inter Variable', fontWeight: 700, fontSize: 44, color: '#0b1220', background: '#ffffff', padding: 22, radius: 16, align: 'center' },
  lowerThird: { fontFamily: 'Manrope Variable', fontWeight: 700, fontSize: 50, color: '#ffffff', background: 'rgba(8,47,73,0.88)', padding: 26, radius: 14, align: 'left' },
  serif: { fontFamily: 'Noto Serif Variable', fontWeight: 600, fontSize: 96, color: '#fdf6e3', shadow: true, align: 'center' },
};

/**
 * A text style by name: the project's own (from its look: "label", "label-yellow", "headline", "name"…) or a built-in
 * one. Returns { style, anim? } or null.
 */
export function textPreset(p, name) {
  if (!name) return null;
  const own = p?.styles?.[name];
  if (own) return { style: own.style || {}, anim: own.anim, opacity: own.opacity };
  return TEXT_PRESETS[name] ? { style: TEXT_PRESETS[name] } : null;
}

export function presetNames(p) {
  return [...Object.keys(p?.styles || {}), ...Object.keys(TEXT_PRESETS)];
}

/** The ids of the clips that make one block with this clip (same "group"), the clip itself included. */
export function groupIds(p, id) {
  const found = findClip(p, id);
  if (!found) return [];
  const g = found.clip.group;
  if (!g) return [id];
  return p.tracks.flatMap((t) => t.clips.filter((c) => c.group === g).map((c) => c.id));
}

/**
 * Transitions into a clip from the clip before it on the same track. They happen at the start of the clip: for its
 * first "duration" seconds the clip before stays on (a video keeps playing, a picture holds), and the two are mixed.
 * The timeline does not change length and the sound is not touched.
 */
export const TRANSITIONS = {
  crossfade: 'the new picture fades in over the old one',
  dip: 'the old picture fades to black, then the new one fades in',
  'dip-white': 'the same through white, like a flash',
  'slide-left': 'the new picture pushes the old one out to the left',
  'slide-right': 'the new picture pushes the old one out to the right',
  'slide-up': 'the new picture pushes the old one out upwards',
  'slide-down': 'the new picture pushes the old one out downwards',
  'wipe-left': 'an edge moves right to left and uncovers the new picture',
  'wipe-right': 'an edge moves left to right and uncovers the new picture',
  'wipe-up': 'an edge moves upwards and uncovers the new picture',
  'wipe-down': 'an edge moves downwards and uncovers the new picture',
  zoom: 'the new picture settles in from a little larger as it fades in',
};
/** The clips a transition can join: pictures, videos, graphics and animations (not text or rings). */
export const TRANSITION_TYPES = ['video', 'image', 'graphic', 'lottie'];

/** A transition as stored ({kind, duration}), from a kind name or an object; null takes it away. */
export function normalTransition(v, type) {
  if (v == null || v === false || v === 'none') return null;
  const t = typeof v === 'string' ? { kind: v } : v;
  if (!TRANSITIONS[t.kind]) throw new Error(`Unknown transition "${t.kind}". Use one of: ${Object.keys(TRANSITIONS).join(', ')}.`);
  if (type && !TRANSITION_TYPES.includes(type)) throw new Error(`A ${type} clip cannot have a transition: they join videos, pictures, graphics and animations.`);
  const d = Number(t.duration ?? 0.5);
  return { kind: t.kind, duration: r3(Math.min(3, Math.max(0.1, Number.isFinite(d) ? d : 0.5))) };
}

/**
 * The transitions on a track: for each clip with one, the clip before it (it must end where this one starts) and
 * the length, never more than either clip. Returns { into: Map(clipId → {from, kind, duration}),
 * out: Map(clipId → {to, kind, duration}) }.
 */
export function trackTransitions(track) {
  const into = new Map();
  const out = new Map();
  for (const c of track.clips) {
    if (!c.transition || !TRANSITION_TYPES.includes(c.type)) continue;
    const prev = track.clips.filter((o) => o !== c && TRANSITION_TYPES.includes(o.type) && Math.abs(clipEnd(o) - c.start) < 0.05 && o.start < c.start).pop();
    if (!prev) continue;
    const duration = r3(Math.min(c.transition.duration || 0.5, c.duration));
    into.set(c.id, { from: prev, kind: c.transition.kind, duration });
    out.set(prev.id, { to: c, kind: c.transition.kind, duration });
  }
  return { into, out };
}

/**
 * How the two clips look at a point of a transition (k from 0 to 1): for the new one ("in") and the old one
 * ("out"): opacity, a shift (dx, dy as fractions of the frame), a scale, a clip (top, right, bottom, left as
 * fractions cut away); and "cover", a colour laid over both (the dip). seeThrough: the new picture has transparent
 * parts (a cut-out photo, a graphic), so the old one must fade out under it.
 */
export function transitionLook(kind, k, seeThrough = false) {
  const x = Math.min(1, Math.max(0, k));
  const e = ease(x);
  const look = { in: {}, out: {}, cover: null };
  if (kind === 'crossfade' || kind === 'zoom') {
    look.in.opacity = e;
    if (seeThrough) look.out.opacity = 1 - e;
    if (kind === 'zoom') look.in.scale = 1 + 0.12 * (1 - EASES.out(x));
  } else if (kind === 'dip' || kind === 'dip-white') {
    look.in.opacity = x >= 0.5 ? 1 : 0;
    look.out.opacity = x < 0.5 ? 1 : 0;
    look.cover = { color: kind === 'dip' ? '#000000' : '#ffffff', opacity: x < 0.5 ? ease(2 * x) : ease(2 - 2 * x) };
  } else if (kind.startsWith('slide-')) {
    const [ax, sign] = { left: ['dx', 1], right: ['dx', -1], up: ['dy', 1], down: ['dy', -1] }[kind.slice(6)];
    look.in[ax] = sign * (1 - e);
    look.out[ax] = -sign * e;
  } else if (kind.startsWith('wipe-')) {
    const side = { left: 3, right: 1, up: 0, down: 2 }[kind.slice(5)];
    const cut = [0, 0, 0, 0];
    cut[side] = 1 - e;
    look.in.clip = cut;
    if (seeThrough) look.out.opacity = 1 - e;
  }
  return look;
}

export const FONTS = ['Inter Variable', 'Manrope Variable', 'Roboto Condensed Variable', 'Noto Serif Variable', 'Commissioner Variable', 'Literata Variable'];

export function uid(prefix = 'c') {
  return prefix + Math.random().toString(36).slice(2, 8);
}

const r3 = (n) => Math.round(n * 1000) / 1000;

export function newProject(name, format = '9:16', fps = 30) {
  const [width, height] = FORMATS[format] || FORMATS['9:16'];
  return {
    schema: 1,
    id: '',
    name,
    width,
    height,
    fps,
    background: '#000000',
    rev: 0,
    assets: {},
    // Display order: first track is the top layer.
    tracks: [
      { id: 'V2', kind: 'visual', name: 'Overlays', clips: [] },
      { id: 'V1', kind: 'visual', name: 'Video', clips: [] },
      { id: 'A1', kind: 'audio', name: 'Voice', clips: [] },
      { id: 'A2', kind: 'audio', name: 'Music', clips: [] },
    ],
    captions: { enabled: false, preset: 'bold', y: 0.76, maxWords: 4, maxChars: 24, ...CAPTION_PRESETS.bold },
  };
}

export function formatOf(p) {
  for (const [k, [w, h]] of Object.entries(FORMATS)) if (w === p.width && h === p.height) return k;
  return `${p.width}x${p.height}`;
}

export function setFormat(p, format) {
  const f = FORMATS[format];
  if (!f) throw new Error(`Unknown format "${format}". Use one of: ${Object.keys(FORMATS).join(', ')}`);
  [p.width, p.height] = f;
  return p;
}

/** One layout unit = 1/1080 of the shorter side, so text keeps its look across formats. */
export function unit(p) {
  return Math.min(p.width, p.height) / 1080;
}

export const clipEnd = (c) => c.start + c.duration;
export const kindOfClip = (c) => (c.type === 'audio' ? 'audio' : 'visual');
export const isMedia = (c) => c.type === 'video' || c.type === 'audio';

export function projectDuration(p) {
  let d = 0;
  for (const t of p.tracks) for (const c of t.clips) d = Math.max(d, clipEnd(c));
  return r3(d);
}

/**
 * Encoder settings for an export quality. "4k" draws the frames at 2160 px on the short side (3840×2160, or
 * 2160×3840 for vertical), so text and graphics are sharp at that size, not enlarged afterwards.
 * The presets were chosen on real recordings (VMAF): "faster" at 18 looks as good as "medium" at 19, and "fast" at 15
 * as "slow" at 16, in half to two thirds of the time; the files are about an eighth bigger.
 */
export function exportSettings(quality, p) {
  if (quality === 'draft') return { crf: 26, preset: 'veryfast', scale: 0.5 };
  if (quality === 'high') return { crf: 15, preset: 'fast' };
  if (quality === '4k') return { crf: 17, preset: 'faster', scale: r3(2160 / Math.min(p.width, p.height)) };
  return { crf: 18, preset: 'faster' };
}

export function allClips(p) {
  const out = [];
  for (const t of p.tracks) for (const c of t.clips) out.push({ track: t, clip: c });
  return out;
}

export function findClip(p, id) {
  for (const track of p.tracks) {
    const index = track.clips.findIndex((c) => c.id === id);
    if (index >= 0) return { track, clip: track.clips[index], index };
  }
  return null;
}

export function getTrack(p, id) {
  return p.tracks.find((t) => t.id === id) || null;
}

export function trackEnd(track) {
  return track.clips.reduce((m, c) => Math.max(m, clipEnd(c)), 0);
}

/** Finds a track, or creates it. Visual tracks are added on top, audio tracks at the bottom. */
export function ensureTrack(p, id, kind) {
  let t = id ? getTrack(p, id) : null;
  if (t) {
    if (kind && t.kind !== kind) throw new Error(`Track ${id} holds ${t.kind} clips, not ${kind}.`);
    return t;
  }
  if (!id) {
    const prefix = kind === 'audio' ? 'A' : 'V';
    let n = 1;
    while (getTrack(p, prefix + n)) n++;
    id = prefix + n;
  }
  t = { id, kind, name: id, clips: [] };
  // From the top down, and a higher number lies above a lower one, in whatever order they come to be.
  const no = (x) => Number(/^V(\d+)$/.exec(x)?.[1] ?? NaN);
  const below = p.tracks.findIndex((x) => x.kind !== 'audio' && !(no(x.id) > no(id)));
  if (kind === 'audio') p.tracks.push(t);
  else p.tracks.splice(Math.max(0, below), 0, t);
  return t;
}

export function defaultTrackFor(p, clip) {
  if (clip.type === 'audio') return 'A1';
  if (clip.type === 'video' || clip.type === 'image') return 'V1';
  return (clip.piece && PIECES[clip.piece.id]?.track) || 'V2';
}

function sortTrack(track) {
  track.clips.sort((a, b) => a.start - b.start);
}

/** A glow's points: up to 200 pairs of finite numbers, or null. */
export function glowPoints(v) {
  if (!Array.isArray(v)) return null;
  const pts = v.filter((q) => Array.isArray(q) && q.length >= 2 && Number.isFinite(Number(q[0])) && Number.isFinite(Number(q[1]))).slice(0, 200).map((q) => [Number(q[0]), Number(q[1])]);
  return pts.length ? pts : null;
}

/** Colour correction for a clip: videos and pictures only, with a LUT that is in the project. */
function clipGrade(p, type, patch, before = null) {
  if (patch == null) return null;
  if (type !== 'video' && type !== 'image') throw new Error(`Colour correction is for videos and pictures, not ${type} clips.`);
  const g = normalGrade(patch, before);
  if (g?.lut && p.assets[g.lut]?.type !== 'lut') throw new Error(`No LUT file (.cube) with id "${g.lut}" in this project.`);
  return g;
}

export function normalizeClip(p, clip) {
  const c = { ...clip };
  c.id = c.id || uid(c.type ? c.type[0] : c.piece ? 'g' : 'c');
  c.start = r3(Math.max(0, Number(c.start) || 0));
  const asset = c.assetId ? p.assets[c.assetId] : null;
  if (c.assetId && !asset) throw new Error(`Unknown asset "${c.assetId}".`);
  // One of the ready graphics (shared/graphics.js) instead of HTML of its own.
  if (c.piece != null) {
    if (c.type && c.type !== 'graphic') throw new Error(`A ready graphic is a graphic clip, not ${c.type}.`);
    c.type = 'graphic';
    c.piece = normalPiece(c.piece);
    delete c.html;
    c.duration ??= pieceDuration(c.piece);
    c.name = c.name || PIECES[c.piece.id].name[0];
  } else delete c.piece;
  if (asset?.type === 'lut') throw new Error(`"${asset.name}" is a LUT (colours for clips), not something to put on the timeline: give it to a clip as grade.lut.`);
  if (asset && !c.type) c.type = asset.type;
  if (!c.type) throw new Error('Clip needs a type.');
  if (isMedia(c)) {
    c.in = r3(Math.max(0, Number(c.in) || 0));
    c.speed = Number(c.speed) > 0 ? Number(c.speed) : 1;
    c.volume = c.volume == null ? 1 : Number(c.volume);
    c.ramp = normalRamp(c.ramp);
    if (!c.ramp) delete c.ramp;
    const available = asset && asset.duration ? Math.max(0, localAt(c, asset.duration)) : null;
    if (c.duration == null) c.duration = available ?? 5;
    if (available != null) c.duration = Math.min(c.duration, available);
  } else if (c.duration == null) {
    c.duration = c.type === 'image' ? 4 : c.type === 'lottie' && asset?.duration ? asset.duration / (Number(c.speed) > 0 ? Number(c.speed) : 1) : 3;
  }
  c.duration = r3(Math.max(0.04, Number(c.duration)));
  if (c.type !== 'audio') {
    c.x = c.x == null ? 0.5 : Number(c.x);
    c.y = c.y == null ? 0.5 : Number(c.y);
    c.scale = c.scale == null ? 1 : Number(c.scale);
    c.rotation = Number(c.rotation) || 0;
    c.opacity = c.opacity == null ? 1 : Number(c.opacity);
    if (c.type === 'video' || c.type === 'image') c.fit = c.fit || 'cover';
    if (c.type === 'lottie') {
      // An animation is shown whole by default (scale 1 = as big as fits the frame); it can play faster or loop.
      c.fit = c.fit || 'contain';
      if (c.speed != null) c.speed = Number(c.speed) > 0 ? Number(c.speed) : 1;
      if (c.loop) c.loop = true;
      else delete c.loop;
    }
  }
  if (c.type === 'text') {
    c.text = c.text ?? 'Text';
    const pr = textPreset(p, c.preset || 'title');
    if (!pr) throw new Error(`Unknown text style "${c.preset}". Styles: ${presetNames(p).join(', ')}.`);
    c.style = { ...pr.style, ...(c.style || {}) };
    c.anim = c.anim || pr.anim || 'fade';
    if (clip.opacity == null && pr.opacity != null) c.opacity = pr.opacity;
  }
  if (c.type === 'ring') {
    // A highlight drawn on a picture: x, y (centre) and rx, ry (radii) are fractions of the picture's width and
    // height (rx, ry both of its width), so the ring stays on the same spot when the picture moves or swims.
    c.rx = c.rx == null ? 0.08 : Number(c.rx);
    c.ry = c.ry == null ? c.rx : Number(c.ry);
    c.color = c.color || '#ffcf4a';
    c.strokeWidth = c.strokeWidth == null ? 8 : Number(c.strokeWidth);
    // A glow: a line through points (offsets from x, y in units of rx) instead of an ellipse.
    if (c.points != null) c.points = glowPoints(c.points);
    if (!c.points) delete c.points;
  }
  if (c.grade != null) c.grade = clipGrade(p, c.type, c.grade);
  if (!c.grade) delete c.grade;
  if (c.transition != null) c.transition = normalTransition(c.transition, c.type);
  if (!c.transition) delete c.transition;
  if (!c.name) c.name = asset ? asset.name : c.type === 'text' ? String(c.text).slice(0, 30) : c.type;
  return c;
}

/** Motion points (shared/motion.js) checked and in order; without any, no motion. */
function tidyMotion(clip) {
  if (!clip.motion?.keys) return;
  if (clip.type === 'audio') throw new Error('A sound has no picture to move.');
  const keys = normalKeys(clip, clip.motion.keys);
  if (keys) clip.motion = { keys, ...(clip.motion.ease === 'linear' ? { ease: 'linear' } : {}) };
  else delete clip.motion;
}

export function addClip(p, clip, trackId) {
  const c = normalizeClip(p, clip);
  tidyMotion(c);
  const track = ensureTrack(p, trackId || defaultTrackFor(p, c), kindOfClip(c));
  if (clip.start === 'end' || clip.start == null) c.start = r3(trackEnd(track));
  track.clips.push(c);
  sortTrack(track);
  return c;
}

const CLIP_FIELDS = ['start', 'duration', 'in', 'speed', 'volume', 'muted', 'x', 'y', 'scale', 'rotation', 'opacity', 'fit', 'fadeIn', 'fadeOut', 'motion', 'text', 'anim', 'html', 'name', 'radius', 'crop', 'swim', 'flip', 'shadow', 'target', 'rx', 'ry', 'color', 'strokeWidth', 'dashed', 'group', 'points', 'loop', 'duck', 'duckRamp'];

export function updateClip(p, id, patch) {
  const found = findClip(p, id);
  if (!found) throw new Error(`No clip with id "${id}".`);
  const { clip } = found;
  let { track } = found;
  // Another file of the same kind in the same place (a better photo, a cleaned sound): everything else stays.
  if (patch.assetId !== undefined && patch.assetId !== clip.assetId) {
    const a = p.assets[patch.assetId];
    if (!a) throw new Error(`No file with id "${patch.assetId}" in this project.`);
    const an = (w) => (/^[aeiou]/.test(w) ? 'an ' : 'a ') + w;
    if (!clip.assetId || a.type !== clip.type) throw new Error(`This ${clip.type} clip needs ${an(clip.type)} file; "${a.name}" is ${an(a.type)}.`);
    clip.assetId = a.id;
  }
  const out = isMedia(clip) ? sourceAt(clip, clip.duration) : 0;
  for (const k of CLIP_FIELDS) if (k in patch && patch[k] !== undefined) clip[k] = patch[k];
  if (patch.ramp !== undefined) {
    if (!isMedia(clip)) throw new Error(`A speed ramp is for video and audio clips, not ${clip.type} clips.`);
    clip.ramp = normalRamp(patch.ramp);
    if (!clip.ramp) delete clip.ramp;
    // The clip keeps showing the same part of the file, so it gets longer or shorter.
    if (patch.duration === undefined) clip.duration = localAt(clip, out);
  }
  // A ready graphic takes new words and colours; HTML of its own makes it a graphic like any other.
  if (patch.piece != null) {
    if (clip.type !== 'graphic') throw new Error(`A ready graphic is a graphic clip, not ${clip.type}.`);
    const names = PIECES[clip.piece?.id]?.name;
    clip.piece = normalPiece(patch.piece, clip.piece);
    // A count of ten seconds needs ten seconds.
    if (clip.piece.id === 'countdown' && patch.piece.seconds !== undefined && patch.duration === undefined) clip.duration = pieceDuration(clip.piece);
    // The clip is called like the piece until somebody names it.
    if (names?.includes(clip.name) && patch.name === undefined) clip.name = PIECES[clip.piece.id].name[names.indexOf(clip.name)];
    delete clip.html;
  } else if (patch.html !== undefined) delete clip.piece;
  if ('points' in patch) {
    clip.points = glowPoints(patch.points);
    if (!clip.points) delete clip.points;
  }
  if (patch.grade !== undefined) {
    const g = clipGrade(p, clip.type, patch.grade, clip.grade);
    if (g) clip.grade = g;
    else delete clip.grade;
  }
  if ('transition' in patch) {
    const t = normalTransition(patch.transition, clip.type);
    if (t) clip.transition = t;
    else delete clip.transition;
  }
  if (patch.style) clip.style = { ...(clip.style || {}), ...patch.style };
  if (patch.preset && clip.type === 'text') {
    const pr = textPreset(p, patch.preset);
    if (!pr) throw new Error(`Unknown text style "${patch.preset}". Styles: ${presetNames(p).join(', ')}.`);
    clip.style = { ...pr.style, ...(patch.style || {}) };
    clip.preset = patch.preset;
    if (pr.anim && patch.anim === undefined) clip.anim = pr.anim;
  }
  tidyMotion(clip);
  if (patch.motion === null) delete clip.motion;
  if (clip.duck === null) delete clip.duck;
  if (clip.duckRamp === null) delete clip.duckRamp;
  clip.start = r3(Math.max(0, clip.start));
  clip.duration = r3(Math.max(0.04, clip.duration));
  if (clip.type === 'lottie') {
    if (clip.speed != null) clip.speed = Number(clip.speed) > 0 ? Number(clip.speed) : 1;
    if (!clip.loop) delete clip.loop;
  }
  if (isMedia(clip)) {
    const asset = p.assets[clip.assetId];
    clip.in = r3(Math.max(0, clip.in || 0));
    clip.speed = clip.speed > 0 ? clip.speed : 1;
    if (asset && asset.duration) clip.duration = r3(Math.min(clip.duration, Math.max(0.04, localAt(clip, asset.duration))));
  }
  if (patch.track && patch.track !== track.id) {
    const dest = ensureTrack(p, patch.track, kindOfClip(clip));
    track.clips.splice(track.clips.indexOf(clip), 1);
    dest.clips.push(clip);
    track = dest;
  }
  sortTrack(track);
  return clip;
}

/** Moves what starts at `from` or later by `delta` seconds: on one track or (`all`) on every one. Music that began before stays. */
function shiftLater(p, track, from, delta, all, but = null) {
  if (!delta) return;
  for (const t of all ? p.tracks : [track]) {
    for (const c of t.clips) if (c !== but && c.start >= from - 0.001) c.start = r3(Math.max(0, c.start + delta));
    sortTrack(t);
  }
}

/**
 * updateClip, and with `ripple` the later clips of its track follow when it ends earlier or later than before
 * ('all': the later clips of every track, so titles and sounds stay with their pictures).
 */
export function changeClip(p, id, patch, { ripple = false } = {}) {
  const f = findClip(p, id);
  if (!f || !ripple || (patch.track && patch.track !== f.track.id)) return updateClip(p, id, patch);
  const end = clipEnd(f.clip);
  const clip = updateClip(p, id, patch);
  shiftLater(p, f.track, end, r3(clipEnd(clip) - end), ripple === 'all', clip);
  return clip;
}

/** Puts a clip right before another one, or at the 'end' of its track: its old place closes and the later clips make room. */
export function orderClip(p, id, before) {
  const f = findClip(p, id);
  if (!f) throw new Error(`No clip with id "${id}".`);
  const next = before === 'end' ? null : findClip(p, before);
  if (before !== 'end' && !next) throw new Error(`No clip with id "${before}".`);
  const { clip } = f;
  if (next?.clip === clip) return clip;
  const track = next?.track || f.track;
  if (track.kind !== f.track.kind) throw new Error(`${id} is on ${f.track.id}, ${before} on ${track.id}: one is sound, the other picture.`);
  f.track.clips.splice(f.track.clips.indexOf(clip), 1);
  shiftLater(p, f.track, clipEnd(clip), -clip.duration, false);
  const at = next ? next.clip.start : trackEnd(track);
  shiftLater(p, track, at, clip.duration, false);
  clip.start = r3(at);
  track.clips.push(clip);
  sortTrack(track);
  return clip;
}

/** What a list falls into by `of(item)`: Map of key → items, in their order. (Map.groupBy is missing in Node.js 20.) */
export function groupBy(list, of) {
  const groups = new Map();
  for (const x of list) {
    const key = of(x);
    if (groups.has(key)) groups.get(key).push(x);
    else groups.set(key, [x]);
  }
  return groups;
}

/** The stretches of time that clips taken away leave empty, each once: not where another clip of their tracks still is. */
function emptied(gone, tracks) {
  let out = [];
  for (const [a, b] of gone.map((c) => [c.start, clipEnd(c)]).sort((x, y) => x[0] - y[0])) {
    const last = out.at(-1);
    if (last && a < last[1] - 0.001) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  for (const c of [...tracks].flatMap((t) => t.clips)) {
    const [from, to] = [c.start, clipEnd(c)];
    out = out.flatMap(([a, b]) => (to <= a || from >= b ? [[a, b]] : [[a, from], [to, b]].filter(([x, y]) => y - x > 0.001)));
  }
  return out;
}

/** With `ripple` the later clips of the track close the gap ('all': those of every track). */
export function removeClips(p, ids, { ripple = false } = {}) {
  const removed = [];
  const tracks = new Set();
  for (const id of ids) {
    const f = findClip(p, id);
    if (!f) continue;
    f.track.clips.splice(f.index, 1);
    removed.push(f.clip);
    tracks.add(f.track);
    if (ripple && ripple !== 'all') for (const c of f.track.clips) if (c.start >= f.clip.start) c.start = r3(Math.max(0, c.start - f.clip.duration));
  }
  if (ripple === 'all') {
    // A shot and the title on it leave one gap, not two.
    const gaps = emptied(removed, tracks);
    for (const t of p.tracks) {
      for (const c of t.clips) c.start = r3(Math.max(0, c.start - gaps.reduce((n, [a, b]) => (b <= c.start + 0.001 ? n + b - a : n), 0)));
      sortTrack(t);
    }
  }
  return removed;
}

/** Copies clips; each copy goes right after its original on the same track. Returns the copies. */
export function duplicateClips(p, ids) {
  const copies = [];
  for (const id of ids) {
    const f = findClip(p, id);
    if (!f) continue;
    const c = JSON.parse(JSON.stringify(f.clip));
    c.id = uid(c.type[0]);
    c.start = r3(clipEnd(f.clip));
    f.track.clips.push(c);
    sortTrack(f.track);
    copies.push(c);
  }
  return copies;
}

const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
const lerp = (a, b, k) => a + (b - a) * k;

/** A CSS-style cubic Bézier easing (the story projects' easeOut is 0.16, 1, 0.3, 1). */
function bezier(x1, y1, x2, y2) {
  const at = (a, b, t) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  return (x) => {
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      if (at(x1, x2, mid) < x) lo = mid;
      else hi = mid;
    }
    return at(y1, y2, (lo + hi) / 2);
  };
}
const EASES = { out: bezier(0.16, 1, 0.3, 1), inOut: bezier(0.65, 0, 0.35, 1) };

/**
 * Position/scale of a clip at a local time, with its optional motion applied: over the whole clip (Ken Burns), or
 * from t0 to t1 seconds into it, or through several points (shared/motion.js). ease: linear, out, inOut, or the
 * default gentle in-out.
 */
export function transformAt(clip, local) {
  const base = { x: clip.x ?? 0.5, y: clip.y ?? 0.5, scale: clip.scale ?? 1 };
  const m = clip.motion;
  if (!m) return base;
  if (m.keys?.length) return keysAt(clip, local);
  const t0 = m.t0 ?? 0;
  const t1 = m.t1 ?? clip.duration;
  const k0 = Math.min(1, Math.max(0, t1 > t0 ? (local - t0) / (t1 - t0) : local >= t0 ? 1 : 0));
  const k = m.ease === 'linear' ? k0 : EASES[m.ease] ? EASES[m.ease](k0) : ease(k0);
  const from = { ...base, ...(m.from || {}) };
  const to = { ...base, ...(m.to || {}) };
  return { x: lerp(from.x, to.x, k), y: lerp(from.y, to.y, k), scale: lerp(from.scale, to.scale, k) };
}

function hash01(s) {
  let h = 2166136261;
  for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return ((h >>> 0) % 100000) / 100000;
}

/**
 * Gentle swimming for a picture (clip.swim = strength, 1 = normal): a slow drift, a little tilt and a faint squash
 * that reads as tail beats. dx, dy are in layout units (1/1080 of the shorter side), rot in degrees.
 */
export function swimAt(clip, local, fps = 30) {
  const a = Number(clip.swim) || 0;
  if (!a) return null;
  const f = local * fps + hash01(clip.seed || clip.id) * 100;
  return { dx: Math.sin(f / 23) * 14 * a, dy: Math.sin(f / 31) * 10 * a, rot: Math.sin(f / 27) * 1.6 * a, beat: 1 + Math.sin(f / 5) * 0.012 * a };
}

/** Where a picture is drawn in its canvas-sized box (before the clip's own move and scale), in canvas pixels. */
export function pictureRect(asset, fit, W, H) {
  const aw = asset?.width || W;
  const ah = asset?.height || H;
  const a = aw / ah;
  let w = W;
  let h = H;
  if ((fit || 'cover') === 'contain' ? a > W / H : a < W / H) h = W / a;
  else w = H * a;
  return { x: (W - w) / 2, y: (H - h) / 2, w, h };
}

// ---------- words in time (to put a label on the moment a word is spoken) ----------

/** A word without accents, case or punctuation, for matching ("Θηλυκά," → "θηλυκα"). */
export const normWord = (w) =>
  String(w)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');

/** Spread the words of subtitle cues over each cue's time, by their position in the text (an estimate). */
export function wordsFromCues(cues) {
  const out = [];
  for (const c of cues) {
    const text = String(c.text).replace(/\s+/g, ' ').trim();
    const len = Math.max(1, text.length);
    let pos = 0;
    for (const raw of text.split(' ')) {
      const w = normWord(raw);
      if (w) out.push({ w, t: r3(c.start + ((c.end - c.start) * pos) / len) });
      pos += raw.length + 1;
    }
  }
  return out;
}

/** Every spoken word with its timeline time: from transcripts when there are any, else the project's word list. */
export function spokenWords(p) {
  const tw = timelineWords(p);
  if (tw.length) return tw.map((x) => ({ w: normWord(x.text), t: x.start }));
  return p.words || [];
}

/**
 * The time a word (or a few words) is spoken, at or after `from`. Matches the start of words without accents,
 * so "θηλυκ" finds "θηλυκά". Returns null when it is not said.
 */
export function wordTime(words, query, from = 0) {
  const raw = String(query).trim().split(/\s+/).filter((x) => normWord(x));
  const q = raw.map(normWord);
  if (!q.length) return null;
  const cut = raw.map((x) => /['’ʼ`]$/.test(x));
  for (let i = 0; i < words.length; i++) {
    if (words[i].t < from - 0.05) continue;
    if (q.every((x, k) => words[i + k] && (cut[k] ? words[i + k].w === x : words[i + k].w.startsWith(x)))) return words[i].t;
  }
  // «Γι' αυτό» may be one word in the transcript ("γιαυτο"), or the other way round.
  if (q.length > 1) return wordTime(words, q.join(''), from);
  for (let i = 0; i < words.length - 1; i++) {
    if (words[i].t < from - 0.05) continue;
    if ((words[i].w + words[i + 1].w).startsWith(q[0]) && q[0].startsWith(words[i].w) && q[0].length > words[i].w.length) return words[i].t;
  }
  return null;
}

/**
 * Changes the speed along a clip (shared/speed.js; null: one speed again). It keeps the same part of the file; with
 * ripple, later clips on its track ('all': on every track) move by as much as it got longer or shorter.
 */
export function rampClip(p, id, ramp, { ripple = true } = {}) {
  const f = findClip(p, id);
  if (!f) throw new Error(`No clip with id "${id}".`);
  const oldEnd = clipEnd(f.clip);
  changeClip(p, id, { ramp }, { ripple });
  return { clip: f.clip, delta: r3(clipEnd(f.clip) - oldEnd) };
}

/**
 * Moves or resizes a clip (patch: x, y, scale) as it is seen at `time`: one that moves through points changes there
 * (shared/motion.js), any other one as a whole.
 */
export function placeClip(p, id, time, patch) {
  const c = findClip(p, id)?.clip;
  if (!c?.motion?.keys) return updateClip(p, id, patch);
  return updateClip(p, id, { motion: placeKey(c, Math.min(c.duration, Math.max(0, time - c.start)), patch) });
}

/** A motion point at `time`, or ('zoom') closer at that moment and back. */
export function motionHere(p, id, time, what = 'point') {
  const c = findClip(p, id).clip;
  const local = Math.min(c.duration, Math.max(0, time - c.start));
  return updateClip(p, id, { motion: what === 'zoom' ? zoomMoment(c, local) : addKey(c, local) });
}

export function splitClip(p, id, at) {
  const f = findClip(p, id);
  if (!f) throw new Error(`No clip with id "${id}".`);
  const c = f.clip;
  if (at <= c.start + 0.02 || at >= clipEnd(c) - 0.02) throw new Error(`Split time ${at}s is outside clip ${id} (${c.start}s to ${r3(clipEnd(c))}s).`);
  const local = at - c.start;
  const right = JSON.parse(JSON.stringify(c));
  right.id = uid(c.type[0]);
  right.start = r3(at);
  right.duration = r3(c.duration - local);
  if (isMedia(c)) right.in = r3(sourceAt(c, local));
  if (c.motion?.keys) {
    if (c.type !== 'video') right.motion = shiftKeys(c.motion, -local);
  } else if (c.motion) {
    const mid = transformAt(c, local);
    const from = { x: c.x, y: c.y, scale: c.scale, ...(c.motion.from || {}) };
    const to = { x: c.x, y: c.y, scale: c.scale, ...(c.motion.to || {}) };
    c.motion = { ...c.motion, from, to: mid, ease: 'linear' };
    right.motion = { ...c.motion, from: mid, to, ease: 'linear' };
  }
  c.duration = r3(local);
  delete right.fadeIn;
  delete right.transition;
  delete c.fadeOut;
  f.track.clips.push(right);
  sortTrack(f.track);
  return [c, right];
}

export function mergeRanges(ranges) {
  const rs = ranges
    .map((r) => ({ start: Math.max(0, Number(r.start)), end: Number(r.end) }))
    .filter((r) => r.end > r.start)
    .sort((a, b) => a.start - b.start);
  const out = [];
  for (const r of rs) {
    const last = out[out.length - 1];
    if (last && r.start <= last.end + 1e-6) last.end = Math.max(last.end, r.end);
    else out.push({ ...r });
  }
  return out;
}

/**
 * Removes time ranges from the timeline. With ripple (default) everything after a cut moves left, on every track,
 * so picture, sound, text and captions stay in sync. This is what "remove silences and mistakes" is built on.
 */
export function cutRanges(p, ranges, { ripple = true, trackIds = null } = {}) {
  const rs = mergeRanges(ranges);
  if (!rs.length) return { removed: 0, ranges: [] };
  const shift = (t) => {
    if (!ripple) return t;
    let cut = 0;
    for (const r of rs) {
      if (r.end <= t + 1e-6) cut += r.end - r.start;
      else if (r.start < t) cut += t - r.start;
    }
    return t - cut;
  };
  for (const track of p.tracks) {
    if (trackIds && !trackIds.includes(track.id)) continue;
    const next = [];
    for (const c of track.clips) {
      let kept = [{ a: c.start, b: clipEnd(c) }];
      for (const r of rs) {
        const k2 = [];
        for (const k of kept) {
          if (r.end <= k.a || r.start >= k.b) k2.push(k);
          else {
            if (r.start > k.a) k2.push({ a: k.a, b: r.start });
            if (r.end < k.b) k2.push({ a: r.end, b: k.b });
          }
        }
        kept = k2;
      }
      kept = kept.filter((k) => k.b - k.a > 0.02);
      if (!kept.length) continue;
      if (kept.length === 1 && kept[0].a === c.start && kept[0].b === clipEnd(c)) {
        c.start = r3(shift(c.start));
        next.push(c);
        continue;
      }
      if (isMedia(c)) {
        const whole = { in: c.in, speed: c.speed, ramp: c.ramp };
        kept.forEach((k, i) => {
          const piece = i === 0 ? c : { ...JSON.parse(JSON.stringify(c)), id: uid(c.type[0]) };
          const offset = k.a - c.start;
          if (offset > 0) piece.in = r3(sourceAt(whole, offset));
          piece._a = k.a;
          piece._d = k.b - k.a;
          if (i > 0) delete piece.fadeIn;
          if (i > 0) delete piece.transition;
          if (i < kept.length - 1) delete piece.fadeOut;
          next.push(piece);
        });
      } else {
        // Text, images and graphics are shortened, not chopped into pieces.
        c._a = kept[0].a;
        c._d = kept.reduce((s, k) => s + (k.b - k.a), 0);
        const [from, to] = [c.start, shift(c._a)];
        if (c.motion?.keys) c.motion = { ...c.motion, keys: c.motion.keys.map((q) => ({ ...q, at: r3(shift(from + q.at) - to) })) };
        next.push(c);
      }
    }
    for (const c of next) {
      if (c._a != null) {
        c.start = r3(shift(c._a));
        c.duration = r3(c._d);
        delete c._a;
        delete c._d;
      }
    }
    track.clips = next;
    sortTrack(track);
  }
  return { removed: r3(rs.reduce((s, r) => s + (r.end - r.start), 0)), ranges: rs };
}

// ---------- transcript and captions ----------

/** Greek capitals drop the tonos (ΨΑΡΙΑ, not ΨΆΡΙΑ). Dialytika are kept. */
export function upper(s) {
  return s.normalize('NFD').replace(/́/g, '').normalize('NFC').toUpperCase();
}

/** Words of every audible clip that has a transcript, mapped from source time to timeline time. */
export function timelineWords(p) {
  const words = [];
  for (const track of p.tracks) {
    if (track.muted) continue;
    for (const c of track.clips) {
      if (!isMedia(c) || c.muted || c.volume === 0 || c.captions === false) continue;
      const asset = p.assets[c.assetId];
      const tr = asset && asset.transcript;
      if (!tr || !tr.words) continue;
      const a = c.in || 0;
      const b = sourceAt(c, c.duration);
      tr.words.forEach((w, i) => {
        const mid = (w.start + w.end) / 2;
        if (mid < a || mid > b) return;
        words.push({
          text: w.text,
          start: r3(c.start + localAt(c, Math.max(w.start, a))),
          end: r3(c.start + localAt(c, Math.min(w.end, b))),
          clipId: c.id,
          assetId: asset.id,
          index: i,
        });
      });
    }
  }
  words.sort((x, y) => x.start - y.start);
  return words;
}

/** Groups the timeline's words into caption lines. `opts` (maxWords, maxChars) overrides the project's settings. */
export function captionLines(p, words = timelineWords(p), opts = {}) {
  const cfg = { ...(p.captions || {}), ...opts };
  const maxWords = cfg.mode === 'word' ? 1 : cfg.maxWords || 4;
  const maxChars = cfg.maxChars || 24;
  const lines = [];
  let cur = null;
  for (const w of words) {
    const len = cur ? cur.text.length + 1 + w.text.length : w.text.length;
    const gap = cur ? w.start - cur.end : 0;
    const sentenceEnd = cur && /[.!?;…»]$/.test(cur.words[cur.words.length - 1].text);
    if (!cur || cur.words.length >= maxWords || len > maxChars || gap > 0.7 || sentenceEnd || w.clipId !== cur.clipId) {
      cur = { start: w.start, end: w.end, text: w.text, words: [w], clipId: w.clipId };
      lines.push(cur);
    } else {
      cur.words.push(w);
      cur.text += ' ' + w.text;
      cur.end = w.end;
    }
  }
  // Hold each line until the next one starts (up to 0.4s) so captions don't flicker.
  lines.forEach((l, i) => {
    const next = lines[i + 1];
    l.hold = next ? Math.min(next.start, l.end + 0.4) : l.end + 0.4;
  });
  return lines;
}

/**
 * Replaces some transcript words (as timelineWords returns them, from one asset) with new text.
 * The new words share the old words' time span, in proportion to their length. Empty text removes them.
 */
export function rewriteWords(p, words, newText) {
  if (!words.length) throw new Error('No words to replace.');
  const assetId = words[0].assetId;
  if (words.some((w) => w.assetId !== assetId)) throw new Error('The words come from more than one clip; change them one clip at a time.');
  const tr = p.assets[assetId]?.transcript;
  if (!tr) throw new Error('That clip has no transcript.');
  const idx = words.map((w) => w.index).sort((a, b) => a - b);
  const first = tr.words[idx[0]];
  const last = tr.words[idx[idx.length - 1]];
  const span = Math.max(0.05, last.end - first.start);
  const parts = String(newText).split(/\s+/).filter(Boolean);
  const total = parts.reduce((s, w) => s + w.length + 1, 0);
  let at = first.start;
  const fresh = parts.map((text) => {
    const d = (span * (text.length + 1)) / total;
    const w = { text, start: r3(at), end: r3(at + d * 0.92) };
    at += d;
    return w;
  });
  tr.words.splice(idx[0], idx[idx.length - 1] - idx[0] + 1, ...fresh);
  return fresh.length;
}

/** Replaces the transcript words spoken between two timeline times with new text (one clip at a time). */
export function rewriteTranscriptRange(p, start, end, newText) {
  const words = timelineWords(p).filter((w) => (w.start + w.end) / 2 >= start && (w.start + w.end) / 2 <= end);
  if (!words.length) throw new Error(`No transcript words between ${start}s and ${end}s.`);
  return rewriteWords(p, words, newText);
}

/** Turns ElevenLabs character alignment into word timings. */
export function wordsFromAlignment(alignment) {
  const chars = alignment.characters || [];
  const s = alignment.character_start_times_seconds || [];
  const e = alignment.character_end_times_seconds || [];
  const words = [];
  let cur = null;
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (/\s/.test(ch)) {
      if (cur) words.push(cur), (cur = null);
      continue;
    }
    if (!cur) cur = { text: '', start: s[i], end: e[i] };
    cur.text += ch;
    cur.end = e[i];
  }
  if (cur) words.push(cur);
  return words.map((w) => ({ text: w.text, start: r3(w.start), end: r3(w.end) }));
}

// ---------- sentences: cutting where a sentence ends ----------

const SENTENCE_END = /[.!?;…»"”]$/;
// Lines Whisper makes up out of wind, music or silence: credits of subtitle groups, "thanks for watching" and the like.
const PHANTOM = /υποτιτλ|subtitles? (by|from)|authorwave|amara\.org|thanks? for watching|ευχαριστω (πολυ )?(που|για την) (παρακολουθ|προσοχ)|like and subscribe|εγγραφειτε|κανετε εγγραφη/;
const THANKS = /^(ευχαριστω|ευχαριστουμε|thank you|thanks)$/;
const plainText = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim();

/**
 * A transcript's words grouped in sentences: { start, end, from, to (word indexes), text }. A sentence ends with
 * . ! ? ; … or at a pause of `gap` seconds or more.
 */
export function sentencesOf(words, { gap = 1 } = {}) {
  const out = [];
  let cur = null;
  words.forEach((w, i) => {
    if (cur && w.start - cur.end >= gap) cur = null;
    if (!cur) {
      cur = { start: w.start, end: w.end, from: i, to: i, text: w.text };
      out.push(cur);
    } else {
      cur.end = Math.max(cur.end, w.end);
      cur.to = i;
      cur.text += ' ' + w.text;
    }
    if (SENTENCE_END.test(w.text)) cur = null;
  });
  return out;
}

/**
 * Takes out what speech recognition invents in wind or silence: subtitle credits ("Υπότιτλοι AUTHORWAVE"), a lone
 * "Ευχαριστώ." with nothing said around it, a line repeated word for word, and "sentences" stretched over many seconds
 * with hardly a word in them. Returns { words, dropped: [texts] }.
 */
export function dropPhantoms(words) {
  const ss = sentencesOf(words);
  const bad = new Set();
  let prev = '';
  ss.forEach((s, i) => {
    const t = plainText(s.text);
    const n = s.to - s.from + 1;
    const len = s.end - s.start;
    const before = i > 0 ? s.start - ss[i - 1].end : Infinity;
    const after = i < ss.length - 1 ? ss[i + 1].start - s.end : Infinity;
    const lone = before >= 1.5 && after >= 1.5;
    const phantom =
      (PHANTOM.test(t) && n <= 8) ||
      (THANKS.test(t) && lone) ||
      (t.length > 3 && t === prev) ||
      (len > 6 && n / len < 0.5) ||
      (len > 15 && n / len < 1.2);
    if (phantom) bad.add(i);
    prev = t;
  });
  if (!bad.size) return { words, dropped: [] };
  const keep = new Set();
  ss.forEach((s, i) => {
    if (!bad.has(i)) for (let k = s.from; k <= s.to; k++) keep.add(k);
  });
  return { words: words.filter((_, k) => keep.has(k)), dropped: ss.filter((_, i) => bad.has(i)).map((s) => s.text) };
}

/**
 * The in and out points (source seconds) of a piece of a recording moved so it starts where a sentence starts and ends
 * where one ends, from the file's transcript. An edge that falls inside a sentence moves to the nearer of its two
 * sentence boundaries (earlier or later), at most `maxShift` seconds; an edge already in a pause stays.
 * Returns { in, out, moved: [strings] }.
 */
export function snapToSentences(words, from, to, { edges = 'both', maxShift = 6, padIn = 0.15, padOut = 0.3, length = Infinity } = {}) {
  const ss = sentencesOf(words);
  const moved = [];
  let a = from;
  let b = to;
  const inside = (t) => ss.findIndex((s) => s.start < t - 0.02 && t < s.end - 0.02);
  if (edges !== 'out') {
    const i = inside(a);
    if (i >= 0) {
      const s = ss[i];
      const back = Math.max(i > 0 ? ss[i - 1].end + 0.05 : 0, s.start - padIn, 0);
      const next = ss[i + 1];
      const fwd = next ? Math.max(s.end + 0.05, next.start - padIn) : null;
      const opts = [back, fwd].filter((x) => x != null && Math.abs(x - a) <= maxShift && x < b - 0.5);
      if (opts.length) {
        const best = opts.reduce((x, y) => (Math.abs(y - a) < Math.abs(x - a) ? y : x));
        moved.push(`in ${r3(a)} → ${r3(best)} (${best < a ? 'start of' : 'after'} "${s.text.slice(0, 40)}")`);
        a = best;
      }
    }
  }
  if (edges !== 'in') {
    const i = inside(b);
    if (i >= 0) {
      const s = ss[i];
      const next = ss[i + 1];
      const fwd = Math.min(next ? next.start - 0.05 : Infinity, s.end + padOut, length);
      const prev = i > 0 ? ss[i - 1] : null;
      const back = prev ? Math.min(prev.end + padOut, s.start - 0.05) : null;
      const opts = [fwd, back].filter((x) => x != null && Math.abs(x - b) <= maxShift && x > a + 0.5);
      if (opts.length) {
        const best = opts.reduce((x, y) => (Math.abs(y - b) < Math.abs(x - b) ? y : x));
        moved.push(`out ${r3(b)} → ${r3(best)} (${best > b ? 'end of' : 'before'} "${s.text.slice(0, 40)}")`);
        b = best;
      }
    }
  }
  return { in: r3(a), out: r3(b), moved };
}

/**
 * Moves a video or audio clip's cuts to sentence boundaries (snapToSentences). The clip keeps its start; with ripple,
 * later clips on its track move by as much as it got longer or shorter.
 */
export function snapClipToSpeech(p, id, opts = {}) {
  const f = findClip(p, id);
  if (!f) throw new Error(`No clip with id "${id}".`);
  const c = f.clip;
  if (!isMedia(c)) throw new Error(`Clip "${id}" is ${c.type}; only video and audio clips have speech.`);
  const asset = p.assets[c.assetId];
  const words = asset?.transcript?.words;
  if (!words?.length) throw new Error(`"${asset?.name || id}" has no transcript yet: transcribe it first.`);
  const from = c.in || 0;
  const to = sourceAt(c, c.duration);
  const r = snapToSentences(words, from, to, { ...opts, length: asset.duration || Infinity });
  const oldEnd = clipEnd(c);
  c.in = r.in;
  c.duration = r3(Math.max(0.04, localAt(c, r.out)));
  const delta = r3(clipEnd(c) - oldEnd);
  if (opts.ripple && delta) for (const o of f.track.clips) if (o !== c && o.start >= oldEnd - 0.001) o.start = r3(Math.max(0, o.start + delta));
  sortTrack(f.track);
  return { clip: c, moved: r.moved, delta };
}

// ---------- music that gets quieter under speech ----------

/**
 * The stretches of the timeline where someone speaks (from the transcripts), joined when the pause between them is
 * shorter than the ramps down and up plus a little: { start, end } in timeline seconds. Clips that duck are not speech.
 */
export function speechRanges(p, ramp = 0.5) {
  const ducking = new Set(allClips(p).filter(({ clip }) => clip.duck != null).map(({ clip }) => clip.id));
  const out = [];
  for (const w of timelineWords(p)) {
    if (ducking.has(w.clipId)) continue;
    const last = out[out.length - 1];
    if (last && w.start - last.end < 2 * ramp + 0.3) last.end = Math.max(last.end, w.end);
    else out.push({ start: w.start, end: w.end });
  }
  return out;
}

/** How much of a ducking clip's volume is left at timeline time t (1 = all of it, clip.duck under speech). */
export function duckGain(clip, ranges, t) {
  const level = clip.duck;
  if (level == null || !ranges.length) return 1;
  const r = clip.duckRamp > 0 ? clip.duckRamp : 0.5;
  let w = 0;
  for (const s of ranges) {
    if (t < s.start - r) break;
    if (t > s.end + r) continue;
    w = Math.max(w, Math.min(1, (t - (s.start - r)) / r, (s.end + r - t) / r));
  }
  return 1 - (1 - level) * Math.max(0, w);
}

/**
 * The same, as an FFmpeg expression in the time t of a stream that begins at timeline time `offset` and lasts `length`
 * (for the volume filter with eval=frame). Null when nothing is said while the clip plays.
 */
export function duckExpression(clip, ranges, offset, length) {
  const level = clip.duck;
  if (level == null) return null;
  const r = clip.duckRamp > 0 ? clip.duckRamp : 0.5;
  const f = (n) => String(r3(n));
  const parts = ranges
    .filter((s) => s.end + r > offset && s.start - r < offset + length)
    .map((s) => `min(clip((t-${f(s.start - r - offset)})/${f(r)},0,1),clip((${f(s.end + r - offset)}-t)/${f(r)},0,1))`);
  if (!parts.length) return null;
  return `1-${f(1 - level)}*(${parts.join('+')})`;
}

// ---------- description for people and for the AI ----------

export function fmtTime(t) {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

const MANY = 80; // clips: a longer film is told briefly

/**
 * The project in words, for an AI app: its tracks, every clip with its id and times, its files. Of a long film the
 * colours, ramps and moves are only named; `from` / `to` (seconds) tell everything of one stretch. `numbers` (asset id →
 * number): what the files are called where the footage was looked at; those are named by it, and told in one line.
 */
export function describeProject(p, { from = null, to = null, numbers = null } = {}) {
  const part = from != null || to != null;
  const inside = (c) => (to == null || c.start < to) && (from == null || clipEnd(c) > from);
  const brief = !part && p.tracks.reduce((n, t) => n + t.clips.length, 0) > MANY;
  const known = (id) => numbers?.get(id);
  const L = [];
  L.push(`Project "${p.name}" (id: ${p.id}) — ${p.width}x${p.height} (${formatOf(p)}), ${p.fps} fps, duration ${projectDuration(p)}s, background ${p.background}, rev ${p.rev}`);
  if (brief) L.push('A long film, told briefly: get_project {"from": 60, "to": 120} gives every detail of a stretch.');
  L.push('');
  L.push(`TRACKS (top layer first). Times in seconds.${part ? ` Only what is there from ${from ?? 0} to ${to ?? 'the end'}.` : ''}`);
  for (const t of p.tracks) {
    const shown = t.clips.filter(inside).length;
    L.push(`[${t.id}] ${t.kind} "${t.name}"${t.muted ? ' (muted)' : ''}${t.hidden ? ' (hidden)' : ''} — ${shown < t.clips.length ? `${shown} of ` : ''}${t.clips.length} clip(s)`);
    let prevEnd = 0;
    for (const c of t.clips) {
      const over = c.start < prevEnd - 0.001;
      prevEnd = clipEnd(c);
      if (!inside(c)) continue;
      const bits = [`${c.id}`, c.type, `${c.start}→${r3(clipEnd(c))}`];
      if (over) bits.push('OVERLAPS-PREVIOUS');
      if (c.assetId) bits.push(`asset=${known(c.assetId) || c.assetId}`);
      if (isMedia(c)) bits.push(`in=${c.in || 0}`);
      if (isMedia(c) && c.speed !== 1) bits.push(`speed=${c.speed}`);
      if (c.ramp) bits.push(brief ? 'ramp' : `ramp(source s:speed)=${c.ramp.map((q) => `${q.at}:${q.speed}`).join(' ')}`);
      if (isMedia(c) && (c.volume !== 1 || c.muted)) bits.push(c.muted ? 'muted' : `vol=${c.volume}`);
      if (c.duck != null) bits.push(`duck=${c.duck} under speech`);
      if (c.type === 'text') bits.push(`text=${JSON.stringify(c.text)}`);
      if (c.piece) bits.push(`piece=${brief ? c.piece.id : JSON.stringify(c.piece)}`);
      if (c.type !== 'audio' && (c.x !== 0.5 || c.y !== 0.5 || c.scale !== 1)) bits.push(`pos=(${c.x},${c.y}) scale=${c.scale}`);
      if (c.motion) bits.push(c.motion.keys && !brief ? `motion(${c.type === 'video' ? 'source s' : 's into clip'}:x,y,scale)=${c.motion.keys.map((k) => `${k.at}:${k.x},${k.y},${k.scale}`).join(' ')}` : 'motion');
      if (c.grade) bits.push(brief ? 'graded' : `grade=${JSON.stringify(c.grade).replace(/"/g, '')}`);
      if (c.type === 'lottie' && (c.loop || (c.speed && c.speed !== 1))) bits.push([c.loop ? 'loop' : '', c.speed && c.speed !== 1 ? `speed=${c.speed}` : ''].filter(Boolean).join(' '));
      if (c.fadeIn) bits.push(`fadeIn=${c.fadeIn}`);
      if (c.fadeOut) bits.push(`fadeOut=${c.fadeOut}`);
      if (c.transition) bits.push(`transition=${c.transition.kind} ${c.transition.duration}s${trackTransitions(t).into.has(c.id) ? '' : ' (no clip ends where it starts: not shown)'}`);
      if (c.type === 'text' && c.preset) bits.push(`style=${c.preset}`);
      if (c.group) bits.push(`group=${c.group}`);
      if (c.name && c.type !== 'text' && !((brief || known(c.assetId)) && c.name === p.assets[c.assetId]?.name)) bits.push(`"${c.name}"`);
      L.push('  - ' + bits.join(' | '));
    }
  }
  L.push('');
  const used = new Set(p.tracks.flatMap((t) => t.clips).filter(inside).map((c) => c.assetId));
  const assets = Object.values(p.assets).filter((a) => !part || used.has(a.id));
  L.push(`ASSETS (${assets.length})${brief ? '; * = not on the timeline' : ''}`);
  // Files of the footage by their numbers, with their seconds; what is special about one is told in a line of its own.
  const short = assets.filter((a) => known(a.id) && (a.type === 'video' || a.type === 'image') && !a.transcript && !a.missing);
  const row = (list) => list.map((a) => `${known(a.id)}${a.duration ? ` ${r3(a.duration)}` : ''}`).join(', ');
  const [on, off] = [short.filter((a) => used.has(a.id)), short.filter((a) => !used.has(a.id))];
  const heard = short.filter((a) => a.hasAudio);
  if (on.length) L.push(`  - Footage on the timeline (number, seconds): ${row(on)}`);
  if (off.length) L.push(`  - Footage not on the timeline: ${row(off)}`);
  if (short.length) L.push(`  - With sound: ${!heard.length ? 'none of these' : heard.length === short.length ? 'all of these' : heard.map((a) => known(a.id)).join(', ')}`);
  for (const a of assets.filter((x) => !short.includes(x))) {
    const bits = [a.id, a.type, `"${a.name}"`];
    const from = known(a.repair?.of) || known(a.smooth?.of) || known(p.assets[a.smooth?.of]?.repair?.of) || known(a.cleanOf);
    if (from) bits.push(`made from ${from}`);
    if (brief && !used.has(a.id)) bits[0] += '*';
    if (numbers?.get(a.id)) bits[0] += ` = ${numbers.get(a.id)}`;
    if (a.duration) bits.push(`${r3(a.duration)}s`);
    if (a.width && !brief) bits.push(`${a.width}x${a.height}`);
    if (a.type === 'video' && !(brief && a.hasAudio)) bits.push(a.hasAudio ? 'has audio' : 'no audio');
    if (a.transcript) bits.push(`transcript (${a.transcript.words.length} words, ${a.transcript.language || '?'})`);
    if (a.missing) bits.push('FILE MISSING');
    L.push('  - ' + bits.join(' | '));
  }
  L.push('');
  const cap = p.captions || {};
  if (p.styles && Object.keys(p.styles).length) L.push(`TEXT STYLES (use as preset): ${Object.keys(p.styles).join(', ')}`);
  L.push(`CAPTIONS: ${cap.enabled ? 'on' : 'off'} — preset ${cap.preset}, mode ${cap.mode}, y=${cap.y}, fontSize=${cap.fontSize}, maxWords=${cap.maxWords}`);
  return L.join('\n');
}

export function describeTranscript(p) {
  const words = timelineWords(p);
  if (!words.length) return 'No transcript on the timeline yet. Run transcribe (or generate a voiceover) first.';
  const lines = [];
  let cur = null;
  for (const w of words) {
    const gap = cur ? w.start - cur.end : 0;
    if (!cur || gap > 0.6 || cur.words.length >= 14 || /[.!?;]$/.test(cur.words[cur.words.length - 1].text)) {
      if (cur && gap > 0.6) lines.push(`        … ${gap.toFixed(2)}s pause (${cur.end.toFixed(2)}→${w.start.toFixed(2)})`);
      cur = { start: w.start, end: w.end, words: [w] };
      lines.push(cur);
    } else {
      cur.words.push(w);
      cur.end = w.end;
    }
  }
  return lines
    .map((l) => (typeof l === 'string' ? l : `[${l.start.toFixed(2)}→${l.end.toFixed(2)}] ${l.words.map((w) => w.text).join(' ')}`))
    .join('\n');
}
