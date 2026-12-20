# Montaz

Open-source, AI-first video editor (Electron + React + FFmpeg). Claude edits projects through the MCP server in `mcp/server.mjs`; ElevenLabs provides voiceover, transcription, music and sound effects; whisper.cpp transcribes for free on the computer.

## Two kinds of work in this folder

**Editing videos** (the usual case): use the `montaz` MCP tools. Follow `.claude/skills/montaz-editor/SKILL.md`. Do not edit `project.json` files by hand — the tools keep versions for undo and keep the open app in sync.

**Developing Montaz itself**: see the layout below.

## Layout

- `shared/model.js` — the project model and every timeline operation (pure functions; used by the UI, the server and the MCP server alike). New editing features start here. `shared/colour.js` — colour correction: settings, curves, `.cube` files (drawn on the graphics card by `src/colour.ts`). `shared/speed.js` — speed along a clip: always use `sourceAt` / `localAt` to go between timeline and file time, never `in + t * speed`. `shared/subtitles.js` — SRT/WebVTT/text out, SRT/VTT in.
- `core/` — Node side: `project.mjs` (storage, versions, id checks), `bundle.mjs` (`.montaz` files: a ZIP with project, media, versions; open/save), `media.mjs` (FFmpeg: probe, proxies, thumbnails, silences, contact sheets), `audioclean.mjs` (background noise: measures it in the pauses, cleans a copy with FFmpeg or the ElevenLabs Voice Isolator), `colourmatch.mjs` (measures clips and works out the correction that brings them to one look), `stretch.mjs` (the sound of a clip at its speed), `repair.mjs` (shaky footage made steady, in a copy of a part of the file; `shared/repair.js` says where the copy came from; always made from the original, in-between pictures come after it), `shake.mjs` (how much a recording shakes; a steady copy that shakes more than its original is thrown away), `copies.mjs` (what the makers of copies share: one job at a time, progress, stop), `smooth.mjs` (in-between pictures for slow motion, in a copy of a part of the file; `shared/smooth.js` says where the copy came from), `elevenlabs.mjs`, `whisper.mjs` (free transcription: downloads whisper.cpp and a model once, checked by SHA-256; picks local or ElevenLabs), `lottie.mjs` (reads .json / .lottie animations), `render-client.mjs` (starts headless render jobs), `config.mjs`.
- `server/index.mjs` — local HTTP server (127.0.0.1 + token): serves the UI, media and a JSON API.
- `electron/` — `main.mjs` (window, or headless with `--montaz-render=job.json`), `render.mjs` (frame-exact exporter).
- `mcp/server.mjs` — MCP tools.
- `src/` — React UI. `Stage.tsx` draws the timeline at a time `t`; the preview and the exporter both use it.

## Commands

- `npm start` — build the UI and open the app. `npm run app` skips the build.
- `npm run build` — build the UI to `dist/` (needed after any change in `src/` or `shared/`; the exporter and the MCP `render_frames` / `export_video` tools use the built UI).
- `npm test` — engine smoke test. `node test/accuracy.mjs` — frame-accuracy test of the exporter. `node test/mcp.mjs` — MCP tools over stdio. Run all three after touching `electron/render.mjs`, `src/Stage.tsx` or `shared/model.js`. `node test/files.mjs` — subtitles, `.montaz` files (including hostile ones) and the local server's token/path checks; run it after touching `shared/subtitles.js`, `core/bundle.mjs`, `core/project.mjs` or `server/index.mjs`. `node test/elevenlabs.mjs` — the ElevenLabs module against a local stand-in (no key, no credits); run it after touching `core/elevenlabs.mjs`. `node test/audio.mjs` — background noise: finds hum, hiss, rumble and clicks in made-up recordings, cleans them, checks the voice keeps its level and length; run it after touching `core/audioclean.mjs` or `shared/clean.js`. `node test/whisper.mjs` — free transcription with a stand-in for whisper.cpp and a local server for the downloader (nothing downloaded); run it after touching `core/whisper.mjs`. `node test/speed.mjs` — speed ramps: right frames and sound in time; run it after touching `shared/speed.js` or `core/stretch.mjs`. `node test/steady.mjs` — steadying a recording with a known shake; run it after touching `core/repair.mjs`, `core/copies.mjs` or `shared/repair.js`. `node test/smooth.mjs` — in-between pictures against a real 120 fps recording; run it after touching `core/smooth.mjs` or `shared/smooth.js`. `node test/colour.mjs` — colour correction and LUTs, in still frames and an export; run it after touching `shared/colour.js`, `core/colourmatch.mjs`, `src/colour.ts` or `drawExact` in `src/Stage.tsx`.
- `npm run server` — the server alone on port 5177 (UI in a browser at `http://localhost:5177/?token=…`).
- `npm run dist:win` / `npm run dist:mac` — installers (plus a portable zip on Windows) copied into `release/`; `scripts/dist.mjs` builds in a temp folder because antivirus folder guards block the unsigned installer from writing into Documents/OneDrive (the Mac one must be built on a Mac; icon from `build/icon.png`, redrawn by `npm run icon`). `MONTAZ_TEST_APP=<Montaz.exe> node test/mcp.mjs` runs the MCP test against a packaged build. React and the fonts are devDependencies on purpose: Vite bundles them, so they need not ship.

## Things that are easy to get wrong

- The exporter captures an offscreen Chromium window. A captured picture is accepted only when the counter strip under the stage shows the frame number that was asked for, and the strip is updated *after* everything is drawn (`RenderApp.tsx`). Video frames are copied to a canvas and checked by their media timestamp (`drawExact` in `Stage.tsx`). Keep both checks; `test/accuracy.mjs` fails without them.
- Motion graphics run in a sandboxed iframe (`sandbox="allow-scripts"`, no same-origin) with a CSP that blocks requests, and are scrubbed by time; they must not use timers. Keep the CSP: a `.montaz` file from someone else must not be able to reach the API. Lottie animations are drawn in the same sandboxed frame by lottie-web's *light* build (no expressions, so no code from the file runs); keep both.
- Transitions happen at the start of the incoming clip: the clip that ends there on the same track is held underneath for the transition's length (`trackTransitions`, `transitionLook` in `shared/model.js`). Each picture sits in a box that is always there, so a video or graphic is never remounted when a transition starts.
- The local server accepts the token in the query string only for GET/HEAD (media for `<video>`, the event stream); anything that changes state needs the `x-montaz-token` header.
- User data lives outside the repo: projects in `~/Montaz`, settings and the ElevenLabs key in `~/.montaz/config.json`. Never print or commit the key.
