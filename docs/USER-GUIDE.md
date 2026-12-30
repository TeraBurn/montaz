# Montaz user guide

Greek version: [Οδηγός χρήσης](el/ODIGOS.md)

1. [The screen](#the-screen)
2. [Projects: where they are, saving, opening](#projects-where-they-are-saving-opening)
3. [Editing basics](#editing-basics)
4. [Keyboard shortcuts](#keyboard-shortcuts)
5. [Text and motion graphics](#text-and-motion-graphics)
6. [Captions](#captions)
7. [Subtitle files: SRT, WebVTT, text](#subtitle-files-srt-webvtt-text)
8. [Voice, sound effects and music](#voice-sound-effects-and-music)
9. [A new video with AI](#a-new-video-with-ai)
10. [Working together with Claude or ChatGPT](#working-together-with-claude-or-chatgpt)
11. [This computer](#this-computer)
12. [Export](#export)
13. [Troubleshooting](#troubleshooting)

## The screen

```
┌ File  Project name  ✓ Saved ────────────────────── Connect AI  ▣  ⚙  Export ┐
│ Media  │                                   │ Inspector                         │
│ Text   │           Preview                 │ (the selected clip, or the        │
│ Captions│                                  │  project when nothing is          │
│ Voice  │                                   │  selected)                        │
│ History│  ⏮ ▶ 0:12.40 / 0:31.00            │                                   │
├────────┴───────────────────────────────────┴───────────────────────────────────┤
│ Timeline: S1 Subtitles · V2 Overlays · V1 Video · A1 Voice · A2 Music          │
└────────────────────────────────────────────────────────────────────────────────┘
```

- **Left**: panels for media, text, captions, voice/sound, AI (ready requests to copy) and history.
- **Centre**: the preview. Click a picture, text or graphic to select it; drag it to move it (it snaps to the centre; hold Alt to stop snapping).
- **Right**: the inspector. With a clip selected: timing, volume, position, scale, rotation, fades, style. With nothing selected: the project's name, format, frame rate and background.
- **Bottom**: the timeline. The top track is the top layer. `V` tracks hold pictures, text and graphics; `A` tracks hold sound; `S1` holds imported subtitles.

## Projects: where they are, saving, opening

**Autosave.** Every change is saved within half a second; the header shows *✓ Saved*. There is no "unsaved work" to lose.

**Where.** Each project is a folder in your projects folder, by default `~/Montaz/projects` (on Windows `C:\Users\<you>\Montaz\projects`). Inside: `project.json` (the timeline), `media/` (imported or generated files) and `versions/` (history). Change the location in **Settings → Projects folder → Change…**. The home screen shows the folder and a **Show** button.

**Ctrl+S / File → Save** saves at once and keeps a named version in **History**, so you can come back to exactly this point.

**File → Save a copy as…** writes one `.montaz` file: the timeline, all media (also videos that were imported by reference from elsewhere) and the history. Use it to back up, to send a project to someone, or to move it to another computer. **Save a small copy (without media)** keeps the file tiny; it only works on the same computer, where the media still are.

**Opening.** **File → Open project file…** (or **Open file…** on the home screen, or double-click a `.montaz` file in Explorer/Finder) opens it as a **new** project. The file itself is never changed, so opening it twice gives two projects. **Open project folder…** does the same for a project folder copied from another computer.

**History** lists every version, yours and the AI's (*AI*). **Restore** goes back; the state you leave is kept as a version too, so a restore can be undone.

**Deleting** a project on the home screen moves its folder to `~/Montaz/trash`; nothing is erased.

## Editing basics

- **Import**: Media → *Import media*, or drag files onto the media panel. Videos are used where they are, not copied or converted, so files of any size go in at once. What the window cannot play by itself (some camcorder, ProRes, AVI or WMV files) gets a small copy for the preview in the background; exports always read your original.
- **Add to the timeline**: double-click a media item, click *Add to timeline*, or drag it onto a track.
- **Move**: drag a clip. It snaps to other clips' edges, the playhead and 0.
- **Trim**: drag a clip's left or right edge.
- **Split**: put the playhead where you want the cut and press **S** or **Ctrl+B**.
- **Delete**: **Delete** removes the selection and leaves a gap; **Shift+Delete** removes it and closes the gap (ripple).
- **Duplicate**: **Ctrl+D** puts a copy right after the original.
- **Select several**: Shift-click clips, or **Ctrl+A** for all.
- **Undo / redo**: **Ctrl+Z / Ctrl+Shift+Z**, or go back further in History.
- **Speed, volume, fades**: in the inspector.
- **Ken Burns motion** on pictures: inspector → Motion (zoom in/out, pan).
- **Transitions**: select the second of two clips that touch on the same track; inspector → *Transition*: crossfade, through black or white, push, wipe or zoom, and its length. The first clip keeps showing under it for that time; nothing moves on the timeline.
- **Format**: with nothing selected, change the format (9:16, 16:9, 1:1, 4:5); text sizes adapt.

## Keyboard shortcuts

Press **?** in the editor to see them. On a Mac use Cmd instead of Ctrl.

| Keys | Action |
|---|---|
| Space or K | Play / pause |
| L | Play |
| ← / → | One frame back / forward (Shift: one second) |
| Home / End | Start / end |
| S or Ctrl+B | Split at the playhead |
| Delete / Shift+Delete | Delete / delete and close the gap |
| Ctrl+D | Duplicate |
| Ctrl+A | Select all |
| Ctrl+Z / Ctrl+Shift+Z (or Ctrl+Y) | Undo / redo |
| Ctrl+S | Save (and keep a version) |
| Ctrl+Shift+S | Save a copy as `.montaz` |
| Ctrl+O | Open a project file |
| Ctrl+E | Export |
| Esc | Clear the selection |

## Text and motion graphics

**Text** panel: title, subtitle, label, lower third, serif. Each lands at the playhead on the overlay track. In the inspector: the words, font, size, weight, colour, outline, box, alignment, shadow, capitals and an entrance animation (fade, pop, slide up, typewriter).

**Ready graphics**: the *Graphics* panel has 20 that move by themselves: name labels, a place with a pin, titles, an end card, a counter, a bar chart, a countdown, a list, a map with a route, an arrow, a circle, an icon, film grain, a light leak, an old video camera, cinema bars, confetti. Point at one to see it move, click to put it at the playhead. Its words, colours, letters and size are in the inspector. How long it lasts is the length of the clip: it goes out by itself at the end.
- *Route on the map*: one stop in each line. When a place is not known, write its latitude and longitude after the name: `Hut 39.30, 21.75` (a right click in Google Maps shows them).
- *Bar chart*: one bar in each line, `Saturday: 14`.
- *Film grain*, *Video camera* and *Cinema bars* over a whole film make its export slower, because every picture has to be drawn.

**Your own motion graphics** are small HTML/CSS pages shown over the video and scrubbed with the timeline (*Graphics* → *Your own*). The AI writes them for you ("an animated label with the fish's Latin name"), or edit the HTML in the inspector. For safety they run in a sandbox: they can load fonts and pictures but cannot send anything anywhere.

**Lottie animations** (`.json` or `.lottie`, from LottieFiles or After Effects with Bodymovin) are imported like any file and play with the timeline. Inspector: speed, *Loop*, *Fit*, position and size. They run in the same sandbox as motion graphics, and code inside a Lottie file (expressions) is not run.

## Captions

Captions come from the **transcript** of the clips on the timeline. A voiceover made in Montaz already has one; for your own recordings press *Transcribe* in the Media or Captions panel. It runs free on your computer (Settings → Transcription; the first time it asks, then downloads about 580 MB, once) or with ElevenLabs, the most accurate, which uses credits. Captions follow every cut automatically.

In the **Captions** panel:
- **Show captions** on/off.
- **Style**: 10 ready looks. *bold*, *clean*, *karaoke*, *word* (one word at a time), *documentary*, *boxed* (spoken word on a coloured box), *pop* (spoken word grows), *reveal* (words appear as spoken), *neon*, *subtitle* (classic two-line film subtitles).
- **Mode**, **highlight as** colour or box, **pop**, font, position, size, words per line, colours, outline, box, shadow, capitals.
- **Correct the words**: the list at the bottom shows every caption line. Click a line to jump to it; **double-click** it to retype it (Enter to keep, Esc to cancel). The timing is kept.

## Subtitle files: SRT, WebVTT, text

- **Export**: Captions panel → **SRT**, **VTT** or **Text**, or **File → Export subtitles…**. SRT is what YouTube, Vimeo, Facebook and video players expect; WebVTT is for web pages; Text is the transcript as paragraphs. Lines are kept to about 42 characters, two lines at most, the usual subtitle standard.
- **With every export**: tick *Also save subtitles (.srt) next to the video* in the Export dialog.
- **Import**: **Import SRT** (or File → Import subtitles…) puts each subtitle on the **Subtitles** track (S1) as an ordinary text clip. Edit the words, move or stretch them like any clip, or restyle them in the inspector. Use it for subtitles made elsewhere or for a translation. If there is no transcript, exporting SRT gives back the (edited) Subtitles track.

Tip: to subtitle a video in another language, ask the AI: "Translate the captions to English and import them as subtitles." It writes the SRT and imports it with `import_subtitles`.

## Voice, sound effects and music

Needs an ElevenLabs key (Settings). **Voice** panel: pick a voice and model, type the text, *Generate voiceover*; it lands at the playhead with word timings, so captions work at once. *Sound effect or music*: describe it, choose the length, *Generate*. Music goes on A2 at low volume, effects on A3.

**Background noise.** Select a clip with sound; the inspector shows *Background noise*. *Check for noise* listens to the pauses between the words and tells you what is behind the voice (mains hum, hiss or a fan, wind and rumble, crackle and clicks) and how loud, and rings the cleaning it suggests. Click one to clean: *Clean voice* (light, for most recordings), *Hiss & fan*, *Mains hum*, *Crackle & clicks*, *Wind & rumble*, *Strong* (all of them, harder: listen afterwards, too much makes a voice sound watery), or *Voice only (ElevenLabs)*, which keeps nothing but the voice (music, people, street go too; about 1,000 credits a minute). Montaz makes a cleaned copy and switches the clip to it, so *Original* brings the recorded sound back at any time. Tick *Every clip on this track* to clean the whole voice track at once. Clipping (a voice recorded too loud) cannot be repaired this way.

## A new video with AI

**New video with AI** on the home screen writes the request for you:

1. **Choose the kind**: hunting, fishing, family, trip, celebration, sport and action, talking to camera, narrated short, from photographs, advert. Montaz tells the AI how such a video is made: what to look for, what to leave out, how fast it should go, what to do with the sound. *A kind of mine* adds your own.
2. **Drop the folder** with your footage. Montaz counts what is in it (videos, photos, how long). Nothing in the folder is changed.
3. Say **how long**, **what music**, **for whom** and **what shape**, and anything else in your own words. You may leave all of it as it is.
4. Press **Open in Claude** or **Open in ChatGPT**. The app opens with the message written; press send. The video appears in Montaz while it is being made.

**What I always like in these videos** keeps your own wishes for that kind ("up to ten minutes", "no loud music"). They are told to the AI every time and stay on this computer, in `~/.montaz/kinds`: they are not in your projects, and nobody else sees them. You can also just tell the AI "from now on…", and it keeps it there.

The same without the window: type `/hunting`, `/family`, `/travel`… in Claude Code, or `@` and `hunting-video`, `family-video`… in ChatGPT, then the folder.

## Working together with Claude or ChatGPT

- **Connecting.** Press **Connect AI**, choose the app, press its button. It opens in your Montaz folder, where Montaz has written the connection and the ready commands. The first time the app asks whether you trust the folder and the `montaz` connection: say yes. ChatGPT needs its app for computers; the website and the phone cannot reach programs on your computer.
- **Is it connected?** The button shows a green dot and the app's name while it is using Montaz; hover it for the last thing it did.
- The AI and you edit the **same project file**. When it changes something, the window updates and says *Updated by the AI*; the change is a version marked *AI* in History.
- You can keep editing while it works. If you both change the project at the same moment, the newer save wins and the other one stays in History.
- Good requests are specific about the goal and the style: length, format, tone, language, what to keep. The AI looks at your footage (picture sheets of the whole folder) and at its own result (rendered frames).
- What it reads through Montaz (pictures of your footage, transcripts) becomes part of your conversation with that app, under that app's privacy terms.

## Whole videos, other languages, checks

These are things you ask the AI for; the result is an ordinary project you can change by hand.

- **A whole video in one step.** Give a narration (or a script and an ElevenLabs key), its subtitles and a few pictures: *"Make a Short from the narration and photos in this folder."* You get scenes with a background, pictures that move gently, labels that appear on the spoken word, a title and a closing card. Your brand, colours and closing card can be saved as a *look* and used every time.
- **The same video in another language.** *"Make this video in English too, same voice."* It translates the sentences and the texts on screen, tells you how many ElevenLabs characters the new voice needs, and after your yes builds a new project next to the original (for example "My video (EN)").
- **Checks.** *"Check the video"* finds moments with nothing on the screen, the same shot twice, sentences cut in the middle, pictures enlarged too much, texts too short to read. *"Check the layout"* finds texts out of the frame, on top of each other or under the Shorts buttons. *"Check the voice"* finds cuts, clicks and statements that sound like questions. *"Show me the frame at the end of every sentence"* gives small sheets to look over before you export.
- **ElevenLabs.** **Settings** shows under the key whether it works and how many characters are left this month.

## This computer

**Computer**, beside *Settings*, shows what this computer has (processor, memory, graphics card, room on the disk), how busy it is now, and how long one finished minute takes to export on it. The first numbers come from a short measurement; after your first export they are learned from your own videos. *Measure again* repeats the measurement. The AI gets the same facts before it starts, so it does not begin work your computer has no time or room for.

## Export

**Export** (Ctrl+E): Draft (half size, fast), Standard, High or 4K. MP4 with H.264 video and AAC sound, exactly frame by frame as the preview, from your original recordings. The window says about how long it will take on this computer and how large the file will be; when there is not enough room on the disk it says so instead of starting. *Worth a look first* lists what looks like a mistake (an empty moment, a cut sentence, a picture enlarged too much): click one to go there, or just export. Exports go to the place you choose (by default `~/Montaz/exports`). When it is done: *Show in folder* or *Play video*.

## Updates

The first time it opens, Montaz asks whether it may look for new versions. If you say yes, it checks its [GitHub releases page](https://github.com/TeraBurn/montaz/releases) when it starts and every 6 hours. When there is one, a **New version** button appears in the top bar. It opens **Settings → Updates**:

- **Windows (installed with Montaz-Setup):** *Download and install*, then *Restart to update*. Montaz closes, installs the new version in the same place and opens again. No uninstall, and your projects, settings and ElevenLabs key are kept. If you do not restart, the update installs the next time you close Montaz.
- **Windows zip, macOS:** *Open the download page*. Download the new version and replace the old one (macOS: drag it to Applications again).

*Check now* asks GitHub straight away. You can switch automatic checks off; Montaz then never contacts GitHub by itself. The check sends nothing about you or your projects: it only reads the public release list. The downloaded installer is checked against the SHA-512 checksum published with the release, and is thrown away if it does not match.

## Troubleshooting

**"Windows protected your PC" (SmartScreen).** The Windows installer is not code-signed yet. Click *More info → Run anyway*. See the [code signing policy](../README.md#code-signing-policy).

**My antivirus blocks or deletes something.** Montaz for Windows is unsigned, so some antivirus programs are suspicious of it. Seen with Trend Micro: *Folder Shield* blocks unknown programs writing into Documents/Desktop/OneDrive (choose an export folder elsewhere, e.g. `~/Montaz/exports`, or allow Montaz), and *behaviour monitoring* can stop the uninstaller (allow it, or use the zip version, which needs no uninstaller). You can report a false positive to your antivirus vendor. Please do not switch your protection off.

**A video will not play smoothly / shows black.** When the window cannot play a file by itself, Montaz makes a small copy for the preview; a line under the picture says so until it is ready. The exported video does not depend on it. Very large files work better when they are on the internal drive, not a network share.

**"FILE MISSING" on a clip.** The original file was moved or renamed. Import it again from its new place, or open a `.montaz` copy that was saved with media.

**Captions do not show.** Turn on *Show captions* and make sure the clip has a transcript (a ✓ with a word count in the Media panel). Muted clips and the music track have no captions.

**Claude or ChatGPT cannot see Montaz.** In Montaz press **Connect AI** and the button of the app, and say yes when it asks about the folder and the `montaz` connection. In Claude Code, `/mcp` shows whether the connection is there. ChatGPT reads it only in a folder you trust, and only in its app for computers.

**The export is slow.** **Computer** says what to expect. On a computer with 8 cores a minute of 1080p takes about a minute when it is footage, one and a half with titles all the time, and longer when it is made of moving graphics; 4K takes about four times as long. Close other programs, and use *Draft* for a quick look.

**Something else.** Open an [issue](https://github.com/TeraBurn/montaz/issues/new/choose) with what you did, what you expected and what happened. **File → Save a small copy (without media)** gives a tiny `.montaz` file you can attach so we can see the project (it contains your timeline and transcripts, not your videos).
