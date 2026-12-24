// What is wrong, or worth a second look, in a film, found from the timeline alone: black holes, clips seen for a blink,
// the same moment twice, music that stops too early, words cut in the middle… For people (the export window) and for AI
// apps (check_video, which looks at the finished file too: core/filmcheck.mjs).
import { TRANSITION_TYPES, allClips, clipEnd, fmtTime, groupBy, pictureRect, projectDuration, speechRanges, trackTransitions } from './model.js';
import { sourceAt } from './speed.js';
import { onUntouched } from './repair.js';
import { smoothState } from './smooth.js';

const r2 = (n) => Math.round(n * 100) / 100;
const SEEN = [...TRANSITION_TYPES, 'text', 'ring'];
const over = (a, b, c, d) => Math.min(b, d) - Math.max(a, c);
const short = (t) => fmtTime(t).replace(/\.\d+$/, '');
const gr = (n) => String(n).replace('.', ',');

/** The recordings and pictures as they follow each other on the screen: [{ clip, from, to }]. What lies under another full picture is not seen. */
export function shotsOf(p) {
  const full = (c) => (c.type === 'video' || c.type === 'image') && !p.assets[c.assetId]?.missing && (c.scale ?? 1) >= 0.98 && (c.opacity ?? 1) > 0.5 && (c.type === 'video' || c.fit !== 'contain');
  const tracks = p.tracks.filter((t) => t.kind === 'visual' && !t.hidden).map((t) => t.clips.filter(full)); // from the top down
  const times = [...new Set(tracks.flat().flatMap((c) => [c.start, clipEnd(c)]))].sort((a, b) => a - b);
  const shots = [];
  for (let i = 0; i + 1 < times.length; i++) {
    const [from, to] = [times[i], times[i + 1]];
    if (to - from < 0.001) continue;
    const middle = (from + to) / 2;
    const clip = tracks.map((t) => t.find((c) => c.start <= middle && clipEnd(c) > middle)).find(Boolean);
    const last = shots.at(-1);
    if (!clip) continue;
    if (last?.clip === clip && Math.abs(last.to - from) < 0.001) last.to = to;
    else shots.push({ clip, from, to });
  }
  return shots;
}

/** The findings, by time: [{ kind, at, to?, ids, sure (certainly a mistake), … }]. */
export function checkTimeline(p) {
  const out = [];
  const frame = 1 / (p.fps || 30);
  const end = projectDuration(p);
  const add = (kind, at, more = {}) => out.push({ kind, at: r2(at), ...more });
  const nameOf = (c) => p.assets[c.assetId]?.name || c.name || c.type;

  // Files that are gone.
  const gone = groupBy(allClips(p).map((x) => x.clip ?? x).filter((c) => c.assetId && (!p.assets[c.assetId] || p.assets[c.assetId].missing)), (c) => c.assetId);
  for (const clips of gone.values()) add('missing', clips[0].start, { ids: clips.map((c) => c.id), name: nameOf(clips[0]), n: clips.length, sure: true });

  // Moments with nothing on the screen.
  const seen = p.tracks.filter((t) => t.kind === 'visual' && !t.hidden).flatMap((t) => t.clips.filter((c) => SEEN.includes(c.type))).sort((a, b) => a.start - b.start);
  let covered = 0;
  if (seen.some((c) => c.type !== 'text' && c.type !== 'ring')) {
    for (const c of seen) {
      if (c.start - covered > frame * 0.6) add('empty', covered, { to: r2(c.start), ids: [c.id], flash: c.start - covered < 0.25, sure: true });
      covered = Math.max(covered, clipEnd(c));
    }
    if (end - covered > 0.5) add('soundonly', covered, { to: r2(end), sure: true });
  }

  const shots = shotsOf(p);
  const many = shots.filter((s) => s.clip.type === 'video').length > 1;
  // A clip that is only seen for a blink: mostly left over from a cut.
  for (const s of shots) if (s.to - s.from < 0.3 && shots.length > 1) add('blink', s.from, { to: r2(s.to), ids: [s.clip.id], name: nameOf(s.clip), sure: s.to - s.from < 0.15 });

  // The same moment of a recording twice, and long rows from one file.
  const parts = shots.filter((s) => s.clip.type === 'video').map((s) => {
    const o = onUntouched(p, s.clip);
    const c = { ...s.clip, in: o.in, ramp: o.ramp };
    return { ...s, root: o.asset, a: sourceAt(c, s.from - c.start), b: sourceAt(c, s.to - c.start) };
  }).filter((s) => s.root);
  for (let i = 0; i < parts.length; i++) {
    for (let j = i + 1; j < parts.length; j++) {
      const both = parts[i].root.id === parts[j].root.id ? over(parts[i].a, parts[i].b, parts[j].a, parts[j].b) : 0;
      if (both > 0.7) add('twice', parts[j].from, { ids: [parts[i].clip.id, parts[j].clip.id], first: r2(parts[i].from), seconds: r2(both), name: parts[j].root.name, sure: j === i + 1 });
    }
  }
  for (let i = 0, j; i < parts.length; i = j) {
    j = i + 1;
    while (j < parts.length && parts[j].root.id === parts[i].root.id) j++;
    // One recording that is only cut (a talk) is not a row: there have to be other files too.
    if (j - i >= 5 && new Set(parts.map((x) => x.root.id)).size > 2) add('alike', parts[i].from, { to: r2(parts[j - 1].to), ids: parts.slice(i, j).map((x) => x.clip.id), n: j - i, name: parts[i].root.name });
  }

  for (const t of p.tracks) {
    if (t.hidden) continue;
    const { into } = t.kind === 'visual' ? trackTransitions(t) : { into: new Map() };
    t.clips.forEach((c, i) => {
      const a = p.assets[c.assetId];
      const before = t.clips[i - 1];
      if (c.transition && t.kind === 'visual' && !into.has(c.id) && TRANSITION_TYPES.includes(c.type)) add('transition', c.start, { ids: [c.id], what: c.transition.kind });
      if (c.type === 'text') {
        const letters = String(c.text || '').replace(/\s+/g, '').length;
        const needs = 0.6 + letters / 18;
        if (c.duration < needs * 0.75) add('reading', c.start, { ids: [c.id], seconds: r2(c.duration), needs: Math.ceil(needs * 10) / 10, text: String(c.text).replace(/\s+/g, ' ').slice(0, 40).trim() });
      }
      if (c.type === 'image' && c.duration > 9 && !c.motion && !c.swim && (c.scale ?? 1) >= 0.98 && t.role !== 'background') add('still', c.start, { ids: [c.id], seconds: r2(c.duration), name: nameOf(c) });
      if (c.type === 'video' && a?.width) {
        const o = onUntouched(p, c).asset || a;
        const motion = c.motion ? Math.max(...(c.motion.keys || [c.motion.from, c.motion.to]).map((k) => k?.scale ?? 1)) : c.scale ?? 1;
        const times = (pictureRect(o, c.fit, p.width, p.height).w / o.width) * motion;
        if (times > 1.75) add('enlarged', c.start, { ids: [c.id], times: times < 10 ? Math.round(times * 10) / 10 : Math.round(times), name: o.name });
        if (['off', 'stale'].includes(smoothState(p, c))) add('jerky', c.start, { ids: [c.id], name: o.name, fps: Math.round(o.fps) });
      }
      const heard = (c.type === 'video' ? a?.hasAudio !== false : c.type === 'audio') && !t.muted && !c.muted && (c.volume ?? 1) > 0.02;
      if (heard && !c.ramp && (c.speed || 1) >= 2.5) add('fastsound', c.start, { ids: [c.id], speed: c.speed });
      // A cut in the middle of a word (where the clip before does not simply go on).
      if (heard && a?.transcript?.words?.length && (c.volume ?? 1) > 0.15) {
        const from = c.in || 0;
        const to = sourceAt(c, c.duration);
        const next = t.clips[i + 1];
        const goesOn = (x, y) => x && y && x.assetId === y.assetId && Math.abs(clipEnd(x) - y.start) < 0.05 && Math.abs(sourceAt(x, x.duration) - (y.in || 0)) < 0.08;
        const inside = (s) => a.transcript.words.find((w) => s > w.start + 0.08 && s < w.end - 0.08);
        const [w1, w2] = [!goesOn(before, c) && inside(from), !goesOn(c, next) && inside(to)];
        if (w1) add('word', c.start, { ids: [c.id], text: w1.text, edge: 'start' });
        if (w2) add('word', clipEnd(c), { ids: [c.id], text: w2.text, edge: 'end' });
      }
    });
  }

  // Music: from start to end, not louder than the voices, with a soft end.
  const beds = p.tracks.filter((t) => t.kind === 'audio' && !t.muted && !t.hidden && t.id !== 'A1').flatMap((t) => t.clips.filter((c) => c.type === 'audio' && !c.muted && (c.volume ?? 1) > 0.02 && c.duration >= 8)).sort((a, b) => a.start - b.start);
  const picture = seen.length ? Math.max(...seen.map(clipEnd)) : end;
  if (beds.length && many) {
    const last = beds.reduce((a, b) => (clipEnd(b) > clipEnd(a) ? b : a));
    if (picture - clipEnd(last) > 2) add('musicends', clipEnd(last), { to: r2(picture), ids: [last.id] });
    const source = p.assets[last.assetId]?.duration || Infinity;
    if (!last.fadeOut && sourceAt(last, last.duration) < source - 1) add('abrupt', clipEnd(last), { ids: [last.id] });
  }
  const speech = beds.length ? speechRanges(p) : [];
  for (const c of beds) {
    const under = speech.reduce((n, r) => n + Math.max(0, over(r[0] ?? r.start, r[1] ?? r.end, c.start, clipEnd(c))), 0);
    if (under > 3 && c.duck == null && (c.volume ?? 1) > 0.3) add('loudmusic', c.start, { ids: [c.id], volume: c.volume ?? 1 });
  }
  if (end > 5 && !isHeard(p)) add('nosound', 0);
  return out.sort((x, y) => x.at - y.at);
}

/** Is anything heard in it at all? A film without a sound is mostly a mistake, but may be meant so. */
export const isHeard = (p) => p.tracks.some((t) => !t.muted && !t.hidden && t.clips.some((c) => (c.type === 'audio' || (c.type === 'video' && p.assets[c.assetId]?.hasAudio)) && !c.muted && (c.volume ?? 1) > 0.02));

const span = (f) => `${fmtTime(f.at)}–${fmtTime(f.to)}`;
const TELL = {
  missing: [(f) => `"${f.name}" is no longer where it was (${f.n} clip${f.n > 1 ? 's' : ''} empty)`, (f) => `Το αρχείο «${f.name}» δεν είναι πια στη θέση του (${f.n} ${f.n > 1 ? 'κλιπ άδεια' : 'κλιπ άδειο'})`, 'ask where it went, import_media it and update_clips assetId'],
  empty: [(f) => (f.flash ? `a black flash of ${r2(f.to - f.at)} s` : `nothing on the screen until ${short(f.to)}`), (f) => (f.flash ? 'μαύρο ανοιγοκλείσιμο' : `άδεια οθόνη ως το ${short(f.to)}`), 'move the next clip here or remove the time with cut_ranges'],
  soundonly: [(f) => `the picture is over, sound goes on until ${short(f.to)}`, (f) => `η εικόνα τελείωσε, ο ήχος συνεχίζει ως το ${short(f.to)}`, 'shorten the sound (fadeOut) or let the last picture stay'],
  blink: [(f) => `"${f.name}" is seen for only ${r2(f.to - f.at)} s`, (f) => `το «${f.name}» φαίνεται μόνο ${gr(r2(f.to - f.at))} δευτ.`, 'remove it or give it at least a second'],
  twice: [(f) => `the same ${f.seconds} s of "${f.name}" as at ${short(f.first)}`, (f) => `ίδια στιγμή του «${f.name}» με το ${short(f.first)}`, 'fine for a replay, else change "in" or remove one'],
  alike: [(f) => `${f.n} clips in a row from "${f.name}" (until ${short(f.to)})`, (f) => `${f.n} κλιπ στη σειρά από το «${f.name}»`, 'mix in other footage'],
  transition: [(f) => `the ${f.what} is not shown: no clip ends where this one starts`, () => 'η μετάβαση δεν φαίνεται: δεν τελειώνει κλιπ εκεί που αρχίζει αυτό', 'let the clips touch on the same track'],
  reading: [(f) => `"${f.text}" stays ${f.seconds} s, reading it takes ${f.needs}`, (f) => `το κείμενο «${f.text}» μένει ${gr(f.seconds)} δευτ., θέλει ${gr(f.needs)}`, 'longer, or fewer words'],
  still: [(f) => `"${f.name}" stands still for ${f.seconds} s`, (f) => `η φωτογραφία «${f.name}» μένει ακίνητη ${gr(f.seconds)} δευτ.`, 'motion {from: {scale: 1}, to: {scale: 1.1}}, or shorter'],
  enlarged: [(f) => `"${f.name}" is enlarged ${f.times} times: soft`, (f) => `το «${f.name}» είναι μεγεθυμένο ${gr(f.times)} φορές: θα φαίνεται θολό`, 'zoom less'],
  jerky: [(f) => `slow motion of "${f.name}" (${f.fps} fps) will look jerky`, (f) => `η αργή κίνηση του «${f.name}» θα κάνει μικρά κολλήματα`, 'smooth_motion, or less slow'],
  fastsound: [(f) => `the sound of a clip at ${f.speed}x is heard`, (f) => `ακούγεται ο ήχος κλιπ που τρέχει ${gr(f.speed)}×`, 'update_clips muted: true'],
  word: [(f) => `the cut falls inside the word "${f.text}"`, (f) => `η κοπή πέφτει μέσα στη λέξη «${f.text}»`, 'snap_to_speech'],
  musicends: [(f) => `the music stops, the film goes on until ${short(f.to)}`, (f) => `η μουσική σταματά, το βίντεο συνεχίζει ως το ${short(f.to)}`, 'a second piece, the same again, or an ending at that place'],
  abrupt: [() => 'the music is cut off', () => 'η μουσική κόβεται απότομα', 'fadeOut 2'],
  nosound: [() => 'no sound in the whole film', () => 'το βίντεο δεν έχει καθόλου ήχο', 'music, or the sound of the place under it'],
  loudmusic: [(f) => `music at ${f.volume} covers what is said`, () => 'η μουσική σκεπάζει την ομιλία', 'volume 0.3, duck 0.35'],
};

/** A finding in one line: for a person ('en' or 'el'). */
export const tellFinding = (f, lang = 'en') => `${short(f.at)} ${TELL[f.kind][lang === 'el' ? 1 : 0](f)}`;

/** The findings for an AI app: what, where, which clips, what to do. The same kind of finding many times over is counted. */
export function describeFindings(list) {
  if (!list.length) return 'Timeline: nothing wrong found.';
  const lines = (some) => [...groupBy(some, (f) => f.kind)].flatMap(([kind, all]) => [
    ...all.slice(0, 6).map((f) => `- ${f.to && f.kind !== 'missing' ? span(f) : fmtTime(f.at)} ${TELL[kind][0](f)}${f.ids?.length ? ` [${f.ids.slice(0, 6).join(', ')}]` : ''}`),
    all.length > 6 && `- … and ${all.length - 6} more like this`,
    `  → ${TELL[kind][2]}`,
  ].filter(Boolean));
  const [sure, look] = [list.filter((f) => f.sure), list.filter((f) => !f.sure)];
  return [sure.length && `Put right (${sure.length}):\n${lines(sure).join('\n')}`, look.length && `Worth a look, may be meant so (${look.length}):\n${lines(look).join('\n')}`].filter(Boolean).join('\n');
}
