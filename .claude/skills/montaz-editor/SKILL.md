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
7. Music: `generate_sound` kind `music`, volume about 0.12 under a voice, as long as the video.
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
   A map of the Mediterranean: a scene with `map` (or an id starting with `map`): `labels` are Greek place names (seas, countries, islands, cities, straits: "Μεσόγειος", "Κρήτη", "Γιβραλτάρ"…) or `{text, lon, lat}`, each may have `at` a word; `route: {points: ["Γιβραλτάρ", "Σικελία", "Κρήτη"]}` draws a line along; the camera starts wide and moves in on its own (`camera: [{at, place, zoom}]` to steer it). A headline and chips work on a map too.
3. `check_layout` — it answers in words (texts out of frame, on top of each other, covering the fish, in the Shorts button area). Fix with `update_clips` (or re-run make_story) until it says "No layout problems found".
4. A new or regenerated voice: `check_voice` (via `more`). It hears statements that go up at the end (sound like questions), pauses where the text has no comma (sound like cuts), commas and full stops read straight through, clicks after the voice stops, and sentences louder or quieter than the rest. Fix what it finds (another take, `cut_ranges`, a clip's volume or end) before the pictures.
5. `render_frames` with `sheet: true` at 4–8 moments: one small picture for all of them, about a third of the tokens. Then `export_video` (`quality: "4k"` draws it at 2160×3840 / 3840×2160).
Small changes afterwards: `update_clips` with `preset` to restyle a text with the project's own styles (`label`, `label-yellow`, `label-red`, `label-blue`, `label-pink`, `label-white`, `headline`, `name`, `latin`; get_project lists them), `word` to retime on a spoken word. The end cards are groups (`group=full`, `group=cta` in get_project): move all their clips by the same amount.
The person can then change everything in the app: drag fish, rings and texts (corner handle to resize), restyle with one click, change a card's texts in one place, timing on the timeline.

### The same video in another language (`translate_story`, via `more`)
For a video made with make_story. You translate; ElevenLabs reads every sentence again with the original's voice (from the fish-videos script, else the default voice); a new project ("Κακαρέλος – Short (EN)") gets the same scenes laid out on the new voice's words. The original is not touched.
1. Translate scene by scene, same ids, all of them in order: `lines` (the sentences; `|` where a subtitle should break), and the texts on screen: `headline`, `chips` (each with its text and an `at` / `until` word of the NEW sentences), `alt`, the cards' `title` / `channel` / `pill` / `url`, map `labels` as `{text, place: "Κρήτη"}`. Rings keep their place; give them an `at` word in the new language. A list replaces the original's item by item, so give every item you keep. `brand` translates the corner text; the fish's name in the new language comes from the fish-videos data.
2. `translate_story` with `dryRun: true` first: it checks the scenes and counts the ElevenLabs characters. Tell the person the count (and the voice) and wait for their yes before the real run: it spends credits.
3. Run it without dryRun. It reports the new length against the original and any Notes (a word it could not find). Then `check_voice`, `check_layout`, `render_frames` as for any story.

### Clean up a talking recording
1. `transcribe`, then `get_transcript`.
2. Plain pauses: `remove_silences` (defaults are gentle; `minSilence` 0.6, `keep` 0.15).
3. Mistakes and false starts: read the transcript, find repeated openings and abandoned sentences, and `cut_ranges` them (keep the last, complete take; cut from the start of the first word to the start of the kept one).
4. `get_transcript` again to verify the result reads well. Fix wrong words with `fix_transcript`.

### Repurpose landscape → vertical
`duplicate_project` first, then `update_project` `{format:"9:16"}`. Video clips with `fit:"cover"` re-crop by themselves: check with `render_frames` and shift `x` where the subject is off-centre. Raise captions' size and move text into the safe middle (keep clear of the top 10% and bottom 18%).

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
