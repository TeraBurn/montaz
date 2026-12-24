// A video ordered in the Montaz window, put into words for the AI app that makes it. The person picks a kind, a folder
// and perhaps a few things more; what is left at the first choice is not mentioned, so that the AI app decides it.
import { kindById } from './kinds.js';

const say = (en, el) => ({ en, el });

/** The few questions of the window. The first choice of each means "you decide". */
export const CHOICES = [
  { id: 'length', name: say('Length', 'Διάρκεια'), options: [
    { id: '', name: say('As long as it needs', 'Όση χρειάζεται') },
    { id: '1', name: say('Up to 1 minute', 'Έως 1 λεπτό') },
    { id: '3', name: say('About 3 minutes', 'Γύρω στα 3 λεπτά') },
    { id: '5', name: say('About 5 minutes', 'Γύρω στα 5 λεπτά') },
    { id: '10', name: say('About 10 minutes', 'Γύρω στα 10 λεπτά') },
    { id: '15', name: say('Up to 15 minutes', 'Έως 15 λεπτά') },
  ] },
  { id: 'music', name: say('Music', 'Μουσική'), options: [
    { id: '', name: say('Whatever suits it', 'Ό,τι ταιριάζει') },
    { id: 'none', name: say('None, only the natural sound', 'Καμία, μόνο ο φυσικός ήχος') },
    { id: 'calm', name: say('Calm', 'Ήρεμη') },
    { id: 'strong', name: say('Strong, with tension', 'Δυνατή, με ένταση') },
    { id: 'mine', name: say('My own (I say which below)', 'Δική μου (γράφω ποια παρακάτω)') },
  ] },
  { id: 'audience', name: say('For', 'Για'), options: [
    { id: '', name: say('Us only, private', 'Εμάς μόνο, ιδιωτικό') },
    { id: 'friends', name: say('Sending to friends', 'Να το στείλω σε φίλους') },
    { id: 'public', name: say('Publishing (YouTube, social media)', 'Δημοσίευση (YouTube, social media)') },
  ] },
  { id: 'format', name: say('Shape', 'Σχήμα'), options: [
    { id: '', name: say('Whatever suits it', 'Ό,τι ταιριάζει') },
    { id: '16:9', name: say('Wide (16:9)', 'Οριζόντιο (16:9)') },
    { id: '9:16', name: say('Upright (9:16)', 'Κάθετο (9:16)') },
    { id: '1:1', name: say('Square (1:1)', 'Τετράγωνο (1:1)') },
  ] },
];

const pick = (x, lang) => x[lang === 'el' ? 'el' : 'en'];

/** The kind inside a sentence: "a hunting video"; for a kind of their own its name; without one "a video". */
export function filmOf({ kind = '', name = '' } = {}, lang = 'en') {
  const k = kindById(kind);
  if (k) return pick(k.film, lang);
  const own = name || kind;
  return own ? pick(say(`a video: ${own}`, `ένα βίντεο: ${own}`), lang) : pick(say('a video', 'ένα βίντεο'), lang);
}

/** What was chosen and written, a line each ('' when everything was left as it was). */
export function wishesOf(r, lang = 'en') {
  const lines = CHOICES.map((c) => {
    const o = c.options.find((x) => x.id === r[c.id]);
    return o?.id ? `${pick(c.name, lang)}: ${pick(o.name, lang)}` : '';
  });
  return [...lines, String(r.wishes || '').trim()].filter(Boolean).join('\n');
}

/** The whole order as a message for any AI app that has the Montaz tools. */
export function orderOf(r, lang = 'en') {
  const wishes = wishesOf(r, lang);
  const film = filmOf(r, lang);
  const where = r.footage?.length ? pick(say(`The footage is in: ${r.footage.join(', ')}`, `Το υλικό είναι εδώ: ${r.footage.join(', ')}`), lang) : '';
  return [
    pick(say(`In Montaz, make me ${film}. Begin with the Montaz tool start_video${r.kind ? ` (kind "${r.kind}")` : ''}.`, `Στο Montaz, φτιάξε μου ${film}. Ξεκίνα με το εργαλείο start_video του Montaz${r.kind ? ` (kind "${r.kind}")` : ''}.`), lang),
    where,
    wishes,
  ].filter(Boolean).join('\n');
}

/** The short sentence that travels in a link: links must stay short, the rest waits in Montaz (core/kinds.mjs, start_video). */
export const pointerOf = (r, lang = 'en') => pick(say(
  `Make the video I prepared in Montaz (${filmOf(r, lang)}). Begin with the start_video tool, it has everything I chose.`,
  `Φτιάξε το βίντεο που ετοίμασα στο Montaz (${filmOf(r, lang)}). Ξεκίνα με το εργαλείο start_video, έχει ό,τι διάλεξα.`,
), lang);
