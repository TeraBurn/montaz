# Contributing to Montaz

Thank you for helping! Montaz is made for video makers, so contributions of every kind count: bug reports, ideas, translations, caption styles, documentation, videos that show what it can do, and code.

Greek speakers are very welcome to write in Greek. Καλοδεχούμενα και τα ελληνικά.

## Ways to help without writing code

- **Report a bug** with the [bug form](https://github.com/TeraBurn/montaz/issues/new?template=bug_report.yml). A *small copy* of the project (File → Save a small copy, without media) makes most bugs easy to reproduce.
- **Suggest a feature** with the [feature form](https://github.com/TeraBurn/montaz/issues/new?template=feature_request.yml), or start with an idea in [Discussions](https://github.com/TeraBurn/montaz/discussions).
- **Translate the interface.** The strings live in `src/ui.tsx` (Greek is the example; `node test/names.mjs` finds missing ones). A new language is one table of `'English text': 'translation'`.
- **Share what you made** in Discussions → Show and tell. It helps others learn and helps the project get noticed.
- **Improve the guides** in `docs/`.

## Setting up

You need Node.js 20 or newer and Git.

```powershell
git clone https://github.com/TeraBurn/montaz.git
```

```powershell
cd montaz; npm install; npm start
```

Read [docs/DEVELOPING.md](docs/DEVELOPING.md) first: it explains the layout and the few things that are easy to get wrong (the exporter's frame checks, motion graphics without timers, user data outside the repo). Claude Code and ChatGPT's Codex work well on this repository; `CLAUDE.md` and `AGENTS.md` point them to the same page.

## Where things go

- **A new editing operation** starts as a pure function in `shared/model.js` (or `shared/subtitles.js`). The UI, the local server and the MCP server all call the same function, so a feature works for people and for AI apps alike.
- **For AI apps**: add an MCP tool in `mcp/server.mjs` with a clear description; the AI reads the descriptions to decide what to call.
- **A kind of video** (what the AI should know about weddings, cooking, concerts…) is an entry in `shared/kinds.js`; `npm run skills` writes the ready commands from it. Everybody sees these texts, so nothing about any one person belongs there.
- **For people**: the React UI is in `src/`. `Stage.tsx` draws a frame; the preview and the exporter both use it.
- **Caption styles** are entries in `CAPTION_PRESETS` (plus a one-line note in `CAPTION_PRESET_NOTES`). A new style that only combines existing properties needs no other change.

## Before you open a pull request

Run the checks (they need no account or key):

```powershell
npx tsc --noEmit; npm run build; npm test; node test/names.mjs; node test/accuracy.mjs; node test/mcp.mjs; node test/files.mjs
```

[docs/DEVELOPING.md](docs/DEVELOPING.md#tests) says which other test belongs to the part you changed.

- Keep pull requests focused: one feature or fix each.
- Add or extend a test when you change behaviour (`test/files.mjs` is a good, small example).
- Write commit messages that say what changed and why, in plain words.
- If the change is visible, add a screenshot or a short clip to the pull request.
- Never commit an API key, a project from `~/Montaz` or anything from `~/.montaz`, and no names, places or recordings of real people in examples and tests.

CI runs the same checks on Windows for every pull request. Maintainers review as soon as they can; a friendly ping after a week is fine.

## Licence

By contributing you agree that your contribution is released under the project's [MIT licence](LICENSE).

## Code of conduct

Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).
