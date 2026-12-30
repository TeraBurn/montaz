// Small shared pieces of the interface: translations, icons and form controls.
import { useEffect, useState, type ReactNode } from 'react';
import { getState, useStore } from './store';

const el: Record<string, string> = {
  // A new video with an AI app, and connecting one
  'New video with AI': 'Νέο βίντεο με AI',
  'Kind of video': 'Είδος βίντεο',
  'A kind of mine': 'Δικό μου είδος',
  'Name, for example: Beekeeping': 'Όνομα, π.χ. Μελισσοκομία',
  'What such a video needs: what to show, what to leave out, music, length…': 'Τι θέλει ένα τέτοιο βίντεο: τι να δείχνει, τι να μένει έξω, μουσική, διάρκεια…',
  'Montaz tells the AI how such a video is made: you need not explain it.': 'Το Montaz λέει στο AI πώς γίνεται ένα τέτοιο βίντεο: δεν χρειάζεται να το εξηγήσεις.',
  Footage: 'Υλικό',
  'Where is the footage?': 'Πού είναι τα βίντεο;',
  'Drop a folder here, or choose it': 'Σύρε εδώ τον φάκελο με τα βίντεο, ή διάλεξέ τον',
  "The folder's full path": 'Η πλήρης διαδρομή του φακέλου',
  'Choose…': 'Διάλεξε…',
  'Looking into the folder…': 'Κοιτάζω τον φάκελο…',
  'No videos or pictures in this folder.': 'Δεν υπάρχουν βίντεο ή φωτογραφίες σε αυτόν τον φάκελο.',
  'There is no such folder.': 'Δεν βρέθηκε αυτός ο φάκελος.',
  'Name the folder with the footage, not a whole disk.': 'Διάλεξε τον φάκελο με τα βίντεο, όχι ολόκληρο δίσκο.',
  'Anything else you want, in your own words (you may leave it empty)': 'Ό,τι άλλο θέλεις, με δικά σου λόγια (μπορείς να το αφήσεις κενό)',
  'What I always like in these videos': 'Τι μου αρέσει σε αυτά τα βίντεο',
  'nothing yet': 'τίποτα ακόμα',
  'For example: up to ten minutes, calm music, few titles': 'Π.χ. έως δέκα λεπτά, ήρεμη μουσική, λίγοι τίτλοι',
  'It stays on this computer. Your AI app reads it when it begins such a video, and adds to it when you correct its taste.': 'Μένουν σε αυτόν τον υπολογιστή. Το AI που χρησιμοποιείς τα διαβάζει όταν ξεκινά τέτοιο βίντεο, και προσθέτει ό,τι του διορθώνεις.',
  'Remove this kind': 'Αφαίρεση του είδους',
  'Remove this kind and its notes?': 'Να αφαιρεθεί αυτό το είδος με τις σημειώσεις του;',
  'Open in': 'Άνοιγμα στο',
  'Go on in': 'Συνέχισε στο',
  'Copy the message': 'Αντιγραφή του μηνύματος',
  'Nothing opened, or the message is not there? Copy it and paste it yourself.': 'Δεν άνοιξε, ή δεν βλέπεις το μήνυμα; Αντίγραψέ το και κόλλησέ το εσύ.',
  'Claude or ChatGPT was not found on this computer.': 'Δεν βρέθηκε το Claude ή το ChatGPT σε αυτόν τον υπολογιστή.',
  'How to connect': 'Πώς συνδέεται',
  'Connect an AI app': 'Σύνδεση με AI',
  'Another app': 'Άλλη εφαρμογή',
  'By hand': 'Με το χέρι',
  'for the chat of Claude, or for every folder': 'για τη συνομιλία του Claude ή για κάθε φάκελο',
  'for every folder': 'για κάθε φάκελο',
  'Left as they were, because Montaz did not write them:': 'Έμειναν όπως ήταν, γιατί δεν τα έγραψε το Montaz:',
  'Get it': 'Κατέβασέ το',
  connected: 'συνδεδεμένο',
  'Worth a look first': 'Δες πρώτα',
  places: 'σημεία',
  'Click one to go there. If it is meant so, just export.': 'Πάτα ένα για να πας εκεί. Αν το θέλεις έτσι, απλώς κάνε την εξαγωγή.',
  conversations: 'συνομιλίες',
  'No AI app is connected now.': 'Καμία εφαρμογή AI δεν είναι συνδεδεμένη τώρα.',
  'New project': 'Νέο project',
  Projects: 'Projects',
  'No projects yet. Let an AI app make your first video, or start an empty project.': 'Δεν υπάρχουν projects ακόμα. Άσε το AI να φτιάξει το πρώτο σου βίντεο ή ξεκίνα ένα κενό project.',
  Open: 'Άνοιγμα',
  Duplicate: 'Αντίγραφο',
  Delete: 'Διαγραφή',
  Settings: 'Ρυθμίσεις',
  'Connect AI': 'Σύνδεση με AI',
  Connected: 'Συνδεδεμένο',
  'last action': 'τελευταία ενέργεια',
  'waiting for your request': 'περιμένει τι θα του ζητήσεις',
  'No key yet (voice, music, sounds).': 'Δεν υπάρχει κλειδί ακόμα (φωνή, μουσική, ήχοι).',
  'Checking…': 'Έλεγχος…',
  'Key works': 'Το κλειδί δουλεύει',
  of: 'από',
  'characters left': 'χαρακτήρες απομένουν',
  renews: 'ανανεώνεται',
  'The key was not accepted.': 'Το ElevenLabs δεν δέχτηκε το κλειδί.',
  'Copied. Paste it into your AI app.': 'Αντιγράφηκε. Κόλλησέ το στο Claude ή στο ChatGPT.',
  'Click a request to copy it, then paste it into your AI app.': 'Πάτα ένα αίτημα για να αντιγραφεί και κόλλησέ το στο Claude ή στο ChatGPT.',
  'Could not copy. Select the text and copy it yourself.': 'Δεν αντιγράφηκε. Διάλεξε το κείμενο και αντίγραψέ το εσύ.',
  'For this project': 'Για αυτό το project',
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
  'Preparing the preview of': 'Ετοιμάζεται η προεπισκόπηση του',
  'This file cannot be played here': 'Το αρχείο δεν παίζει εδώ',
  'This computer cannot play the file smoothly by itself. A small copy is made for the preview; the export uses the original.': 'Ο υπολογιστής δεν παίζει στρωτά αυτό το αρχείο. Φτιάχνεται ένα μικρό αντίγραφο για την προεπισκόπηση· η εξαγωγή γίνεται από το αρχικό.',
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
  Graphics: 'Γραφικά',
  Time: 'Χρόνος',
  'Click one to put it at the playhead; its words and colours are on the right.': 'Κάνε κλικ σε ένα και μπαίνει στη θέση του δείκτη. Τα λόγια και τα χρώματά του είναι δεξιά.',
  'Your own (HTML)': 'Δικό σου (HTML)',
  'This graphic comes from a newer Montaz: update to see it.': 'Αυτό το γραφικό είναι από νεότερο Montaz: κάνε ενημέρωση για να το δεις.',
  'The map does not know': 'Ο χάρτης δεν γνωρίζει',
  'Outside the map': 'Έξω από τον χάρτη',
  'No row with a number yet.': 'Δεν υπάρχει ακόμα γραμμή με αριθμό.',
  'Nothing is written here yet.': 'Δεν έχει γραφτεί τίποτα ακόμα εδώ.',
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
  Moments: 'Στιγμές',
  'Find shots': 'Βρες βολές και κρότους',
  'Find the beat': 'Βρες τον ρυθμό',
  'Beat found': 'Ο ρυθμός βρέθηκε',
  'Loud moments found': 'Η αναζήτηση βολών τελείωσε',
  'No loud moment in this clip.': 'Δεν βρέθηκε βολή ή κρότος σε αυτό το πλάνο.',
  'Perhaps something else': 'Ίσως είναι κάτι άλλο',
  'No clear beat in this sound.': 'Αυτός ο ήχος δεν έχει καθαρό ρυθμό.',
  'beats a minute': 'χτύποι το λεπτό',
  'in this clip': 'σε αυτό το κομμάτι',
  'Clips stick to them when you drag on the timeline (Alt: freely).': 'Τα πλάνα κολλάνε πάνω τους όταν τα σέρνεις (με Alt: ελεύθερα).',
  'Zoom here and back': 'Ζουμ εδώ και πίσω',
  'Add motion point': 'Νέο σημείο κίνησης',
  'Go there': 'Πήγαινε εκεί',
  'Put the playhead at a moment, then drag the picture or change its scale: it is kept for that moment.': 'Πήγαινε σε μια στιγμή και σύρε την εικόνα ή άλλαξε το μέγεθός της: η αλλαγή κρατιέται για εκείνη τη στιγμή.',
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
  'These files were not found, so their clips are empty:': 'Αυτά τα αρχεία δεν βρέθηκαν, οπότε τα κλιπ τους είναι κενά:',
  'This computer': 'Αυτός ο υπολογιστής',
  'Looking…': 'Κοιτάζω…',
  Computer: 'Υπολογιστής',
  Processor: 'Επεξεργαστής',
  Memory: 'Μνήμη',
  'Graphics card': 'Κάρτα γραφικών',
  'Room on disk': 'Χώρος στον δίσκο',
  cores: 'πυρήνες',
  'in use now': 'σε χρήση τώρα',
  'free now': 'ελεύθερα τώρα',
  'free on': 'ελεύθερα στον',
  'What it can do': 'Τι μπορεί να κάνει',
  'Comfortable with 1080p and 4K videos.': 'Κάνει άνετα βίντεο 1080p και 4K.',
  'Comfortable with 1080p. 4K videos take patience.': 'Κάνει άνετα βίντεο 1080p. Τα 4K θέλουν υπομονή.',
  'Best with 1080p videos, one long job at a time.': 'Καλύτερα με βίντεο 1080p, μία μεγάλη δουλειά τη φορά.',
  'One finished minute is exported in about': 'Ένα λεπτό έτοιμου βίντεο βγαίνει περίπου σε',
  'plain footage': 'σκέτα πλάνα',
  'with titles or graphics': 'με τίτλους ή γραφικά',
  'Measured on this computer, from your earlier exports.': 'Μετρημένο σε αυτόν τον υπολογιστή, από τις εξαγωγές που έκανες ήδη.',
  'A first guess from a short measurement. It becomes exact after your first export.': 'Πρώτη εκτίμηση από μια σύντομη μέτρηση. Γίνεται ακριβής μετά την πρώτη σου εξαγωγή.',
  'Measure again': 'Μέτρησε ξανά',
  'An export is running now.': 'Τρέχει ήδη μια εξαγωγή.',
  'Another program keeps the processor busy: long work will take longer.': 'Ένα άλλο πρόγραμμα κρατά τον επεξεργαστή απασχολημένο: οι μεγάλες δουλειές θα αργήσουν.',
  'Little memory is free: close other programs before a long export.': 'Λίγη μνήμη ελεύθερη: κλείσε άλλα προγράμματα πριν από μια μεγάλη εξαγωγή.',
  'Little room is left on': 'Λίγος χώρος έμεινε στον',
  'It runs on battery, which makes it slower.': 'Δουλεύει με μπαταρία, οπότε είναι πιο αργός.',
  'Ready for work.': 'Έτοιμος για δουλειά.',
  'On this computer about': 'Σε αυτόν τον υπολογιστή περίπου',
  'a first guess': 'μια πρώτη εκτίμηση',
  'There is not enough room for it on': 'Δεν υπάρχει αρκετός χώρος για αυτό στον',
  'are needed,': 'χρειάζονται,',
  'are free.': 'είναι ελεύθερα.',
  seconds: 'δευτερόλεπτα',
  minute: 'λεπτό',
  '1½ minutes': '1½ λεπτό',
  'Stop': 'Διακοπή',
  minutes: 'λεπτά',
  hours: 'ώρες',
  'Your video is ready.': 'Το βίντεό σου είναι έτοιμο.',
  'Show in folder': 'Άνοιγμα φακέλου',
  'Play video': 'Αναπαραγωγή',
  left: 'απομένουν',
  'The timeline is empty.': 'Το timeline είναι άδειο.',
  'ElevenLabs API key': 'ElevenLabs API key',
  'Voice, music and sounds': 'Φωνή, μουσική και ήχοι',
  'ElevenLabs, key saved': 'ElevenLabs, το κλειδί είναι αποθηκευμένο',
  'ElevenLabs, no key yet': 'ElevenLabs, χωρίς κλειδί ακόμα',
  newest: 'η νεότερη',
  'A key is saved on this computer.': 'Υπάρχει αποθηκευμένο key σε αυτόν τον υπολογιστή.',
  'Paste a new key to replace it': 'Επικόλλησε νέο key για αντικατάσταση',
  'Paste your key': 'Επικόλλησε το key σου',
  'The key stays on this computer (in your user folder). It is only sent to ElevenLabs.': 'Το key μένει σε αυτόν τον υπολογιστή (στον φάκελο χρήστη σου). Στέλνεται μόνο στο ElevenLabs.',
  Language: 'Γλώσσα',
  'Projects folder': 'Φάκελος projects',
  'Move to trash?': 'Μεταφορά στον κάδο;',
  'The project folder is moved to the workspace trash, not erased.': 'Ο φάκελος του project μεταφέρεται στον κάδο του workspace, δεν σβήνεται.',
  'Updated by the AI': 'Ενημερώθηκε από το AI',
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
  'Projects folder changed. Restart Montaz so live updates from the AI follow it.': 'Ο φάκελος άλλαξε. Κάνε επανεκκίνηση στο Montaz για να βλέπεις ζωντανά τις αλλαγές του AI εκεί.',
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
  shapes: 'M4 13h7v7H4zM12 3l4.5 7.5h-9zM17.5 13a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z',
  captions: 'M3 6h18v12H3zM7 14h4M13 14h4M7 10h2M11 10h6',
  voice: 'M12 4v10M8 8v6a4 4 0 0 0 8 0V8M5 14a7 7 0 0 0 14 0M12 21v-2',
  history: 'M4 12a8 8 0 1 0 2.5-5.8M4 5v4h4M12 8v4l3 2',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  eyeOff: 'M3 3l18 18M10.6 5.2A9.8 9.8 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.2 4M6.2 6.6A17 17 0 0 0 2 12s4 7 10 7c1.6 0 3-.4 4.3-1',
  sound: 'M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6',
  soundOff: 'M4 9v6h4l5 4V5L8 9zM16 9l5 6M21 9l-5 6',
  fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  chip: 'M7 7h10v10H7zM10 10h4v4h-4zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4',
  plug: 'M9 3v5M15 3v5M6 8h12v4a6 6 0 0 1-12 0zM12 18v3',
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4',
  folder: 'M3 6h6l2 2h10v11H3z',
  copy: 'M8 8h11v12H8zM5 16V4h11',
  start: 'M6 5v14M19 5l-9 7 9 7z',
  paw: 'M12 12.2c-2.9 0-5.3 2.7-5.3 4.9 0 1.7 1.5 2.5 2.9 2.1 1.5-.4 3.3-.4 4.8 0 1.4.4 2.9-.4 2.9-2.1 0-2.2-2.4-4.9-5.3-4.9zM5.2 9.2v1.6M9.4 5v2M14.6 5v2M18.8 9.2v1.6',
  fish: 'M3 12c3-4.8 9-6 13.5-2.5L21 6.5v11l-4.5-3C12 18 6 16.8 3 12zM7.8 11.2v.01',
  heart: 'M12 20C7 16.6 4 13.5 4 9.8A4.2 4.2 0 0 1 12 7.9a4.2 4.2 0 0 1 8 1.9C20 13.5 17 16.6 12 20z',
  map: 'M3 6.5L9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20zM9 4v13.5M15 6.5V20',
  cake: 'M4 20h16v-7H4zM4 16.5c1.8 1.4 3.5 1.4 5.3 0s3.6-1.4 5.4 0 3.5 1.4 5.3 0M12 13V9.5M12 6.8c.9-.9.9-1.8 0-3.3-.9 1.5-.9 2.4 0 3.3z',
  bolt: 'M13 3L5 14h6l-1 7 9-11h-6.5z',
  tag: 'M4 4h8l8.5 8.5-8 8L4 12zM8.3 8.3v.01',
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

/** Puts a text on the clipboard, also in a browser that refuses the clipboard API (through a hidden field). */
export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = Object.assign(document.createElement('textarea'), { value: text });
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    if (!ok) throw new Error('Could not copy.');
  }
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

/** A part of a window that opens on a click; closed it is one line: what it is about and how things stand. */
export function Fold({ title, state, open, children }: { title: string; state?: ReactNode; open?: boolean; children: ReactNode }) {
  return (
    <details className="fold" open={open}>
      <summary><b>{title}</b><span>{state}</span></summary>
      <div>{children}</div>
    </details>
  );
}

/** A date (and its time) as the language of the interface writes it; in English, as this computer does. */
export const day = (time: number | string, withTime = false) => {
  const as = getState().lang === 'el' ? 'el-GR' : undefined;
  return withTime ? new Date(time).toLocaleString(as) : new Date(time).toLocaleDateString(as);
};

export const fmt = (t: number) => {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
};
