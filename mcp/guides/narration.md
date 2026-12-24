# A video from a text, a voice and pictures

## From a script
1. create_project (9:16 for Reels/TikTok/Shorts). survey_footage on the folder with the pictures or footage, so you know what shows what; import what you use by its number.
2. Voice: `list_voices` (unless a default voice is set), then `generate_voiceover` with the script in the spoken language (Greek stays Greek; pass `language: "el"`). Its result lists the timing of every sentence. Never generate the same text twice unless asked; ask before more than about a minute of voice or music (it spends credits).
3. Picture: add_clips on V1, one clip per sentence or idea, so that each cut lands at the start of a sentence. Still images get `motion` (`{from: {scale: 1}, to: {scale: 1.15}}`, alternate the direction) so nothing sits still. The last clip ends with the voice plus about 0.5 s.
4. Captions: `set_captions {enabled: true, preset: "bold"}`, where the subject is not (y around 0.72–0.8 for 9:16).
5. A title in the first seconds (add_clips, type `text`, preset `title`, `anim: "pop"`); names as `lowerThird`.
6. Music: `generate_sound` kind `music`, volume about 0.12 under a voice, as long as the video, `fadeOut: 2`.
7. check_video, render_frames `{times: "shots"}`, put right what is off, then export_video.

## From a narration that is there already (one call)
With the narration (mp3), its subtitles (SRT) and pictures:
1. `find_material` on their folder with `match` set to the subject: narration, SRT and pictures (accents in folder names work however they were saved). Pick the narration and SRT of the right version (short or long).
2. `read_subtitles` on the SRT. From it choose: a hook `title` for the first 1–2 s (a surprising fact, a question, at most 6 words); 3–6 `labels` (2–4 words each, at the start of the sentence that says it; `yellow` for the key fact, `dark` for details, `red` for warnings, `row: 2` for a second label under the first); the `subject` (its name, when the narration says it, with a `latin` name or a `sub` line); the `endCard` start (where the call to action begins).
3. `list_looks`: use the person's own look if there is one (it carries their brand and closing card). Otherwise `save_look` once with their brand and closing texts, after asking for them.
4. `make_narrated_video` with `name`, `format`, the files and your choices. Give `scenes` only when pictures must match particular sentences; by default a new picture comes about every 5 s, on a sentence.
5. render_frames at the title, a label, the name and the closing card; put right with update_clips; then export_video.

## The voice
`check_voice` hears what a listener would stumble over: statements that go up at the end (sound like questions), pauses where the text has no comma (sound like cuts), commas and full stops read straight through, clicks after the voice stops, sentences louder or quieter than the rest. Fix it before the pictures: another take, `cut_ranges`, a clip's volume or end. The limits: a statement must end below −4 semitones, a yes/no question above +5.
