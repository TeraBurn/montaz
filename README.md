# Montaz

Ανοιχτού κώδικα video editor που τον χειρίζεται το Claude. Εσύ περιγράφεις τι θέλεις, το Claude στήνει το βίντεο, κι εσύ βλέπεις το αποτέλεσμα ζωντανά στην εφαρμογή και διορθώνεις ό,τι θέλεις με το χέρι.

*Open-source, AI-first video editor for Windows and macOS. English summary [below](#english).*

- **Windows και macOS** (Electron + React + FFmpeg). Άδεια MIT.
- **Το Claude κάνει το μοντάζ** μέσω MCP: 26 εργαλεία για κοψίματα, τίτλους, υπότιτλους, γραφικά, αφήγηση, μουσική, εξαγωγή.
- **ElevenLabs**: αφήγηση με χρονισμό ανά λέξη, μεταγραφή ομιλίας, ηχητικά εφέ και μουσική, με το δικό σου κλειδί.
- **Όλα τοπικά**: τα έργα είναι απλά αρχεία JSON στον υπολογιστή σου. Τίποτα δεν ανεβαίνει πουθενά, εκτός από τις κλήσεις στο ElevenLabs που ζητάς εσύ ([απόρρητο](PRIVACY.md)).

**Κατέβασμα:** [Releases](https://github.com/TeraBurn/montaz/releases): πρόγραμμα εγκατάστασης και zip για Windows, `.dmg` για Mac με Apple Silicon. Δες και την [πολιτική υπογραφής κώδικα (Code signing policy)](#code-signing-policy).

## Εγκατάσταση

Χρειάζεσαι [Node.js](https://nodejs.org) 20 ή νεότερο. Το FFmpeg κατεβαίνει μόνο του με το `npm install`.

```powershell
npm install
```

```powershell
npm start
```

Οι ίδιες εντολές ισχύουν σε Windows και Mac. Το `npm run demo` φτιάχνει ένα δοκιμαστικό έργο για να δεις αμέσως κάτι στην οθόνη.

### Πρόγραμμα εγκατάστασης

**Windows:** `npm run dist:win` φτιάχνει το `release/Montaz-Setup-<έκδοση>-x64.exe` (περίπου 150 MB, περιέχει και το FFmpeg). Με διπλό κλικ σε αυτό το Montaz μπαίνει στο μενού Έναρξη και στην επιφάνεια εργασίας, χωρίς να χρειάζεται Node.js. Δεν χρειάζεται δικαιώματα διαχειριστή. Το πρόγραμμα δεν έχει ψηφιακή υπογραφή, οπότε τα Windows δείχνουν μπλε προειδοποίηση: «Περισσότερες πληροφορίες» → «Εκτέλεση οπωσδήποτε». Η απεγκατάσταση γίνεται από τις Ρυθμίσεις → Εφαρμογές και κρατά τα έργα σου.

**Mac:** πάνω σε Mac, με Node.js: `npm install` και μετά `npm run dist:mac`. Βγαίνει `.dmg` για Mac με Apple Silicon (M1 και νεότερα). Για Mac με Intel χρειάζεται χτίσιμο σε Intel Mac, γιατί το FFmpeg που μπαίνει στο πακέτο είναι αυτό του υπολογιστή που το χτίζει. Χωρίς δικό σου Mac: στο GitHub, Actions → CI → «Run workflow» χτίζει Windows και Mac και τα δίνει για κατέβασμα. Την πρώτη φορά: δεξί κλικ στο Montaz → «Άνοιγμα», γιατί δεν είναι υπογεγραμμένο.

Τα έργα (`~/Montaz`) και οι ρυθμίσεις (`~/.montaz`) δεν είναι μέσα στο πρόγραμμα, οπότε μια νέα έκδοση ή η απεγκατάσταση δεν τα αγγίζει. Το εικονίδιο σχεδιάζεται από το `npm run icon` (`build/icon.png`).

**Χωρίς εγκατάσταση (Windows):** το ίδιο `npm run dist:win` φτιάχνει και το `release/Montaz-<έκδοση>-win-x64.zip`. Το αποσυμπιέζεις σε έναν φάκελο εκτός Εγγράφων, Επιφάνειας εργασίας και OneDrive (π.χ. `C:\Users\<όνομα>\Apps\Montaz`) και ανοίγεις το `Montaz.exe`. Για να το σβήσεις, σβήνεις τον φάκελο. Δεν υπάρχει πρόγραμμα απεγκατάστασης, άρα ούτε τίποτα να μπλοκάρει το antivirus.

Το χτίσιμο γίνεται σε φάκελο εργασίας στο Temp (`scripts/dist.mjs`) και στο `release/` αντιγράφονται μόνο τα τελικά αρχεία. Εκεί μένει και η αποσυμπιεσμένη εφαρμογή για έλεγχο: `MONTAZ_TEST_APP=<φάκελος εργασίας>/win-unpacked/Montaz.exe node test/mcp.mjs` τρέχει τα εργαλεία του Claude και μια εξαγωγή μέσα από το πακέτο.

### Antivirus

Το Montaz δεν έχει ψηφιακή υπογραφή, και τα antivirus αντιμετωπίζουν με καχυποψία ό,τι δεν είναι υπογεγραμμένο. Με το Trend Micro παρατηρήθηκαν τα εξής:

- **Folder Shield** (προστασία από ransomware): δεν αφήνει άγνωστα προγράμματα να γράφουν στα Έγγραφα, στην Επιφάνεια εργασίας και στο OneDrive. Γι' αυτό το χτίσιμο γίνεται πλέον στο Temp. Οι εξαγωγές βίντεο πάνε στο `~/Montaz/exports`, που δεν προστατεύεται.
- **Παρακολούθηση συμπεριφοράς**: μπορεί να σταματήσει το `Uninstall Montaz.exe`, γιατί αντιγράφει τον εαυτό του στο Temp πριν σβήσει αρχεία, όπως κάνουν όλα τα προγράμματα απεγκατάστασης NSIS. Αν εμφανιστεί ειδοποίηση, επίλεξε να το επιτρέψεις, ή χρησιμοποίησε το zip.
- Τίποτα από το Montaz δεν μπήκε σε καραντίνα.

Η πραγματική λύση είναι η ψηφιακή υπογραφή με πιστοποιητικό. Δωρεάν πιστοποιητικό δίνει το [SignPath Foundation](https://signpath.org) σε έργα ανοιχτού κώδικα, και η αίτηση του Montaz ετοιμάζεται (δες [Code signing policy](#code-signing-policy)). Αν οριστούν οι μεταβλητές `CSC_LINK` / `CSC_KEY_PASSWORD`, το electron-builder υπογράφει αυτόματα. Μέχρι τότε μπορείς να στείλεις το αρχείο στη Trend Micro ως ψευδή συναγερμό, για να το προσθέσει στη λίστα με τα αξιόπιστα.

## Σύνδεση με το Claude

**Claude Code (εφαρμογή desktop, καρτέλα Code, ή τερματικό).** Άνοιξε αυτόν τον φάκελο. Το αρχείο `.mcp.json` δηλώνει τον server `montaz` και το Claude θα σου ζητήσει μία φορά να τον εγκρίνεις. Μετά γράφεις απλώς τι θέλεις:

> Φτιάξε ένα κάθετο βίντεο 30 δευτερολέπτων για τον ροφό από τα πλάνα στον φάκελο `D:\Footage\rofos`. Αφήγηση στα ελληνικά, υπότιτλοι, τίτλος στην αρχή, απαλή μουσική.

Για να είναι διαθέσιμο το Montaz από οποιονδήποτε φάκελο:

```powershell
claude mcp add montaz -s user -- node "C:\διαδρομή\προς\Montaz\mcp\server.mjs"
```

**Claude Desktop (απλή συνομιλία).** Στην εφαρμογή Montaz πάτα **Σύνδεση με Claude**: δείχνει το ακριβές κομμάτι που μπαίνει στο `claude_desktop_config.json`.

Η εφαρμογή Montaz δεν χρειάζεται να είναι ανοιχτή για να δουλέψει το Claude. Αν είναι ανοιχτή, κάθε αλλαγή εμφανίζεται αμέσως, και στο **Ιστορικό** φαίνεται ως έκδοση με σήμανση AI, ώστε να γυρίσεις πίσω με ένα κλικ.

Το πώς μοντάρει το Claude (συνταγές, κανόνες στυλ) περιγράφεται στο `.claude/skills/montaz-editor/SKILL.md`. Εκεί γράφεις και το δικό σου στυλ, για να το ακολουθεί κάθε φορά.

## Σύνδεση με το ElevenLabs

1. Στο [elevenlabs.io](https://elevenlabs.io) → Developers → API Keys φτιάξε ένα κλειδί.
2. Στο Montaz άνοιξε τις **Ρυθμίσεις** και επικόλλησέ το.

Το κλειδί αποθηκεύεται μόνο στον υπολογιστή σου, στο `~/.montaz/config.json`, και δεν εμφανίζεται ποτέ στο Claude ούτε σε αρχείο του έργου. Εναλλακτικά όρισε τη μεταβλητή περιβάλλοντος `ELEVENLABS_API_KEY`.

Τι χρησιμοποιείται: Text to Speech με χρονισμό (αφήγηση και υπότιτλοι χωρίς δεύτερο βήμα), Scribe (μεταγραφή ηχογραφήσεων), Sound Effects και Music. Η αφήγηση και η μουσική ξοδεύουν μονάδες από τον λογαριασμό σου· το Claude έχει οδηγία να μην επαναλαμβάνει την ίδια παραγωγή και να ρωτά πριν από μεγάλες.

## Τι κάνει

| | |
|---|---|
| Timeline | Κομμάτια βίντεο και ήχου, σύρσιμο, κόψιμο, trim, μαγνήτης, αναίρεση, κυματομορφές |
| Μορφές | 9:16, 16:9, 1:1, 4:5· αλλαγή μορφής με αυτόματο ξανακαδράρισμα |
| Κείμενο | Τίτλοι, ετικέτες, lower thirds, κίνηση εισόδου, ελληνικές γραμματοσειρές |
| Υπότιτλοι | Από τη μεταγραφή ανά λέξη, ακολουθούν μόνοι τους τα κοψίματα· 5 στυλ |
| Καθάρισμα | Αφαίρεση παύσεων, κόψιμο λαθών με βάση το κείμενο |
| Motion graphics | HTML/CSS που γράφει το Claude, συγχρονισμένα με τον χρόνο του βίντεο |
| Ήχος | Αφήγηση, εφέ, μουσική από ElevenLabs· ένταση, fade, ταχύτητα |
| Εξαγωγή | MP4 (H.264 + AAC) με ακρίβεια καρέ· το Claude βλέπει καρέ πριν εξαγάγει |
| Εκδόσεις | Κάθε αλλαγή του Claude είναι έκδοση που επαναφέρεται |

## Σε σύγκριση με το Borumi

Το [Borumi](https://borumi.com) είναι εμπορικό, κλειστού κώδικα πρόγραμμα με την ίδια ιδέα: editor που το Claude χειρίζεται μέσω MCP. Το Montaz ακολουθεί την ίδια ροή και διαφέρει στα εξής:

- Είναι δωρεάν και ανοιχτού κώδικα.
- Το Claude δουλεύει και με την εφαρμογή κλειστή, γιατί το έργο είναι αρχείο και όχι μνήμη της εφαρμογής.
- Το Claude **βλέπει** το υλικό (φύλλα καρέ) και το αποτέλεσμα (`render_frames`) πριν πει ότι τελείωσε.
- Έχει ενσωματωμένο ElevenLabs: σενάριο → αφήγηση → υπότιτλοι σε ένα βήμα.
- Το περιβάλλον είναι και στα ελληνικά.

Τι έχει το Borumi και λείπει ακόμη εδώ: εγγραφή οθόνης και κάμερας μέσα στην εφαρμογή, σκηνές και takes με σενάριο, έτοιμα layouts οθόνης-κάμερας και αυτόματα zoom.

## Όρια και επόμενα βήματα

- Η εξαγωγή γίνεται με περίπου 8–15 καρέ το δευτερόλεπτο σε 1080×1920: ένα λεπτό βίντεο θέλει 2–4 λεπτά.
- Μεταγραφή χωρίς ElevenLabs (τοπικό Whisper) δεν υπάρχει ακόμη.
- Δεν υπάρχουν ακόμη μεταβάσεις μεταξύ πλάνων (crossfade), keyframes πέρα από αρχή-τέλος, ούτε διόρθωση χρώματος.
- Τα έργα βρίσκονται στο `~/Montaz`. Τα αρχικά αρχεία βίντεο δεν αντιγράφονται· αν τα μετακινήσεις, το έργο τα χάνει.

## Για όσους γράφουν κώδικα

Η δομή και οι εντολές περιγράφονται στο [CLAUDE.md](CLAUDE.md). Έλεγχοι: `npm test`, `node test/accuracy.mjs`, `node test/mcp.mjs`.

---

## English

Montaz is an open-source video editor that Claude drives through MCP. You describe the video; Claude imports the footage, looks at it, generates a voiceover with ElevenLabs, cuts the picture to the narration, adds captions, titles, motion graphics and music, checks rendered frames and exports an MP4. Every AI change is a restorable version, and the app shows it live.

```
npm install
npm start
```

- **Connect Claude Code**: open this folder (`.mcp.json` registers the `montaz` server), or `claude mcp add montaz -s user -- node /path/to/Montaz/mcp/server.mjs`. For Claude Desktop, the app's *Connect to Claude* dialog shows the config block.
- **Connect ElevenLabs**: paste an API key in *Settings* (stored in `~/.montaz/config.json`) or set `ELEVENLABS_API_KEY`.
- **Installers**: `npm run dist:win` → `release/Montaz-Setup-<version>-x64.exe` (per-user, no admin rights) and a portable `Montaz-<version>-win-x64.zip`; `npm run dist:mac` on a Mac → Apple Silicon `.dmg` (FFmpeg comes from the build machine, so Intel needs an Intel build); or Actions → CI → Run workflow builds both platforms on GitHub. Builds run in a temp work folder (`scripts/dist.mjs`) because ransomware guards (Trend Micro Folder Shield, Controlled folder access) block unsigned programs writing into Documents/Desktop/OneDrive. The builds are unsigned, so SmartScreen and antivirus behaviour monitors may warn; signing (`CSC_LINK`, e.g. a free SignPath Foundation certificate for open-source projects) is the real fix. Check a packaged build with `MONTAZ_TEST_APP=<path to Montaz.exe> node test/mcp.mjs`.
- **Layout, commands, tests**: see [CLAUDE.md](CLAUDE.md).

Projects are plain JSON in `~/Montaz`. The exporter renders the same React stage as the preview in an offscreen window and verifies every captured frame, so what you see is what you get. Licence: MIT (FFmpeg is a separate program under its own licence).

Downloads: [Releases](https://github.com/TeraBurn/montaz/releases) (Windows installer and portable zip, macOS Apple Silicon `.dmg`).

## Code signing policy

Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org)

*Status: the application to SignPath Foundation is in progress; releases published so far are unsigned.*

- Committers and reviewers: [TeraBurn](https://github.com/TeraBurn)
- Approvers: [TeraBurn](https://github.com/TeraBurn)

Only the project's own files (`Montaz.exe` and the installer) are signed. Third-party binaries that ship inside the package keep their upstream signatures or none: the Electron runtime libraries and FFmpeg (`ffmpeg-static`). Release builds are produced only by the [CI workflow](.github/workflows/ci.yml) on GitHub-hosted runners, from a version tag, and every signing request is approved by hand.

Privacy policy: [PRIVACY.md](PRIVACY.md). This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it.
