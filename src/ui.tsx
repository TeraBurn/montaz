// Small shared pieces of the interface: translations, icons and form controls.
import { useEffect, useState, type ReactNode } from 'react';
import { useStore } from './store';

const el: Record<string, string> = {
  'New project': 'Νέο project',
  Projects: 'Projects',
  'No projects yet. Create your first one, or ask Claude to create it.': 'Δεν υπάρχουν projects ακόμα. Φτιάξε το πρώτο σου ή ζήτα από το Claude να το φτιάξει.',
  Open: 'Άνοιγμα',
  Duplicate: 'Αντίγραφο',
  Delete: 'Διαγραφή',
  Settings: 'Ρυθμίσεις',
  'Connect Claude': 'Σύνδεση με Claude',
  'Claude connected': 'Συνδέθηκε το Claude',
  Connected: 'Συνδεδεμένο',
  sessions: 'συνεδρίες',
  'last action': 'τελευταία ενέργεια',
  'waiting for your request': 'περιμένει τι θα του ζητήσεις',
  'Not connected yet: follow the steps below.': 'Δεν έχει συνδεθεί ακόμα: ακολούθησε τα βήματα από κάτω.',
  'No key yet (voice, music, sounds).': 'Δεν υπάρχει κλειδί ακόμα (φωνή, μουσική, ήχοι).',
  'Checking…': 'Έλεγχος…',
  'Key works': 'Το κλειδί δουλεύει',
  of: 'από',
  'characters left': 'χαρακτήρες απομένουν',
  renews: 'ανανεώνεται',
  'The key was not accepted.': 'Το ElevenLabs δεν δέχτηκε το κλειδί.',
  'Ask Claude': 'Ζήτα από το Claude',
  'Copied. Paste it into Claude.': 'Αντιγράφηκε. Κόλλησέ το στο Claude.',
  'Click a request to copy it, then paste it into Claude.': 'Πάτα ένα αίτημα για να αντιγραφεί και κόλλησέ το στο Claude.',
  'Could not copy. Select the text and copy it yourself.': 'Δεν αντιγράφηκε. Διάλεξε το κείμενο και αντίγραψέ το εσύ.',
  'For this project': 'Για αυτό το project',
  'A new video': 'Νέο βίντεο',
  'Your own': 'Τα δικά σου',
  'Keep it': 'Κράτησέ το',
  'Remove': 'Αφαίρεση',
  "Write a request you use often. {project} becomes the project's name.": 'Γράψε ένα αίτημα που χρησιμοποιείς συχνά. Το {project} γίνεται το όνομα του project.',
  'made by': 'φτιαγμένο από την',
  by: 'από την',
  'open source': 'ανοιχτός κώδικας',
  Name: 'Όνομα',
  Format: 'Διαστάσεις',
  Create: 'Δημιουργία',
  Cancel: 'Άκυρο',
  Close: 'Κλείσιμο',
  Save: 'Αποθήκευση',
  Export: 'Εξαγωγή',
  Media: 'Υλικό',
  Text: 'Κείμενο',
  Captions: 'Υπότιτλοι',
  Voice: 'Φωνή',
  History: 'Ιστορικό',
  Import: 'Εισαγωγή',
  'Import media': 'Εισαγωγή υλικού',
  'Drop videos, images, audio or Lottie animations here, or use Import.': 'Ρίξε εδώ βίντεο, εικόνες, ήχο ή κινούμενα σχέδια Lottie, ή πάτα Εισαγωγή.',
  'Add to timeline': 'Προσθήκη στο timeline',
  Transcribe: 'Απομαγνητοφώνηση',
  Transcribed: 'Απομαγνητοφωνήθηκε',
  'Add text': 'Προσθήκη κειμένου',
  Title: 'Τίτλος',
  Subtitle: 'Υπότιτλος',
  Label: 'Ετικέτα',
  'Lower third': 'Κάτω λεζάντα',
  Serif: 'Serif',
  'Motion graphic (HTML)': 'Motion graphic (HTML)',
  'Show captions': 'Εμφάνιση υποτίτλων',
  Style: 'Στυλ',
  Mode: 'Τρόπος',
  'Highlight the spoken word': 'Τονισμός της λέξης που ακούγεται',
  'Plain lines': 'Απλές γραμμές',
  'One word at a time': 'Μία λέξη τη φορά',
  Position: 'Θέση',
  Size: 'Μέγεθος',
  'Words per line': 'Λέξεις ανά γραμμή',
  Capitals: 'Κεφαλαία',
  Colour: 'Χρώμα',
  Highlight: 'Τονισμός',
  'Captions come from the transcript of the clips on the timeline. Transcribe your clips, or generate a voiceover (it comes with timings).': 'Οι υπότιτλοι βγαίνουν από την απομαγνητοφώνηση των clips στο timeline. Απομαγνητοφώνησε τα clips ή φτιάξε voiceover (έχει ήδη χρονισμό).',
  'Transcribe everything on the timeline': 'Απομαγνητοφώνηση όλων στο timeline',
  words: 'λέξεις',
  'Add your ElevenLabs API key in Settings to generate voiceovers, transcripts, music and sound effects.': 'Βάλε το ElevenLabs API key στις Ρυθμίσεις για voiceover, απομαγνητοφώνηση, μουσική και ηχητικά εφέ.',
  'Open settings': 'Άνοιγμα ρυθμίσεων',
  'Voice-over': 'Εκφώνηση',
  Model: 'Μοντέλο',
  'Write what the voice should say…': 'Γράψε τι θα πει η φωνή…',
  'Generate voiceover': 'Δημιουργία εκφώνησης',
  'Generating…': 'Δημιουργία…',
  'Sound effect or music': 'Ηχητικό εφέ ή μουσική',
  'Sound effect': 'Ηχητικό εφέ',
  Music: 'Μουσική',
  'Describe the sound…': 'Περίγραψε τον ήχο…',
  Generate: 'Δημιουργία',
  Seconds: 'Δευτερόλεπτα',
  'Loading voices…': 'Φόρτωση φωνών…',
  'Every change is kept. Pick a version to go back to it.': 'Κάθε αλλαγή κρατιέται. Διάλεξε μια έκδοση για να γυρίσεις πίσω.',
  Restore: 'Επαναφορά',
  'No versions yet.': 'Δεν υπάρχουν εκδόσεις ακόμα.',
  Project: 'Project',
  Background: 'Φόντο',
  'Frame rate': 'Καρέ/δευτ.',
  Clip: 'Clip',
  Start: 'Αρχή',
  Duration: 'Διάρκεια',
  'Source start': 'Αρχή στο αρχείο',
  Speed: 'Ταχύτητα',
  Volume: 'Ένταση',
  Mute: 'Σίγαση',
  'Quieter under speech': 'Χαμηλώνει όταν μιλάνε',
  'Under speech': 'Όταν μιλάνε',
  'Fade in': 'Fade in',
  'Fade out': 'Fade out',
  Scale: 'Κλίμακα',
  Rotation: 'Περιστροφή',
  Opacity: 'Διαφάνεια',
  Fit: 'Προσαρμογή',
  'Fill (crop)': 'Γέμισμα (κόβει)',
  'Whole picture': 'Ολόκληρη εικόνα',
  Motion: 'Κίνηση',
  None: 'Καμία',
  'Zoom in': 'Zoom in',
  'Zoom out': 'Zoom out',
  'Pan right': 'Πανοραμικό δεξιά',
  'Pan left': 'Πανοραμικό αριστερά',
  Font: 'Γραμματοσειρά',
  Weight: 'Βάρος',
  Outline: 'Περίγραμμα',
  Box: 'Πλαίσιο',
  Align: 'Στοίχιση',
  Animation: 'Εφέ εισόδου',
  'Lottie animation': 'Κινούμενο σχέδιο (Lottie)',
  Loop: 'Επανάληψη',
  Transition: 'Μετάβαση',
  'Slow motion here': 'Αργή κίνηση εδώ',
  'Add speed point': 'Νέο σημείο ταχύτητας',
  'One speed': 'Μία ταχύτητα',
  'Second of the file': 'Δευτερόλεπτο αρχείου',
  'Put the playhead on this clip first.': 'Βάλε πρώτα τη γραμμή αναπαραγωγής πάνω σε αυτό το πλάνο.',
  'A lot': 'Πολύ',
  'Original picture': 'Αρχική εικόνα',
  'Done. Make the slow motion smooth again.': 'Έτοιμο. Κάνε ξανά ομαλή την αργή κίνηση.',
  'Done. Clean the sound again.': 'Έτοιμο. Καθάρισε ξανά τον ήχο.',
  'Off': 'Όχι',
  'Light': 'Ελαφρά',
  'Medium': 'Μέτρια',
  'Repair the picture': 'Επισκευή εικόνας',
  'Shake': 'Κούνημα',
  'Grain': 'Κόκκος',
  'Haze': 'Θολούρα',
  'Sharpness': 'Ευκρίνεια',
  'Apply': 'Εφαρμογή',
  'Repairing…': 'Επισκευάζω…',
  'The picture is repaired': 'Η εικόνα επισκευάστηκε',
  'This clip has hardly any grain.': 'Αυτό το κλιπ δεν έχει σχεδόν καθόλου κόκκο.',
  'This clip hardly shakes.': 'Αυτό το κλιπ σχεδόν δεν κουνιέται.',
  'This clip did not get steadier: something large moves close to the camera, or it is too blurred.': 'Αυτό το κλιπ δεν έγινε πιο σταθερό: κάτι μεγάλο κινείται κοντά στον φακό ή είναι πολύ θολό.',
  'Montaz makes a repaired copy of the part that this clip shows. It can take a few minutes; the original stays.': 'Το Montaz φτιάχνει ένα διορθωμένο αντίγραφο του κομματιού που δείχνει το κλιπ. Μπορεί να πάρει λίγα λεπτά· το αρχικό μένει.',
  'The picture was enlarged to hide its moving edges:': 'Η εικόνα μεγάλωσε για να κρυφτούν οι άκρες που κουνιούνται:',
  'Original slow motion': 'Αρχική αργή κίνηση',
  'Slow motion is smooth': 'Η αργή κίνηση είναι ομαλή',
  'Smooth slow motion: Montaz made the pictures in between, in a copy.': 'Ομαλή αργή κίνηση: το Montaz έφτιαξε τις ενδιάμεσες εικόνες, σε αντίγραφο.',
  'The slow part changed since its in-between pictures were made.': 'Το αργό κομμάτι άλλαξε από τότε που φτιάχτηκαν οι ενδιάμεσες εικόνες.',
  'Making pictures…': 'Φτιάχνω εικόνες…',
  'Make them again': 'Φτιάξε τες ξανά',
  'Make it smooth': 'Κάνε την ομαλή',
  'Original file': 'Αρχικό αρχείο',
  'It makes the missing pictures from the movement. It takes a few minutes; best when things move evenly.': 'Φτιάχνει τις εικόνες που λείπουν από την κίνηση. Θέλει λίγα λεπτά· δουλεύει καλύτερα σε ομαλές κινήσεις.',
  'This file has few frames for such slow motion: each picture is shown more than once.': 'Το αρχείο έχει λίγα καρέ για τόσο αργή κίνηση: κάθε εικόνα δείχνεται πάνω από μία φορά.',
  'Colour correction': 'Διόρθωση χρώματος',
  Exposure: 'Φωτεινότητα',
  Contrast: 'Αντίθεση',
  Midtones: 'Μεσαίοι τόνοι',
  Shadows: 'Σκιές',
  Highlights: 'Φωτεινά σημεία',
  'Black point': 'Σημείο μαύρου',
  'White point': 'Σημείο λευκού',
  Saturation: 'Κορεσμός',
  Temperature: 'Θερμοκρασία',
  Tint: 'Απόχρωση',
  'LUT strength': 'Ένταση LUT',
  'Import a .cube file first': 'Κάνε πρώτα εισαγωγή ενός αρχείου .cube',
  'LUT: choose it under Colour': 'LUT: διάλεξέ το στη Διόρθωση χρώματος',
  Automatic: 'Αυτόματα',
  'Measuring…': 'Μετράω…',
  'Match the others to this': 'Ταίριαξε τα άλλα με αυτό',
  'Colours matched': 'Τα χρώματα ταίριαξαν',
  'Measures the picture and sets the numbers below.': 'Μετράει την εικόνα και βάζει τους αριθμούς παρακάτω.',
  'Every other video clip takes the look of this one. Their own corrections are replaced.': 'Όλα τα άλλα βίντεο παίρνουν το ύφος αυτού. Οι δικές τους διορθώσεις αντικαθίστανται.',
  'Copy colours': 'Αντιγραφή χρωμάτων',
  'Paste colours': 'Επικόλληση χρωμάτων',
  'Original colours': 'Αρχικά χρώματα',
  'From the clip before': 'Από το προηγούμενο κλιπ',
  'None (cut)': 'Καμία (απλή αλλαγή)',
  Length: 'Διάρκεια',
  Crossfade: 'Σβήσιμο του ενός στο άλλο',
  'Through black': 'Μέσα από μαύρο',
  'Through white': 'Μέσα από λευκό',
  'Push left': 'Σπρώξιμο αριστερά',
  'Push right': 'Σπρώξιμο δεξιά',
  'Push up': 'Σπρώξιμο πάνω',
  'Push down': 'Σπρώξιμο κάτω',
  'Wipe left': 'Σκούπισμα αριστερά',
  'Wipe right': 'Σκούπισμα δεξιά',
  'Wipe up': 'Σκούπισμα πάνω',
  'Wipe down': 'Σκούπισμα κάτω',
  Zoom: 'Zoom',
  'The clip before it cannot take part in a transition (text or a ring).': 'Το προηγούμενο κλιπ δεν μπορεί να πάρει μέρος σε μετάβαση (είναι κείμενο ή κύκλος).',
  'No clip ends where this one starts on the same track, so there is nothing to mix with: move this clip right after another.': 'Κανένα κλιπ στο ίδιο κανάλι δεν τελειώνει εκεί που αρχίζει αυτό, οπότε δεν έχει με τι να ανακατευτεί: βάλε το ακριβώς μετά από άλλο κλιπ.',
  Shadow: 'Σκιά',
  Ring: 'Κύκλος',
  'Drag the ring on the picture to move it.': 'Σύρε τον κύκλο πάνω στη φωτογραφία για να τον μετακινήσεις.',
  Width: 'Πλάτος',
  Height: 'Ύψος',
  Line: 'Γραμμή',
  Dashed: 'Διακεκομμένη',
  Picture: 'Εικόνα',
  Swim: 'Κολύμπι',
  Mirror: 'Καθρέφτης',
  Italic: 'Πλάγια',
  Card: 'Κάρτα',
  'One click picks the whole card: drag it on the picture or on the timeline. Double-click a part to change only that part.': 'Ένα κλικ πιάνει όλη την κάρτα: σύρε τη στην εικόνα ή στη γραμμή χρόνου. Διπλό κλικ σε ένα κομμάτι για να αλλάξεις μόνο αυτό.',
  Parts: 'Κομμάτια',
  'Break apart': 'Χώρισέ τα',
  "This video's styles": 'Στυλ αυτού του βίντεο',
  'Dark label': 'Ετικέτα σκούρα',
  'Yellow label': 'Ετικέτα κίτρινη',
  'Red label': 'Ετικέτα κόκκινη',
  'White label': 'Ετικέτα λευκή',
  'Blue label': 'Ετικέτα μπλε',
  'Pink label': 'Ετικέτα ροζ',
  Headline: 'Επικεφαλίδα',
  'Latin name': 'Λατινικά',
  'Drag to resize': 'Σύρε για να αλλάξεις μέγεθος',
  Fade: 'Σβήσιμο',
  Pop: 'Πέταγμα',
  'Label (rises and grows)': 'Ετικέτα (ανεβαίνει και μεγαλώνει)',
  'Headline (rises)': 'Επικεφαλίδα (ανεβαίνει)',
  'Slide up': 'Γλίστρημα πάνω',
  Typewriter: 'Γραφομηχανή',
  Corners: 'Γωνίες',
  'Select a clip to edit it.': 'Διάλεξε ένα clip για να το επεξεργαστείς.',
  Split: 'Κόψιμο',
  'Split at playhead (S)': 'Κόψιμο στην κεφαλή (S)',
  'Delete (Del) — Shift+Del closes the gap': 'Διαγραφή (Del) — Shift+Del κλείνει το κενό',
  Undo: 'Αναίρεση',
  Redo: 'Επανάληψη',
  'Fit timeline': 'Όλο το timeline',
  Saved: 'Αποθηκεύτηκε',
  'Saving…': 'Αποθήκευση…',
  'Export video': 'Εξαγωγή βίντεο',
  Quality: 'Ποιότητα',
  'Draft (half size, fast)': 'Πρόχειρο (μισό μέγεθος, γρήγορο)',
  '4K (drawn at 4K, slower)': '4K (σχεδιασμένο σε 4K, πιο αργό)',
  Standard: 'Κανονική',
  High: 'Υψηλή',
  'Start export': 'Έναρξη εξαγωγής',
  'Rendering…': 'Απόδοση…',
  'Your video is ready.': 'Το βίντεό σου είναι έτοιμο.',
  'Show in folder': 'Άνοιγμα φακέλου',
  'Play video': 'Αναπαραγωγή',
  left: 'απομένουν',
  'The timeline is empty.': 'Το timeline είναι άδειο.',
  'ElevenLabs API key': 'ElevenLabs API key',
  'A key is saved on this computer.': 'Υπάρχει αποθηκευμένο key σε αυτόν τον υπολογιστή.',
  'Paste a new key to replace it': 'Επικόλλησε νέο key για αντικατάσταση',
  'Paste your key': 'Επικόλλησε το key σου',
  'The key stays on this computer (in your user folder). It is only sent to ElevenLabs.': 'Το key μένει σε αυτόν τον υπολογιστή (στον φάκελο χρήστη σου). Στέλνεται μόνο στο ElevenLabs.',
  Language: 'Γλώσσα',
  'Projects folder': 'Φάκελος projects',
  'Move to trash?': 'Μεταφορά στον κάδο;',
  'The project folder is moved to the workspace trash, not erased.': 'Ο φάκελος του project μεταφέρεται στον κάδο του workspace, δεν σβήνεται.',
  'Updated by Claude': 'Ενημερώθηκε από το Claude',
  'Drag clips here': 'Σύρε clips εδώ',
  Copy: 'Αντιγραφή',
  Copied: 'Αντιγράφηκε',
  'Back to projects': 'Πίσω στα projects',
  Default: 'Προεπιλογή',
  'Set as default voice': 'Ορισμός ως προεπιλεγμένη φωνή',
  // Background noise
  'Background noise': 'Θόρυβος από πίσω',
  'Check for noise': 'Έλεγχος θορύβου',
  'Listening…': 'Ακούω…',
  Original: 'Χωρίς καθαρισμό',
  'Clean voice': 'Καθαρή φωνή',
  'Hiss & fan': 'Σφύριγμα & ανεμιστήρας',
  'Mains hum': 'Βουητό ρεύματος',
  'Crackle & clicks': 'Τριξίματα & κλικ',
  'Wind & rumble': 'Αέρας & βουητό δρόμου',
  Strong: 'Δυνατός καθαρισμός',
  'Voice only (ElevenLabs)': 'Μόνο η φωνή (ElevenLabs)',
  'The sound as it was recorded.': 'Ο ήχος όπως ηχογραφήθηκε.',
  'Light, for most recordings: low rumble, clicks and a soft steady hiss.': 'Ελαφρύς, για τις περισσότερες ηχογραφήσεις: χαμηλό βουητό, κλικ και απαλό σταθερό σφύριγμα.',
  'Steady noise: hiss, fan, air conditioner, fridge, computer.': 'Σταθερός θόρυβος: σφύριγμα, ανεμιστήρας, κλιματιστικό, ψυγείο, υπολογιστής.',
  'The 50/60 Hz buzz of a cable, an amplifier or a lamp.': 'Το βουητό 50/60 Hz από καλώδιο, ενισχυτή ή λάμπα.',
  'Clicks, crackle and mouth noises.': 'Κλικ, τριξίματα και θόρυβοι του στόματος.',
  'Low noise: wind on the microphone, traffic, knocks on the table.': 'Χαμηλός θόρυβος: αέρας στο μικρόφωνο, κίνηση στον δρόμο, χτυπήματα στο τραπέζι.',
  'All of the above, harder. Listen afterwards: too much can make a voice sound watery.': 'Όλα τα παραπάνω, πιο δυνατά. Ακούστε μετά: αν είναι πολύ, η φωνή μπορεί να ακούγεται «νερουλή».',
  'Keeps only the voice: takes out music, people, street and echo. Uses about 1,000 ElevenLabs credits a minute of sound.': 'Κρατά μόνο τη φωνή: βγάζει μουσική, κόσμο, δρόμο και αντήχηση. Χρησιμοποιεί περίπου 1.000 credits του ElevenLabs το λεπτό ήχου.',
  'This sends the sound to ElevenLabs. It uses about 1,000 credits a minute of sound. Go on?': 'Ο ήχος θα σταλεί στο ElevenLabs. Χρησιμοποιεί περίπου 1.000 credits το λεπτό ήχου. Συνέχεια;',
  'Every clip on this track': 'Όλα τα clips αυτής της γραμμής',
  'A cleaned copy is made; the original stays. Original switches back.': 'Φτιάχνεται καθαρό αντίγραφο· το αρχικό μένει. Το «Χωρίς καθαρισμό» το επαναφέρει.',
  'Sound cleaned': 'Ο ήχος καθάρισε',
  'Original sound': 'Ο αρχικός ήχος',
  'mains hum': 'βουητό ρεύματος',
  hiss: 'σφύριγμα',
  'low rumble': 'χαμηλός θόρυβος',
  'crackle and clicks': 'τριξίματα και κλικ',
  'steady noise': 'σταθερός θόρυβος',
  'recorded too loud (clipping)': 'πολύ δυνατή ηχογράφηση (κόψιμο)',
  'no sound': 'χωρίς ήχο',
  clean: 'καθαρό',
  noise: 'θόρυβος',
  'a faint noise': 'ελαφρύς θόρυβος',
  'under the voice': 'κάτω από τη φωνή',
  cleaned: 'καθαρισμένο',
  Suggested: 'Προτείνεται',
  'Nothing to clean.': 'Δεν χρειάζεται καθάρισμα.',
  'AI-first video editor': 'Video editor με το AI στο τιμόνι',
  // File menu and saving
  File: 'Αρχείο',
  'New project…': 'Νέο project…',
  'Open project file…': 'Άνοιγμα αρχείου project…',
  'Open project folder…': 'Άνοιγμα φακέλου project…',
  'Open file…': 'Άνοιγμα αρχείου…',
  'Open a .montaz file (it is copied in as a new project)': 'Άνοιξε ένα αρχείο .montaz (μπαίνει ως νέο project)',
  'Save a copy as… (.montaz with media)': 'Αποθήκευση αντιγράφου ως… (.montaz με τα media)',
  'Save a small copy (without media)': 'Μικρό αντίγραφο (χωρίς τα media)',
  'Import subtitles (SRT, VTT)…': 'Εισαγωγή υποτίτλων (SRT, VTT)…',
  'Export subtitles (SRT)…': 'Εξαγωγή υποτίτλων (SRT)…',
  'Export subtitles (WebVTT)…': 'Εξαγωγή υποτίτλων (WebVTT)…',
  'Export transcript (text)…': 'Εξαγωγή κειμένου ομιλίας…',
  'Show project folder': 'Άνοιγμα φακέλου του project',
  'Keyboard shortcuts': 'Συντομεύσεις πληκτρολογίου',
  'Every change is saved automatically.': 'Κάθε αλλαγή αποθηκεύεται αυτόματα.',
  'Projects are saved automatically in': 'Τα projects αποθηκεύονται αυτόματα στο',
  Show: 'Άνοιγμα',
  'Change…': 'Αλλαγή…',
  'Choose where Montaz keeps projects': 'Διάλεξε πού κρατά το Montaz τα projects',
  'Projects folder changed. Restart Montaz so live updates from Claude follow it.': 'Ο φάκελος άλλαξε. Κάνε επανεκκίνηση στο Montaz για να βλέπεις ζωντανά τις αλλαγές του Claude εκεί.',
  'Each project is a folder there (project.json, media, versions). To move a project to another computer use File → Save a copy as…': 'Κάθε project είναι ένας φάκελος εκεί (project.json, media, versions). Για να το πας σε άλλον υπολογιστή: Αρχείο → Αποθήκευση αντιγράφου ως…',
  'Also save subtitles (.srt) next to the video': 'Αποθήκευσε και υπότιτλους (.srt) δίπλα στο βίντεο',
  // Updates
  Updates: 'Ενημερώσεις',
  'You have Montaz': 'Έχεις το Montaz',
  'Checking GitHub…': 'Έλεγχος στο GitHub…',
  'This is the newest version.': 'Είναι η νεότερη έκδοση.',
  Version: 'Η έκδοση',
  'is out.': 'κυκλοφόρησε.',
  Downloading: 'Κατέβασμα',
  Transcribing: 'Μεταγραφή',
  Transcription: 'Μεταγραφή',
  'Speech to text': 'Από ομιλία σε κείμενο',
  'On this computer (free)': 'Σε αυτόν τον υπολογιστή (δωρεάν)',
  'ElevenLabs (most accurate, uses credits)': 'ElevenLabs (πιο ακριβές, χρεώνει credits)',
  'Speech model': 'Μοντέλο ομιλίας',
  'Best for Greek (about 575 MB)': 'Το καλύτερο για ελληνικά (περίπου 575 MB)',
  'Smaller and faster (about 190 MB)': 'Μικρότερο και πιο γρήγορο (περίπου 190 MB)',
  'Ready. The sound never leaves this computer.': 'Έτοιμο. Ο ήχος δεν φεύγει ποτέ από αυτόν τον υπολογιστή.',
  'Install whisper.cpp once (in Terminal):': 'Εγκατάστησε μία φορά το whisper.cpp (στο Terminal):',
  'Downloads once, the first time:': 'Κατεβαίνει μία φορά, την πρώτη φορά:',
  'Download now': 'Κατέβασέ το τώρα',
  'Free transcription on this computer downloads whisper.cpp and its speech model once, from their official pages:': 'Η δωρεάν μεταγραφή στον υπολογιστή κατεβάζει μία φορά το whisper.cpp και το μοντέλο ομιλίας του, από τις επίσημες σελίδες τους:',
  'Go on?': 'Να συνεχίσω;',
  'is downloaded and ready.': 'κατέβηκε και είναι έτοιμη.',
  'Download and install': 'Κατέβασμα και εγκατάσταση',
  'Restart to update': 'Επανεκκίνηση για ενημέρωση',
  'Open the download page': 'Άνοιγμα σελίδας λήψης',
  'What is new': 'Τι νέο έχει',
  'Check now': 'Έλεγχος τώρα',
  'Check for updates automatically (at start and every 6 hours)': 'Αυτόματος έλεγχος για ενημερώσεις (στο άνοιγμα και κάθε 6 ώρες)',
  'Updates come from the official Montaz page on GitHub. The installer is checked before it runs; your projects and settings are kept.': 'Οι ενημερώσεις έρχονται από την επίσημη σελίδα του Montaz στο GitHub. Το αρχείο ελέγχεται πριν τρέξει· τα projects και οι ρυθμίσεις σου μένουν ως έχουν.',
  'This copy of Montaz cannot replace itself (portable zip, Mac or source). It tells you when a new version is out and opens the download page.': 'Αυτό το αντίγραφο του Montaz δεν μπορεί να ενημερωθεί μόνο του (φορητό zip, Mac ή κώδικας). Σε ειδοποιεί όταν βγει νέα έκδοση και ανοίγει τη σελίδα λήψης.',
  'Last check': 'Τελευταίος έλεγχος',
  'Tell you when a new Montaz is out?': 'Να σε ειδοποιώ όταν βγαίνει νέο Montaz;',
  'Montaz would look at its public GitHub page at start and every 6 hours. Nothing about you or your projects is sent.': 'Το Montaz θα κοιτάει τη δημόσια σελίδα του στο GitHub όταν ανοίγει και κάθε 6 ώρες. Δεν στέλνεται τίποτα για σένα ή τα projects σου.',
  'Yes, check': 'Ναι, να ελέγχει',
  'No, thanks': 'Όχι, ευχαριστώ',
  'Update available': 'Νέα έκδοση',
  'Downloading update': 'Κατέβασμα ενημέρωσης',
  'No connection to GitHub. Check the internet connection and try again.': 'Δεν υπάρχει σύνδεση με το GitHub. Έλεγξε το ίντερνετ και ξαναδοκίμασε.',
  'The downloaded file did not match its checksum, so it was thrown away. Try again later.': 'Το αρχείο που κατέβηκε δεν πέρασε τον έλεγχο ασφαλείας και πετάχτηκε. Δοκίμασε ξανά αργότερα.',
  'No published release was found yet.': 'Δεν υπάρχει ακόμα δημοσιευμένη έκδοση.',
  // Shortcuts
  'Play / pause': 'Αναπαραγωγή / παύση',
  'One frame back / forward (Shift: one second)': 'Ένα καρέ πίσω / μπροστά (Shift: ένα δευτερόλεπτο)',
  'Go to start / end': 'Στην αρχή / στο τέλος',
  'Split at the playhead': 'Κόψιμο στη θέση της κεφαλής',
  'Delete the selection': 'Διαγραφή της επιλογής',
  'Delete and close the gap': 'Διαγραφή και κλείσιμο του κενού',
  'Duplicate the selected clips': 'Διπλασιασμός των επιλεγμένων clips',
  'Select all clips': 'Επιλογή όλων των clips',
  'Undo / redo': 'Αναίρεση / επανάληψη',
  'Save (and keep a version in History)': 'Αποθήκευση (κρατά και έκδοση στο Ιστορικό)',
  'Save a copy as a .montaz file': 'Αντίγραφο σε αρχείο .montaz',
  'Open a project file': 'Άνοιγμα αρχείου project',
  'Export the video': 'Εξαγωγή του βίντεο',
  'Clear the selection': 'Καθάρισμα της επιλογής',
  'This list': 'Αυτή η λίστα',
  'On a Mac use Cmd instead of Ctrl.': 'Σε Mac πάτα Cmd αντί για Ctrl.',
  // Captions
  'Words appear as they are spoken': 'Οι λέξεις εμφανίζονται καθώς λέγονται',
  'Highlight as': 'Τονισμός',
  'Coloured word': 'Χρωματιστή λέξη',
  'Word on a box': 'Λέξη σε κουτάκι',
  'The spoken word pops': 'Η λέξη που λέγεται «πετάγεται»',
  'Subtitle files': 'Αρχεία υποτίτλων',
  'For YouTube, Vimeo, Facebook and video players': 'Για YouTube, Vimeo, Facebook και players',
  'For web pages': 'Για ιστοσελίδες',
  'The transcript as plain text': 'Το κείμενο της ομιλίας σε απλό αρχείο',
  'Import SRT': 'Εισαγωγή SRT',
  'Click a line to jump to it. Double-click to correct its words.': 'Κλικ σε μια γραμμή για να πας εκεί. Διπλό κλικ για να διορθώσεις τις λέξεις της.',
  'big white words, the spoken word turns yellow': 'μεγάλα λευκά γράμματα, η λέξη που λέγεται γίνεται κίτρινη',
  'plain lines on a dark box': 'απλές γραμμές σε σκούρο πλαίσιο',
  'large condensed capitals, teal highlight': 'μεγάλα στενά κεφαλαία, τονισμός σε τιρκουάζ',
  'one big word at a time': 'μία μεγάλη λέξη κάθε φορά',
  'quiet serif, no effects': 'ήρεμα serif γράμματα, χωρίς εφέ',
  'the spoken word sits on a purple box': 'η λέξη που λέγεται πάνω σε μωβ κουτάκι',
  'capitals, the spoken word turns green and pops': 'κεφαλαία, η λέξη που λέγεται γίνεται πράσινη και πετάγεται',
  'words appear as they are spoken': 'οι λέξεις εμφανίζονται καθώς λέγονται',
  'light capitals with a teal outline, pink highlight': 'ανοιχτά κεφαλαία με τιρκουάζ περίγραμμα, ροζ τονισμός',
  'classic film subtitles: two lines at the bottom, like an SRT': 'κλασικοί υπότιτλοι ταινίας: δύο γραμμές κάτω, όπως ένα SRT',
};

export function useT() {
  const lang = useStore((s) => s.lang);
  return (k: string) => (lang === 'el' ? el[k] ?? k : k);
}

const ICONS: Record<string, string> = {
  play: 'M7 4.5v15l12-7.5z',
  pause: 'M7 5h4v14H7zM13 5h4v14h-4z',
  split: 'M12 3v18M6 8l-3 4 3 4M18 8l3 4-3 4',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  undo: 'M9 7L4 12l5 5M4 12h10a6 6 0 0 1 0 12',
  redo: 'M15 7l5 5-5 5M20 12H10a6 6 0 0 0 0 12',
  plus: 'M12 5v14M5 12h14',
  back: 'M14 6l-6 6 6 6',
  gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM4 12h2M18 12h2M12 4v2M12 18v2M6.3 6.3l1.4 1.4M16.3 16.3l1.4 1.4M6.3 17.7l1.4-1.4M16.3 7.7l1.4-1.4',
  download: 'M12 4v11M7 11l5 5 5-5M5 20h14',
  media: 'M4 5h16v14H4zM4 15l5-5 4 4 3-3 4 4',
  text: 'M5 6h14M12 6v13M9 19h6',
  captions: 'M3 6h18v12H3zM7 14h4M13 14h4M7 10h2M11 10h6',
  voice: 'M12 4v10M8 8v6a4 4 0 0 0 8 0V8M5 14a7 7 0 0 0 14 0M12 21v-2',
  history: 'M4 12a8 8 0 1 0 2.5-5.8M4 5v4h4M12 8v4l3 2',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  eyeOff: 'M3 3l18 18M10.6 5.2A9.8 9.8 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.2 4M6.2 6.6A17 17 0 0 0 2 12s4 7 10 7c1.6 0 3-.4 4.3-1',
  sound: 'M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6',
  soundOff: 'M4 9v6h4l5 4V5L8 9zM16 9l5 6M21 9l-5 6',
  fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  plug: 'M9 3v5M15 3v5M6 8h12v4a6 6 0 0 1-12 0zM12 18v3',
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4',
  folder: 'M3 6h6l2 2h10v11H3z',
  copy: 'M8 8h11v12H8zM5 16V4h11',
  start: 'M6 5v14M19 5l-9 7 9 7z',
  anim: 'M12 3l1.8 4.9L19 9.5l-5.2 1.6L12 16l-1.8-4.9L5 9.5l5.2-1.6zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z',
};

export function Icon({ name, size = 16 }: { name: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={ICONS[name] || ''} fill={name === 'play' || name === 'pause' ? 'currentColor' : 'none'} />
    </svg>
  );
}

export function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <label className={'field' + (wide ? ' wide' : '')}>
      <span>{label}</span>
      {children}
    </label>
  );
}

/** A number box that lets you type freely and commits on blur / Enter. */
export function Num({ value, onChange, step = 0.1, min, max, digits = 2 }: { value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; digits?: number }) {
  const shown = Number.isFinite(value) ? String(Math.round(value * 10 ** digits) / 10 ** digits) : '';
  const [draft, setDraft] = useState(shown);
  useEffect(() => setDraft(shown), [shown]);
  const commit = (s: string) => {
    let v = parseFloat(s.replace(',', '.'));
    if (!Number.isFinite(v)) return setDraft(shown);
    if (min != null) v = Math.max(min, v);
    if (max != null) v = Math.min(max, v);
    if (v !== value) onChange(v);
    else setDraft(shown);
  };
  return (
    <input
      type="number"
      value={draft}
      step={step}
      min={min}
      max={max}
      onChange={(e) => {
        setDraft(e.target.value);
        // Arrow-key and spinner changes arrive as whole steps: apply them at once.
        if ((e.nativeEvent as InputEvent).inputType !== 'insertText' && (e.nativeEvent as InputEvent).inputType !== 'deleteContentBackward') commit(e.target.value);
      }}
      onBlur={(e) => commit(e.target.value)}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  );
}

export function Slider({ value, onChange, min = 0, max = 1, step = 0.01 }: { value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number }) {
  return (
    <span className="slider">
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(parseFloat(e.target.value))} />
      <em>{Math.round(value * 100) / 100}</em>
    </span>
  );
}

export function Color({ value, onChange, allowNone }: { value: string; onChange: (v: string) => void; allowNone?: boolean }) {
  const hex = /^#[0-9a-f]{6}$/i.test(value) ? value : '#000000';
  return (
    <span className="color">
      <input type="color" value={hex} onChange={(e) => onChange(e.target.value)} />
      <input type="text" value={value} placeholder={allowNone ? '—' : ''} onChange={(e) => onChange(e.target.value)} />
    </span>
  );
}

export function Modal({ title, onClose, children, width = 460 }: { title: string; onClose: () => void; children: ReactNode; width?: number }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ width }} role="dialog" aria-label={title}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

export const fmt = (t: number) => {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
};
