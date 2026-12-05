# Privacy policy

This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it.

In detail:

- **No telemetry, no accounts, no automatic updates.** Montaz does not report usage, crashes or anything else, and it does not check for updates on its own.
- **Your projects stay on your computer.** Projects, media references, versions and exports are plain files in `~/Montaz`; settings are in `~/.montaz/config.json`. The editor's local server listens on `127.0.0.1` only and every request needs a random token, so other computers cannot reach it.
- **ElevenLabs, only when you ask.** If you add an ElevenLabs API key and use voiceover, transcription, sound effects or music, Montaz sends the text, audio or prompt needed for that request to ElevenLabs (`api.elevenlabs.io`). Their [privacy policy](https://elevenlabs.io/privacy-policy) applies to that data. Without a key, nothing is sent.
- **Claude, only through your own Claude app.** When you let Claude edit a project, the Montaz MCP server runs on your computer and answers your Claude client (Claude Code or Claude Desktop). What Claude reads through it, such as project descriptions, transcripts or rendered frames, becomes part of your conversation with Claude and is handled under [Anthropic's privacy policy](https://www.anthropic.com/legal/privacy). Montaz itself does not contact Anthropic.
- **Links you click** open in your normal web browser.

---

**Ελληνικά:** Το Montaz δεν στέλνει καμία πληροφορία σε άλλα συστήματα του δικτύου, εκτός αν το ζητήσει ρητά ο χρήστης. Δεν έχει τηλεμετρία ούτε αυτόματες ενημερώσεις. Τα έργα μένουν στον υπολογιστή σου. Στο ElevenLabs πηγαίνουν δεδομένα μόνο όταν ζητάς αφήγηση, μεταγραφή, ήχο ή μουσική με το δικό σου κλειδί. Στο Claude φτάνουν μόνο όσα διαβάζει το Claude μέσα από τη δική σου συνομιλία.
