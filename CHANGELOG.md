# Changelog

## 0.10.0

**Ready graphics**
- A new panel, *Graphics*: 20 pieces that move by themselves, one click each. Name labels, a label with an icon, a place with a pin, two titles and an end card, a counter, a bar chart, a countdown, a list, a map with your route, a hand-drawn arrow and circle, an icon, film grain, a light leak, the marks of an old video camera, cinema bars, confetti. Point at one to see it move.
- Their words, colours, letters and size are fields on the right; no code. They fit every shape of video, and long words get smaller instead of leaving the picture. 66 icons to choose from.
- The map knows about 75 more places, Greek towns and islands and European cities, in Greek and in English. Any other place takes its latitude and longitude after its name.
- Claude and ChatGPT put them in by themselves (`piece` in `add_clips` and `update_clips`; the guide `graphics` lists them), and are told when a place is not on the map.

**Mended**
- Graphics that take long to draw were exported one picture late, and empty at their start. The exporter now waits until each moment has really been shown.
- On a busy computer a graphic could be missing from an export, and nothing said so: the exporter gave up waiting after 5 seconds, and a graphic that had started anew was now and then never shown.
- An export can no longer come out cut short and be called finished: every part is counted, made again when pictures are missing, and otherwise the export says so.
- An export no longer fails when Windows refuses a connection for a moment.
- A graphic wholly outside the picture, or not visible yet, held up every picture of the export for seconds.
- The fonts of Montaz (Manrope, Commissioner, Inter…) now really reach HTML graphics.
- A place name with HTML in it could break the map.
- A new track goes to its place by number: V4 lies between V3 and V5, whichever was made first.

## 0.9.1

(0.9.0 was never released.)

**New video with AI**
- One button on the home screen: choose the kind of video (hunting, fishing, family, trip, celebration, sport and action, talking to camera, narrated short, from photographs, advert), drop the folder with the footage, and say how long, what music, for whom and what shape. Montaz tells the AI how that kind of video is made, so you do not explain it every time. *Open in Claude* or *Open in ChatGPT* opens the app with the request written; you press send.
- *What I always like in these videos*: your own wishes for each kind, and kinds of your own. They stay on your computer (`~/.montaz/kinds`) and are not part of projects or of Montaz.
- The same as ready commands: `/hunting`, `/family`, `/travel`… in Claude Code, `hunting-video`, `family-video`… in ChatGPT.
- When you tell Claude something that holds for every video of a kind, it can keep it for next time (`remember`).

**ChatGPT too**
- Montaz can be driven by the ChatGPT app for Windows and Mac as well as by Claude. *Connect AI* has one button for each; it writes the connection and the ready commands into the Montaz folder and nowhere else. Other apps with MCP take the setting shown there. The website and the phone app cannot reach programs on your computer.
- The top bar shows by name who is connected.

**A whole folder looked at in one step**
- `survey_footage` shows the AI every video and picture of a folder in picture sheets, about 20 files each, with the date, length, size and camera of each file and what matters: dark, shaky, silent, a copy of another file, a piece of an earlier film, already edited, only online. `closer` shows up to ten files side by side, or three of them large, to choose the seconds. Nothing is imported or changed. A folder of 100 recordings takes about a minute; the first sheet comes after some seconds.
- `check_video` looks over the timeline: moments with nothing on the screen, the same shot twice, shots of a blink, sentences cut in the middle, music that ends too early, pictures enlarged too much, slow motion that will be jerky, texts too short to read. The export window says the same things before you export; click one to go there.
- `render_frames` with `times: "shots"` shows the whole film in one picture, `"cuts"` how every shot begins and ends.
- The number a file has in the survey is its name in every tool, and in what the tools answer. A folder without any sound is told at once, before a silent film is made.
- Shots are found also where the gun is seen from a camera on the head: it jumps in a picture that stands still. In 68 silent recordings that is 38 of 44 shots instead of 27. Several files are looked at side by side, and make one version to go back to, not one for each.
- `update_clips` puts a clip before another one, and with `ripple` the later clips follow when one gets shorter or longer; `"all"` takes titles and sounds of the other tracks along (also in `speed_ramp` and `remove_clips`).

**The computer**
- *Computer*, beside *Settings*: what this computer has, how busy it is, and how long a finished minute takes to export on it, learned from your own exports.
- The export window says how long the export will take and how large the file will be, and does not start one that has no room on the disk. Claude and ChatGPT are told the same before they start.
- Settings are folded into one line each.

**Faster exports, right colours**
- Exports of footage are four to seven times faster: the pictures are read in order from the recording instead of looking for each one in a player. On the 8-core computer it was measured on, 1080p footage went from 5.5 to 39 pictures a second, with a text on it all the time from 5 to 21, and 4K from 2 to between 5 and 7. Videos made of graphics gain little.
- The exported file says which colours it has (BT.709). Before, it did not, and some players showed them slightly wrong. Recordings with full range (action cameras, phones), HDR and old interlaced ones look as they do in the preview.
- Fixed: on a computer without a graphics card (a virtual machine, a remote one) blue came out a little paler in the exported film.
- Fixed: a film of more than about 200 clips with sound failed at the very end of its export on Windows. The sound is now mixed while the pictures are made, in stretches, so films can have any number of clips, and a sound that cannot be read is told at once.
- An antivirus that holds a temporary file for a moment no longer makes a finished export fail.

**Importing without waiting**
- Files of any size go in at once: nothing is converted. Exports, repairs and transcription always read the recording itself.
- What the window cannot play (camcorder `.mts`, ProRes, AVI, WMV, AC-3 sound…), or cannot keep up with, gets a small copy for the preview, made in the background and kept outside the project.

**Also**
- Projects on the home screen are shown by a picture of their own.
- Greek dates and capitals are written the Greek way.

## 0.8.2

(0.8.0 and 0.8.1 were never released.)

**Finding moments**
- *Find shots* on a video or audio clip marks gunshots and other sudden loud sounds on the timeline; a click on the list goes there. In video it also sees the kick that throws the picture off, so shots through a scope camera are found in files without sound. Moments that may be something else get a question mark.
- *Find the beat* on a music clip marks its beats, with the first beat of each bar (a guess) taller. Clips, and the shots in them, stick to the beats when they are dragged.
- Claude: `find_moments` gives the same times in seconds of the file and of the timeline.

**Motion through several points**
- Select a video or picture: *Zoom here and back* goes closer at the playhead and back again. *Add motion point* keeps the place and size of that moment; then go to another moment and drag the picture, or change its scale, and it moves from one to the other. Any number of points, shown as diamonds on the clip.
- The way through the points is one smooth movement that never goes past a point, and a picture that fills the frame never shows its edge on the way. In video clips the points belong to moments of the file, so they stay on the action when the clip is trimmed, cut, split or slowed down.
- Claude: `move_picture` zooms in on a spot and back, at one or more moments, or takes exact points.

**Speed along a clip**
- Select a video or audio clip: *Slow motion here* slows down around the playhead and speeds up again, smoothly. *Add speed point* and the list of points change the speed anywhere in the clip, from 0.1x to 8x. Points belong to moments of the file, so they stay in place when the clip is trimmed, cut or split. Later clips on the track move as the clip gets longer or shorter.
- The exported video takes the real frames of 60 and 120 fps files in slow parts. The sound follows the picture at the same pitch.
- *Make it smooth*: when a file has too few pictures for its slow motion (30 fps slowed down), Montaz works out the missing ones from the movement, in a copy of the part that the clip shows. Only the slowed stretch is worked on, on several cores. *Original file* goes back.
- *Repair the picture*: shake, grain, haze and softness put right, each a little, medium or a lot, in one copy of the part that the clip shows. Against shake the picture is enlarged a few percent to hide its moving edges. Montaz measures shake and grain, and leaves out what is not needed or did not help. *Original picture* goes back.
- Claude: `speed_ramp`, `smooth_motion` and `repair_picture`.
- Fixed: cutting several stretches out of one clip, the first at its start, gave the later pieces the wrong part of the file.

**Colour correction**
- Select a video or picture: *Colour correction* in the inspector, with exposure, contrast, midtones, shadows, highlights, black and white points, saturation, temperature and tint. Colours can be copied from one clip and pasted on another, and *Original colours* takes everything off. The file itself is never changed.
- LUT files: import a 3D `.cube` file like any other media, choose it under *Colour correction* and set its strength.
- *Automatic* measures a clip and sets its correction; *Match the others to this* gives every other video clip the look of the selected one. Both look at a few frames of each clip: black and white levels, brightness, colour cast and saturation. The black frame around a scope camera's round picture is left out.
- The preview and the exported video use the same drawing code.
- Claude: `grade_clips` gives several clips the same correction (and reads a `.cube` from its path); `grade` on `add_clips` and `update_clips`. `match_color` brings many clips to one common look, or to a reference clip's.

**Fixed**
- *Check for noise* sometimes called a low rumble (wind, traffic) plain steady noise and suggested the wrong cleaning, when the rumble broke the pauses into short pieces.

## 0.7.0

**Cuts at the end of a sentence**
- Claude: `snap_to_speech` moves the cuts of video and audio clips to where sentences start and end, from each file's transcript, so nobody is cut off mid-sentence. A cut inside a sentence goes to the nearer end of it (earlier or later, up to 6 seconds); a cut that is already in a pause stays. Later clips on the track move along.
- Free transcription leaves out what Whisper makes up from wind or silence: subtitle credits ("Υπότιτλοι AUTHORWAVE"), a lone "Ευχαριστώ." with nothing said around it, a line repeated word for word, and long stretches with hardly a word. `transcribe` says what it left out.

**Music that gets quieter under speech**
- Select a music clip: *Quieter under speech* in the inspector, with how much of its volume is left (35% by default). It follows the transcripts, not the loudness, so wind or noise in the footage does not set it off. It goes down over half a second before someone speaks and comes back up half a second after, in the preview and in the export.
- Claude: `duck` on `add_clips` and `update_clips` (`null` turns it off).

**Long recordings**
- Claude: `import_media` with `ranges` converts only the parts of a file that are needed, each as its own clip source. A 2.7K or 4K HEVC recording (GoPro, phones) no longer has to be converted whole.
- A conversion that takes longer than 25 minutes, or whose request is cancelled, now stops FFmpeg at once and deletes the half-made copy; it used to keep running and writing gigabytes.
- Converting for playback is faster (x264 *veryfast* instead of *fast*, same quality setting).

**Fixed**
- Letter spacing of 2 to 4 in a text style made titles enormous: it was read as a multiple of the font size. 1 or more is now canvas pixels; less than 1 is still a fraction of the font size (0.05).

## 0.6.0

**Transitions between clips**
- Select a clip: the inspector has **Transition** (from the clip before it): crossfade, through black, through white, push (left, right, up, down), wipe (left, right, up, down) and zoom, 0.1 to 3 seconds (0.5 by default). The clip before it on the same track keeps showing underneath for that time, so nothing moves on the timeline and the sound is not touched. A white mark at the start of the clip shows it on the timeline.
- Videos, pictures, graphics and animations take a transition; text and rings keep their own entrance animations.
- Claude: `transition` on `add_clips` and `update_clips` (a name, or `{kind, duration}`; `null` takes it away).

**Lottie animations**
- Import a Lottie animation (a `.json` from LottieFiles or After Effects with Bodymovin, or a `.lottie` file) like any other file. It plays in step with the timeline, in the preview and in the export, shown whole by default. The inspector has its speed, *Loop* and *Fit*, and position, scale, fades and transitions as for a picture.
- For safety it is drawn by lottie-web's light player inside the same sandbox as motion graphics: code inside a Lottie file (expressions) is not run, and the animation cannot reach anything.

**Free transcription on this computer**
- Settings → **Transcription**: *On this computer (free)* uses whisper.cpp with OpenAI's Whisper model, and the sound never leaves the computer. The first time (after a yes) it downloads the program (9 MB, Windows) and the model (575 MB, the best for Greek; or 190 MB, smaller and faster) from their official pages, checks both against their known checksums and keeps them in `~/.montaz/whisper`. On a Mac, install whisper.cpp once with `brew install whisper-cpp`.
- Each word gets its time from where the model heard it (whisper.cpp's DTW alignment): on a Greek narration the words started within about a tenth of a second of the voice, so captions and cuts by word land where they are spoken. Greek questions end in «;». On an 8-core PC the larger model takes about as long as the recording itself.
- *ElevenLabs* stays the most accurate choice (it uses credits). Without a key Montaz now transcribes on the computer; with a key it keeps using ElevenLabs until you choose otherwise.
- Claude: `transcribe` takes `engine: "local"` or `"elevenlabs"`.

**Security**
- The part that checks for updates uses semver 7.8.6, which fixes a newly reported flaw ([GHSA-rfgr-cjwv-66j6](https://github.com/advisories/GHSA-rfgr-cjwv-66j6)).

## 0.5.3

- Sea stories no longer lay the underwater sound under the narration: in headphones it was heard as a crackle behind the voice. A look can still ask for one with `ambience: {file, volume}`.

**Background noise out of a voice**
- Select a clip with sound: the inspector has **Background noise**. *Check for noise* listens to the pauses between the words and says what is there (mains hum 50/60 Hz, hiss and fans, low rumble and wind, crackle and clicks, clipping) and how loud it is under the voice, and marks the cleaning to use.
- One click cleans it: *Clean voice* (light, for most recordings), *Hiss & fan*, *Mains hum*, *Crackle & clicks*, *Wind & rumble*, *Strong*, and *Voice only* (the ElevenLabs Voice Isolator: it takes out music, people and street too; about 1,000 credits a minute, and it asks first). A cleaned copy is made next to the file, so *Original* switches back at any time, the preview and the export play the same sound, and the clip keeps its place and length. A video keeps its picture untouched; only its sound is cleaned. *Every clip on this track* does the whole voice track at once.
- Claude has the same: `check_noise` and `clean_audio` (via `more`).
- `update_clips` can put another file of the same kind into a clip (`assetId`), keeping its place and settings. A motion's `ease` takes `out` too.

## 0.5.2

- The Mac app is signed with an Apple Developer ID and notarized by Apple, so macOS opens it without the "right-click → Open" step. Nothing else changes; the Windows builds are still unsigned.

## 0.5.1

(0.5.0 was never released: its Mac build failed.)

**Stories come out as in the Remotion project they were first made in** (from rebuilding one of them)
- Photos keep the size asked for: Montaz measures the visible part of a cut-out photo (its transparent margin does not count), so a fish is made smaller only when its body would really leave the frame.
- A scene with no photo given shows the fish's own photo (the one named after it, e.g. Atherina.webp), not its prey. Photos can be named with or without the extension.
- Photos in a scene can appear and leave on a word or a time (`at`, `until`) and swim in from another place (`from`, `moveAt`, `moveUntil`, `ease`), with the same easing curves. The water surface can come and go too.
- The seabed takes a place and a size: `{kind: "sand", y: 1240}`, `{kind: "algae", count: 34, height: 380}`.
- Times relative to the scene: `"+2.5"`. Words with an apostrophe («Γι' αυτό») are found as spoken.
- A seabed can list its parts each with its own options: `{kinds: [{kind: "sand", y: 1240}, {kind: "algae", count: 34, height: 380}]}`. A shoal with a time fades in over 20 frames from 8 frames before it, as there (`fadeIn` on any drawing to choose).
- Maps as in that project's MedMap: `bounds` (zoom 1 shows that area, so the same zoom numbers), the Suez route by name with the fish swimming along it, the canal lighting up, rotated and sized sea labels, labels and the route drawn with the same timing, widths and dashes. Times like `"σουεζ+1.33"` (a word plus seconds).
- «Γι'» as a start or end word is that word, never the start of «για» or «γιατί».
- `make_story` with `patch: true` changes only the scenes given and keeps the rest. `alt: ""` on the reveal leaves out the «ή αλλιώς» chip.

## 0.4.0

**Ask Claude**
- A new panel in the editor, **Claude**: ready requests for the open project (check before export, the same video in English, a 16:9 or 9:16 version, remove silences and mistakes, captions, music, export with subtitles, undo Claude's last change) and for a new video (a short from a script, a 15-second ad). A click copies the request with the project's name in it; paste it into Claude. You can keep your own requests there too (`{project}` becomes the project's name).
- "Teraburn" in the top bar and in "made by" links to teraburn.com (the English page when the app is in English).

**Fish videos made in Montaz, handed over as before**
- The drawings sea stories reuse are built in (`make_story` scenes, `draw`): a fishing boat that rocks on the surface, a trawl net (it can drift across), a longline whose hooks appear as it is laid, a handline, a hand net that dips, a crab, a shrimp, a lens with plankton, a shrimp or a worm, a falling population curve, a bar for a life span, swaying reeds, and mussels, oysters and venus clams that can crack open. Same shapes, colours and motion as in the Remotion project; the crab, shrimp, lens, curve and bar also fit in a card.
- `check_voice` now measures exactly as that project's `pick-take.mjs --rise` and `gaps.mjs`: the end of a statement must fall (−6 to −18 semitones; above −4 needs another take); a yes/no question must rise by 5 or more, while «Πώς…;», «Τι…;» fall like statements; a cut is 0.25 s of silence between words with no punctuation, or more pauses in a sentence than it has marks; a comma, «·» or «:» needs 0.1 s of silence and a stop, «;», «!» or «?» 0.2 s. A sentence clip is measured whole, as there. On a real narration both list the same three sentences with the same numbers.
- `deliver` (MCP, via `more`): the Short and the YouTube project go into `<folder>\<fish>\` as that project's `deliver.mjs` leaves them — "Name – Short.mp4", "Name – YouTube.mp4" (4K), "… υπότιτλοι.srt", the two text files from the story project with the YouTube chapters from the timeline, and `Φωνή\` with the narration as MP3 at −16 LUFS (whole, and by section for YouTube) and its text. It refuses while `check_voice` finds a cut or punctuation read straight through. The story project is only read.
- A story for YouTube keeps its subtitles with the project (not on the picture), for the .srt and for `check_voice`.
- `render_frames` with `times: "sentences"`: a still at the end of every sentence, in sheets of twelve, as that project's `stills.mjs`.

## 0.3.0

**A whole video in one step**
- `make_narrated_video` (MCP): a narration, its SRT and a few pictures become a finished Short or YouTube video — background, a picture per scene with a slow zoom, subtitles, keyword labels, a hook title, the subject's name and a closing card. Every part is an ordinary clip you can change afterwards.
- Looks: built-in `sea` (underwater, for nature and fish videos) and `studio`; `save_look` keeps your brand and closing card in `<workspace>/looks`, `list_looks` shows them.
- `find_material` lists the narration, subtitles and pictures in a folder; `read_subtitles` reads an SRT with its times.
- Files and folders whose accented names were saved on a Mac (Unicode NFD, common on OneDrive) now open when typed normally, in every tool that takes a path.

**The same video in another language**
- `translate_story` (MCP, via `more`): Claude translates a story made with `make_story` scene by scene; ElevenLabs reads every sentence again with the same voice (`eleven_v3`, with the language code), and a new project, e.g. "The harbour – Short (EN)", gets the same scenes, photos, rings, seabed, cards and map laid out on the new voice's words, with the texts on screen and the subtitles in the new language. `dryRun` first counts the ElevenLabs characters, so nothing is spent before you agree. The original stays as it was.

**Who is connected**
- The top bar shows when Claude is connected: a green dot and "Claude connected", with the last thing it did in the tooltip. The Connect window lists the connected AI apps (several Claude sessions too). Settings shows, under the ElevenLabs key, whether the key works, the plan and how many characters are left this month. Each running MCP server keeps a small file in `~/.montaz/clients`; nothing leaves the computer except the account check, which goes to ElevenLabs only.
- "Made by Teraburn", the version and a link to the source on the home screen and in Settings.

**Editing by hand**
- In the preview, a click picks what you see: texts, photos and rings come before the water, the background and darkening layers that cover the whole frame (Alt+click goes one layer deeper). Texts are dragged like photos and rings.
- A corner handle on the selected text, photo or ring makes it bigger or smaller. Double-click a text to change its words (the Inspector’s text box gets the cursor).
- A video made with make_story keeps its look's text styles: one-click buttons (dark, yellow, red, blue, pink, white label, headline, name, Latin name) in the Inspector and in the Text panel.
- The end cards (app card, "full video" card) are one block: one click picks the whole card, it moves together on the picture and on the timeline, and the Inspector shows all its texts, its start and length in one place. Double-click picks one part; "Break apart" ungroups it.
- Dragging several selected clips on the timeline moves them together.

**Fewer tokens for Claude**
- The MCP server lists its 14 main tools in full and reaches the other 26 through one tool, `more` (it shows a tool's parameters on request). What every message carries went from about 43,000 to about 18,000 characters. `MONTAZ_ALL_TOOLS=1` lists every tool in full.
- `add_clips` / `update_clips` take a project's text styles by name (`preset: "label-yellow"`); a misspelt style field is now reported instead of ignored.

**Stories in scenes**
- `make_story` (MCP): a video in scenes from data — per scene an ocean mood, photos, a headline, labels and rings, each appearing on a spoken word. It can open a story straight from a Remotion story project (scenes, each line's voice with word times, subtitles, photos, icon, thumbnail), or work from a narration, its SRT and photos.
- Built-in look `ocean`: drawn underwater scene with five moods (light rays, specks, bubbles), Commissioner and Literata fonts (Greek included), rounded labels that pop in, serif headlines that rise, the name reveal, a "full video" card and an app card; sound levelled to −14 LUFS.
- Photos can swim gently (`swim`), be mirrored (`flip`) and cast a shadow; the Inspector has a slider and checkboxes for them.
- New clip type `ring`: a circle or ellipse on a spot of a photo that follows the photo as it moves; drag it in the preview, change its size, colour and line in the Inspector.
- `add_clips` / `update_clips` take `word`: the clip starts when that word is spoken.
- `check_layout` (MCP): finds texts out of the frame, texts on top of each other, labels covering the subject of a photo, photos cut off and text in the Shorts/Reels button area — in words, without pictures.
- `render_frames` with `sheet: true` returns all the moments in one small picture.
- A project can set a loudness target (`loudness`, e.g. −14 LUFS) that the export applies.
- A map of the Mediterranean as a scene (`map`): coastlines and borders from Natural Earth (public domain) drawn in the look's colours; seas, countries, islands, cities and straits by their Greek names appear on their spoken words; a route draws itself from place to place; the camera starts wide and moves in. Fonts travel inside the graphic, so it looks the same in the app and in the export.
- The whole fish stays in the frame, tail included: a photo that would reach an edge (with its swimming, tilt and shadow) is made a little smaller in place, and a Short's fish is 900 px wide instead of 960.
- A seabed under the water (`seabed`): sand, rocks, a Posidonia meadow or bushy algae whose blades sway; a Posidonia meadow gives off tiny oxygen bubbles from the tips of its blades.
- Better bubbles in the ocean look: each has a bright rim and a glint, wobbles as it rises (big ones rise faster) and fades out before the surface, and thin trails of tiny bubbles rise among them.
- Drawn pieces in stories, as in the fish videos (`make_story` scenes): cards with a big number and a line under it that rise in on a word (`panels`, their texts editable, the card one group), with a thermometer, a clock ring, the IUCN Red List scale or the months of the year inside; and on their own (`draw`): those gauges, a depth bar, a school of small fish that turns as one, the water surface seen from below, a person and a ruler for size, and free drawings written for one video (SVG or HTML that may animate itself). A scene can also have a darker `tint` (fading in on a word, for night) and the `surface`.
- `glows`: a glowing line along part of a photo (a venom spine, the lateral line) that breathes gently and follows the photo as it swims; drag and resize it like a ring.
- `check_voice` (MCP): hears the narration the way the fish videos are checked — statements whose pitch goes up at the end, pauses where the text has no punctuation, punctuation read straight through, clicks or breaths after the voice stops, sentences louder or quieter than the rest, and the pace.

**Export**
- `export_video` takes a folder as `output`: the file is named after the project ("The harbour – Short.mp4"), and a file already there is never replaced ("… (2).mp4").
- New quality "4K": the frames are drawn at 2160 px on the short side (2160×3840 for a Short, 3840×2160 for YouTube), so text and graphics are sharp, not enlarged afterwards.
- Faster: the next frame is drawn while the encoder takes the previous one (simple videos export about a quarter faster). On machines with 12 or more cores, long videos are drawn in parts by several processes at once and joined without encoding again (`workers` in the export job); the frame-accuracy test checks both ways.
- A motion graphic that started before the page had its size (the first frames of an export) is started again once it has one: the first scene of an export no longer misses its light rays, specks and bubbles.

**Fixes**
- An export whose starting program was closed midway (for example Claude's session) no longer shows "rendering" forever; its status says it stopped, so it can be started again.

## 0.2.0

**Updates**
- Montaz can check GitHub Releases for a new version (at start and every 6 hours). It asks once before checking at all; Settings → Updates has the switch and a "Check now" button.
- Windows installer builds update in place: "Download and install", then "Restart to update". No uninstall, projects and settings kept; the download is checked against the SHA-512 in the release before it runs. Portable zip and macOS builds open the download page instead.

**Project files**
- File menu: New, Open project file, Open project folder, Save (Ctrl+S, keeps a named version), Save a copy as `.montaz` (with or without media), subtitles in and out, Show project folder, keyboard shortcuts.
- `.montaz` files open as new projects; double-clicking one in Explorer/Finder opens it in Montaz.
- The projects folder can be changed in Settings; the home screen shows where projects are kept.

**Captions and subtitles**
- New caption styles: boxed, pop, reveal, neon, subtitle. Highlight as a colour or a box; optional word pop; shadow and box options.
- Double-click a caption line to correct its words; the timing is kept.
- Export SRT, WebVTT and plain text; import SRT/VTT as editable clips on a Subtitles track; optional `.srt` next to the exported video.

**Editing**
- Shortcuts: K / L, Ctrl+B, Ctrl+D, Ctrl+A, Ctrl+O, Ctrl+E, Ctrl+Shift+S, `?`.

**Claude (MCP)**
- New tools: `rewrite_transcript`, `export_subtitles`, `import_subtitles`, `save_project_file`, `open_project_file`, `duplicate_clips`. `set_captions` knows the new styles and options; `export_video` can write an `.srt`.

**Security**
- Motion graphics cannot make network requests; the local server needs the token in a header for any change, compares it in constant time and sends no Referer; project and job ids cannot be paths; exports and subtitles write only their own file types.
- Electron: permissions refused, navigation away from the app blocked, only media files and folders opened with the system.
- Build tools: `tar` and `minimatch` forced to fixed versions; Dependabot and an audit step in CI.

**Community**
- New README, user guide (English and Greek), roadmap, contributing guide, code of conduct, security policy, issue and pull request templates.

## 0.1.0

First release: timeline editor with captions, titles, motion graphics, ElevenLabs voice/sound/music, frame-exact MP4 export, and 26 MCP tools for Claude.
