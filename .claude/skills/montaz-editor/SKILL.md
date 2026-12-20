---
name: montaz-editor
description: Edit a video in Montaz with the montaz MCP tools — build a short from a script, footage and an ElevenLabs voiceover; clean up a recording (silences, mistakes); add captions, titles, motion graphics, music; reformat for other platforms; export. Use whenever the user asks to make, edit, caption, repurpose or export a video.
---

# Editing videos in Montaz

You edit through the `montaz` MCP tools. The user watches the result in the Montaz app, live.

The main tools are listed directly (projects, media, clips, `make_story`, `check_layout`, `render_frames`, export). The rest (`transcribe`, `get_transcript`, `cut_ranges`, `set_captions`, subtitle files, `generate_voiceover`, `generate_sound`, `make_narrated_video`, looks, versions…) run through `more`: `more {tool:"generate_voiceover"}` shows its parameters, then `more {tool:"generate_voiceover", args:{…}}` runs it. Below, every tool name works either way.

## Always

1. `get_project` before touching anything (or `list_projects` / `create_project`). Use real ids, never guessed ones.
2. Look before you decide: `look_at_media` for footage, `get_transcript` for speech.
3. After visual changes, `check_layout` first (it answers in words and costs little), then `render_frames` with `sheet: true` at 2–8 telling moments and actually check them: is text readable and inside the frame, are captions clear of faces and of other text, does the picture fill the canvas?
4. Finish with a short summary of what changed, in the user's language. Every change is a version marked AI in History; say so once if the user seems unsure.
5. Do not spend ElevenLabs credits twice: never repeat `generate_voiceover` / `generate_sound` for the same text unless asked. Ask before generating more than about a minute of voice or music.

## Recipes

### Narrated short from a script (the "Mediterranean fish" kind)
1. `create_project` (9:16 for Reels/TikTok/Shorts). `import_media` with the folder of footage or images.
2. `look_at_media` on each asset so you know what shows what.
3. Voice: `list_voices` (unless a default voice is set), then `generate_voiceover` with the script, written in the spoken language (Greek stays Greek; pass `language: "el"`). Its result lists the timing of every sentence.
4. Picture: `add_clips` on V1, one clip per sentence or idea, timed to the voiceover's timings so each cut lands at the start of a sentence. Still images get `motion` (`{from:{scale:1},to:{scale:1.15}}`, alternate direction) so nothing sits still. The last clip ends with the voice plus about 0.5s.
5. `set_captions` `{enabled:true, preset:"bold"}`; put them where the subject is not (y around 0.72–0.8 for 9:16).
6. A title in the first seconds (`add_clips`, type `text`, preset `title`, `anim:"pop"`); name labels as `lowerThird`.
7. Music: `generate_sound` kind `music`, volume about 0.12 under a voice, as long as the video. Under recorded speech with pauses (a vlog, an interview), give it volume about 0.3 and `duck: 0.35` instead: it drops to about 0.11 while the transcripts say someone speaks (wind does not set it off).
8. `render_frames`, fix what is off, then `export_video`.

### A finished video from narration that already exists (one call)
When the person has the narration (mp3), its subtitles (SRT) and pictures — for example "make the Short for the Γύλος":
1. `find_material` on their folder with `match` set to the subject, to get the narration, the SRT and the pictures (accents in folder names work however they were saved). Pick the narration and SRT for the right version (Short vs YouTube).
2. `read_subtitles` on the SRT. From it choose: a hook `title` for the first 1–2 s (a surprising fact, a question, ≤ 6 words); 3–6 `labels` (2–4 words each, at the start time of the sentence that says it; `yellow` for the key fact, `dark` for details, `red` for warnings/bans, `row: 2` for a second label under the first); the `subject` (its name, when the narration says it, with a `latin` name or a `sub` line); the `endCard` start (where the call to action begins).
3. `list_looks`; use the person's own look if there is one (it carries their brand and closing card). Otherwise `save_look` once with their brand and closing-card texts, after asking for them.
4. `make_narrated_video` with `name` + `format` (9:16 Short, 16:9 YouTube), the files and your choices. Give `scenes` only when pictures must match particular sentences; by default a new picture comes about every 5 s on a sentence.
5. `render_frames` at the title, a label, the name and the closing card; fix with `update_clips`; then `export_video`.

### A story in scenes, in the "Τα Ψάρια της Μεσογείου" style (one call)
For their fish Shorts and videos: drawn ocean (moods `shallow`, `deep`, `warm`, `danger`, `barren`), cut-out fish that swim gently, rounded labels that pop in on the spoken word, serif headlines that rise, rings on spots of the fish, the name reveal and the closing cards.
1. If the story comes from their fish-videos project, pass `fishVideos: {root, fish, video}` (root = the folder with `video/` and `fish/`; that folder is read only, never write there). It brings the scenes, each line's voice with word times, the subtitles, the photos, the icon and the thumbnail. Otherwise give `narration` + `subtitles` + `photos`, and scenes with `start` or `at` (a spoken word).
2. `make_story` with `look` (their saved one, else `ocean`) and only what differs per scene id: `mood`, `photo` or `fish` (several, with x/y/width), `headline`, `chips` (`at`/`until` words; `color` accent for the key fact, blue/pink/danger), `rings` (x, y, r or rx/ry in a 1200-wide photo; `at` a word; a fish too big for its spot is made smaller so its tail stays in the frame, and make_story notes it), `seabed` (`posidonia`, `algae`, `rocks`, `sand`, or several: `posidonia+rocks`). Scene ids `reveal…`, `full`, `cta` get the name reveal, the "full video" card and the app card by themselves.
   A map of the Mediterranean: a scene with `map` (or an id starting with `map`): `labels` are Greek place names (seas, countries, islands, cities, straits: "Μεσόγειος", "Κρήτη", "Γιβραλτάρ"…) or `{text, lon, lat}`, each may have `at` a word; `route: {points: ["Γιβραλτάρ", "Σικελία", "Κρήτη"]}` draws a line along; the camera starts wide and moves in on its own (`camera: [{at, place, zoom}]` to steer it). A headline and chips work on a map too. As fish-videos' MedMap: `bounds: [[26, 12], [44, 40]]` makes zoom 1 show exactly that area (camera zooms as there, e.g. 1.2 → 1.55); `route: "suez"` (or `{points: "suez", at, until, from: 0.1, fish: "Atherina"}`) is the Red Sea → canal → Aegean route, drawn from `from` of its length, with the fish's photo swimming at its tip; `canal: {at: "σουεζ"}` lights the Suez Canal; a label takes `rotate` and `size` (`{text: "Ερυθρά Θάλασσα", lon: 37.8, lat: 20.5, kind: "sea", rotate: 55, size: 36}`). Times may add seconds to a word: `"σουεζ+1.33"` (40 frames after it).
   Drawn pieces (positions in px of the 1080×1920 / 1920×1080 frame, from the top left; `at` / `until` are words or seconds):
   - `tint`: darker water, `0.35` or `{color, opacity, at}` (at a word: night falls). `surface`: the water surface seen from below at `y` (e.g. 420).
   - `panels`: cards `{x, y, w, h, at, until, big, small, bigColor, bigSize, smallSize, row, gauge}`. `h` fits by itself; `row: true` puts the gauge left of the texts. Gauges: `{kind: "thermometer", size, level}`, `{kind: "timer", size, max: 120, to: 90, lit: 30}` (minutes), `{kind: "redlist", category: "EN", litAt: word, cell}`, `{kind: "months", active: [5,6,7], cell}`, also `lens`, `decline`, `lifebar` (below). The texts stay editable (`panel-big`, `panel-small` styles); a card's clips share a group.
   - `draw`: pieces on their own, `{kind, at, until, behind}`: the gauges above at `x, y`; `depth {x, y, h, from, to, max, ticks, mark, markAt}`; `shoal {x, y (centre), count, size, spreadX, spreadY, ampX, ampY, period, opacity, seed}` (behind the photos by default); `surface {y}`; `person {x, baseY, height}`; `ruler {x, y, cm, pxPerCm}`.
   - Built-in drawings (also `draw` kinds): `boat {x, y (waterline middle), scale, flip, toX, moveUntil}`, `net {x, y, w, h, toX, moveUntil}` (a trawl net, mouth to the right), `longline {y, width, x, at}` (hooks appear as it is laid), `handline {x, depth, y}`, `handnet {x, y, dip, dipAt, scale}`, `crab`, `shrimp {x, y, size}`, `lens {of: plankton|shrimp|worm, x, y, size}`, `decline {x, y, w, h, xLabel, yLabel}` (a falling curve, no numbers), `lifebar {x, y, years, max, w, label, unit, color}`, `reeds {y, count, width, height}`, `shell {of: mussel|oyster|venus, x, y (centre), size, rotate, crack, crackAt}`. Times inside (`dipAt`, `crackAt`, `moveUntil`, `litAt`, `markAt`) are words or seconds.
   - `drawing {x, y, w, h, svg or html, anim: rise|fade|pop|none}` for anything made for one video: write the SVG yourself; it may animate with `window.onFrame = (t) => {…}` (t from its start; no timers).
   - `glows`: `{points: [[x, y]…], at, color}` on the photo scaled to 1200 wide (like rings), e.g. a venom spine. Get the points from zoomed crops of the photo.
   - Photos: `photo` is a name ("Atherina", "Atherina.webp"), an index or a path; a scene given none shows the fish's own photo (the one named after it), never a prey photo. A `fish` item takes `at` / `until` (shown from/until a word or seconds, fading), and `from: {x, y}` with `moveAt`, `moveUntil`, `ease` (`out` default, `inOut`, `linear`) to swim in from there to its `x, y`. A `width` you give is kept: the fish is made smaller only if its visible body would leave the frame (the transparent margin of the cut-out does not count).
   - Times relative to the scene: `at: "+2.5"` is 2.5 s after the scene starts. Words with an apostrophe ("Γι' αυτό") match as spoken.
   - `seabed` as an object for its size and place: `{kind: "sand", y: 1240}`, `{kind: "algae", count: 34, height: 380}` (several: `kinds: [{kind: "sand", y: 1240}, {kind: "algae", count: 34, height: 380}]`, each with its own options). A drawing with `at` may take `fadeIn` (seconds); a shoal fades in over 0.67 s from 0.27 s before its `at`, as fish-videos does. `surface` takes `at` / `until` too.
   - The reveal's «ή αλλιώς» chip comes from the narration; `alt: ""` on the reveal scene leaves it out (or `alt: "…"` to change it).
   - To change a few scenes of a story already made, `make_story {project, patch: true, scenes: [{id, only what changes}]}`: each scene keeps what you do not name (give `chips: []` to take them away), the other scenes stay as they were.
   - A scene with only cards or drawings: `fish: []` (otherwise a photo is put in). Keep every drawing out of the logo's corner (16:9: x > 1490 with y < 60; 9:16: around y 190 at the top right): check_layout cannot see inside drawings, so look with render_frames.
3. `check_layout` — it answers in words (texts out of frame, on top of each other, covering the fish, in the Shorts button area). Fix with `update_clips` (or re-run make_story) until it says "No layout problems found".
4. A new or regenerated voice: `check_voice` (via `more`). It hears statements that go up at the end (sound like questions), pauses where the text has no comma (sound like cuts), commas and full stops read straight through, clicks after the voice stops, and sentences louder or quieter than the rest. Fix what it lists (another take, `cut_ranges`, a clip's volume or end) before the pictures: a statement that ends above −4 semitones, a yes/no question below +5, a cut, a comma or full stop read straight through.
5. `render_frames` with `sheet: true` at 4–8 moments: one small picture for all of them, about a third of the tokens. For a full check, `times: "sentences"` gives the end of every sentence in sheets of 12: look at each for overlaps, the logo corner, the edges, a cut-off fish, labels on the fish.
6. `export_video` (`quality: "4k"` draws it at 2160×3840 / 3840×2160). `output` may be a folder: the file takes the project's name and never replaces one that is there; `subtitles: true` writes the .srt next to it. For a fish with its Short and its YouTube video, `deliver` (via `more`) with `projects: [Short, YouTube]` and `folder` (their delivery folder) writes everything in one go: both videos, the .srt files, the two texts with chapters and the voice alone. It refuses while check_voice finds cuts or run-throughs. The renders run in the background: follow both with `export_status`.
Small changes afterwards: `update_clips` with `preset` to restyle a text with the project's own styles (`label`, `label-yellow`, `label-red`, `label-blue`, `label-pink`, `label-white`, `headline`, `name`, `latin`; get_project lists them), `word` to retime on a spoken word. The end cards are groups (`group=full`, `group=cta` in get_project): move all their clips by the same amount.
The person can then change everything in the app: drag fish, rings and texts (corner handle to resize), restyle with one click, change a card's texts in one place, timing on the timeline.

### The same video in another language (`translate_story`, via `more`)
For a video made with make_story. You translate; ElevenLabs reads every sentence again with the original's voice (from the fish-videos script, else the default voice); a new project ("Κακαρέλος – Short (EN)") gets the same scenes laid out on the new voice's words. The original is not touched.
1. Translate scene by scene, same ids, all of them in order: `lines` (the sentences; `|` where a subtitle should break), and the texts on screen: `headline`, `chips` (each with its text and an `at` / `until` word of the NEW sentences), `alt`, the cards' `title` / `channel` / `pill` / `url`, map `labels` as `{text, place: "Κρήτη"}`. Rings keep their place; give them an `at` word in the new language. A list replaces the original's item by item, so give every item you keep. `brand` translates the corner text; the fish's name in the new language comes from the fish-videos data.
2. `translate_story` with `dryRun: true` first: it checks the scenes and counts the ElevenLabs characters. Tell the person the count (and the voice) and wait for their yes before the real run: it spends credits.
3. Run it without dryRun. It reports the new length against the original and any Notes (a word it could not find). Then `check_voice`, `check_layout`, `render_frames` as for any story.

### Clean up a talking recording
1. `transcribe`, then `get_transcript`. `engine: "local"` is free and private (whisper.cpp) but its word times are rougher: check cuts by ear. The first local run downloads about 580 MB: tell the person and wait for their yes. ElevenLabs is the most accurate and uses credits. Local transcription leaves out lines Whisper invents from wind or silence and says which.
2. Plain pauses: `remove_silences` (defaults are gentle; `minSilence` 0.6, `keep` 0.15).
3. Mistakes and false starts: read the transcript, find repeated openings and abandoned sentences, and `cut_ranges` them (keep the last, complete take; cut from the start of the first word to the start of the kept one).
4. `get_transcript` again to verify the result reads well. Fix wrong words with `fix_transcript`.
5. Background noise (a recorded voice, not an ElevenLabs one): `check_noise` (via `more`) listens to the pauses and names what is there (hum, hiss, rumble, crackle, clipping) with the preset to use. `clean_audio {preset}` cleans a copy and switches the clips to it (`original` switches back). Use the preset it advises; `strong` only when several noises are there. `isolate` (the ElevenLabs Voice Isolator, for music, people or street behind the voice) costs about 1,000 credits a minute: tell the person and wait for their yes. Clipping cannot be cleaned: say so (the voice was recorded too loud).

### Holiday or family footage (long camera files, people talking)
1. Long 2.7K/4K HEVC files (GoPro, phones) take very long to convert whole: `import_media` with `ranges` (source seconds) for the parts the person wants; each part is its own asset.
2. `transcribe` the parts with speech, `add_clips` them, then `snap_to_speech` (via `more`) so no clip starts or ends mid-sentence. Snap sound of the same shot on other tracks too.
3. Music with `duck` (step 7 above), then `render_frames` and `export_video`.

### Repurpose landscape → vertical
`duplicate_project` first, then `update_project` `{format:"9:16"}`. Video clips with `fit:"cover"` re-crop by themselves: check with `render_frames` and shift `x` where the subject is off-centre. Raise captions' size and move text into the safe middle (keep clear of the top 10% and bottom 18%).

### Transitions and animations
- Shots and other bangs: more → `find_moments` `{ids, kind: "bangs"}` gives their seconds, also for scope-camera files without sound; check the "maybe" ones with `look_at_media`. For a montage on music: `kind: "beats"` on the music clip, then start clips (or put a shot, with `start` = beat − its distance into the clip) on beats, the important ones on those with *.
- Slow motion at one moment (a shot, a jump): find its second in the file with `find_moments` or `look_at_media` (`from`/`to` to look closer), then more → `speed_ramp` with `moments: [{at, speed: 0.25, hold: 0.5}]`. Files of 60 fps and more stay smooth; for 30 fps run more → `smooth_motion` once the speed is final, and look at the slow part with `render_frames`: wings, branches and fast blur can smear, then use `mode: "original"` or a speed of 0.5. Music and text on other tracks do not move with it, so do ramps before placing them.
- Closer on something and back (the animal, a detail), or following it: more → `move_picture` with `moments: [{at, zoom, x, y, hold}]`; `at` is a second of the file for videos, x and y the spot in the frame without zoom. Find the spot with `render_frames` first, check the frames at the zoom after. Keep the zoom under about 2 for 1080p files.
- Shaky, grainy (dark), hazy or soft footage: more → `repair_picture` (medium first), before the colours and before `smooth_motion`. Compare a frame before and after with `render_frames`; against shake the picture is enlarged a little, so look at its edges. Scope footage, or anything fixed to the camera in view, may not get steadier.
- Colour: more → `grade_clips` for dark, flat or tinted footage. `look_at_media` first, then small steps: `black` 0.05–0.15 and `white` 0.85–0.95 for washed-out pictures, `exposure` or `gamma` for dark ones, `temperature` −0.2 to −0.5 when too yellow, and `saturation` last (1.1–1.2 is plenty). For many clips start with more → `match_color`: without `reference` it evens out brightness and softens colour casts; with a `reference` clip of similar content it follows that clip fully, so do not use one reference for a forest and a beach. Give shots of the same camera and light the same numbers, and compare them with `render_frames` sheet:true.
- `transition` on a clip mixes it in from the clip that ends where it starts on the same track: `crossfade` (calm, the default choice), `dip` / `dip-white` (a change of place or time), `slide-left|right|up|down` (a push, for lists and steps), `wipe-*`, `zoom`. `{kind, duration}` for a length other than 0.5 s. Videos, pictures, graphics and Lottie animations take one; text and rings do not. Use them sparingly: one kind per video, most cuts stay plain cuts.
- A Lottie file (.json, .lottie) is imported with `import_media` and placed with `add_clips` like a picture: shown whole, for its own length; `speed`, `loop`, `x`, `y`, `scale`. Look at it with `render_frames` (`look_at_media` cannot).

### Motion graphics
A clip of type `graphic` with `html`. The frame is the canvas, transparent. Rules:
- Size with `vw` / `vh` so it works in every format.
- Animate with CSS animations, with `both` fill mode; they are scrubbed by the timeline. For anything else define `window.onFrame = (t, duration) => { … }` and set styles from `t`. No `setTimeout`, no `requestAnimationFrame`, no videos.
- Fonts available without loading: "Inter Variable", "Manrope Variable", "Roboto Condensed Variable", "Noto Serif Variable", "Commissioner Variable", "Literata Variable" (all with Greek).
- Greek text: put `lang="el"` on the element, so that `text-transform: uppercase` drops the accents as Greek capitals should.
- Keep one idea per graphic, and leave room for captions.
- Graphics cannot fetch anything (a content security policy blocks requests). Pictures and web fonts by URL still load.

### Subtitles and captions
- Caption styles (`set_captions` preset): bold, clean, karaoke, word, documentary, boxed, pop, reveal, neon, subtitle. For talking heads on social media, pop or boxed; for documentaries, documentary or subtitle.
- Wrong words: `fix_transcript` for single words (names, species), `rewrite_transcript` with a start/end for a whole phrase.
- SRT for YouTube: `export_subtitles` `{format:"srt"}`, or `export_video` with `subtitles:true` to write it next to the MP4.
- A translation: read `get_transcript`, write the translated SRT yourself (same times, lines up to ~42 characters, two lines at most), then `import_subtitles` `{text}`. Switch the original captions off with `set_captions {enabled:false}` if only the translation should show.

### Project files
- To back up or send a project: `save_project_file` `{output:"…/Name.montaz"}` (with media by default). To open one someone sent: `open_project_file`. Opening always makes a new project.
- The person may be editing in the app while you work: `get_project` again before a large change, and do not undo their manual edits; build on them.

## Style defaults (until the user teaches you theirs)

- Greek text in capitals drops accents; the `uppercase` style does this correctly — do not type capitals by hand.
- Cuts on speech, not in the middle of words. No clip shorter than about 1.2s unless it is a deliberate beat.
- Two type families at most. Captions and titles never overlap.
- When the user corrects something by hand in the app, read it back with `get_project` and adopt it as the style from then on; offer to save it into this skill.
