# Montaz

Open-source, AI-first video editor (Electron + React + FFmpeg). Claude, ChatGPT or another AI app edits projects through the MCP server in `mcp/server.mjs`; ElevenLabs provides voiceover, transcription, music and sound effects; whisper.cpp transcribes for free on the computer.

## Two kinds of work in this folder

**Editing videos** (the usual case): use the `montaz` MCP tools; a new video begins with `start_video` (`/hunting`, `/family`, `/new-video`… do that). `.claude/skills/montaz-editor/SKILL.md` has the rest. Do not edit `project.json` files by hand: the tools keep versions for undo and keep the open app in sync.

**Developing Montaz itself**: read `docs/DEVELOPING.md` before the first change. It has the layout, which test belongs to which file, and the things that are easy to get wrong.

## Always

- User data lives outside this folder: projects in `~/Montaz`; settings, the ElevenLabs key and the person's own notes in `~/.montaz`. Never print or commit the key, and never copy anything of theirs into the repository.
- The repository is public: names, places, dates and recordings in examples and tests are made up.
