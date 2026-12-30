<p align="center"><img src="build/icon.png" width="96" alt="Montaz icon"></p>

<h1 align="center">Montaz</h1>

<p align="center"><b>The open-source video editor that Claude or ChatGPT can drive, and you can still edit by hand.</b><br>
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

You choose what kind of video you want and give a folder. Claude (or ChatGPT) looks at all your footage, chooses the moments, cuts them, matches the colours, adds titles, captions, motion graphics and music, records a voiceover with ElevenLabs if you want one, checks the result and exports an MP4. You watch every change appear live in the app, and you can take over at any moment: drag clips, trim, retype a caption, change a colour, without waiting for the AI.

- **Ready commands for each kind of video**: hunting, fishing, family, trip, celebration, sport, talking to camera, narrated short, photographs, advert. Montaz tells the AI how such a video is made, so you do not explain it every time. What *you* always like in them is kept on your computer only.
- **A whole folder looked at in one step**: every recording in picture sheets, with its date, length and camera, and which ones are dark, shaky, silent or copies.
- **The AI edits through MCP**: nearly 60 tools for cutting, titles, captions, subtitle files, graphics, colours, slow motion, voice, music, background noise, whole videos from a story, translation, checks, project files and export. Only the main ones are listed in full (the rest are one call away), so each message stays small. It *sees* the footage and its own result before it says it is done.
- **A whole video in one step**: give a narration (or a script), its subtitles and a few pictures, and get a finished Short or YouTube video in scenes: background, pictures that move gently, labels that appear on the spoken word, rings, cards, a map, a closing card. Every piece is an ordinary clip you can drag afterwards.
- **The same video in another language**: the AI translates it, ElevenLabs reads it again with the same voice, and a new project gets the same scenes on the new words.
- **You edit by hand** in a normal timeline: split, trim, move, duplicate, keyboard shortcuts, undo. Every change, yours or the AI's, is a version you can go back to.
- **Captions and subtitles**: word-by-word captions in 10 styles (highlight, box, pop, reveal, karaoke, classic subtitles…), corrected by double-clicking a line; **SRT / WebVTT / text** export, and SRT import as editable subtitles.
- **ElevenLabs** with your own key: voiceover with word timings, transcription, sound effects, music.
- **Free transcription on your computer** (whisper.cpp): captions without any key, and the sound never leaves the computer.
- **Your files, on your computer**: projects are plain folders; **File → Save a copy as…** packs one into a single `.montaz` file you can back up, email or open on another computer. No account, no telemetry, no cloud ([privacy](PRIVACY.md)).

<p align="center"><img src="docs/img/editor.jpg" width="820" alt="The Montaz editor with the same film open: media, preview, the settings of the selected graphic, and the timeline with titles, graphics, video and narration"><br><sub>The same film in the editor: every title, label and shot is an ordinary clip you can move, trim or rewrite.</sub></p>

## What is new

- **Ready graphics** (next version): name labels, titles, an end card, a counter, charts, a map with your route, arrows, film grain. One click, and you write the words.
- **New video with AI**: choose the kind, drop the folder, press *Open in Claude* or *Open in ChatGPT*.
- **ChatGPT** can drive Montaz too, with the same tools.
- **Computer** says what your computer has and how long an export will take on it, before you start.
- **Exports of footage are four to seven times faster**, with the right colours in every player, and files of any size are imported at once.
- Since 0.8: colour correction and matching, speed ramps and smooth slow motion, shake and grain repaired, zooms that follow the action, gunshots and beats found and marked.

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

## Connect Claude or ChatGPT

In Montaz press **Connect AI**, choose the app and press its button. It opens in your Montaz folder (`~/Montaz`), where Montaz has put the connection and the ready commands. The first time the app asks whether you trust the folder and the `montaz` connection: say yes. Then just ask:

> Make a 30-second vertical video about the dusky grouper from the clips in `D:\Footage\grouper`. Greek narration, captions, a title at the start, calm music.

| App | What you need | Ready commands |
|---|---|---|
| **Claude** | the Claude desktop app (Code tab), or Claude Code in the terminal | type `/` and choose `hunting`, `family`, `travel`… |
| **ChatGPT** | the ChatGPT app for Windows or Mac; the website and the phone cannot reach programs on your computer | type `@` and choose `hunting-video`, `family-video`… |
| Another app with MCP | Cursor, VS Code, Gemini CLI… | the setting is under **Connect AI → Another app** |

The **Connect AI** button turns into a green dot with the app's name while it is working with Montaz.

Easier still: **New video with AI** on the home screen writes the request for you.

### Things to ask

| You want | Say something like |
|---|---|
| A short from a script | *Make a 40-second vertical video from this script: … Use the photos in `D:\Photos\product`. Female voice, calm, captions, my logo at the end.* |
| An ad | *A 15-second 9:16 ad for our new coffee blend: three photos from `D:\Shop\coffee`, one line of text per photo, price at the end, upbeat music.* |
| Clean up a recording | *Remove the silences and my mistakes from `talk.mp4`, add captions in the highlight style.* |
| Another format | *Make a 16:9 version of this project for YouTube and a 1:1 for Instagram.* |
| A film from a folder | *Make a hunting video from `D:\Season`. Up to five minutes, for us only.* |
| The AI's memory | *From now on, no loud music in family videos.* |
| Another language | *Make this video in English too, same voice.* (It tells you how many ElevenLabs characters it needs first.) |
| Subtitles | *Export the subtitles as SRT* · *Import `subs.srt` and burn it in.* |
| A check | *Look at the frames at the end of every sentence and fix anything that overlaps.* |
| Undo | *Go back to the version before the music.* |

To use Montaz from every folder, or in Claude's chat, open **Connect AI → By hand**: it shows the exact command or setting for your computer (the installed app needs no Node.js).

Montaz does not have to be open for the AI to work: a project is a file, not app memory. If it is open, you watch the changes live, and each one appears in **History** marked *AI*.

What the AI knows about each kind of video lives in [`shared/kinds.js`](shared/kinds.js), and how it edits in [`.claude/skills/montaz-editor/SKILL.md`](.claude/skills/montaz-editor/SKILL.md). Your own style belongs in *What I always like in these videos* (New video with AI): it stays on your computer.

## Connect ElevenLabs

1. At [elevenlabs.io](https://elevenlabs.io) → Developers → API Keys, create a key.
2. In Montaz open **Settings** and paste it.

The key stays in `~/.montaz/config.json` on your computer and is never shown to an AI app or written into a project. You can also set `ELEVENLABS_API_KEY`. Montaz works without ElevenLabs too: transcribe on your computer for free, import your own audio, import SRT subtitles, or let Claude use its own ElevenLabs connector.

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
| Motion graphics | 20 ready ones (labels, titles, counter, charts, route map, arrows, film grain…) with fields for words and colours; HTML/CSS written by the AI (or you), and Lottie animations (.json, .lottie); scrubbed in sync with the timeline, sandboxed |
| Whole videos | A story in scenes from a narration, subtitles and pictures; looks you can save (your brand, colours, closing card); a map, cards, gauges, ready drawings |
| Languages | The same video again in another language, with the same voice |
| Checks | The timeline (empty moments, the same shot twice, cut sentences, soft or jerky pictures, texts too short to read), layout (texts out of frame, overlaps), voice (cuts, question-like endings, clicks, loudness), stills per shot or sentence |
| Sound | ElevenLabs voice, effects and music; volume, fades, speed |
| Projects | Autosave; History with every version; `.montaz` files to save, send and open; double-click a `.montaz` file to open it |
| Updates | Settings → Updates: download and install the new version in place (Windows installer) |
| Your computer | What it has, how busy it is, how long an export takes on it and whether there is room |
| Export | Frame-exact MP4 (H.264 + AAC), draft/standard/high/4K (drawn at 4K), from the original recordings |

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

The project model and every timeline operation are pure functions in `shared/`, used by the UI, the local server and the MCP server alike. Layout, commands, tests and the things that are easy to get wrong: [docs/DEVELOPING.md](docs/DEVELOPING.md). Installers: `npm run dist:win` / `npm run dist:mac`, or Actions → CI → Run workflow.

The exporter renders the same React stage as the preview in an offscreen window and verifies every captured frame, so what you see is what you get. FFmpeg is a separate program under its own licence ([third-party notices](THIRD-PARTY-NOTICES.md)). Lottie animations are drawn by [lottie-web](https://github.com/airbnb/lottie-web) (MIT); free transcription runs [whisper.cpp](https://github.com/ggml-org/whisper.cpp) (MIT) with OpenAI's Whisper model (MIT), downloaded the first time you use it. The Mediterranean map is drawn from [Natural Earth](https://www.naturalearthdata.com/) data (public domain).

---

## Ελληνικά

Το Montaz είναι δωρεάν video editor ανοιχτού κώδικα για Windows και Mac. Εσύ διαλέγεις τι βίντεο θέλεις και δίνεις έναν φάκελο. Το Claude (ή το ChatGPT) κοιτάζει όλα τα πλάνα, διαλέγει τις στιγμές, τις κόβει, ταιριάζει τα χρώματα, βάζει τίτλους, υπότιτλους, γραφικά και μουσική, ηχογραφεί αφήγηση με το ElevenLabs αν τη θέλεις, ελέγχει το αποτέλεσμα και εξάγει MP4. Βλέπεις κάθε αλλαγή ζωντανά και συνεχίζεις με το χέρι όποτε θέλεις, χωρίς να περιμένεις το AI.

**Κατέβασμα:** από τα [Releases](https://github.com/TeraBurn/montaz/releases). Στα Windows το `Montaz-Setup-…-x64.exe` (διπλό κλικ, χωρίς δικαιώματα διαχειριστή) ή το zip χωρίς εγκατάσταση. Στο Mac το `.dmg` (Apple Silicon). Επειδή η έκδοση για Windows δεν έχει ακόμη ψηφιακή υπογραφή, τα Windows δείχνουν μπλε προειδοποίηση: «Περισσότερες πληροφορίες» → «Εκτέλεση οπωσδήποτε». Στο Mac ανοίγει κανονικά: από την 0.5.2 είναι υπογεγραμμένο και ελεγμένο από την Apple.

**Τι νέο υπάρχει:**
- **Έτοιμα γραφικά** (στην επόμενη έκδοση): ταμπέλες, τίτλοι, κάρτα τέλους, μετρητής, γραφήματα, χάρτης με τη διαδρομή σου, βέλη, κόκκος φιλμ. Ένα κλικ, και γράφεις τα λόγια σου.
- **Νέο βίντεο με AI:** διαλέγεις το είδος (κυνήγι, ψάρεμα, οικογένεια, ταξίδι, γιορτή, σπορ, ομιλία στην κάμερα, Short με αφήγηση, φωτογραφίες, διαφήμιση), ρίχνεις τον φάκελο και πατάς *Άνοιγμα στο Claude* ή *Άνοιγμα στο ChatGPT*. Το Montaz εξηγεί στο AI πώς φτιάχνεται τέτοιο βίντεο, οπότε δεν το γράφεις κάθε φορά. Όσα σου αρέσουν πάντα τα γράφεις μία φορά, και μένουν μόνο στον υπολογιστή σου.
- **Και με ChatGPT:** δουλεύει με την εφαρμογή του ChatGPT για υπολογιστή, με τα ίδια εργαλεία.
- **Όλος ο φάκελος με μία κίνηση:** το AI βλέπει όλα τα πλάνα σε φύλλα με εικόνες, με ημερομηνία, διάρκεια και κάμερα, και ποια είναι σκοτεινά, κουνημένα, χωρίς ήχο ή διπλά.
- **Υπολογιστής:** τι έχει ο υπολογιστής σου και πόση ώρα θα πάρει η εξαγωγή, πριν ξεκινήσεις.
- **Εξαγωγή τέσσερις έως επτά φορές πιο γρήγορη** για βίντεο από πλάνα, με σωστά χρώματα. Τα αρχεία μπαίνουν αμέσως, όσο μεγάλα κι αν είναι.
- **Ολόκληρο βίντεο με ένα αίτημα:** από αφήγηση, υπότιτλους και φωτογραφίες βγαίνει έτοιμο Short ή βίντεο YouTube σε σκηνές, με ετικέτες που εμφανίζονται πάνω στη λέξη, κύκλους, κάρτες, χάρτη και κάρτα τέλους. Όλα μένουν κανονικά κλιπ που τα αλλάζεις με το χέρι.
- **Το ίδιο βίντεο σε άλλη γλώσσα:** το AI μεταφράζει, το ElevenLabs το διαβάζει με την ίδια φωνή, και φτιάχνεται νέο project με τις ίδιες σκηνές.
- **Έλεγχοι πριν ανεβάσεις:** διάταξη (κείμενα εκτός κάδρου ή το ένα πάνω στο άλλο), φωνή (κοψίματα, προτάσεις που ακούγονται σαν ερώτηση), καρέ στο τέλος κάθε πρότασης.
- **Ποιος είναι συνδεδεμένος:** πράσινη κουκκίδα με το όνομα της εφαρμογής· στις Ρυθμίσεις φαίνεται αν δουλεύει το κλειδί ElevenLabs και πόσοι χαρακτήρες μένουν.
- **Ενημερώσεις μέσα από την εφαρμογή** (Ρυθμίσεις → Ενημερώσεις) και εξαγωγή σε πραγματικό 4K.
- **Θόρυβος από πίσω:** διάλεξε ένα κλιπ με ήχο και πάτα *Έλεγχος θορύβου*. Σου λέει τι ακούγεται πίσω από τη φωνή (βουητό ρεύματος, σφύριγμα, ανεμιστήρας, αέρας, τριξίματα) και με ένα κλικ το καθαρίζει. Το αρχικό μένει: *Χωρίς καθαρισμό* το φέρνει πίσω.

**Τι να ζητήσεις:** «Φτιάξε μου ένα βίντεο κυνηγιού από τον φάκελο…, έως πέντε λεπτά», «Φτιάξε ένα κάθετο βίντεο 40 δευτερολέπτων από αυτό το κείμενο, με τις φωτογραφίες του φακέλου…», «Βγάλε τις παύσεις και τα λάθη από το talk.mp4 και βάλε υπότιτλους», «Κάν' το και στα αγγλικά με την ίδια φωνή», «Φτιάξε και εκδοχή 16:9 για το YouTube», «Γύρνα στην έκδοση πριν τη μουσική».

**Υπάρχουν επίσης:**
- **Αρχείο → Αποθήκευση αντιγράφου ως…** φτιάχνει ένα αρχείο `.montaz` με όλο το project (και τα βίντεο). Το στέλνεις, το κρατάς backup, το ανοίγεις σε άλλον υπολογιστή με **Αρχείο → Άνοιγμα** ή με διπλό κλικ.
- Τα projects αποθηκεύονται **αυτόματα** στον φάκελο `~/Montaz` (αλλάζει από τις Ρυθμίσεις). Το **Ctrl+S** κρατά και μια έκδοση στο Ιστορικό.
- **Υπότιτλοι**: 10 στυλ, διόρθωση λέξεων με διπλό κλικ στη γραμμή, εξαγωγή **SRT / VTT / κειμένου**, εισαγωγή SRT ως υπότιτλους που διορθώνονται με το χέρι, και `.srt` δίπλα σε κάθε εξαγωγή βίντεο αν το θέλεις.
- **Συντομεύσεις** όπως στους μεγάλους editors: Space/K, L, Ctrl+B, Ctrl+D, Ctrl+A, Ctrl+S, Ctrl+O, Ctrl+E, `?` για τη λίστα.

**Οδηγός:** [docs/el/ODIGOS.md](docs/el/ODIGOS.md). **Σύνδεση με το Claude ή το ChatGPT:** στην εφαρμογή, κουμπί **Σύνδεση με AI**. **ElevenLabs:** το κλειδί μπαίνει στις Ρυθμίσεις. **Κοινότητα:** ερωτήσεις και ιδέες στις [Discussions](https://github.com/TeraBurn/montaz/discussions), προβλήματα στα [Issues](https://github.com/TeraBurn/montaz/issues). Καλοδεχούμενα και ελληνικά.

---

## Code signing policy

*Status: the macOS app is signed and notarized since 0.5.2. The Windows builds are unsigned; there is no certificate for Windows yet.*

- Committers and reviewers: [TeraBurn](https://github.com/TeraBurn)
- Approvers: [TeraBurn](https://github.com/TeraBurn)

On macOS the app is signed with the maintainer's Apple Developer ID and notarized by Apple in the same CI workflow, which also checks the result (`codesign`, `spctl`, `stapler`) before a release is drafted.

On Windows, only the project's own files (`Montaz.exe` and the installer) will be signed. Third-party binaries that ship inside the package keep their upstream signatures or none: the Electron runtime libraries and FFmpeg (`ffmpeg-static`). Release builds are produced only by the [CI workflow](.github/workflows/ci.yml) on GitHub-hosted runners, from a version tag.

Privacy policy: [PRIVACY.md](PRIVACY.md). This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it.
