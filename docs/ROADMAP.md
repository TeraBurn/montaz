# Roadmap

Where Montaz is going. Nothing here is a promise of dates; it is the order we think matters most. Ideas and votes are welcome in [Discussions](https://github.com/TeraBurn/montaz/discussions); items marked **help wanted** are good places to start.

The guiding idea: **anything a person can do by hand, Claude can do with a tool, and the other way round**, on the same project file, with every change undoable.

## Done, not yet released

- Finding moments: gunshots and other bangs, by sound or by the kick of the picture, and the beats of a piece of music.
- Motion through several points: zoom in on something and back, or follow it across the frame.
- Speed ramps: a clip slows down or speeds up along the way, with its sound. In-between pictures make slowed 30 fps footage smooth. Shake, grain, haze and softness can be repaired.
- Colour correction per clip: exposure, contrast, midtones, shadows, highlights, black and white points, saturation, temperature, tint, and 3D LUT files (`.cube`). Automatic correction, and matching many clips to one look or to a reference clip.

## Done in 0.7.0

- **Cuts at sentence ends** from the transcript, and Whisper's made-up lines left out.
- **Music that gets quieter under speech** (from the transcripts, so wind does not set it off).
- **Parts of long recordings** imported on their own; slow conversions stop and clean up.

## Done in 0.6.0

- **Transitions** between clips: crossfade, through black or white, push, wipe, zoom.
- **Lottie animations** (.json, .lottie), drawn in the graphics sandbox.
- **Free transcription on the computer** with whisper.cpp, no key needed.

## Done in 0.4.0

- **Ask Claude** panel in the editor: ready requests copied with one click, and your own.
- Fish-video drawings built in (boat, nets, crab, shrimp, shells…), `check_voice` with stricter limits, `deliver`, stills at every sentence end.

## Done in 0.3.0

- **Whole videos in one step**: `make_narrated_video` and `make_story` (scenes on the narration, labels on the spoken word, rings, cards with gauges, ready drawings, a Mediterranean map, closing cards), looks you can save.
- **The same video in another language** with the same voice: `translate_story`.
- **Checks**: `check_layout`, `check_voice`, stills at the end of every sentence; `deliver` writes videos, subtitles and texts into one folder.
- **Who is connected**: Claude in the top bar, ElevenLabs (key, characters left) in Settings.
- Hand editing: click what you see, drag and resize on the picture, one-click text styles, end cards as one block.
- True 4K export; sound levelled to −14 LUFS in stories; a smaller tool list for Claude.

## Done in 0.2.0

- **Updates inside the app**: Settings → Updates, "Download and install", "Restart to update" (Windows installer); asked once before Montaz ever checks GitHub.
- Project files: **File → Save a copy as…** (`.montaz`, with or without media), **Open** a `.montaz` file or a project folder, double-click to open, configurable projects folder, Ctrl+S keeps a named version.
- Subtitles: **SRT / WebVTT / text** export, SRT/VTT **import** as editable subtitle clips, optional `.srt` next to every export.
- Captions: 5 new styles (boxed, pop, reveal, neon, classic subtitle), highlight as colour or box, word pop, **correct a caption line by double-clicking it**.
- Editing: Ctrl+B split, K/L playback, Ctrl+D duplicate, Ctrl+A select all, Ctrl+O, Ctrl+E, `?` shortcut list.
- Claude: `export_subtitles`, `import_subtitles`, `rewrite_transcript`, `save_project_file`, `open_project_file`, `duplicate_clips`; new caption options.
- Security: sandboxed graphics can no longer make requests; stricter local server; safer project files; Electron permissions locked down; Dependabot; dependency audit in CI.

## Next

**Editing by hand**
- Keyframes with more than two points for position, scale, opacity and volume.
- Markers on the timeline, with a note ("tighten this part") that Claude can read and act on.
- Ripple trim, roll and slip edits; a magnetic main track as an option.

**Captions and subtitles**
- Caption styles that change per section of the video (like a style clip on the timeline).
- Emphasis on keywords (colour, size, emoji) chosen by Claude or by hand.
- Translated subtitles only (no new voice): transcript → translated SRT → subtitles, keeping the timing.
- Burn-in for an imported SRT with the caption styles (not only as text clips).

**Sound**
- Loudness normalisation for YouTube/Instagram (−14 LUFS) at export.
- Noise reduction and a "voice clarity" switch, with FFmpeg filters.

**Automations (Claude and batch)**
- `reformat_project`: one tool call makes 9:16, 1:1 and 16:9 versions with re-framing and caption positions adjusted.
- Watch folder: new recordings are imported, cleaned (silences, filler words), captioned and exported as drafts.
- Chapters, a title, a description and hashtags from the transcript; a thumbnail export (PNG of any frame).
- Templates and a brand kit: fonts, colours, logo, intro and outro, saved once and used by every project.

**Export and sharing**
- Export presets (fast / balanced / best) plus custom resolution, frame rate, bitrate and a time range.
- Audio-only export (MP3, WAV) and GIF.
- Export a range or the selection only.

**Recording**
- Screen and camera recording inside the app, with ready layouts (camera bubble, side by side, picture in picture) and automatic zoom on clicks.

**Platform**
- Code-signed Windows builds (no certificate yet; the free SignPath Foundation programme asks for a better-known project first).
- Optional update check (off by default, as the privacy policy promises).
- Linux AppImage and Intel Mac builds in CI. **help wanted**
- More interface languages. **help wanted**

## How to help

Pick an item, say in Discussions that you are on it, and read [CONTRIBUTING.md](../CONTRIBUTING.md). New caption styles, motion graphic templates and translations are small, self-contained first contributions.
