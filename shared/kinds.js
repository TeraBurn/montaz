// Kinds of video: what Claude (or another AI app) should know about hunting films, family films, trips and so on, so
// that the person does not explain it every time. Everybody who has Montaz sees these texts: nothing about any one
// person belongs here. What a person wants differently is kept on their own computer (core/kinds.mjs).
//
// `say`: beginnings of words that mean the kind, without accents, in English and Greek ("=ski": only that whole word).
// `film`: the kind inside a sentence ("make me …").
// `ask`: what to settle before starting, each with what to do when the person has no wish. The guides are in English for
// the AI app; it answers in the person's language.

export const KINDS = [
  {
    id: 'hunting',
    icon: 'paw',
    name: { en: 'Hunting', el: 'Κυνήγι' },
    film: { en: 'a hunting video', el: 'ένα βίντεο κυνηγιού' },
    what: { en: 'The dog, the game, the shot, the company and the place.', el: 'Ο σκύλος, το θήραμα, η βολή, η παρέα και ο τόπος.' },
    say: ['hunt', 'shooting bird', 'woodcock', 'partridge', 'wild boar', 'κυνηγ', 'φερμα', 'φερμε', 'θηραμα', 'καρτερι', 'μπεκατσ', 'περδικ', 'αγριογουρουν'],
    ask: [
      'Length: as long as the good moments last, usually 3–8 minutes, up to 15 for a whole season.',
      'Music: a track of theirs, or one that builds up. Without one the film stands on its natural sound.',
      'For whom: only themselves and friends, unless they say otherwise.',
    ],
    look: 'The dog searching, frozen on point, retrieving. The bird or animal flushing. The aim and the shot. Misses too: they are memories and give the film air. Dawn, the walk, the landscape, friends, voices, the meal, the end of the day.',
    leave: 'Every shot shows an animal, the dog, people or a strong landscape: no empty sky or ground, no long walking. Few alike in a row (two or three of the same animal or camera, then something else). Films they did not record, and videos already edited (music, titles, app logos on them). No suffering, no close-ups of wounds.',
    build: 'Open with 10–20 s of the strongest pictures, then the title. After that by day or by theme: dawn and place, the dog at work, points and flights, shots (the best ones spread out, not all together), misses and funny moments, company, a quiet last picture.',
    pace: 'Slow down at the aim and the shot, faster or cut where nothing happens. find_moments {kind: "bangs"} gives the second of each shot, also in silent files (there it misses about one in seven: look at every aim); speed_ramp there to 0.25–0.5, then smooth_motion when the file has 30 fps, and look at the recoil afterwards (a barrel can split in two: then mode original). Points and aims 4–8 s, the rest 2–4 s. Soft crossfades (0.4–0.6 s) between scenes, plain cuts on the beat inside the action, a big shot on a strong beat.',
    picture: 'Files from many cameras must look like one film: match_color over all of them (where most look finished already, only over the ones that stand out), then lift the dark dawn ones and take out yellow or blue casts one by one. Footage seen through a scope or a gun camera: zoom only around the crosshair, never follow the animal with the crop, do not steady it.',
    sound: 'Keep the bell or beeper of the dog, wings, voices. A shot must not hurt: lower that clip or duck around it. Silent scope files need the sound of the place under them and, at the shot, a shot recorded by another of their cameras.',
    check: 'The animal is really seen in every shot that is about it. A title must fit what is under it (no hit under "misses"). Picture and sound of each shot fall together.',
    care: 'Private by default. For a public film: no exact places, no number plates, faces only of those who agreed, nothing graphic at the start (platforms limit it).',
  },
  {
    id: 'fishing',
    icon: 'fish',
    name: { en: 'Fishing', el: 'Ψάρεμα' },
    film: { en: 'a fishing video', el: 'ένα βίντεο ψαρέματος' },
    what: { en: 'Rod, boat or spear: the bite, the fight, the catch, the sea.', el: 'Καλάμι, βάρκα ή ψαροντούφεκο: η τσιμπιά, η μάχη, το ψάρι, η θάλασσα.' },
    say: ['fishing', 'angl', 'spearfish', 'ψαρεμα', 'ψαρεψ', 'ψαρευ', 'ψαροντουφεκ', 'καλαμι'],
    ask: [
      'Length: 2–6 minutes, or 30–60 s vertical for one catch.',
      'Music: calm at sea, stronger at the fight. Without one, the sound of the sea and the reel.',
      'For whom: private, unless they say otherwise.',
    ],
    look: 'The place and the gear, the cast, the wait in one shot, the bite (the rod bends, the reel screams), the fight, the first sight of the fish, the landing, the fish in the hands, letting it go or the kitchen. Under water: the approach, the aim, the shot, the way up.',
    leave: 'Long waiting, a lens with drops or fog on it (unless repair_picture clears it), the same catch from three cameras at full length.',
    build: 'A catch in one line at the start, then the day in its order: leaving, place, wait, bite, fight, fish. Several catches: the best one last but one, a quiet ending.',
    pace: 'Waiting is told in one or two shots, or fast (speed 8–20). The bite and the fight run in real time with their sound; slow motion only for a jump or the first sight of the fish. 3–6 s a shot, crossfades between places.',
    picture: 'Under water the red is gone: grade_clips with temperature and tint towards warm, black and white points for the haze, or repair_picture {dehaze}. Then match_color among the underwater shots only, never together with those above the water. Keep the horizon level.',
    sound: 'The reel, the water, the voices at the bite are the film: music goes low there. Wind on the microphone: check_noise, clean_audio.',
    check: 'The fish is seen clearly at least once, long enough to enjoy it (3 s).',
    care: 'Never guess a species, weight or size for a title: ask. No exact spots in a public film: fishermen keep them to themselves.',
  },
  {
    id: 'family',
    icon: 'heart',
    name: { en: 'Family', el: 'Οικογένεια' },
    film: { en: 'a family video', el: 'ένα οικογενειακό βίντεο' },
    what: { en: 'Children, gatherings, everyday moments, to keep and to watch together.', el: 'Παιδιά, τραπέζια, καθημερινές στιγμές, για να τα κρατήσεις και να τα βλέπετε μαζί.' },
    say: ['family', 'home video', 'children', 'kids', 'baby', 'babies', 'grandm', 'grandp', 'grandf', 'grandch', 'οικογεν', 'παιδι', 'μωρο', 'μωρακ', 'εγγον'],
    ask: [
      'Music: do they want any, and of what flavour? Never choose loud or sad music for them. Without an answer: none, only their voices.',
      'Length: 3–10 minutes; a whole year in chapters.',
      'Is there anybody or anything that should be left out?',
    ],
    look: 'Faces, laughter, voices, hugs, what the children say and do, hands at work, the table, everybody together. A view or a detail in between, to breathe.',
    leave: 'Stretches where nothing happens, the camera pointed at the ground, blurred turns. Moments somebody would not like to see again: ask before using them.',
    build: 'In the order it happened, by day or place. Open with a face or a laugh, not with a building. Every scene has people; a landscape between two scenes. End with everybody together, a goodbye or an evening light.',
    pace: 'Calm: 4–8 s a shot, never hurried. Between scenes crossfades of 0.7–1 s, or something in between: a view, a small card with the day or the place. No slow motion except for one or two moments that deserve it.',
    picture: 'match_color for the light of different rooms and phones; skin must stay natural, so small steps. Vertical phone clips in a wide film: fit "contain" with a plain dark background, or crop when the face stays inside.',
    sound: 'Voices come first. transcribe before cutting, then snap_to_speech, so that nobody is cut in the middle of a sentence. Music under them at volume 0.3 with duck 0.35, with a soft end.',
    check: 'Everybody of the company is seen. No sentence is cut. No scene changes faster than one can enjoy it.',
    care: 'Private: faces and voices of children, names, the house. Nothing is uploaded or sent. No names in titles unless the person gave them.',
  },
  {
    id: 'travel',
    icon: 'map',
    name: { en: 'Trip', el: 'Ταξίδι' },
    film: { en: 'a video of a trip', el: 'ένα βίντεο από ταξίδι' },
    what: { en: 'Holidays and trips: places, people, days.', el: 'Διακοπές και εκδρομές: τόποι, άνθρωποι, μέρες.' },
    say: ['travel', '=trip', '=trips', 'holiday', 'vacation', 'journey', 'ταξιδ', 'διακοπ', 'εκδρομ', 'κρουαζιερ'],
    ask: [
      'Length: 3–8 minutes; 30–60 s vertical for sharing.',
      'Music: with the flavour of the place, or theirs. Without an answer: soft, under the voices.',
      'For themselves or for others to see? For others: fewer private talks, more of the place.',
    ],
    look: 'Arrivals, wide views, the detail that only that place has, food, streets, sea, people doing things, funny moments, evening light. What is said about the place, in whole sentences.',
    leave: 'The tenth shot of the same view, long drives, crowds of strangers, shaky walking (or repair_picture {steady}).',
    build: 'By day or by place. Each place: a wide view, then details, then the people in it. Between places a short card with the name or the day, or a drive or a boat, fast. Open with the best view or with the leaving, end with the way home or the last evening.',
    pace: '3–6 s a shot, wide views longer and with a very slow move (motion 1 → 1.06). Drives, clouds and boats fast (speed 8–20). Crossfades within a place, a dip to black or a card between places.',
    picture: 'Blue seas and white walls differ from camera to camera: match_color within each place, not across all. Straight horizons.',
    sound: 'Let each place be heard (sea, market, bells) for two seconds before the music comes back up. Sentences whole: transcribe, snap_to_speech.',
    check: 'The order of the days is right (the files know when they were recorded). Every name on the screen is spelled as the person gave it.',
    care: 'Names of places only from the person or from what is said or written in the picture: never guess one. While they are still away, a public film tells that the house is empty: say so.',
  },
  {
    id: 'event',
    icon: 'cake',
    name: { en: 'Celebration', el: 'Γιορτή' },
    film: { en: 'a video of a celebration', el: 'ένα βίντεο γιορτής' },
    what: { en: 'Weddings, christenings, birthdays, school shows, parties.', el: 'Γάμοι, βαφτίσια, γενέθλια, σχολικές γιορτές, πάρτι.' },
    say: ['wedding', 'christening', 'baptism', 'birthday', '=party', '=parties', 'celebration', 'anniversary', '=event', '=events', 'ceremony', 'graduation', 'γαμο', 'γαμω', 'βαφτισ', 'βαπτισ', 'γενεθλι', 'γιορτ', 'παρτι', 'εκδηλωσ', 'αποφοιτ', 'επετει'],
    ask: [
      'Length: a film of 3–6 minutes with the best; the whole ceremony or a speech can be a second, long one.',
      'Which moments must be in it (and who must be seen)?',
      'Music: the song of the day, or something soft.',
    ],
    look: 'The preparations, arrivals, the main moment from its beginning to its end, faces of those who watch, hugs, speeches, the cake, the dance, details (flowers, hands, table), the last guests.',
    leave: 'Backs of heads, long waiting, empty rooms, people eating close up.',
    build: 'Open with one strong moment or a sentence of a speech over pictures, then the day in its order. The main moment gets the most time and is never cut in its middle. End with the dance or a quiet picture of those it was about.',
    pace: 'Slow in the ceremony (5–8 s, crossfades), livelier at the party (1.5–3 s, cuts on the beat of the music).',
    picture: 'Dark halls: repair_picture {denoise} first, then exposure; coloured lights are part of the party, leave them. The same moment from several phones: choose the best picture, one sound.',
    sound: 'Music played live: keep one recording running (the best one, on A1) and put the pictures of all cameras over it, so that the song never jumps. Speeches: whole sentences, transcribe first.',
    check: 'The moments that must be in are in. The names on the titles are written as the person gave them.',
    care: 'Guests did not all agree to be shown: private by default, and ask before anything public.',
  },
  {
    id: 'action',
    icon: 'bolt',
    name: { en: 'Sport and action', el: 'Σπορ και δράση' },
    film: { en: 'a video of sport or action', el: 'ένα βίντεο δράσης' },
    what: { en: 'Matches, bikes, skiing, off-road, gym: highlights on music.', el: 'Αγώνες, μηχανές, ποδήλατο, σκι, γυμναστήριο: τα καλύτερα πάνω σε μουσική.' },
    say: ['sport', '=action', 'highlight', '=match', '=matches', 'football', 'soccer', 'basketball', 'motocross', 'motorbik', '=bike', '=bikes', 'biking', 'cycling', '=ski', 'skiing', 'snowboard', '=gym', 'workout', 'drift', '=montage', 'σπορ', 'δραση', 'αγωνα', 'αγωνε', 'αγωνω', 'ποδοσφαιρ', 'μπασκετ', '=μηχανη', '=μηχανες', 'μοτοσ', 'ποδηλατ', '=σκι', 'γυμναστ'],
    ask: [
      'Length: 30–90 s; one minute vertical for sharing.',
      'Music: a track with a clear beat (theirs, or one they allow you to make).',
      'Whose moments: one person or the whole team?',
    ],
    look: 'The best 8–20 moments: goals, jumps, overtakings, falls that ended well, faces before and after, the crowd, the preparation, the look back.',
    leave: 'Everything between the moments. The same trick twice, unless it is a replay.',
    build: 'The second best moment first (it must hold in two seconds), then build up, a short rest before the end, the best moment last, a face or the team to close.',
    pace: 'find_moments {kind: "beats"} on the music, then every cut on a beat: 1–3 s a shot, the big moment on a strong beat. speed_ramp: fast in, 0.25–0.4 at the peak, fast out. Files of 60 or 120 fps give the smoothest slow motion.',
    picture: 'repair_picture {steady: "medium"} for helmet and chest cameras, then more contrast and a little saturation, the same for all. Follow the action with move_picture when it is small in the frame.',
    sound: 'Real sounds under the music at the peaks: the hit, the engine, the shout. Cut the music out for half a second just before the biggest moment.',
    check: 'Can one see at once what happens in each shot? If it needs explaining, it is too short or too far away.',
    care: 'Faces of other people\'s children and number plates do not go into a public film.',
  },
  {
    id: 'talking',
    icon: 'mic',
    name: { en: 'Talking to camera', el: 'Ομιλία στην κάμερα' },
    film: { en: 'a video of somebody talking to the camera', el: 'ένα βίντεο με ομιλία στην κάμερα' },
    what: { en: 'Vlogs, lessons, interviews, podcasts: clean speech and captions.', el: 'Vlog, μαθήματα, συνεντεύξεις, podcast: καθαρή ομιλία και υπότιτλοι.' },
    say: ['vlog', 'talking', 'interview', 'podcast', 'lesson', 'tutorial', 'presentation', 'webinar', 'speech', 'ομιλια', 'μαθημα', 'συνεντευξ', 'παρουσιασ', 'μιλαω', 'μιλα στην καμερα'],
    ask: [
      'Where it goes: YouTube (16:9, whole) or Shorts/Reels/TikTok (9:16, 30–60 s, the one best thought).',
      'Captions: yes for vertical, a file next to the video for YouTube.',
    ],
    look: 'transcribe first: this film is cut on the words. The strongest sentence, the clearest take of each sentence, reactions of the other person, things that are shown.',
    leave: 'False starts, repeated sentences (keep the last good take), long pauses, "er" where it disturbs, asides to the camera operator.',
    build: 'The strongest sentence or the question it answers in the first 3 seconds. Then one thought after the other, each with a small title when there are several. End with what to do next, not with a goodbye that takes 20 seconds.',
    pace: 'cut_ranges for mistakes, remove_silences (minSilence 0.6, keep 0.15) for the rest: speech must still breathe. Hide the jumps: something that is shown, or a slightly closer picture (scale 1 → 1.08) every second cut.',
    picture: 'Eyes on the upper third. Something shown while it is talked about is worth more than any effect. For 9:16 from a wide recording follow the face with x.',
    sound: 'check_noise, then the preset it advises with clean_audio. Music only very low (0.05–0.1), or none.',
    check: 'Read get_transcript from beginning to end: does it make sense without what was cut? Are names in the captions right (fix_transcript)?',
    care: 'Do not cut so that somebody seems to say what they did not say.',
  },
  {
    id: 'short',
    icon: 'voice',
    name: { en: 'Narrated short', el: 'Short με αφήγηση' },
    film: { en: 'a narrated short video', el: 'ένα σύντομο βίντεο με αφήγηση' },
    what: { en: 'A text, a voice and pictures: facts, stories, nature, history.', el: 'Ένα κείμενο, μια φωνή και εικόνες: γνώσεις, ιστορίες, φύση.' },
    say: ['=short', '=shorts', 'narrat', 'voiceover', 'voice over', 'documentary', 'explainer', '=facts', '=reel', '=reels', 'tiktok', 'αφηγησ', 'εκφωνησ', 'ντοκιμαντερ', '=σορτ', '=σορτς'],
    ask: [
      'The text: theirs, or you write it and they approve it first. 2.3 words are about a second: 40 s is about 90 words.',
      'The voice: their own recording, or an ElevenLabs voice (say how many characters it costs and wait for the yes).',
      'The pictures: their folder. Without pictures: drawn backgrounds, titles and maps.',
    ],
    look: 'For each sentence the one picture that shows it. Pictures of the subject itself, large and sharp.',
    leave: 'Pictures that only look nice. Facts you are not sure of: check them or leave them out.',
    build: 'A surprising fact or a question in the first 2 seconds, spoken and written. One idea a sentence. The name of the subject when it is said. The last line asks for something or closes the circle of the first.',
    pace: 'A new picture every 3–5 s, always at the start of a sentence. Still pictures move slowly. Labels of 2–4 words on the spoken word.',
    picture: 'One look for the whole series: list_looks, save_look once with their brand and closing card. Text stays clear of the buttons of Shorts, Reels and TikTok.',
    sound: 'The voice at an even level, music at 0.12, nothing louder than the voice. check_voice before the pictures.',
    check: 'check_layout, then render_frames {times: "sentences"}: the picture must fit each sentence.',
    care: 'A narration with subtitles and pictures: more → make_narrated_video builds it in one call. A story in drawn scenes: more → make_story.',
  },
  {
    id: 'photos',
    icon: 'media',
    name: { en: 'From photographs', el: 'Από φωτογραφίες' },
    film: { en: 'a video from photographs', el: 'ένα βίντεο από φωτογραφίες' },
    what: { en: 'Photographs with music: a year, a person, a trip, a farewell.', el: 'Φωτογραφίες με μουσική: μια χρονιά, ένας άνθρωπος, ένα ταξίδι.' },
    say: ['photo', 'slideshow', 'slide show', '=picture', '=pictures', 'memorial', 'album', 'φωτογραφ', 'αλμπουμ', 'αναμνησ'],
    ask: [
      'Music: which song? The film is as long as the song, or as long as the pictures need.',
      'The order: by date, unless they want another.',
      'Titles: a name, a year, a few words at the end?',
    ],
    look: 'Faces first. Pictures that tell what happened. One strong picture for the start and the best one for the end.',
    leave: 'Nearly the same picture twice (keep the sharpest with open eyes), screenshots, documents.',
    build: 'By date, in small groups of 4–8 that belong together, a calm view or a short title between them. The last picture stays longer.',
    pace: '4–5 s a picture (3 with lively music), crossfades of 0.8 s, changes on the beat or on every bar (find_moments {kind: "beats"}). Every picture moves a little, towards the face, in turn in and out: motion {from: {scale: 1}, to: {scale: 1.12}}.',
    picture: 'Upright photographs in a wide film: fit "contain" with a small shadow and round corners, two or three side by side when they belong together. Never cut a face. Old and yellowed ones: small steps of grade_clips.',
    sound: 'One song from start to end, with a soft end that falls on the last picture.',
    check: 'No face is cut by the frame or by a title. The first and the last picture deserve their place.',
    care: 'A film about somebody who died: plain, slow, no effects, and let the person choose the words.',
  },
  {
    id: 'ad',
    icon: 'tag',
    name: { en: 'Advert', el: 'Διαφήμιση' },
    film: { en: 'an advert', el: 'μια διαφήμιση' },
    what: { en: 'A product, a shop or an offer in 15–30 seconds.', el: 'Ένα προϊόν, ένα μαγαζί ή μια προσφορά σε 15–30 δευτερόλεπτα.' },
    say: ['advert', '=ad', '=ads', 'commercial', 'promo', 'product', '=offer', '=offers', 'διαφημ', 'προσφορα', 'προιον', 'προωθησ'],
    ask: [
      'The one thing it should say, the price or offer, and where to buy (all from them, word for word).',
      'Where it goes: 9:16 for Reels and TikTok, 1:1 or 4:5 for the feed, 16:9 for YouTube.',
      'Logo and colours, if there are any.',
    ],
    look: 'The product in use, in the hand, close up; the problem it solves; a face that is glad; the shop.',
    leave: 'Everything that is not about the one message.',
    build: 'The product or the problem in the first 2 seconds. Three to five pictures, one short line on each (at most 6 words). At the end, for at least 3 seconds: name, price or offer, where to buy, logo.',
    pace: '1.5–3 s a picture, cuts on the beat. It must work without sound: everything important is also written.',
    picture: 'Clean background, true colours of the product (no strong grading), text large and in the brand\'s colours.',
    sound: 'Music with energy, no more than a sentence or two of voice.',
    check: 'Watch it without sound: is it clear what is sold and where? Every price, name and address exactly as given.',
    care: 'Only claims the person gave you: no invented prices, awards, reviews or customers. Music must be allowed for advertising.',
  },
];

/** How to go about it, the same for every kind. */
export const HOW = [
  'Ask once, everything together, with your suggestion for each; leave out what they have said already. "You choose" or no answer: take the defaults and go on.',
  'See all the footage before choosing: survey_footage shows a whole folder at once, with numbers. Leave out copies of the same recording and videos already edited. Originals stay where and as they are: never move, rename or delete them unless asked (then keep a list of every move, so that it can be undone).',
  'Write a list of shots first: number, from–to, why it is in. Look closer where the overview is not enough: survey_footage {closer: ["A3", "A8", …]} shows up to ten files side by side, {closer: ["A12"], from, to} one stretch large.',
  'Then build in few large calls: create_project, add_clips (its "asset" takes the survey\'s numbers and imports by itself; titles, places, a map of the trip or a counter are ready graphics, "piece": guide graphics). Order of work: speed (speed_ramp), repairs (repair_picture), colours (match_color, grade_clips), smooth_motion, and only then music, titles and captions.',
  'check_video before you show anything, then render_frames {times: "shots"}: every shot of the film in one picture. Show a draft when the film is long; export in high quality when they are content.',
  'At the end tell them in a few plain words: where the file is, how long it is, what you left out and why.',
  'When they correct your taste (music, speed, length, what to leave out), keep it for next time: more → remember.',
];

const plain = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ς/g, 'σ').trim();

export const kindById = (id) => KINDS.find((k) => k.id === id) || null;

// Words about the form of a video more than about what is in it: "a short ad" is an advert, "a short of the hunt" is hunting.
const FORM = new Set(['short', 'shorts', 'reel', 'reels', 'tiktok', 'σορτ', 'σορτσ']);

/** The kind some words mean: "hunting", "Κυνήγι", "βίντεο από τις διακοπές μας". The one named most often, else null. */
export function findKind(words) {
  const said = plain(words);
  if (!said) return null;
  const exact = KINDS.find((k) => k.id === said || Object.values(k.name).some((n) => plain(n) === said));
  if (exact) return exact;
  const parts = said.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  let best = null;
  let most = 0;
  for (const k of KINDS) {
    const say = k.say.map(plain);
    const means = (p) => say.some((w) => (w[0] === '=' ? p === w.slice(1) : p.startsWith(w)));
    let n = say.filter((w) => w.includes(' ') && said.includes(w)).length;
    for (const p of parts) if (means(p)) n += FORM.has(p) ? 0.5 : 1;
    if (n > most) [best, most] = [k, n];
  }
  return best;
}

const PARTS = [['look', 'Look for'], ['leave', 'Leave out'], ['build', 'Build'], ['pace', 'Pace'], ['picture', 'Picture'], ['sound', 'Sound'], ['check', 'Check'], ['care', 'Care']];

/** The guide of a kind in words, for an AI app. `silent`: their files have no sound at all, so what is said about it is left out. */
export const guideOf = (k, { silent = false } = {}) => [`${k.name.en}. ${k.what.en}`, `Settle first (default in the same line):\n${k.ask.map((x) => `- ${x}`).join('\n')}`, ...PARTS.map(([id, name]) => `${name}: ${silent && id === 'sound' ? 'their files have none. Without music the film is silent: settle that first.' : k[id]}`)].join('\n');
