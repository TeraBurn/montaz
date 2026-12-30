// The ready graphics: pieces that a person picks in the window and an AI app names in add_clips. A graphic clip that
// is one of them has `piece: { id, …values }` instead of its own HTML, so its words, numbers and colours can be
// changed at any time. This file says which pieces there are and what each can take; graphics-draw.js draws them.
import { ICONS } from './icon-data.js';

/** The fonts a piece can use (all with Greek). */
export const PIECE_FONTS = ['Manrope Variable', 'Commissioner Variable', 'Inter Variable', 'Roboto Condensed Variable', 'Noto Serif Variable', 'Literata Variable'];

export const PIECE_GROUPS = {
  labels: ['Labels', 'Ταμπέλες'],
  titles: ['Titles', 'Τίτλοι'],
  numbers: ['Numbers and facts', 'Αριθμοί και στοιχεία'],
  marks: ['Maps and marks', 'Χάρτες και σημάδια'],
  film: ['Look of the film', 'Όψη της ταινίας'],
};

// Fields. type: text | lines (several, one per line) | number | colour | choice | icon | check.
// Names and samples are pairs: English, Greek. A text without `need` may stay empty.
const text = (name, sample, need = false) => ({ type: 'text', name, sample, need });
const lines = (name, sample, hint) => ({ type: 'lines', name, sample, hint, need: true });
const number = (name, value, min, max, step = 1) => ({ type: 'number', name, value, min, max, step });
const colour = (name, value) => ({ type: 'colour', name, value });
const choice = (name, value, options) => ({ type: 'choice', name, value, options });
const icon = (value) => ({ type: 'icon', name: ['Icon', 'Εικονίδιο'], value });
const check = (name, value) => ({ type: 'check', name, value });

const PLACES = {
  'bottom-left': ['Bottom left', 'Κάτω αριστερά'], bottom: ['Bottom', 'Κάτω'], 'bottom-right': ['Bottom right', 'Κάτω δεξιά'],
  middle: ['Middle', 'Στη μέση'],
  'top-left': ['Top left', 'Πάνω αριστερά'], top: ['Top', 'Πάνω'], 'top-right': ['Top right', 'Πάνω δεξιά'],
};
const place = (value) => choice(['Place', 'Θέση'], value, PLACES);
const accent = (value = '#ffcf4a') => colour(['Colour', 'Χρώμα'], value);
const ink = (value = '#ffffff') => colour(['Letters', 'Γράμματα'], value);
const font = (value = 'Manrope Variable') => choice(['Font', 'Γραμματοσειρά'], value, Object.fromEntries(PIECE_FONTS.map((f) => [f, [f.replace(' Variable', ''), f.replace(' Variable', '')]])));
const size = () => number(['Size', 'Μέγεθος'], 1, 0.4, 2.5, 0.05);
const shade = (value) => number(['Darker behind', 'Πιο σκούρο πίσω'], value, 0, 1, 0.05);
const at = (name, value) => number(name, value, 0, 1, 0.01);
const acrossName = ['Across', 'Οριζόντια'];
const downName = ['Down', 'Κάθετα'];

/**
 * id → { name, group, duration (seconds a new one lasts), track (where a new one goes), full (covers the picture), fields }.
 * `about` is for the AI's guide.
 */
export const PIECES = {
  'label-bar': {
    name: ['Name with a bar', 'Όνομα με γραμμή'], group: 'labels', duration: 4, about: 'who or what this is: a name and a line under it',
    fields: { title: text(['Name', 'Όνομα'], ['Maria Pappa', 'Μαρία Παππά'], true), sub: text(['Under it', 'Από κάτω'], ['Marine biologist', 'Θαλάσσια βιολόγος']), place: place('bottom-left'), color: accent(), ink: ink(), box: check(['Dark box', 'Σκούρο πλαίσιο'], true), font: font(), size: size() },
  },
  'label-line': {
    name: ['Name with a line', 'Όνομα με υπογράμμιση'], group: 'labels', duration: 4, about: 'a lighter name label without a box, a line draws itself under it',
    fields: { title: text(['Name', 'Όνομα'], ['The old harbour', 'Το παλιό λιμάνι'], true), sub: text(['Under it', 'Από κάτω'], ['Early in the morning', 'Νωρίς το πρωί']), place: place('bottom-left'), color: accent(), ink: ink(), font: font('Commissioner Variable'), size: size() },
  },
  'label-pill': {
    name: ['Label with an icon', 'Ταμπέλα με εικονίδιο'], group: 'labels', duration: 4, about: 'a short word or two beside an icon',
    fields: { title: text(['Text', 'Κείμενο'], ['14°C', '14°C'], true), icon: icon('thermometer'), place: place('top-left'), color: accent('#2dd4bf'), ink: ink(), font: font(), size: size() },
  },
  place: {
    name: ['Place', 'Τοποθεσία'], group: 'labels', duration: 4, about: 'where we are: a pin drops in, the place and a line such as the date',
    fields: { title: text(['Place', 'Τοποθεσία'], ['Lake Plastira', 'Λίμνη Πλαστήρα'], true), sub: text(['Under it', 'Από κάτω'], ['October', 'Οκτώβριος']), icon: icon('map-pin'), place: place('middle'), color: accent('#ff5d47'), ink: ink(), font: font(), size: size() },
  },
  'title-rise': {
    name: ['Title, word by word', 'Τίτλος λέξη λέξη'], group: 'titles', duration: 4, about: 'the opening title or a chapter: words rise one after another',
    fields: { kicker: text(['Above it', 'Από πάνω'], ['Part one', 'Μέρος πρώτο']), title: text(['Title', 'Τίτλος'], ['A day on the mountain', 'Μια μέρα στο βουνό'], true), sub: text(['Under it', 'Από κάτω'], ['', '']), place: place('middle'), color: accent(), ink: ink(), capitals: check(['Capitals', 'Κεφαλαία'], false), shade: shade(0.3), font: font(), size: size() },
  },
  'title-frame': {
    name: ['Title in a frame', 'Τίτλος σε πλαίσιο'], group: 'titles', duration: 4.5, about: 'a calm title, a thin frame draws itself around it',
    fields: { kicker: text(['Above it', 'Από πάνω'], ['Our summer', 'Το καλοκαίρι μας']), title: text(['Title', 'Τίτλος'], ['By the sea', 'Δίπλα στη θάλασσα'], true), sub: text(['Under it', 'Από κάτω'], ['', '']), color: accent('#ffffff'), ink: ink(), capitals: check(['Capitals', 'Κεφαλαία'], true), shade: shade(0.35), font: font('Commissioner Variable'), size: size() },
  },
  'end-card': {
    name: ['End card', 'Τέλος'], group: 'titles', duration: 5, track: 'V6', full: true, about: 'the last seconds: thanks, and what to do next',
    fields: { icon: icon('heart'), title: text(['Title', 'Τίτλος'], ['Thank you for watching', 'Ευχαριστούμε που το είδατε'], true), sub: text(['Under it', 'Από κάτω'], ['See you in the next one', 'Τα λέμε στο επόμενο']), button: text(['Button', 'Κουμπί'], ['Subscribe', 'Κάντε εγγραφή']), color: accent(), ink: ink(), background: colour(['Background', 'Φόντο'], '#0b1d2a'), shade: number(['How solid', 'Πόσο γεμάτο'], 1, 0, 1, 0.05), font: font(), size: size() },
  },
  counter: {
    name: ['Counter', 'Μετρητής'], group: 'numbers', duration: 4, about: 'a number that counts up or down, with its unit and what it is',
    fields: { from: number(['From', 'Από'], 0, -1e9, 1e9), to: number(['To', 'Έως'], 1250, -1e9, 1e9), decimals: number(['Decimals', 'Δεκαδικά'], 0, 0, 3), unit: text(['Unit', 'Μονάδα'], ['m', 'μ.']), label: text(['What it is', 'Τι είναι'], ['height we climbed', 'υψόμετρο που ανεβήκαμε']), icon: icon(''), numbers: choice(['Numbers', 'Αριθμοί'], 'auto', { auto: ['By the language', 'Κατά τη γλώσσα'], comma: ['1.250,5', '1.250,5'], point: ['1,250.5', '1,250.5'] }), place: place('middle'), color: accent(), ink: ink(), shade: shade(0.25), font: font(), size: size() },
  },
  bars: {
    name: ['Bar chart', 'Γράφημα με μπάρες'], group: 'numbers', duration: 6, about: 'up to 8 amounts beside each other',
    fields: { title: text(['Title', 'Τίτλος'], ['Kilometres per day', 'Χιλιόμετρα ανά ημέρα']), rows: lines(['Bars', 'Μπάρες'], ['Friday: 8\nSaturday: 14\nSunday: 11', 'Παρασκευή: 8\nΣάββατο: 14\nΚυριακή: 11'], ['One per line: name: number', 'Μία σε κάθε γραμμή: όνομα: αριθμός']), unit: text(['Unit', 'Μονάδα'], ['km', 'χλμ']), color: accent('#2dd4bf'), ink: ink(), shade: shade(0.75), font: font(), size: size() },
  },
  countdown: {
    name: ['Countdown', 'Αντίστροφη μέτρηση'], group: 'numbers', duration: 4, about: 'seconds that run out in a ring; the clip lasts as long as the count plus the last word',
    fields: { seconds: number(['Seconds', 'Δευτερόλεπτα'], 3, 1, 3600), end: text(['At the end', 'Στο τέλος'], ['Go!', 'Πάμε!']), place: place('middle'), color: accent(), ink: ink(), shade: shade(0.25), font: font(), size: size() },
  },
  facts: {
    name: ['List of facts', 'Λίστα στοιχείων'], group: 'numbers', duration: 6, about: 'up to 6 short lines that come one after another; a line can begin with an icon in brackets: [fish] text',
    fields: { title: text(['Title', 'Τίτλος'], ['What to bring', 'Τι παίρνουμε μαζί']), rows: lines(['Lines', 'Γραμμές'], ['[tent] Tent\n[coffee] Coffee\n[camera] Camera', '[tent] Σκηνή\n[coffee] Καφές\n[camera] Κάμερα'], ['One per line. An icon goes first, in brackets: [tent]', 'Μία σε κάθε γραμμή. Το εικονίδιο μπαίνει πρώτο, σε αγκύλες: [tent]']), place: place('middle'), color: accent(), ink: ink(), shade: shade(0.75), font: font(), size: size() },
  },
  route: {
    name: ['Route on the map', 'Διαδρομή στον χάρτη'], group: 'marks', duration: 6, full: true, about: 'a map of Europe and the Mediterranean, a line runs from stop to stop. A place the map does not know takes its latitude and longitude after its name',
    fields: { stops: lines(['Stops', 'Στάσεις'], ['Athens\nCyclades\nRhodes', 'Αθήνα\nΚυκλάδες\nΡόδος'], ['One per line. For a place that is not found, add its latitude and longitude: Name 39.30, 21.75', 'Μία σε κάθε γραμμή. Αν ένας τόπος δεν βρίσκεται, γράψε και το πλάτος και το μήκος του: Όνομα 39.30, 21.75']), look: choice(['Map', 'Χάρτης'], 'sea', { sea: ['Blue sea', 'Μπλε θάλασσα'], paper: ['Paper', 'Χαρτί'], night: ['Night', 'Νύχτα'] }), color: accent('#ff5d47') },
  },
  arrow: {
    name: ['Drawn arrow', 'Βέλος με το χέρι'], group: 'marks', duration: 3, track: 'V3', about: 'a hand-drawn arrow whose tip is at x, y (fractions of the picture), with a word at its tail',
    fields: { x: at(acrossName, 0.5), y: at(downName, 0.5), from: choice(['Comes from', 'Έρχεται από'], 'top-left', { 'top-left': PLACES['top-left'], 'top-right': PLACES['top-right'], 'bottom-left': PLACES['bottom-left'], 'bottom-right': PLACES['bottom-right'] }), title: text(['Text', 'Κείμενο'], ['Look here', 'Κοίτα εδώ']), color: accent(), font: font(), size: size() },
  },
  mark: {
    name: ['Drawn mark', 'Σημάδι με το χέρι'], group: 'marks', duration: 3, track: 'V3', about: 'a hand-drawn circle, underline, box or cross around x, y, `width` and `height` as fractions of the picture',
    fields: { shape: choice(['Shape', 'Σχήμα'], 'circle', { circle: ['Circle', 'Κύκλος'], underline: ['Underline', 'Υπογράμμιση'], box: ['Box', 'Πλαίσιο'], cross: ['Cross', 'Χ'] }), x: at(acrossName, 0.5), y: at(downName, 0.5), width: number(['Width', 'Πλάτος'], 0.3, 0.02, 1, 0.01), height: number(['Height', 'Ύψος'], 0.25, 0.02, 1, 0.01), line: number(['Line', 'Πάχος'], 10, 2, 40), color: accent('#ff4d3d') },
  },
  icon: {
    name: ['Icon', 'Εικονίδιο'], group: 'marks', duration: 3, about: 'one icon that pops in, with or without a word',
    fields: { icon: icon('heart'), title: text(['Text', 'Κείμενο'], ['', '']), place: place('middle'), round: check(['In a circle', 'Μέσα σε κύκλο'], true), color: accent('#ff5d47'), ink: ink(), font: font(), size: size() },
  },
  grain: {
    name: ['Film grain', 'Κόκκος φιλμ'], group: 'film', duration: 10, track: 'V9', full: true, about: 'grain of old film over everything below it, with darker corners',
    fields: { amount: number(['Grain', 'Κόκκος'], 0.35, 0, 1, 0.05), corners: number(['Darker corners', 'Σκούρες γωνίες'], 0.3, 0, 1, 0.05), warm: number(['Warmth', 'Ζεστασιά'], 0, 0, 1, 0.05) },
  },
  leak: {
    name: ['Light leak', 'Διαρροή φωτός'], group: 'film', duration: 2.5, track: 'V9', full: true, about: 'warm light that sweeps over the picture, good across a cut',
    fields: { color: colour(['Colour', 'Χρώμα'], '#ff8a3c'), amount: number(['Strength', 'Ένταση'], 0.7, 0.1, 1, 0.05), from: choice(['Comes from', 'Έρχεται από'], 'left', { left: ['Left', 'Αριστερά'], right: ['Right', 'Δεξιά'] }) },
  },
  camcorder: {
    name: ['Video camera', 'Βιντεοκάμερα'], group: 'film', duration: 6, track: 'V9', full: true, about: 'the marks of an old video camera: REC, the running time, the battery, a date',
    fields: { title: text(['Text', 'Κείμενο'], ['12 AUG 1998', '12 ΑΥΓ 1998']), start: number(['Time begins at (seconds)', 'Ο χρόνος ξεκινά από (δευτερόλεπτα)'], 0, 0, 86400), color: colour(['Colour', 'Χρώμα'], '#ffffff'), size: size() },
  },
  cinema: {
    name: ['Cinema bars', 'Μπάρες σινεμά'], group: 'film', duration: 10, track: 'V9', full: true, about: 'black bars above and below that slide in and out',
    fields: { share: number(['Height', 'Ύψος'], 0.12, 0.02, 0.3, 0.01), color: colour(['Colour', 'Χρώμα'], '#000000'), slide: check(['Slide in and out', 'Μπαίνουν και βγαίνουν'], true) },
  },
  confetti: {
    name: ['Confetti', 'Κομφετί'], group: 'film', duration: 5, track: 'V9', full: true, about: 'confetti for birthdays, weddings, a goal',
    fields: { from: choice(['Comes from', 'Έρχεται από'], 'sides', { sides: ['The two sides', 'Τις δύο άκρες'], top: ['Above', 'Πάνω'] }), amount: number(['How much', 'Πόσο'], 1, 0.2, 2, 0.1), color: colour(['Main colour', 'Κύριο χρώμα'], '#ffcf4a') },
  },
};

// CSS colours only (no url(), no quotes): they go into styles and scripts.
const okColour = (c) => typeof c === 'string' && c.length < 60 && /^[#a-z0-9(),.%\s-]+$/i.test(c) && !/url/i.test(c);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/** One value made fit for its field, or undefined when it cannot be. */
function fit(f, v) {
  if (f.type === 'text' || f.type === 'lines') {
    if (typeof v !== 'string' && typeof v !== 'number') return undefined;
    const s = String(v).replace(/\r/g, '').slice(0, f.type === 'lines' ? 1200 : 300);
    return f.type === 'lines' ? s : s.replace(/\n/g, ' ');
  }
  if (f.type === 'number') return v !== '' && v !== null && typeof v !== 'boolean' && Number.isFinite(Number(v)) ? Math.min(f.max, Math.max(f.min, Number(v))) : undefined;
  if (f.type === 'colour') return okColour(v) ? v : undefined;
  if (f.type === 'choice') return typeof v === 'string' && own(f.options, v) ? v : undefined;
  if (f.type === 'icon') return v === '' || (typeof v === 'string' && own(ICONS, v)) ? v : undefined;
  return typeof v === 'boolean' ? v : undefined;
}

/** What a piece is drawn with: every field, the ones that are missing or make no sense as the piece has them. */
export function pieceValues(piece) {
  const def = piece && own(PIECES, piece.id) ? PIECES[piece.id] : null;
  if (!def) return null;
  return Object.fromEntries(Object.entries(def.fields).map(([k, f]) => [k, (own(piece, k) ? fit(f, piece[k]) : undefined) ?? f.value ?? '']));
}

/** A new piece as the window adds it: with sample words in the person's language, ready to be typed over. */
export function samplePiece(id, greek = false) {
  const words = Object.entries(PIECES[id].fields).filter(([, f]) => f.sample).map(([k, f]) => [k, f.sample[greek ? 1 : 0]]);
  return { id, ...Object.fromEntries(words) };
}

/** How long a new piece lasts, in seconds. */
export function pieceDuration(piece) {
  if (piece.id !== 'countdown') return PIECES[piece.id].duration;
  const v = pieceValues(piece);
  return Math.round(v.seconds) + (v.end ? 1 : 0.2);
}

const listed = (o) => Object.keys(o).join(', ');

/**
 * A clip's piece, checked. `patch` holds what is given; with `before` (the clip's piece until now) the rest stays,
 * and null puts a field back to how the piece has it. Says in words what is wrong.
 */
export function normalPiece(patch, before = null) {
  if (typeof patch === 'string') patch = { id: patch };
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('A ready graphic is { id, …its fields }.');
  const id = patch.id ?? before?.id;
  if (!own(PIECES, id)) throw new Error(`No ready graphic "${id}". There are: ${listed(PIECES)}.`);
  const { fields } = PIECES[id];
  const out = { id };
  // Another piece in the place of this one keeps the words and colours that both have.
  for (const [k, v] of Object.entries(before || {})) if (own(fields, k) && fit(fields[k], v) !== undefined) out[k] = v;
  for (const [k, v] of Object.entries(patch)) {
    if (k === 'id') continue;
    if (!own(fields, k)) throw new Error(`"${id}" has no "${k}". It takes: ${listed(fields)}.`);
    if (v === null) {
      delete out[k];
      continue;
    }
    const f = fields[k];
    const good = fit(f, Array.isArray(v) && f.type === 'lines' ? v.join('\n') : v);
    if (good === undefined) throw new Error(`"${id}": ${k} cannot be ${JSON.stringify(v)}. ${f.type === 'choice' ? `One of: ${listed(f.options)}.` : f.type === 'icon' ? `One of: ${listed(ICONS)}.` : `It takes a ${f.type === 'colour' ? 'CSS colour' : f.type === 'check' ? 'true or false' : f.type}.`}`);
    out[k] = good;
  }
  return out;
}

/** Every piece and its fields in a line each, for the guide of the AI apps. */
export function pieceList() {
  const field = ([k, f]) => {
    if (['place', 'font', 'size', 'ink'].includes(k)) return k + (k === 'place' ? ` (${f.value})` : '');
    if (f.type === 'choice') return `${k} (${Object.keys(f.options).join('|')})`;
    if (f.type === 'number') return `${k} (${f.value}${f.max <= 40 ? `, ${f.min}–${f.max}` : ''})`;
    if (f.type === 'colour' || f.type === 'icon') return k + (f.value ? ` (${f.value})` : '');
    if (f.type === 'check') return `${k} (${f.value})`;
    return k + (f.need ? '*' : '') + (f.type === 'lines' ? ' (list)' : '');
  };
  const pieces = Object.entries(PIECES).map(([id, d]) => `- **${id}** (${d.duration} s${d.track ? `, ${d.track}` : ''}): ${d.about}. ${Object.entries(d.fields).map(field).join(', ')}`);
  return `${pieces.join('\n')}

place: ${listed(PLACES)}. font: ${PIECE_FONTS.join(', ')}. size: 0.4–2.5. ink: colour of the letters.
icon: ${listed(ICONS)}.`;
}

/** The rows of "name: number" of a chart. */
export function chartRows(s) {
  return String(s).split('\n').map((l) => l.match(/^\s*(.*?)\s*[:=]\s*(-?[\d.,\s]*\d)\s*\S{0,6}\s*$/)).filter(Boolean).slice(0, 8)
    .map(([, name, n]) => ({ name, value: Math.max(0, readNumber(n)) })).filter((r) => Number.isFinite(r.value));
}

/** "1.250,5", "1,250.5", "1250" or "14,5" as a number: the last mark is the decimal one unless it groups thousands. */
export function readNumber(s) {
  const t = String(s).replace(/\s/g, '');
  const last = Math.max(t.lastIndexOf('.'), t.lastIndexOf(','));
  if (last < 0) return Number(t);
  const mark = t[last];
  const both = t.includes('.') && t.includes(',');
  const thousands = !both && /^-?[1-9]\d{0,2}([.,]\d{3})+$/.test(t);
  if (thousands || (!both && t.split(mark).length > 2)) return Number(t.replace(/[.,]/g, ''));
  return Number(t.slice(0, last).replace(/[.,]/g, '') + '.' + t.slice(last + 1));
}
