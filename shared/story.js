// Stories: a narrated video told in scenes, the way the fish videos are made — a drawn underwater scene whose
// mood can change, cut-out photos that swim, labels that pop in on the moment a word is spoken, rings drawn
// around a spot of the photo, the subject's name with its other names, a "full video" card and the app card.
//
// It needs no code per video: Claude (or a person) describes the scenes as data, and everything becomes ordinary
// clips on ordinary tracks — move a label with the mouse, drag a ring, change a word, retime anything.
// Positions are in pixels of a 1080×1920 frame (portrait) or 1920×1080 (landscape); ring spots in pixels of the photo.
import { addClip, ensureTrack, pictureRect, wordTime } from './model.js';
import { importSubtitles } from './subtitles.js';
import { dimHtml, OCEAN_FRONT_HTML, oceanBackHtml } from './looks.js';
import { ROUTES, findPlace, fitCamera, mapHtml, resolveLabel } from './maps.js';
import { DRAW_KINDS, GAUGE_KINDS, drawHtml, gaugeSize, makeCtx, panelHtml, tintHtml } from './gfx.js';

const GAUGES = GAUGE_KINDS;

const r3 = (n) => Math.round(n * 1000) / 1000;
const FADE = 0.5; // scenes cross-fade over 15 frames
const OUT = 0.6; // a label or ring that leaves before its scene ends fades out over 18 frames

export const STORY_TRACKS = [
  ['V1', 'Background'],
  ['V2', 'Pictures'],
  ['V3', 'Rings'],
  ['V4', 'Water'],
  ['V5', 'Titles'],
  ['V6', 'Labels'],
  ['V7', 'Brand'],
];

const luminance = (hex) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return 0;
  const n = parseInt(m[1], 16);
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
};

/**
 * opts:
 *   look        full look (resolveLook), with .story positions
 *   duration    seconds
 *   words       [{ w, t }] spoken words (normalized) with timeline times, to place things on a word
 *   cues        [{ start, end, text }] subtitles (shown when `subtitles` is true)
 *   subtitles   burn the subtitles in (default: portrait yes, landscape no)
 *   audio       [{ assetId, start, volume? }] narration clips
 *   ambience    { assetId, duration } a quiet loop under the voice, only when a look sets ambience.file (look.ambience.volume)
 *   brand       { icon?: assetId, text? }   backdrop: assetId (full-frame photo for the end cards)
 *   assets      the project's assets (sizes of photos)
 *   mapFontCss  @font-face rules (data: URLs) for the map's labels
 *   scenes      [{ start, end, kind?: fish|reveal|full|cta|map, mood?, seabed?: 'posidonia+rocks'…,
 *                 map?: { labels?: [name | { text, place?, lon?, lat?, kind?, at?, until? }], route?: { points: [name | [lon, lat]], at?, until?, color? },
 *                         camera?: [{ at?, place? | lon, lat, zoom? }] }, fish?: [{ assetId, x?, y?, width?, flip?, swim?, rotate? }],
 *                 headline?: { text, at?, until?, size?, y? }, chips?: [{ text, at?, until?, color?, x?, y?, row?, size? }],
 *                 rings?: [{ x, y, r?, rx?, ry?, at?, until?, on?, dashed?, color?, rotate? }],
 *                 tint?: opacity | { color?, opacity?, at? }, surface?: y | { y, color?, opacity? },
 *                 panels?: [{ x?, y?, w?, h?, at?, until?, big?, small?, bigColor?, bigSize?, smallSize?, row?, dim?, gauge?: { kind: thermometer|timer|redlist|months, … } }],
 *                 draw?: [{ kind (gfx.js DRAW_KINDS), at?, until?, behind?, … }], glows?: [{ points: [[x, y]…], at?, until?, on?, color? }],
 *                 name?, alt?, altAt?, latin?, thumbnail?: assetId, title?, channel?, pill?, url? }]
 *               (at / until: seconds, or a word that is spoken in the scene)
 */
/** A rounded label in one of the look's colours (a colour name of the look, or any CSS colour). */
export function chipOf(look, c, size = 48) {
  const colors = look.colors || {};
  const named = { card: [colors.card, '#ffffff'], accent: [colors.accent, colors.ink], yellow: [colors.accent, colors.ink], danger: [colors.danger, '#ffffff'], red: [colors.danger, '#ffffff'], white: ['#ffffff', colors.ink] };
  const [bg, fg] = named[c || 'card'] || [colors[c] || c, luminance(colors[c] || c) > 0.6 ? colors.ink : '#ffffff'];
  return { ...look.chip, fontSize: size, padding: size * 0.6, radius: size * 0.5, background: bg, color: fg };
}

/** The look's text styles by name, with a label for the app's buttons. */
export function lookStyles(look) {
  const st = {
    label: { label: 'Dark label', style: chipOf(look, 'card'), anim: 'chip' },
    'label-yellow': { label: 'Yellow label', style: chipOf(look, 'accent'), anim: 'chip' },
    'label-red': { label: 'Red label', style: chipOf(look, 'danger'), anim: 'chip' },
    'label-white': { label: 'White label', style: chipOf(look, 'white'), anim: 'chip' },
  };
  if (look.colors?.blue) st['label-blue'] = { label: 'Blue label', style: chipOf(look, 'blue'), anim: 'chip' };
  if (look.colors?.pink) st['label-pink'] = { label: 'Pink label', style: chipOf(look, 'pink'), anim: 'chip' };
  if (look.title?.style) st.headline = { label: 'Headline', style: look.title.style, anim: 'rise' };
  if (look.name?.style) st.name = { label: 'Name', style: look.name.style, anim: 'rise' };
  if (look.name?.latin) st.latin = { label: 'Latin name', style: look.name.latin, anim: 'fade', opacity: 0.85 };
  if (look.story) {
    st['panel-big'] = { label: 'Card: big', style: panelText(look, 'big', 84), anim: 'rise' };
    st['panel-small'] = { label: 'Card: small', style: panelText(look, 'small', 34), anim: 'rise', opacity: 0.85 };
  }
  return st;
}

/** The big number and the small line of a card (the story projects' Big / Small). */
export function panelText(look, which, size, color) {
  const f = look.fonts || {};
  return which === 'big'
    ? { fontFamily: f.serif || look.title?.style?.fontFamily, fontWeight: 700, fontSize: size, lineHeight: 1, color: color || '#ffffff', shadow: false, valign: 'top', maxWidth: 0.9 }
    : { fontFamily: f.sans || look.chip?.fontFamily, fontWeight: 600, fontSize: size, lineHeight: 1.2, color: '#ffffff', shadow: false, valign: 'top', maxWidth: 0.9 };
}

export function buildStory(p, opts) {
  const look = opts.look;
  const W = p.width;
  const H = p.height;
  const portrait = H >= W;
  const S = look.story[portrait ? 'portrait' : 'landscape'];
  const refW = portrait ? 1080 : 1920;
  const refH = portrait ? 1920 : 1080;
  const fx = (v) => (v > 1.5 ? v / refW : v);
  const fy = (v) => (v > 1.5 ? v / refH : v);
  const colors = look.colors || {};
  const duration = r3(opts.duration);
  const words = opts.words || [];
  const warnings = [];
  let count = 0;
  let group = null; // the end cards are one block each: moved, timed and changed together
  const add = (clip, track) => (count++, addClip(p, group ? { ...clip, group } : clip, track));

  p.tracks = p.tracks.filter((t) => t.kind === 'audio').map((t) => ({ ...t, clips: [] }));
  for (const [id, name] of STORY_TRACKS) ensureTrack(p, id, 'visual').name = name;
  if (look.loudness) p.loudness = look.loudness;

  const scenes = opts.scenes.map((s, i, a) => ({ ...s, i, kind: s.kind || 'fish', end: r3(s.end ?? a[i + 1]?.start ?? duration) }));
  const last = scenes.length - 1;
  // A scene's pieces run into the next scene by the cross-fade, then fade out under it.
  const span = (s) => ({ start: s.start, end: s.i === last ? duration : Math.min(duration, s.end + FADE), fadeIn: s.i === 0 ? 0 : FADE, fadeOut: s.i === last ? 0 : FADE });

  /** A time inside a scene: seconds, or the moment a word is said (searched from the scene's start). */
  const timeOf = (s, v, fallback, what, from = s.start - 0.3) => {
    if (v == null || v === '') return fallback;
    if (typeof v === 'number') return v;
    // "+2.5": seconds from the scene's start (story projects count frames from the scene's start: frames / 30)
    if (/^\+\d/.test(v)) return r3(s.start + parseFloat(v.slice(1)));
    const off = String(v).match(/^(.*\S)\s*([+-]\d+(?:\.\d+)?)$/);
    if (off) {
      const w = timeOf(s, off[1], null, what, from);
      return w == null ? fallback : r3(w + parseFloat(off[2]));
    }
    const t = wordTime(words, v, from);
    if (t == null || t > s.end + 0.5) {
      warnings.push(`"${v}" (${what}) is not said in scene ${s.i + 1}; placed at ${r3(fallback)}s.`);
      return fallback;
    }
    return t;
  };
  /** Start/end/fades of something that appears at `at` and stays until `until` or the end of its scene. */
  // Words are looked for in reading order: a label's word after the previous label's, its "until" after its start.
  let cursor = 0;
  const life = (s, at, until, what) => {
    const sp = span(s);
    const start = r3(Math.max(sp.start, timeOf(s, at, s.start + 0.2, what, Math.max(s.start - 0.3, cursor))));
    if (typeof at === 'string') cursor = start;
    if (until != null) {
      const u = timeOf(s, until, null, what + ' (until)', start + 0.05);
      // Gone by the word, so the next label (often shown on that word) never sits on top of it.
      if (u != null && u > start) return { start, duration: r3(Math.max(0.3, u - start)), fadeOut: Math.min(OUT, r3((u - start) / 2)) };
    }
    // Texts and rings leave with their own scene; only backgrounds and photos run into the next one.
    const end = s.i === last ? sp.end : Math.max(start + 0.3, s.end);
    return { start, duration: r3(end - start), fadeOut: s.i === last ? 0 : Math.min(OUT, r3((end - start) / 2)) };
  };
  const chipStyle = (c, size) => chipOf(look, c, size);
  // The look's text styles go with the project, so the app offers them as buttons and add_clips takes them as "preset".
  p.styles = lookStyles(look);
  const presetOf = (c) => ({ accent: 'label-yellow', yellow: 'label-yellow', danger: 'label-red', red: 'label-red', card: 'label', white: 'label-white' })[c || 'card'] || (p.styles['label-' + c] ? 'label-' + c : undefined);

  // Background: one drawn ocean per run of scenes with the same mood and seabed; the water's front layer over the pictures.
  const oceanScenes = scenes.filter((s) => s.kind === 'fish' || s.kind === 'reveal');
  const bedOf = (s) => (Array.isArray(s.seabed) ? s.seabed.join('+') : s.seabed && typeof s.seabed === 'object' ? JSON.stringify(s.seabed) : s.seabed || '');
  const bedName = (s) => (s.seabed && typeof s.seabed === 'object' && !Array.isArray(s.seabed) ? String(s.seabed.kind ?? s.seabed.kinds ?? '') : bedOf(s));
  const waterOf = (s) => `${s.mood || 'shallow'}|${bedOf(s)}`;
  for (let i = 0; i < oceanScenes.length; ) {
    const mood = oceanScenes[i].mood || 'shallow';
    const bed = bedName(oceanScenes[i]);
    const bedSpec = oceanScenes[i].seabed;
    let j = i;
    while (j + 1 < oceanScenes.length && waterOf(oceanScenes[j + 1]) === waterOf(oceanScenes[i]) && oceanScenes[j + 1].i === oceanScenes[j].i + 1) j++;
    const a = span(oceanScenes[i]);
    const b = span(oceanScenes[j]);
    add({ type: 'graphic', html: oceanBackHtml(mood, bedSpec && typeof bedSpec === 'object' && !Array.isArray(bedSpec) ? bedSpec : bed), start: a.start, duration: r3(b.end - a.start), fadeIn: a.fadeIn, name: `Ocean (${mood}${bed ? ', ' + bed : ''})` }, 'V1');
    add({ type: 'graphic', html: OCEAN_FRONT_HTML, start: a.start, duration: r3(b.end - a.start), fadeIn: a.fadeIn, fadeOut: b.fadeOut, name: 'Bubbles' }, 'V4');
    i = j + 1;
  }

  // Narration and the quiet sea under it
  for (const a of opts.audio || []) add({ assetId: a.assetId, start: a.start, volume: a.volume ?? 1, name: a.name }, 'A1');
  if (opts.ambience?.assetId && opts.ambience.duration > 1) {
    for (let t = 0; t < duration; t += opts.ambience.duration) add({ assetId: opts.ambience.assetId, start: r3(t), duration: r3(Math.min(opts.ambience.duration, duration - t)), volume: look.ambience?.volume ?? 0.16, name: 'Sea' }, 'A2');
  }

  // The whole fish stays in the frame, tail included, with room for its swimming, tilt and shadow: a photo that
  // would reach an edge is made smaller (it keeps its place). Measured on the visible fish (the photo's opaque part,
  // asset.content), not on the photo's transparent box. A width that was asked for is kept unless the fish itself
  // would be cut by the frame's edge; a moving photo is checked where it stops.
  const EDGE = 60;
  const fitWidth = (s, f, want, cx, cy, rect, content) => {
    const swim = f.swim ?? 0.4;
    const aspect = rect.w / rect.h;
    const asked = f.width != null;
    const ang = ((Math.abs(f.rotate || 0) + 1.6 * swim) * Math.PI) / 180;
    const [c, sn] = [Math.cos(ang), Math.sin(ang)];
    const m = asked ? 4 : EDGE + 14 * swim;
    const beat = 1 + 0.012 * swim;
    let max;
    if (content) {
      // Visible fish inside the photo box, as fractions; the box is centred on (cx, cy). Tilt widens it a little.
      const tilt = asked ? 1 : c + sn * (content.h / aspect / Math.max(0.05, content.w));
      const lim = [];
      const hx = [0.5 - content.x, content.x + content.w - 0.5].map((v) => v * tilt);
      const hy = [0.5 - content.y, content.y + content.h - 0.5].map((v) => v / aspect);
      if (hx[0] > 0) lim.push((cx - m) / hx[0]);
      if (hx[1] > 0) lim.push((refW - cx - m) / hx[1]);
      if (hy[0] > 0) lim.push((cy - m) / hy[0]);
      if (hy[1] > 0) lim.push((refH - cy - m) / hy[1]);
      max = Math.max(80, Math.min(...lim) / beat);
    } else {
      const roomX = Math.min(cx, refW - cx) - m;
      const roomY = Math.min(cy, refH - cy) - m - 10 * swim;
      max = Math.max(80, Math.min((2 * roomX) / (c + sn / aspect), (2 * roomY) / (sn + c / aspect)) / beat);
    }
    if (want <= max) return want;
    if (asked) warnings.push(`Scene ${s.i + 1}: a photo was made smaller (${Math.round(want)} → ${Math.round(max)} px) so the whole fish stays in the frame.`);
    return Math.floor(max);
  };
  const placeFish = (s, f, defaults) => {
    const asset = opts.assets[f.assetId];
    const rect = pictureRect(asset, 'contain', W, H);
    const cx = fx(f.x ?? refW / 2) * refW;
    const cy = fy(f.y ?? defaults.y) * refH;
    const width = fitWidth(s, f, f.width ?? defaults.width, cx, cy, { w: rect.w * (refW / W), h: rect.h * (refW / W) }, asset?.content) * (W / refW);
    // Comes and goes on words (at / until), else with its scene
    const whole = span(s);
    let sp = whole;
    if (f.at != null || f.until != null) {
      const l = life(s, f.at, f.until, 'photo');
      const start = f.at != null ? l.start : whole.start;
      // Without "until" it stays to the scene's end and runs into the next one like any photo.
      const end = f.until != null ? r3(l.start + l.duration) : whole.end;
      sp = { start, end, fadeIn: f.at != null ? 0.33 : whole.fadeIn, fadeOut: f.until != null ? Math.max(0.33, l.fadeOut || 0) : whole.fadeOut };
    }
    // Swims in from (from.x, from.y) to (x, y) between moveAt and moveUntil (default: over the whole scene), easing out
    let motion;
    if (f.from && (f.from.x != null || f.from.y != null)) {
      const t0 = f.moveAt != null ? r3(Math.max(0, timeOf(s, f.moveAt, sp.start, 'photo (moveAt)') - sp.start)) : 0;
      const t1 = f.moveUntil != null ? r3(Math.max(t0 + 0.1, timeOf(s, f.moveUntil, sp.end, 'photo (moveUntil)') - sp.start)) : r3(sp.end - sp.start);
      motion = { from: { x: r3(fx(f.from.x ?? f.x ?? refW / 2)), y: r3(fy(f.from.y ?? f.y ?? defaults.y)) }, t0, t1, ease: f.ease || 'out' };
    }
    return add(
      {
        assetId: f.assetId,
        start: sp.start,
        duration: r3(sp.end - sp.start),
        ...(motion ? { motion } : {}),
        fit: 'contain',
        x: r3(fx(f.x ?? refW / 2)),
        y: r3(fy(f.y ?? defaults.y)),
        scale: r3(width / rect.w),
        swim: f.swim ?? 0.4,
        flip: !!f.flip,
        rotation: f.rotate || 0,
        shadow: true,
        fadeIn: sp.fadeIn,
        fadeOut: sp.fadeOut,
        opacity: f.opacity ?? 1,
      },
      'V2',
    );
  };

  // A map of the Mediterranean: places that appear on their words, a route that draws itself, a camera that moves in.
  // Times inside the map are seconds from the map clip's start (the scene's start).
  const mapScene = (s, sp) => {
    const spec = s.map || {};
    const local = (v, fallback, what) => r3(Math.max(0, timeOf(s, v, sp.start + fallback, what) - sp.start));
    const until = (v, what) => {
      if (v == null) return null;
      const u = timeOf(s, v, null, what + ' (until)', s.start);
      return u == null ? null : r3(u - sp.start);
    };
    const labels = [];
    (spec.labels || []).forEach((l0) => {
      const l = typeof l0 === 'string' ? { text: l0 } : l0;
      const r = resolveLabel(l);
      if (r.error) return warnings.push(`Map in scene ${s.i + 1}: ${r.error}`);
      labels.push({ text: r.text, lonlat: r.lonlat, kind: r.kind, t: local(l.at, 0.6 + labels.length * 0.5, `place "${r.text}"`), until: until(l.until, `place "${r.text}"`), rotate: l.rotate, size: l.size });
    });
    let route = null;
    const named = typeof spec.route === 'string' ? spec.route : typeof spec.route?.points === 'string' ? spec.route.points : null;
    const rspec = typeof spec.route === 'string' ? { points: spec.route } : spec.route;
    if (named && !ROUTES[named.toLowerCase()]) warnings.push(`Map in scene ${s.i + 1}: no route called "${named}"; routes: ${Object.keys(ROUTES).join(', ')}, or a list of places.`);
    if (named ? ROUTES[named.toLowerCase()] : rspec?.points?.length) {
      const points = [];
      for (const pt of named ? ROUTES[named.toLowerCase()] : rspec.points) {
        if (Array.isArray(pt)) points.push(pt);
        else {
          const f = findPlace(pt);
          if (f) points.push([f[1][0], f[1][1]]);
          else warnings.push(`Map in scene ${s.i + 1}: no place called "${pt}" on the route; give [lon, lat].`);
        }
      }
      if (points.length > 1) {
        const t0 = local(rspec.at, 0.8, 'route');
        const t1 = until(rspec.until, 'route');
        route = { points, t0, t1: t1 != null && t1 > t0 ? t1 : r3(t0 + Math.min(3, Math.max(1.2, (s.end - s.start) * 0.5))), color: rspec.color ? colors[rspec.color] || rspec.color : colors.accent, from: Math.max(0, Math.min(0.95, +rspec.from || 0)), fish: rspec.fishSrc || null };
      }
    }
    // The Suez Canal lit up: from 0.4 s before its time to 0.67 s after (in story projects 12 frames before the word, 20 after).
    let canal = null;
    if (spec.canal) {
      const c = spec.canal === true ? {} : spec.canal;
      const at = local(c.at, 1, 'canal');
      const u = until(c.until, 'canal');
      canal = { t0: r3(Math.max(0, at - (c.until == null ? 0.4 : 0))), t1: u != null && u > at ? u : r3(at + 0.67) };
    }
    const bounds = Array.isArray(spec.bounds) && spec.bounds.length === 2 ? spec.bounds : null;
    const pts = [...labels.map((l) => l.lonlat), ...(route?.points || [])];
    const fit = bounds ? { lon: (bounds[0][0] + bounds[1][0]) / 2, lat: (bounds[0][1] + bounds[1][1]) / 2, zoom: 1 } : fitCamera(pts, W / H);
    let camera;
    if (spec.camera?.length) {
      camera = spec.camera.map((k, n) => {
        const f = k.place ? findPlace(k.place) : null;
        if (k.place && !f) warnings.push(`Map in scene ${s.i + 1}: no place called "${k.place}" for the camera.`);
        const [lon, lat] = f ? f[1] : [k.lon ?? fit.lon, k.lat ?? fit.lat];
        return { t: n === 0 && k.at == null ? 0 : local(k.at, 0, 'camera'), lon, lat, zoom: k.zoom ?? fit.zoom };
      });
      camera.sort((a, b) => a.t - b.t);
    } else camera = bounds ? [{ t: 0, ...fit }] : pts.length ? [{ t: 0, lon: fit.lon, lat: fit.lat, zoom: r3(fit.zoom / 2.2) }, { t: 1.6, ...fit }] : [{ t: 0, ...fit }];
    const html = mapHtml({ camera, labels, routes: route ? [route] : [], canal, bounds, fontCss: opts.mapFontCss || '', colors: colors.accent ? { accent: colors.accent } : {} });
    return { html, labels: labels.length, route: !!route };
  };

  // Drawn pieces (gfx.js): a tint and the surface over the water, cards with a big number, gauges, a school of fish,
  // free drawings, glowing lines on a photo. Each is an ordinary clip; a card's pieces share a group.
  const ctx = makeCtx(portrait, look, opts.mapFontCss || '');
  const words2local = (s, v, start, fallback, what) => (v == null ? fallback : r3(Math.max(0, timeOf(s, v, start + fallback, what, start - 0.3) - start)));
  const lifeOrSpan = (s, at, until, what) => {
    if (at == null && until == null) {
      const sp = span(s);
      return { start: sp.start, duration: r3(sp.end - sp.start), fadeIn: sp.fadeIn, fadeOut: sp.fadeOut };
    }
    return life(s, at, until, what);
  };
  /** A drawn piece's own times (litAt, markAt, a gauge's at) as seconds from its clip's start. */
  const localTimes = (s, g, start, what) => {
    const out = { ...g };
    for (const k of ['litAt', 'markAt', 'crackAt', 'dipAt', 'moveUntil']) if (g[k] != null) out[k] = words2local(s, g[k], start, 0.8, `${what} (${k})`);
    return out;
  };
  const drawPiece = (s, g, n, behindDefault) => {
    const what = `${g.kind || 'drawing'} ${n + 1}`;
    let l = lifeOrSpan(s, g.at, g.until, what);
    if (g.at != null && (g.fadeIn != null || g.kind === 'shoal')) {
      const lead = g.fadeIn != null ? 0 : 0.27;
      const start = r3(Math.max(span(s).start, l.start - lead));
      l = { ...l, start, duration: r3(l.duration + (l.start - start)), fadeIn: g.fadeIn ?? 0.67 };
    }
    const inner = localTimes(s, { ...g, at: g.kind === 'drawing' ? 0 : 0.17 }, l.start, what);
    const html = drawHtml(inner, ctx);
    return add({ type: 'graphic', html, ...l, name: g.name || (g.kind === 'drawing' ? 'Drawing' : g.kind[0].toUpperCase() + g.kind.slice(1)) }, (g.behind ?? behindDefault) ? 'V2' : 'V3');
  };
  const panel = (s, pn, n) => {
    const x = pn.x ?? 90;
    const y = pn.y ?? 400;
    const w = pn.w ?? refW - 180;
    const big = pn.big != null ? String(pn.big) : '';
    const small = pn.small != null ? String(pn.small) : '';
    const bigSize = pn.bigSize ?? 84;
    const smallSize = pn.smallSize ?? 34;
    const g = pn.gauge && GAUGES.includes(pn.gauge.kind) ? pn.gauge : null;
    if (pn.gauge && !g) warnings.push(`Card ${n + 1} in scene ${s.i + 1}: no gauge "${pn.gauge.kind}"; gauges: ${GAUGES.join(', ')}.`);
    const [gw, gh] = g ? gaugeSize(g) : [0, 0];
    const bigH = big ? big.split('\n').length * bigSize : 0;
    const smallH = small ? small.split('\n').length * smallSize * 1.2 : 0;
    const GAP = 18;
    const textH = bigH + smallH + (big && small ? GAP * 0.6 : 0);
    const h = pn.h ?? Math.round((pn.row ? Math.max(gh, textH) : gh + textH + (g && textH ? GAP : 0)) + 80);
    const l = life(s, pn.at, pn.until, `card ${n + 1}`);
    const id = `card-${s.i + 1}-${n + 1}`;
    const saved = group;
    group = id;
    add({ type: 'graphic', html: panelHtml({ x, y, w, h, dim: pn.dim, background: pn.background }, ctx), ...l, name: 'Card' }, 'V5');
    let tx = x + w / 2;
    let ty;
    if (g && pn.row) {
      const tw = Math.max(big.length * bigSize * 0.5, small.length * smallSize * 0.5, 120);
      const total = gw + 40 + tw;
      const gx = x + (w - total) / 2;
      add({ type: 'graphic', html: drawHtml(localTimes(s, { ...g, x: gx, y: y + (h - gh) / 2, at: g.at ?? 0.27 }, l.start, 'gauge'), ctx), ...l, name: g.kind[0].toUpperCase() + g.kind.slice(1) }, 'V6');
      tx = gx + gw + 40 + tw / 2;
      ty = y + (h - textH) / 2;
    } else {
      const total = gh + textH + (g && textH ? GAP : 0);
      let top = y + (h - total) / 2;
      if (g) {
        add({ type: 'graphic', html: drawHtml(localTimes(s, { ...g, x: x + (w - gw) / 2, y: top, at: g.at ?? 0.27 }, l.start, 'gauge'), ctx), ...l, name: g.kind[0].toUpperCase() + g.kind.slice(1) }, 'V6');
        top += gh + (textH ? GAP : 0);
      }
      ty = top;
    }
    const maxWidth = r3((pn.row && g ? w - gw - 80 : w - 60) / refW);
    if (big) add({ type: 'text', text: big, ...l, x: r3(fx(tx)), y: r3(fy(ty)), anim: 'rise', preset: 'panel-big', style: { ...panelText(look, 'big', bigSize, pn.bigColor ? colors[pn.bigColor] || pn.bigColor : undefined), maxWidth }, name: big.slice(0, 30) }, 'V6');
    if (small) add({ type: 'text', text: small, ...l, x: r3(fx(tx)), y: r3(fy(ty + bigH + (big ? GAP * 0.6 : 0))), anim: 'rise', opacity: 0.85, preset: 'panel-small', style: { ...panelText(look, 'small', smallSize), maxWidth }, name: small.slice(0, 30) }, 'V6');
    group = saved;
  };

  const sceneReport = [];
  for (const s of scenes) {
    const sp = span(s);
    const made = [];
    cursor = s.start - 0.3;
    group = s.kind === 'full' || s.kind === 'cta' ? s.id || s.kind : null;
    if (s.kind === 'full' || s.kind === 'cta') {
      // End cards on the brand photo
      if (opts.backdrop) {
        add({ assetId: opts.backdrop, start: sp.start, duration: r3(sp.end - sp.start), fit: 'cover', fadeIn: sp.fadeIn, fadeOut: sp.fadeOut, motion: { from: { scale: 1.05 }, to: { scale: r3(1.05 + 0.012 * (sp.end - sp.start)) }, ease: 'linear' }, name: 'Backdrop' }, 'V1');
        add({ type: 'graphic', html: dimHtml(s.kind === 'full' ? 0.45 : 0.3), start: sp.start, duration: r3(sp.end - sp.start), fadeIn: sp.fadeIn, fadeOut: sp.fadeOut, name: 'Darker' }, 'V1');
      } else add({ type: 'graphic', html: oceanBackHtml('deep'), start: sp.start, duration: r3(sp.end - sp.start), fadeIn: sp.fadeIn, fadeOut: sp.fadeOut, name: 'Ocean (deep)' }, 'V1');
    }
    const t0 = timeOf(s, s.lineAt, s.start, 'scene');
    if (s.kind === 'full') {
      const F = S.full;
      const texts = { title: 'Watch the full video', channel: 'on our YouTube channel', pill: opts.brand?.text || '', ...(look.fullVideo || {}), ...s };
      const cardW = F.card * (W / refW);
      const head = { ...look.title.style, fontSize: 92 };
      add({ type: 'text', text: texts.title, start: r3(Math.max(sp.start, t0 - 0.13)), duration: r3(sp.end - Math.max(sp.start, t0 - 0.13)), x: 0.5, y: r3(fy(F.top)), anim: 'rise', style: head, fadeOut: sp.fadeOut, name: 'Full video: title' }, 'V5');
      const cardTop = F.top + 97 + 44;
      const cardH = (F.card * 9) / 16;
      const cy = cardTop + cardH / 2;
      if (s.thumbnail) {
        const asset = opts.assets[s.thumbnail];
        const rect = pictureRect(asset, 'contain', W, H);
        add({ assetId: s.thumbnail, start: r3(t0 + 0.2), duration: r3(sp.end - t0 - 0.2), fit: 'contain', x: 0.5, y: r3(fy(cy)), scale: r3(cardW / rect.w), radius: 28, fadeIn: 0.8, fadeOut: sp.fadeOut, name: 'Full video: picture' }, 'V2');
      }
      // The player frame: border, red progress bar and play button (a graphic, sized in vw/vh like the frame)
      const L = ((refW - F.card) / 2 / refW) * 100;
      const T = (cardTop / refH) * 100;
      const Wv = (F.card / refW) * 100;
      const Hv = (cardH / refH) * 100;
      const html = `<style>@keyframes in{from{opacity:0;transform:scale(.94)}to{opacity:1;transform:none}}@keyframes play{from{opacity:0;transform:translate(-50%,-50%) scale(.7)}to{opacity:1;transform:translate(-50%,-50%)}}</style><div style="position:absolute;left:${L}vw;top:${T}vh;width:${Wv}vw;height:${Hv}vh;border:${(4 / refW) * 100}vw solid rgba(255,255,255,.85);border-radius:${(28 / refW) * 100}vw;box-shadow:0 2.2vw 6.5vw rgba(0,0,0,.55);overflow:hidden;animation:in .8s cubic-bezier(.16,1,.3,1) both"><div style="position:absolute;left:0;right:0;bottom:0;height:${(12 / refH) * 100}vh;background:rgba(255,255,255,.35)"><div style="width:18%;height:100%;background:#ff2a2a"></div></div><svg viewBox="0 0 190 134" style="position:absolute;left:50%;top:50%;width:${(190 / refW) * 100}vw;animation:play .53s .4s cubic-bezier(.16,1,.3,1) both"><rect width="190" height="134" rx="34" fill="#ff2a2a"/><path d="M76 40 L130 67 L76 94 Z" fill="#fff"/></svg></div>`;
      add({ type: 'graphic', html, start: r3(t0 + 0.2), duration: r3(sp.end - t0 - 0.2), fadeOut: sp.fadeOut, name: 'Full video: player' }, 'V3');
      const chTop = cardTop + cardH + 44;
      const ch = { fontFamily: look.fonts?.sans, fontWeight: 700, fontSize: 54, color: '#ffffff', textShadow: '0 4px 20px rgba(0,0,0,0.5)', valign: 'top', shadow: false };
      add({ type: 'text', text: texts.channel, start: r3(t0 + 0.8), duration: r3(sp.end - t0 - 0.8), x: 0.5, y: r3(fy(chTop)), anim: 'rise', style: ch, fadeOut: sp.fadeOut, name: 'Full video: channel' }, 'V5');
      if (texts.pill) add({ type: 'text', text: texts.pill, start: r3(t0 + 0.8), duration: r3(sp.end - t0 - 0.8), x: 0.5, y: r3(fy(chTop + 62 + 18)), anim: 'rise', style: { ...chipStyle('accent', 40), fontWeight: 800, padding: 30, radius: 40, boxShadow: '' }, fadeOut: sp.fadeOut, name: 'Full video: channel name' }, 'V6');
      sceneReport.push({ ...s, made: ['full-video card'] });
      continue;
    }
    if (s.kind === 'cta') {
      const C = S.cta;
      const k = C.scale;
      const e = { ...(look.endCard?.default || {}), ...s };
      const at = r3(Math.max(sp.start, t0));
      const life2 = { start: at, duration: r3(sp.end - at), fadeOut: sp.fadeOut };
      let top = C.top;
      if (opts.brand?.icon) {
        const icon = 260 * k;
        const asset = opts.assets[opts.brand.icon];
        const rect = pictureRect(asset, 'contain', W, H);
        add({ assetId: opts.brand.icon, ...life2, fit: 'contain', x: 0.5, y: r3(fy(top + icon / 2)), scale: r3((icon * (W / refW)) / rect.w), radius: icon * 0.22, shadow: true, fadeIn: 0.8, name: 'App icon' }, 'V2');
        top += icon + 26 * k;
      }
      if (e.title) {
        add({ type: 'text', text: e.title, ...life2, x: 0.5, y: r3(fy(top)), anim: 'rise', style: { ...look.endCard.title, fontSize: Math.round(92 * k) }, name: 'App: name' }, 'V5');
        top += 2 * 92 * k * 1.1 + 26 * k;
      }
      if (e.pill) {
        add({ type: 'text', text: e.pill, ...life2, x: 0.5, y: r3(fy(top)), anim: 'rise', style: { ...look.endCard.pill, fontSize: Math.round(44 * k), padding: 34 * k }, name: 'App: stores' }, 'V6');
        top += 44 * k * 1.15 + 24 * k + 26 * k;
      }
      if (e.url) add({ type: 'text', text: e.url, ...life2, x: 0.5, y: r3(fy(top)), anim: 'rise', style: { ...look.endCard.url, fontSize: Math.round(48 * k) }, name: 'App: link' }, 'V5');
      sceneReport.push({ ...s, made: ['app card'] });
      continue;
    }
    group = null;

    if (s.kind === 'map') {
      const m = mapScene(s, sp);
      if (m) {
        add({ type: 'graphic', html: m.html, start: sp.start, duration: r3(sp.end - sp.start), fadeIn: sp.fadeIn, fadeOut: sp.fadeOut, name: 'Map' }, 'V1');
        made.push(`map${m.labels ? `, ${m.labels} place${m.labels > 1 ? 's' : ''}` : ''}${m.route ? ', route' : ''}`);
      }
    }

    // Over the water and under the pictures: a tint, the surface, pieces drawn behind the fish (a school by default)
    if (s.tint != null && s.tint !== false) {
      const o = typeof s.tint === 'number' ? { opacity: s.tint } : { ...s.tint };
      if (o.color && colors[o.color]) o.color = colors[o.color];
      const at = o.at != null ? words2local(s, o.at, sp.start, 0, 'tint') : null;
      add({ type: 'graphic', html: tintHtml({ ...o, at }, ctx), start: sp.start, duration: r3(sp.end - sp.start), fadeIn: sp.fadeIn, fadeOut: sp.fadeOut, name: 'Tint' }, 'V1');
      made.push('tint');
    }
    if (s.surface != null && s.surface !== false) {
      const o = typeof s.surface === 'number' ? { y: s.surface } : s.surface === true ? {} : s.surface;
      const l = lifeOrSpan(s, o.at, o.until, 'surface');
      add({ type: 'graphic', html: drawHtml({ ...o, kind: 'surface' }, ctx), ...l, name: 'Surface' }, 'V1');
      made.push('surface');
    }
    const draws = (s.draw || []).filter((g) => {
      if (g && DRAW_KINDS.includes(g.kind)) return true;
      warnings.push(`Scene ${s.i + 1}: no drawing kind "${g?.kind}"; kinds: ${DRAW_KINDS.join(', ')}.`);
      return false;
    });
    draws.forEach((g, n) => { if (g.behind ?? g.kind === 'shoal') drawPiece(s, g, n, true); });

    // Fish and reveal scenes: the photos
    const fishes = (s.fish || []).map((f) => placeFish(s, f, s.kind === 'reveal' ? { y: S.reveal.fish, width: S.fish.width } : S.fish));
    if (fishes.length) made.push(`${fishes.length} photo${fishes.length > 1 ? 's' : ''}`);

    if (s.kind === 'reveal' && s.name) {
      add({ type: 'text', text: s.name, start: r3(Math.max(sp.start, t0)), duration: r3(sp.end - Math.max(sp.start, t0)), x: 0.5, y: r3(fy(S.reveal.name)), anim: 'rise', preset: 'name', style: look.name.style, fadeOut: sp.fadeOut, name: 'Name' }, 'V5');
      if (s.alt) {
        const l = life(s, s.altAt ?? 'αλλιως', null, 'other name');
        add({ type: 'text', text: s.alt, ...l, x: 0.5, y: r3(fy(S.reveal.alt)), anim: 'chip', preset: 'label', style: chipStyle('card', 48), name: 'Other name' }, 'V6');
      }
      if (s.latin) add({ type: 'text', text: s.latin, start: r3(Math.max(sp.start, t0) + 0.33), duration: r3(sp.end - Math.max(sp.start, t0) - 0.33), x: 0.5, y: r3(fy(S.reveal.latin)), anim: 'fade', opacity: 0.85, preset: 'latin', style: look.name.latin, fadeOut: sp.fadeOut, name: 'Latin name' }, 'V6');
      made.push('name');
    }
    if (s.headline?.text) {
      const h = s.headline;
      const l = life(s, h.at ?? (s.i === 0 ? 0 : undefined), h.until, 'headline');
      if (s.i === 0 && h.at == null) l.start = 0;
      add({ type: 'text', text: h.text, ...l, x: r3(fx(h.x ?? refW / 2)), y: r3(fy(h.y ?? S.headline)), anim: s.i === 0 && h.at == null ? 'none' : 'rise', preset: 'headline', style: { ...look.title.style, ...(h.size ? { fontSize: h.size } : {}) }, name: 'Headline' }, 'V5');
      made.push('headline');
    }
    cursor = s.start - 0.3;
    (s.chips || []).forEach((c, n) => {
      const size = c.size || 48;
      const l = life(s, c.at, c.until, `label "${c.text}"`);
      const y = c.y ?? S.chips + ((c.row || 1) - 1) * S.chipRow;
      add({ type: 'text', text: c.text, ...l, x: r3(fx(c.x ?? refW / 2)), y: r3(fy(y)), anim: 'chip', preset: presetOf(c.color), style: { ...chipStyle(c.color, size), ...(c.anchor ? { anchor: c.anchor } : {}) }, name: c.text.slice(0, 30) }, (c.row || 1) > 1 || n % 2 ? 'V6' : 'V5');
    });
    if (s.chips?.length) made.push(`${s.chips.length} label${s.chips.length > 1 ? 's' : ''}`);
    cursor = s.start - 0.3; // rings keep their own reading order
    (s.rings || []).forEach((r) => {
      const host = fishes[r.on || 0];
      if (!host) return warnings.push(`A ring in scene ${s.i + 1} has no photo to sit on.`);
      const a = opts.assets[host.assetId];
      // Spots are given on the photo scaled to 1200 px wide (the convention of story projects), whatever its real size.
      const pw = 1200;
      const ph = a?.width && a?.height ? (1200 * a.height) / a.width : 800;
      const rx = r.rx ?? r.r ?? 60;
      const ry = r.ry ?? r.r ?? rx;
      const l = life(s, r.at, r.until, 'ring');
      add({ type: 'ring', target: host.id, ...l, x: r3(r.x > 1.5 ? r.x / pw : r.x), y: r3(r.y > 1.5 ? r.y / ph : r.y), rx: r3(rx > 1.5 ? rx / pw : rx), ry: r3(ry > 1.5 ? ry / pw : ry), rotation: r.rotate || 0, dashed: !!r.dashed, color: r.color ? colors[r.color] || r.color : colors.accent, name: 'Ring' }, 'V3');
    });
    if (s.rings?.length) made.push(`${s.rings.length} ring${s.rings.length > 1 ? 's' : ''}`);

    // A glowing line along a part of a photo (a spine, the lateral line): a ring clip with points, so it follows
    // the photo as it swims. Points are given on the photo scaled to 1200 px wide, like ring spots.
    cursor = s.start - 0.3;
    let glows = 0;
    (s.glows || []).forEach((gl) => {
      const host = fishes[gl.on || 0];
      const pts = (gl.points || []).filter((q) => Array.isArray(q) && q.length >= 2 && q.every(Number.isFinite));
      if (!host) return warnings.push(`A glow in scene ${s.i + 1} has no photo to sit on.`);
      if (!pts.length) return warnings.push(`A glow in scene ${s.i + 1} has no points.`);
      const a = opts.assets[host.assetId];
      const pw = 1200;
      const ph = a?.width && a?.height ? (1200 * a.height) / a.width : 800;
      const cx = pts.reduce((t, q) => t + q[0], 0) / pts.length;
      const cy = pts.reduce((t, q) => t + q[1], 0) / pts.length;
      const reach = Math.max(10, ...pts.map((q) => Math.max(Math.abs(q[0] - cx), Math.abs(q[1] - cy))));
      const l = life(s, gl.at, gl.until, 'glow');
      add({ type: 'ring', target: host.id, ...l, x: r3(cx / pw), y: r3(cy / ph), rx: r3(reach / pw), ry: r3(reach / pw), points: pts.map((q) => [r3((q[0] - cx) / reach), r3((q[1] - cy) / reach)]), color: gl.color ? colors[gl.color] || gl.color : '#ff3b2f', name: 'Glow' }, 'V3');
      glows++;
    });
    if (glows) made.push(`${glows} glow${glows > 1 ? 's' : ''}`);

    // In front of the pictures: drawn pieces, then the cards (each list keeps its own reading order)
    cursor = s.start - 0.3;
    draws.forEach((g, n) => { if (!(g.behind ?? g.kind === 'shoal')) drawPiece(s, g, n, false); });
    if (draws.length) made.push(`${draws.length} drawing${draws.length > 1 ? 's' : ''} (${draws.map((g) => g.kind).join(', ')})`);
    cursor = s.start - 0.3;
    (s.panels || []).forEach((pn, n) => panel(s, pn, n));
    if (s.panels?.length) made.push(`${s.panels.length} card${s.panels.length > 1 ? 's' : ''}`);
    sceneReport.push({ ...s, made });
  }

  group = null;
  // The brand in the corner, the whole time
  if (opts.brand?.text || opts.brand?.icon) {
    const B = S.brand;
    const k = W / refW;
    const textW = (opts.brand.text || '').length * B.size * 0.5;
    const iconX = B.right ? refW - B.x - textW - 14 - B.icon / 2 : B.x + B.icon / 2;
    if (opts.brand.icon) {
      const rect = pictureRect(opts.assets[opts.brand.icon], 'contain', W, H);
      add({ assetId: opts.brand.icon, start: 0, duration, fit: 'contain', x: r3(fx(iconX)), y: r3(fy(B.y + B.icon / 2)), scale: r3((B.icon * k) / rect.w), radius: B.icon * 0.22, opacity: 0.92, name: 'Brand icon' }, 'V7');
    }
    if (opts.brand.text) add({ type: 'text', text: opts.brand.text, start: 0, duration, x: r3(fx(iconX + B.icon / 2 + 14)), y: r3(fy(B.y + B.icon / 2)), anim: 'none', opacity: 0.92, style: { ...look.brand.style, fontSize: B.size, anchor: 'left' }, name: 'Brand' }, 'V7');
  }

  // Subtitles
  const burn = opts.subtitles ?? portrait;
  if (burn && opts.cues?.length) {
    importSubtitles(p, opts.cues, { track: 'S1', y: r3(fy(S.subtitles)), style: look.subtitles.style });
    count += opts.cues.length;
    delete p.cues;
  } else if (opts.cues?.length) {
    // Not on the picture (YouTube): kept with the project for the .srt next to the video and for check_voice.
    p.cues = opts.cues.map((c) => ({ start: r3(c.start), end: r3(c.end), text: String(c.text) }));
  } else delete p.cues;

  return { duration, clips: count, scenes: sceneReport.map((s) => ({ start: s.start, end: s.end, kind: s.kind, id: s.id, made: s.made })), warnings };
}
