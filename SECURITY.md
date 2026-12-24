# Security policy

## Reporting a vulnerability

Please **do not** open a public issue for a security problem. Report it privately through GitHub: **Security → Report a vulnerability** on this repository (private vulnerability reporting). Include what an attacker could do, the steps to reproduce, and the Montaz version.

You will get a first answer within a week. Once a fix is released, the advisory is published with credit to you, unless you prefer otherwise.

## Supported versions

Only the latest release gets security fixes.

## How Montaz protects you

- **No network by default.** Montaz has no telemetry, and it looks for updates only if you allow it. It contacts ElevenLabs only when you ask for a voiceover, transcript, sound or music, with your own key ([privacy policy](PRIVACY.md)).
- **Local server, locked down.** The editor's server listens on `127.0.0.1` only, accepts only the `127.0.0.1`/`localhost` host names, and needs a random token on every request. Changes need the token in a header, which web pages from other origins cannot send. Responses carry `Referrer-Policy: no-referrer`.
- **Motion graphics are sandboxed.** HTML graphics run in a sandboxed frame with a content security policy that blocks requests (fetch, XHR, WebSocket, forms), so a graphic cannot reach the Montaz server or send data anywhere.
- **Project files from others are treated as untrusted.** Opening a `.montaz` file always creates a new project; archive entries that try to leave the project folder are skipped; network paths (`\\server\share`) are not followed; checksums are verified.
- **Electron hardening.** Context isolation and the renderer sandbox are on; there is no Node.js in the page; navigation away from the app and new windows are blocked (links open in your browser); camera, microphone and other permissions are refused; the app opens only folders and media files with the system.
- **Opening an AI app.** The buttons open only links of the two known apps (`claude://code/new`, `codex://new`), built by Montaz itself; the connection is written only into the Montaz projects folder.
- **Paths are checked.** Project and job ids cannot contain path separators; exports write only `.mp4`, subtitles only `.srt`/`.vtt`/`.txt`, project copies only `.montaz`.
- **Secrets.** The ElevenLabs key is stored only in `~/.montaz/config.json`. It is never sent to the interface, written into a project, or shown to an AI app.
- **Dependencies.** Dependabot watches the npm packages and GitHub Actions. CI fails if a package that ships with the app has a known vulnerability. Some build-only tools may carry advisories that do not reach the installed app; they are updated as fixes appear upstream.

## Known limitations

- The Windows releases are not code-signed yet; the macOS app is signed and notarized since 0.5.2 (see the [code signing policy](README.md#code-signing-policy)).
- Montaz reads video files with FFmpeg. As with any video program, opening media from people you do not trust carries some risk; keep Montaz updated.
