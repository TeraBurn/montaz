<p align="center"><img src="build/icon.png" width="96" alt="Montaz icon"></p>

<h1 align="center">Montaz</h1>

<p align="center"><b>The open-source video editor that Claude can drive, and you can still edit by hand.</b><br>
Windows · macOS · MIT licence · <a href="#ελληνικά">Ελληνικά ↓</a></p>

<p align="center">
<a href="https://github.com/TeraBurn/montaz/releases"><b>Download</b></a> ·
<a href="docs/USER-GUIDE.md">User guide</a> ·
<a href="docs/ROADMAP.md">Roadmap</a> ·
<a href="CONTRIBUTING.md">Contribute</a> ·
<a href="https://github.com/TeraBurn/montaz/discussions">Discussions</a>
</p>

---

<p align="center"><a href="https://github.com/TeraBurn/montaz/raw/main/docs/img/demo.mp4"><img src="docs/img/demo.webp" width="820" alt="Event Horizon, a 24-second film made in Montaz: sunrise over a planet, a flight through a nebula, a black hole with labels that follow it, the fall towards it"></a><br><sub><b>Event Horizon</b>, made in Montaz by Claude: the shots, titles, counters, labels, captions and music are all code, no stock footage; the voice is ElevenLabs. <a href="https://github.com/TeraBurn/montaz/raw/main/docs/img/demo.mp4">Download it with sound</a> (MP4, 4 MB) · build it yourself with <code>npm run demo</code></sub></p>

You describe the video. Claude imports your footage, looks at it, writes and records a voiceover with ElevenLabs, cuts the picture to the narration, adds captions, titles, motion graphics and music, checks the rendered frames and exports an MP4. You watch every change appear live in the app, and you can take over at any moment: drag clips, trim, retype a caption, change a colour, without waiting for Claude.

- **Claude edits through MCP**: 44 tools for cutting, titles, captions, subtitle files, graphics, voice, music, background noise, whole videos from a story, translation, voice and layout checks, project files and export. Only the main ones are listed in full (the rest are one call away), so each message stays small. Claude *sees* the footage and its own result before it says it is done.
- **A whole video in one step**: give a narration (or a script), its subtitles and a few pictures, and get a finished Short or YouTube video in scenes: background, pictures that move gently, labels that appear on the spoken word, rings, cards, a map, a closing card. Every piece is an ordinary clip you can drag afterwards.
- **The same video in another language**: Claude translates it, ElevenLabs reads it again with the same voice, and a new project gets the same scenes on the new words.
- **You edit by hand** in a normal timeline: split, trim, move, duplicate, keyboard shortcuts, undo. Every change, yours or Claude's, is a version you can go back to.
- **Captions and subtitles**: word-by-word captions in 10 styles (highlight, box, pop, reveal, karaoke, classic subtitles…), corrected by double-clicking a line; **SRT / WebVTT / text** export, and SRT import as editable subtitles.
- **ElevenLabs** with your own key: voiceover with word timings, transcription, sound effects, music.
- **Free transcription on your computer** (whisper.cpp): captions without any key, and the sound never leaves the computer.
- **Your files, on your computer**: projects are plain folders; **File → Save a copy as…** packs one into a single `.montaz` file you can back up, email or open on another computer. No account, no telemetry, no cloud ([privacy](PRIVACY.md)).

<p align="center"><img src="docs/img/editor.jpg" width="820" alt="The Montaz editor with the same film open: media, preview, the settings of the selected graphic, and the timeline with titles, graphics, video and narration"><br><sub>The same film in the editor: every title, label and shot is an ordinary clip you can move, trim or rewrite.</sub></p>

## New in 0.3

- Whole videos from a story (`make_story`, `make_narrated_video`), with a built-in underwater look, a Mediterranean map, cards with gauges and ready drawings.
- The same video in another language with the same voice (`translate_story`).
- Checks before you publish: `check_layout` (texts out of frame or on top of each other), `check_voice` (sentences that sound like questions, cuts, clicks), stills at the end of every sentence.
- The app shows when Claude is connected and what it did last; Settings shows whether the ElevenLabs key works and how many characters are left.
- Easier hand editing: click what you see, drag and resize texts, photos and rings, one-click text styles.
- True 4K export, and updates from inside the app (Settings → Updates).

Everything: [CHANGELOG](CHANGELOG.md).

## Download and install

Get the latest version from **[Releases](https://github.com/TeraBurn/montaz/releases)**.

| System | File | How |
|---|---|---|
| Windows 10/11 (64-bit) | `Montaz-Setup-<version>-x64.exe` | Double-click. Installs for your user only, no admin rights. Uninstall from Settings → Apps; your projects stay. |
| Windows, no install | `Montaz-<version>-win-x64.zip` | Unzip to a folder **outside** Documents/Desktop/OneDrive (e.g. `C:\Users\<you>\Apps\Montaz`) and run `Montaz.exe`. |
| macOS (Apple Silicon, M1 and later) | `Montaz-<version>-mac-arm64.dmg` | Drag Montaz to Applications and open it. Signed and notarized by Apple since 0.5.2. |

The Windows builds are **not code-signed yet** (see [Code signing policy](#code-signing-policy)). Windows SmartScreen will say "Windows protected your PC": click **More info → Run anyway**. Some antivirus programs watch unsigned programs closely; see [Troubleshooting](docs/USER-GUIDE.md#troubleshooting).

### Run from source

You need [Node.js](https://nodejs.org) 20 or newer. FFmpeg comes with `npm install`.

```powershell
git clone https://github.com/TeraBurn/montaz.git
```

```powershell
cd montaz; npm install; npm start
```

`npm run demo` creates the film above as a project, so you see something at once (it draws the shots first; run `npm run build` before it).

## Connect Claude

**Claude Code** (the Claude desktop app's Code tab, or the terminal): open the Montaz folder. The `.mcp.json` file registers the `montaz` server; accept it once. Then just ask:

> Make a 30-second vertical video about the dusky grouper from the clips in `D:\Footage\grouper`. Greek narration, captions, a title at the start, calm music.

The **Connect Claude** button turns into a green dot and *Claude connected* while Claude is working with Montaz.

### Things to ask

| You want | Say something like |
|---|---|
| A short from a script | *Make a 40-second vertical video from this script: … Use the photos in `D:\Photos\product`. Female voice, calm, captions, my logo at the end.* |
| An ad | *A 15-second 9:16 ad for our new coffee blend: three photos from `D:\Shop\coffee`, one line of text per photo, price at the end, upbeat music.* |
| Clean up a recording | *Remove the silences and my mistakes from `talk.mp4`, add captions in the highlight style.* |
| Another format | *Make a 16:9 version of this project for YouTube and a 1:1 for Instagram.* |
| Another language | *Make this video in English too, same voice.* (Claude tells you how many ElevenLabs characters it needs first.) |
| Subtitles | *Export the subtitles as SRT* · *Import `subs.srt` and burn it in.* |
| A check | *Look at the frames at the end of every sentence and fix anything that overlaps.* |
| Undo | *Go back to the version before the music.* |

To use Montaz from any folder:

```powershell
claude mcp add montaz -s user -- node "C:\path\to\montaz\mcp\server.mjs"
```

**Claude Desktop chat and other MCP apps**: in Montaz press **Connect Claude**; it shows the exact configuration block, including the one for the installed app (no Node.js needed).

Montaz does not have to be open for Claude to work: a project is a file, not app memory. If it is open, you watch the changes live, and each one appears in **History** marked *AI*.

How Claude edits (recipes, style rules) lives in [`.claude/skills/montaz-editor/SKILL.md`](.claude/skills/montaz-editor/SKILL.md). Add your own house style there and Claude follows it every time.

## Connect ElevenLabs

1. At [elevenlabs.io](https://elevenlabs.io) → Developers → API Keys, create a key.
2. In Montaz open **Settings** and paste it.

The key stays in `~/.montaz/config.json` on your computer and is never shown to Claude or written into a project. You can also set `ELEVENLABS_API_KEY`. Montaz works without ElevenLabs too: transcribe on your computer for free, import your own audio, import SRT subtitles, or let Claude use its own ElevenLabs connector.

## What it can do

| | |
|---|---|
| Timeline | Video, audio, text and graphics tracks; drag, trim, split, ripple delete, duplicate, snapping, waveforms, zoom; transitions (crossfade, through black or white, push, wipe, zoom) |
| Footage | Colour correction, LUT files (`.cube`), matching the colours of many clips; speed ramps and smooth slow motion; zooms and moves through several points; shake, grain, haze and softness repaired in a copy; gunshots and the beats of music found and marked |
| Formats | 9:16, 16:9, 1:1, 4:5; switching re-frames automatically |
| Text | Titles, labels, lower thirds, entrance animations, fonts with full Greek support |
| Captions | From word-level transcripts (free on your computer with whisper.cpp, or ElevenLabs); follow every cut; 10 styles; edit a line by double-clicking it |
| Subtitle files | Export SRT, WebVTT, plain text; import SRT/VTT as editable clips; optional `.srt` next to every export |
| Clean-up | Remove silences, cut mistakes from the transcript; find and remove background noise (hum, hiss, fans, wind, clicks) in one click, or keep only the voice with ElevenLabs |
| Motion graphics | HTML/CSS written by Claude (or you), and Lottie animations (.json, .lottie); scrubbed in sync with the timeline, sandboxed |
| Whole videos | A story in scenes from a narration, subtitles and pictures; looks you can save (your brand, colours, closing card); a map, cards, gauges, ready drawings |
| Languages | The same video again in another language, with the same voice |
| Checks | Layout (texts out of frame, overlaps), voice (cuts, question-like endings, clicks, loudness), stills per sentence |
| Sound | ElevenLabs voice, effects and music; volume, fades, speed |
| Projects | Autosave; History with every version; `.montaz` files to save, send and open; double-click a `.montaz` file to open it |
| Updates | Settings → Updates: download and install the new version in place (Windows installer) |
| Export | Frame-exact MP4 (H.264 + AAC), draft/standard/high/4K (drawn at 4K) |

Full walkthrough: **[User guide](docs/USER-GUIDE.md)** · Greek: **[Οδηγός χρήσης](docs/el/ODIGOS.md)**.

## Community

Montaz is young and built in the open. Everyone is welcome: video makers, translators, designers and developers.

- **Questions, ideas, show what you made**: [Discussions](https://github.com/TeraBurn/montaz/discussions)
- **Bugs and feature requests**: [Issues](https://github.com/TeraBurn/montaz/issues/new/choose)
- **Contribute code, translations or caption styles**: [CONTRIBUTING.md](CONTRIBUTING.md)
- **Security problems**: privately, as described in [SECURITY.md](SECURITY.md)
- Be kind: [Code of conduct](CODE_OF_CONDUCT.md)

What is planned and where help is most welcome: [Roadmap](docs/ROADMAP.md).

## For developers

The project model and every timeline operation are pure functions in `shared/`, used by the UI, the local server and the MCP server alike. Layout, commands and the things that are easy to get wrong: [CLAUDE.md](CLAUDE.md). Tests: `npm test`, `node test/accuracy.mjs`, `node test/mcp.mjs`, `node test/files.mjs`, `node test/elevenlabs.mjs`. Installers: `npm run dist:win` / `npm run dist:mac`, or Actions → CI → Run workflow.

The exporter renders the same React stage as the preview in an offscreen window and verifies every captured frame, so what you see is what you get. FFmpeg is a separate program under its own licence ([third-party notices](THIRD-PARTY-NOTICES.md)). Lottie animations are drawn by [lottie-web](https://github.com/airbnb/lottie-web) (MIT); free transcription runs [whisper.cpp](https://github.com/ggml-org/whisper.cpp) (MIT) with OpenAI's Whisper model (MIT), downloaded the first time you use it. The Mediterranean map is drawn from [Natural Earth](https://www.naturalearthdata.com/) data (public domain).

---

## Ελληνικά

Το Montaz είναι δωρεάν video editor ανοιχτού κώδικα για Windows και Mac. Εσύ περιγράφεις το βίντεο και το Claude το στήνει: εισάγει τα πλάνα, τα κοιτάζει, γράφει και ηχογραφεί αφήγηση με το ElevenLabs, κόβει την εικόνα πάνω στην αφήγηση, βάζει υπότιτλους, τίτλους, γραφικά και μουσική, ελέγχει καρέ και εξάγει MP4. Εσύ βλέπεις κάθε αλλαγή ζωντανά και μπορείς να συνεχίσεις μόνος σου όποτε θέλεις, χωρίς να περιμένεις το Claude.

**Κατέβασμα:** από τα [Releases](https://github.com/TeraBurn/montaz/releases). Στα Windows το `Montaz-Setup-…-x64.exe` (διπλό κλικ, χωρίς δικαιώματα διαχειριστή) ή το zip χωρίς εγκατάσταση. Στο Mac το `.dmg` (Apple Silicon). Επειδή η έκδοση για Windows δεν έχει ακόμη ψηφιακή υπογραφή, τα Windows δείχνουν μπλε προειδοποίηση: «Περισσότερες πληροφορίες» → «Εκτέλεση οπωσδήποτε». Στο Mac ανοίγει κανονικά: από την 0.5.2 είναι υπογεγραμμένο και ελεγμένο από την Apple.

**Τι νέο υπάρχει στην 0.3:**
- **Ολόκληρο βίντεο με ένα αίτημα:** από αφήγηση, υπότιτλους και φωτογραφίες βγαίνει έτοιμο Short ή βίντεο YouTube σε σκηνές, με ετικέτες που εμφανίζονται πάνω στη λέξη, κύκλους, κάρτες, χάρτη και κάρτα τέλους. Όλα μένουν κανονικά κλιπ που τα αλλάζεις με το χέρι.
- **Το ίδιο βίντεο σε άλλη γλώσσα:** το Claude μεταφράζει, το ElevenLabs το διαβάζει με την ίδια φωνή, και φτιάχνεται νέο project με τις ίδιες σκηνές.
- **Έλεγχοι πριν ανεβάσεις:** διάταξη (κείμενα εκτός κάδρου ή το ένα πάνω στο άλλο), φωνή (κοψίματα, προτάσεις που ακούγονται σαν ερώτηση), καρέ στο τέλος κάθε πρότασης.
- **Ποιος είναι συνδεδεμένος:** πράσινη κουκκίδα όταν συνδεθεί το Claude· στις Ρυθμίσεις φαίνεται αν δουλεύει το κλειδί ElevenLabs και πόσοι χαρακτήρες μένουν.
- **Ενημερώσεις μέσα από την εφαρμογή** (Ρυθμίσεις → Ενημερώσεις) και εξαγωγή σε πραγματικό 4K.
- **Θόρυβος από πίσω:** διάλεξε ένα κλιπ με ήχο και πάτα *Έλεγχος θορύβου*. Σου λέει τι ακούγεται πίσω από τη φωνή (βουητό ρεύματος, σφύριγμα, ανεμιστήρας, αέρας, τριξίματα) και με ένα κλικ το καθαρίζει. Το αρχικό μένει: *Χωρίς καθαρισμό* το φέρνει πίσω.

**Τι να ζητήσεις από το Claude:** «Φτιάξε ένα κάθετο βίντεο 40 δευτερολέπτων από αυτό το κείμενο, με τις φωτογραφίες του φακέλου…», «Βγάλε τις παύσεις και τα λάθη από το talk.mp4 και βάλε υπότιτλους», «Κάν' το και στα αγγλικά με την ίδια φωνή», «Φτιάξε και εκδοχή 16:9 για το YouTube», «Γύρνα στην έκδοση πριν τη μουσική».

**Υπάρχουν επίσης:**
- **Αρχείο → Αποθήκευση αντιγράφου ως…** φτιάχνει ένα αρχείο `.montaz` με όλο το project (και τα βίντεο). Το στέλνεις, το κρατάς backup, το ανοίγεις σε άλλον υπολογιστή με **Αρχείο → Άνοιγμα** ή με διπλό κλικ.
- Τα projects αποθηκεύονται **αυτόματα** στον φάκελο `~/Montaz` (αλλάζει από τις Ρυθμίσεις). Το **Ctrl+S** κρατά και μια έκδοση στο Ιστορικό.
- **Υπότιτλοι**: 10 στυλ, διόρθωση λέξεων με διπλό κλικ στη γραμμή, εξαγωγή **SRT / VTT / κειμένου**, εισαγωγή SRT ως υπότιτλους που διορθώνονται με το χέρι, και `.srt` δίπλα σε κάθε εξαγωγή βίντεο αν το θέλεις.
- **Συντομεύσεις** όπως στους μεγάλους editors: Space/K, L, Ctrl+B, Ctrl+D, Ctrl+A, Ctrl+S, Ctrl+O, Ctrl+E, `?` για τη λίστα.

**Οδηγός:** [docs/el/ODIGOS.md](docs/el/ODIGOS.md). **Σύνδεση με το Claude και το ElevenLabs:** όπως παραπάνω· στην εφαρμογή το κουμπί **Σύνδεση με Claude** δείχνει τι χρειάζεται. **Κοινότητα:** ερωτήσεις και ιδέες στις [Discussions](https://github.com/TeraBurn/montaz/discussions), προβλήματα στα [Issues](https://github.com/TeraBurn/montaz/issues). Καλοδεχούμενα και ελληνικά.

---

## Code signing policy

*Status: the macOS app is signed and notarized since 0.5.2. The Windows builds are unsigned; there is no certificate for Windows yet.*

- Committers and reviewers: [TeraBurn](https://github.com/TeraBurn)
- Approvers: [TeraBurn](https://github.com/TeraBurn)

On macOS the app is signed with the maintainer's Apple Developer ID and notarized by Apple in the same CI workflow, which also checks the result (`codesign`, `spctl`, `stapler`) before a release is drafted.

On Windows, only the project's own files (`Montaz.exe` and the installer) will be signed. Third-party binaries that ship inside the package keep their upstream signatures or none: the Electron runtime libraries and FFmpeg (`ffmpeg-static`). Release builds are produced only by the [CI workflow](.github/workflows/ci.yml) on GitHub-hosted runners, from a version tag.

Privacy policy: [PRIVACY.md](PRIVACY.md). This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it.
