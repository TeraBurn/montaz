# Recordings of people talking

## Clean one up
1. `transcribe`, then `get_transcript`. `engine: "local"` is free and private (whisper.cpp), its word times are rougher: check cuts by ear. The first local run downloads about 580 MB: tell the person and wait for their yes. ElevenLabs is the most accurate and uses credits. Local transcription leaves out lines Whisper invents from wind or silence, and says which.
2. Plain pauses: `remove_silences` (its defaults are gentle: `minSilence` 0.6, `keep` 0.15).
3. Mistakes and false starts: read the transcript, find repeated openings and abandoned sentences, and `cut_ranges` them (keep the last, complete take; cut from the start of the first word to the start of the kept one).
4. `get_transcript` again: does it still read well? Wrong words: `fix_transcript`.
5. Background noise in a recorded voice: `check_noise` listens to the pauses, names what is there (hum, hiss, rumble, crackle, clipping) and the preset to use. `clean_audio {preset}` cleans a copy and switches the clips to it (`original` switches back); `strong` only when several noises are there. `isolate` (the ElevenLabs Voice Isolator, for music, people or street behind the voice) costs about 1,000 credits a minute: tell the person and wait for their yes. Clipping cannot be cleaned: say so (it was recorded too loud).

## People talking in footage (a trip, a family)
1. `transcribe` the clips with speech, then `snap_to_speech`: no clip starts or ends in the middle of a sentence. Snap the sound of the same shot on other tracks too.
2. Music under them: volume about 0.3 and `duck: 0.35`. It goes down to about 0.11 while somebody speaks (wind does not set it off).

## Captions and subtitles
- Caption styles (`set_captions` preset): bold, clean, karaoke, word, documentary, boxed, pop, reveal, neon, subtitle. Talking heads on social media: pop or boxed. Documentaries: documentary or subtitle.
- Wrong words: `fix_transcript` for single words (names, species), `rewrite_transcript` with a start and an end for a whole phrase.
- SRT for YouTube: `export_subtitles {format: "srt"}`, or export_video with `subtitles: true` to write it next to the MP4.
- A translation: read `get_transcript`, write the translated SRT yourself (same times, lines up to about 42 characters, two lines at most), then `import_subtitles {text}`. Switch the original captions off (`set_captions {enabled: false}`) if only the translation should show.
