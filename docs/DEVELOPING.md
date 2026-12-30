# Developing Montaz

For people and AI apps that change Montaz itself. (Editing videos with it: the `montaz` tools, see [CLAUDE.md](../CLAUDE.md).)

## Layout

| Folder | What it is |
|---|---|
| `shared/` | Pure functions: the project model and every timeline operation. Used by the window, the server, the exporter and the MCP server alike. New editing features start here. |
| `core/` | The Node side: files, FFmpeg, ElevenLabs, whisper.cpp, projects, exports. |
| `server/index.mjs` | Local HTTP server (127.0.0.1 and a token): serves the window, media and a JSON API. |
| `electron/` | `main.mjs` (the window, or headless with `--montaz-render=job.json`), `render.mjs` (the frame-exact exporter), `updater.mjs`. |
| `mcp/` | `server.mjs` (the tools for AI apps), `guides/` (longer explanations the AI reads only when it needs them, `guide`). |
| `src/` | The window (React). `Stage.tsx` draws the timeline at a time `t`; the preview and the exporter both use it. |

### `shared/`

- `model.js`: projects, tracks, clips and all operations on them.
- `colour.js`: colour correction, curves, `.cube` files (drawn on the graphics card by `src/colour.ts`).
- `speed.js`: speed along a clip. Always use `sourceAt` / `localAt` between timeline and file time, never `in + t * speed`.
- `motion.js`: a picture that moves through several points (`motion.keys`; seconds of the file for videos, into the clip for the rest). Whatever changes what second 0 of a clip's time means must also call `shiftKeys`.
- `moments.js`: shots and beats found in a file, seen from a clip. `subtitles.js`: SRT, WebVTT and text out, SRT and VTT in. `layout.js`: texts out of the frame or on top of each other.
- `repair.js`, `smooth.js`: where a repaired or smoothed copy came from. `clean.js`: the kinds of noise cleaning.
- `feed.js`: which part of a video's picture a clip shows, and at what size. `plain.js`: which moments are footage and nothing else.
- `check.js`: what looks wrong in a film, from the timeline alone.
- `kinds.js`: what an AI app should know about each kind of video. `request.js`: a video ordered in the window, put into words.
- `graphics.js`, `graphics-draw.js`, `icon-data.js`: the ready graphics. The first says what there is and what each takes (names in both languages, limits), the second draws them as HTML. A project keeps only `piece: { id, …values }`, so a better drawing reaches old projects too: never change what a field means. A new piece is an entry in each file and nothing else; the window, the tools and the guide read them. The icons are made by `scripts/make-icons.mjs`.
- `story.js`, `recipes.js`, `looks.js`, `gfx.js`, `maps.js`: whole videos in scenes, and what they are drawn with.

### `core/`

- Projects: `project.mjs` (storage, versions, id checks), `bundle.mjs` (`.montaz` files: a ZIP with project, media, versions), `config.mjs`, `paths.mjs`, `presence.mjs` (which AI apps are connected).
- Media: `media.mjs` (FFmpeg, probe, import, thumbnails, silences), `light.mjs` (small copies for the preview), `sheet.mjs` (many pictures in one, with numbers on them), `survey.mjs` (a whole folder of footage), `lottie.mjs`.
- Exports: `render-client.mjs` (starts headless jobs), `frames.mjs` (pictures of a video by time), `feed.mjs` (hands them to the page that draws), `direct.mjs` (footage straight to the encoder; plans an export), `mix.mjs` (the sound, mixed meanwhile; in stretches, because Windows cuts long command lines), `machine.mjs` (what the computer has, how long an export takes, whether there is room), `filmcheck.mjs` (a finished file looked at once more).
- Copies of a part of a recording: `repair.mjs` (shake, grain, haze and softness in one pass, always from the original), `smooth.mjs` (in-between pictures, after the repair), `shake.mjs` and `grain.mjs` (how much there is; a steady copy that shakes more than its original is thrown away), `copies.mjs` (one job at a time, progress, stop), `stretch.mjs` (the sound of a clip at its speed).
- Finding and measuring: `moments.mjs` (shots by sound, by the kick of the picture or by the gun that jumps in it, beats), `colourmatch.mjs`, `audioclean.mjs`, `voicecheck.mjs`.
- Speech: `elevenlabs.mjs`, `whisper.mjs` (downloads whisper.cpp and a model once, checked by SHA-256; picks local or ElevenLabs).
- AI apps: `kinds.mjs` (a person's own notes, on their computer only), `assistants.mjs` (makes `~/Montaz` ready for Claude and ChatGPT, builds the links that open them).
- Stories: `stories.mjs`, `translate.mjs`, `deliver.mjs`, `looks.mjs`, `fontdata.mjs`. Several jobs side by side: `pool.mjs`.

## Commands

- `npm start`: build the window and open the app. `npm run app` skips the build.
- `npm run build`: build the window into `dist/`. Needed after any change in `src/` or `shared/`: the exporter and the MCP tools `render_frames` and `export_video` use the built window. Do not build while a test or an export runs.
- `npm run skills`: write the ready commands (`.claude/skills`, `.agents/skills`, `.codex`) again. Needed after any change in `shared/kinds.js` or `core/assistants.mjs`.
- `npm run server`: the server alone on port 5177 (the window in a browser at `http://localhost:5177/?token=…`).
- `npx tsc --noEmit`: types of the window.
- `npm run dist:win` / `npm run dist:mac`: installers (and a portable zip on Windows) into `release/`. `scripts/dist.mjs` builds in a temporary folder, because antivirus folder guards stop the unsigned installer from writing into Documents or OneDrive. The Mac one must be built on a Mac. The icon comes from `build/icon.png` (`npm run icon` draws it). React and the fonts are devDependencies on purpose: Vite bundles them, so they need not ship.

## Tests

Each prints what it checked and ends with an error when something is wrong. They make their own recordings, use throwaway folders, and need no key and no network.

| After touching | Run |
|---|---|
| anything | `node test/names.mjs` (2 s: names that are not defined, texts of the window without Greek) |
| `shared/model.js`, `src/Stage.tsx`, `electron/render.mjs` | `npm test`, `node test/accuracy.mjs`, `node test/mcp.mjs` |
| `shared/graphics.js`, `shared/graphics-draw.js`, `shared/maps.js` | `node test/graphics.mjs` (every piece in three shapes, words that are too long, words that try to get out) |
| `core/frames.mjs`, `core/feed.mjs`, `shared/feed.js`, `src/feed.ts` | `node test/frames.mjs`, `node test/accuracy.mjs` |
| `core/direct.mjs`, `shared/plain.js` | `node test/direct.mjs` |
| `core/light.mjs`, `core/media.mjs`, `src/light.ts` | `node test/light.mjs` |
| `core/machine.mjs` | `node test/machine.mjs` |
| `core/survey.mjs`, `core/sheet.mjs` | `node test/survey.mjs` |
| `shared/check.js`, `core/filmcheck.mjs` | `node test/check.mjs` |
| `shared/kinds.js`, `shared/request.js`, `core/kinds.mjs`, `core/assistants.mjs`, `mcp/guides/` | `npm run skills`, `node test/kinds.mjs` |
| `mcp/server.mjs` | `node test/mcp.mjs`, `node test/newvideo.mjs` (a new video the way the ready commands make one) |
| `shared/subtitles.js`, `core/bundle.mjs`, `core/project.mjs`, `server/index.mjs` | `node test/files.mjs` (also hostile `.montaz` files and the server's token and path checks) |
| `shared/speed.js`, `core/stretch.mjs` | `node test/speed.mjs` |
| `core/mix.mjs` | `node test/mix.mjs`, `node test/speed.mjs` |
| `shared/motion.js`, splitting and cutting in `shared/model.js` | `node test/motion.mjs` |
| `shared/moments.js`, `core/moments.mjs` | `node test/moments.mjs` |
| `shared/colour.js`, `core/colourmatch.mjs`, `src/colour.ts`, `drawExact` in `src/Stage.tsx` | `node test/colour.mjs` |
| `core/repair.mjs`, `core/shake.mjs`, `core/grain.mjs`, `core/copies.mjs`, `shared/repair.js` | `node test/repair.mjs` |
| `core/smooth.mjs`, `shared/smooth.js` | `node test/smooth.mjs`, `node test/motion.mjs` |
| `core/audioclean.mjs`, `shared/clean.js` | `node test/audio.mjs` |
| `core/whisper.mjs` | `node test/whisper.mjs` |
| `core/elevenlabs.mjs` | `node test/elevenlabs.mjs` |

`MONTAZ_TEST_APP=<Montaz.exe> node test/mcp.mjs` runs the MCP test against a packaged build. `MONTAZ_NO_GPU=1` before a test draws as on a computer without a graphics card, which the machines that run the tests on GitHub are.

## Things that are easy to get wrong

**Exports**
- The exporter captures an offscreen Chromium window. A captured picture counts only when the counter strip under the stage shows the frame that was asked for, and the strip changes *after* everything is drawn (`RenderApp.tsx`). Pictures of videos come from FFmpeg by their time (`core/feed.mjs`); where a `<video>` must be used after all, its picture is copied to a canvas and checked by its media timestamp (`drawExact` in `Stage.tsx`). Keep these checks: `test/accuracy.mjs` fails without them.
- A graphic lives in a process of its own. That its script has run does not mean that its picture is on the screen, and waiting a number of animation frames does not help. In the exporter it marks every moment with a few invisible dots and answers when the browser reports them shown (Element Timing, `SHOWN` in `Stage.tsx`); `accuracy.mjs` has heavy graphics for it.
- A graphic's script can run before its frame has a size and before its fonts are in: whatever is measured once must be measured again after both.
- Where one video fills the frame and nothing lies on it, its pictures go straight from the recording to the encoder. `shared/plain.js` must follow every rule of `Stage.tsx` about what covers what: a new effect that `Stage.tsx` draws needs a line there.
- Exports, repairs and everything that measures read the recording itself (`sourceFile`), never a light copy.
- Without a graphics card the browser makes the blue of HD video paler than it is. The page finds out by drawing pure blue (`src/feed.ts`) and then gets its pictures as RGB from FFmpeg.
- End an FFmpeg that is not wanted any more with `SIGKILL`. Asked to end (`SIGTERM`), it first wants to write what nobody reads, and on a Mac it stays for ever.
- Say the colours to FFmpeg every time. It takes untagged files as BT.601, turns full range into limited without a word, and `lut1d` / `lut3d` cut decimals.

**Safety**
- Motion graphics run in a sandboxed iframe (`sandbox="allow-scripts"`, no same-origin) with a CSP that blocks requests, and are scrubbed by time; they must not use timers. Keep the CSP: a `.montaz` file from someone else must not be able to reach the API. Lottie animations are drawn in the same frame by lottie-web's *light* build (no expressions, so no code from the file runs). Keep both.
- The local server takes the token in the query string only for GET and HEAD (media for `<video>`, the event stream); anything that changes state needs the `x-montaz-token` header.
- `openAssistant` in `electron/main.mjs` opens only links that `isAppLink` accepts.

**The timeline**
- Transitions happen at the start of the incoming clip: the clip that ends there on the same track is held underneath for the transition's length (`trackTransitions`, `transitionLook`). Each picture sits in a box that is always there, so a video or graphic is never mounted anew when a transition starts.
- `p.tracks` goes from the top down.

**For AI apps**
- Every message carries the listed tools and the server's instructions. Keep them short: a rare tool belongs behind `more` (it is there unless `CORE` in `mcp/server.mjs` names it), a long explanation in `mcp/guides/`.
- Answers say what was done and what to do next, in few words. Pictures are the dearest thing to send: one sheet rather than eight pictures.

**Privacy**
- This repository is public. Examples, tests and texts are made up: no names, places, dates or recordings of real people. What a person likes lives in `~/.montaz/kinds` and never goes into `shared/kinds.js`.
