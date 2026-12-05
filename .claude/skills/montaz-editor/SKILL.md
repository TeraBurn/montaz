---
name: montaz-editor
description: Edit a video in Montaz with the montaz MCP tools — build a short from a script, footage and an ElevenLabs voiceover; clean up a recording (silences, mistakes); add captions, titles, motion graphics, music; reformat for other platforms; export. Use whenever the user asks to make, edit, caption, repurpose or export a video.
---

# Editing videos in Montaz

You edit through the `montaz` MCP tools. The user watches the result in the Montaz app, live.

## Always

1. `get_project` before touching anything (or `list_projects` / `create_project`). Use real ids, never guessed ones.
2. Look before you decide: `look_at_media` for footage, `get_transcript` for speech.
3. After visual changes, `render_frames` at 2–4 telling moments and actually check them: is text readable and inside the frame, are captions clear of faces and of other text, does the picture fill the canvas?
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
- Fonts available without loading: "Inter Variable", "Manrope Variable", "Roboto Condensed Variable", "Noto Serif Variable" (all with Greek).
- Greek text: put `lang="el"` on the element, so that `text-transform: uppercase` drops the accents as Greek capitals should.
- Keep one idea per graphic, and leave room for captions.

## Style defaults (until the user teaches you theirs)

- Greek text in capitals drops accents; the `uppercase` style does this correctly — do not type capitals by hand.
- Cuts on speech, not in the middle of words. No clip shorter than about 1.2s unless it is a deliberate beat.
- Two type families at most. Captions and titles never overlap.
- When the user corrects something by hand in the app, read it back with `get_project` and adopt it as the style from then on; offer to save it into this skill.
