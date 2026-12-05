# Changelog

## Unreleased

**A whole video in one step**
- `make_narrated_video` (MCP): a narration, its SRT and a few pictures become a finished Short or YouTube video — background, a picture per scene with a slow zoom, subtitles, keyword labels, a hook title, the subject's name and a closing card. Every part is an ordinary clip you can change afterwards.
- Looks: built-in `sea` (underwater, for nature and fish videos) and `studio`; `save_look` keeps your brand and closing card in `<workspace>/looks`, `list_looks` shows them.
- `find_material` lists the narration, subtitles and pictures in a folder; `read_subtitles` reads an SRT with its times.
- Files and folders whose accented names were saved on a Mac (Unicode NFD, common on OneDrive) now open when typed normally, in every tool that takes a path.

**Fixes**
- An export whose starting program was closed midway (for example Claude's session) no longer shows "rendering" forever; its status says it stopped, so it can be started again.

## 0.2.0

**Updates**
- Montaz can check GitHub Releases for a new version (at start and every 6 hours). It asks once before checking at all; Settings → Updates has the switch and a "Check now" button.
- Windows installer builds update in place: "Download and install", then "Restart to update". No uninstall, projects and settings kept; the download is checked against the SHA-512 in the release before it runs. Portable zip and macOS builds open the download page instead.

**Project files**
- File menu: New, Open project file, Open project folder, Save (Ctrl+S, keeps a named version), Save a copy as `.montaz` (with or without media), subtitles in and out, Show project folder, keyboard shortcuts.
- `.montaz` files open as new projects; double-clicking one in Explorer/Finder opens it in Montaz.
- The projects folder can be changed in Settings; the home screen shows where projects are kept.

**Captions and subtitles**
- New caption styles: boxed, pop, reveal, neon, subtitle. Highlight as a colour or a box; optional word pop; shadow and box options.
- Double-click a caption line to correct its words; the timing is kept.
- Export SRT, WebVTT and plain text; import SRT/VTT as editable clips on a Subtitles track; optional `.srt` next to the exported video.

**Editing**
- Shortcuts: K / L, Ctrl+B, Ctrl+D, Ctrl+A, Ctrl+O, Ctrl+E, Ctrl+Shift+S, `?`.

**Claude (MCP)**
- New tools: `rewrite_transcript`, `export_subtitles`, `import_subtitles`, `save_project_file`, `open_project_file`, `duplicate_clips`. `set_captions` knows the new styles and options; `export_video` can write an `.srt`.

**Security**
- Motion graphics cannot make network requests; the local server needs the token in a header for any change, compares it in constant time and sends no Referer; project and job ids cannot be paths; exports and subtitles write only their own file types.
- Electron: permissions refused, navigation away from the app blocked, only media files and folders opened with the system.
- Build tools: `tar` and `minimatch` forced to fixed versions; Dependabot and an audit step in CI.

**Community**
- New README, user guide (English and Greek), roadmap, contributing guide, code of conduct, security policy, issue and pull request templates.

## 0.1.0

First release: timeline editor with captions, titles, motion graphics, ElevenLabs voice/sound/music, frame-exact MP4 export, and 26 MCP tools for Claude.
