# Privacy policy

This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it.

In detail:

- **No telemetry, no accounts.** Montaz does not report usage, crashes or anything else.
- **Update checks, only if you say yes.** The first time, Montaz asks whether it may look for new versions. Only after a yes (or when you press *Check now* in Settings → Updates) does it read the public release list of `github.com/TeraBurn/montaz`, at start and every 6 hours. It sends no information about you or your projects; GitHub sees an ordinary web request from your computer, under [GitHub's privacy statement](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement). A new version is downloaded only when you press *Download and install*. You can switch the checks off at any time.
- **Your projects stay on your computer.** Projects, media references, versions and exports are plain files in `~/Montaz`; settings are in `~/.montaz/config.json`. The editor's local server listens on `127.0.0.1` only and every request needs a random token, so other computers cannot reach it.
- **ElevenLabs, only when you ask.** If you add an ElevenLabs API key and use voiceover, transcription, sound effects or music, Montaz sends the text, audio or prompt needed for that request to ElevenLabs (`api.elevenlabs.io`). Their [privacy policy](https://elevenlabs.io/privacy-policy) applies to that data. Without a key, nothing is sent.
- **Claude, only through your own Claude app.** When you let Claude edit a project, the Montaz MCP server runs on your computer and answers your Claude client (Claude Code or Claude Desktop). What Claude reads through it, such as project descriptions, transcripts or rendered frames, becomes part of your conversation with Claude and is handled under [Anthropic's privacy policy](https://www.anthropic.com/legal/privacy). Montaz itself does not contact Anthropic.
- **Links you click** open in your normal web browser.

---

**Ελληνικά:** Το Montaz δεν στέλνει καμία πληροφορία σε άλλα συστήματα του δικτύου, εκτός αν το ζητήσει ρητά ο χρήστης. Δεν έχει τηλεμετρία. Ελέγχει για νέες εκδόσεις στη δημόσια σελίδα του στο GitHub μόνο αν του πεις «ναι» (ή πατήσεις «Έλεγχος τώρα»), και κατεβάζει ενημέρωση μόνο όταν το πατήσεις εσύ. Τα έργα μένουν στον υπολογιστή σου. Στο ElevenLabs πηγαίνουν δεδομένα μόνο όταν ζητάς αφήγηση, μεταγραφή, ήχο ή μουσική με το δικό σου κλειδί. Στο Claude φτάνουν μόνο όσα διαβάζει το Claude μέσα από τη δική σου συνομιλία.
