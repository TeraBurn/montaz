// Makes Montaz at home in the AI apps: Claude (its Code tab) and ChatGPT (whose Codex part works with folders). Both open
// a folder and find in it the connection, the ready commands (/hunting, /family…) and a few words about the place. These
// files go into the projects' folder (~/Montaz) when the person presses a button there, and the repository carries the
// same commands for those who work in it (npm run skills). Nothing outside that folder is written: not the settings of the
// AI apps, no permissions. Each app asks the person itself before it uses what it finds, and nothing is ever sent for them.
import fs from 'node:fs';
import path from 'node:path';
import { KINDS } from '../shared/kinds.js';

export const MARK = 'Made by Montaz';
const NOTE = `<!-- ${MARK}: it writes this file anew, so changes here are lost. -->`;
const text = JSON.stringify; // a JSON string is a string in YAML and in TOML too
const GUIDES = '`speech` (cleaning up a recording, captions, subtitles), `effects` (speed, zoom, repairs, colours, transitions), `graphics`, `narration` (from a script or a finished narration), `stories` (drawn scenes, the same video in another language), `formats` (vertical, project files)';

const skill = ({ name, about, hint, body }) => `---\nname: ${name}\ndescription: ${text(about)}\n${hint ? `argument-hint: ${text(hint)}\n` : ''}---\n\n${NOTE}\n\n${body}\n`;

/** The ready commands of an app ('claude' or 'chatgpt'): [{ name, about, hint, body }]. */
export function commands(app) {
  const claude = app === 'claude';
  const begin = claude ? '`start_video` (`mcp__montaz__start_video`)' : '`start_video`';
  const bodyFor = (film, kind) => `They want ${film}, made with Montaz. ${claude ? 'What they wrote with the command (nothing, when it is empty):\n\n$ARGUMENTS' : 'What they want in it is in their message.'}

1. Call the Montaz tool ${begin} with ${kind} and, as \`footage\`, the folders or files they named (absolute paths; what they wrote after a path is their wish). It answers with how such a video is made, what this person likes, how strong their computer is and what is in the folder.
2. Follow that answer. Do not ask them to explain what such a video needs: ask only what the answer leaves open, once, everything together, with your suggestion for each, in their language.
3. No folder named? Ask for it in one line. They may also mean a project that is there (\`list_projects\`).
4. No Montaz tools here? Then Montaz is not connected: tell them to open Montaz, press "Connect AI" (Greek: «Σύνδεση με AI») and follow what it says. Do not edit the video with anything else.`;
  return [
    ...KINDS.map((k) => ({
      name: claude ? k.id : `${k.id}-video`,
      about: `Makes ${k.film.en} with Montaz, the video editor on this computer. ${k.what.en} For whoever asks for one, in any language (Greek: ${k.name.el}).`,
      hint: '[folder with the footage] [what you want in it]',
      body: bodyFor(k.film.en, `\`kind: "${k.id}"\``),
    })),
    {
      name: 'new-video',
      about: 'Makes any other new video with Montaz, the video editor on this computer, from footage, photographs or a text (Greek: νέο βίντεο).',
      hint: '[folder with the footage] [what you want]',
      body: bodyFor('a new video', '`kind`: the words they used for it, if any,'),
    },
    {
      name: 'montaz-editor',
      about: 'Edits videos with Montaz through its tools: changes to a project, cleaning up a recording, captions, titles, motion graphics, music, colours, slow motion, other formats, export. Whenever somebody asks to edit, caption, repurpose or export a video.',
      body: `You edit through the \`montaz\` tools. The person watches the result live in the Montaz window and may change things there too: build on what they changed by hand.

- A new video: \`start_video\` first, and follow its answer. It knows ${KINDS.map((k) => k.id).join(', ')} videos, what this person likes, their computer and their folder.
- A project that is there: \`get_project\` first. Real ids, never guessed ones.
- How something is done well, step by step: \`more {tool: "guide", args: {about: "…"}}\` with ${GUIDES}.
- A tool that is not listed runs through \`more\`: \`more {tool: "set_captions"}\` shows its parameters, \`more {tool: "set_captions", args: {…}}\` runs it.
- After changes, look: \`check_video\`, then \`render_frames\` with \`sheet: true\`. Is every text readable and inside the frame, clear of faces and of other texts? Does the picture fill the canvas?
- End with a short summary in the person's language, in plain words. Every change is a version marked AI in History and can be undone.
- ElevenLabs costs credits: never make the same text twice unless asked, and ask before more than about a minute of voice or music.
- They correct your taste (music, speed, length, style)? \`more {tool: "remember"}\` keeps it for next time, on their computer only.
- Never change a \`project.json\` by hand: the tools keep versions for undo and the open window in step.`,
    },
  ];
}

/** The commands as files: [{ file, text }], paths with "/" from the folder they belong in. */
export const commandFiles = () => [
  ...commands('claude').map((c) => ({ file: `.claude/skills/${c.name}/SKILL.md`, text: skill(c) })),
  ...commands('chatgpt').map((c) => ({ file: `.agents/skills/${c.name}/SKILL.md`, text: skill({ ...c, hint: '' }) })),
];

/** The connection for ChatGPT / Codex: .codex/config.toml of a folder. */
export function codexConfig({ command, args = [], env = null }) {
  const vars = Object.entries(env || {}).map(([k, v]) => `${k} = ${text(v)}`);
  return `# ${MARK}: the connection of ChatGPT (Codex) with Montaz in this folder.
[mcp_servers.montaz]
command = ${text(command)}
args = [${args.map(text).join(', ')}]
startup_timeout_sec = 30
tool_timeout_sec = 1800
${vars.length ? `\n[mcp_servers.montaz.env]\n${vars.join('\n')}\n` : ''}`;
}

/** A few words about the folder, for whoever opens it (CLAUDE.md, AGENTS.md). */
const placeNote = (app) => `${NOTE}

# The Montaz folder

Montaz, the video editor on this computer, keeps the person's projects here. You edit them with the tools of the \`montaz\` server, never by changing \`project.json\` files, and nothing in \`projects/\` is moved or deleted by hand. The person makes videos and does not write code: speak their language, in plain words, and tell them what you did in terms of the video.

Ready ${app === 'claude' ? 'commands' : 'skills'}: ${commands(app).filter((c) => c.name !== 'montaz-editor').map((c) => (app === 'claude' ? '/' : '') + c.name).join(', ')}.
\`start_video\` tells what this person likes; \`more {tool: "remember"}\` keeps a new taste for next time.
`;

const read = (file) => {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
};

/** Adds the connection to a folder's .mcp.json and leaves whatever else is in it. True when it changed; throws when it cannot be read. */
function connectClaude(dir, mcp) {
  const file = path.join(dir, '.mcp.json');
  const old = read(file);
  const all = old?.trim() ? JSON.parse(old) : {};
  if (JSON.stringify(all.mcpServers?.montaz) === JSON.stringify(mcp)) return false;
  fs.writeFileSync(file, `${JSON.stringify({ ...all, mcpServers: { ...all.mcpServers, montaz: mcp } }, null, 2)}\n`);
  return true;
}

/** Has this folder been made ready before? */
export const isReady = (dir) => !!read(path.join(dir, '.claude', 'skills', 'new-video', 'SKILL.md'))?.includes(MARK);

/**
 * Makes a folder ready for Claude and ChatGPT. Files Montaz did not write are left as they are and named in `kept`;
 * commands an older Montaz wrote and this one no longer has are taken away.
 * `mcp`: { command, args, env } of the Montaz server. Returns { written, kept }.
 */
export function makeReady(dir, mcp) {
  const files = [
    ...commandFiles(),
    { file: '.codex/config.toml', text: codexConfig(mcp) },
    { file: 'CLAUDE.md', text: placeNote('claude') },
    { file: 'AGENTS.md', text: placeNote('chatgpt') },
  ];
  const written = [];
  const kept = [];
  for (const f of files) {
    const at = path.join(dir, f.file);
    const old = read(at);
    if (old === f.text) continue;
    if (old !== null && !old.includes(MARK)) {
      kept.push(f.file);
      continue;
    }
    fs.mkdirSync(path.dirname(at), { recursive: true });
    fs.writeFileSync(at, f.text);
    written.push(f.file);
  }
  try {
    if (connectClaude(dir, mcp)) written.push('.mcp.json');
  } catch {
    kept.push('.mcp.json');
  }
  const now = new Set(files.map((f) => f.file));
  for (const place of ['.claude/skills', '.agents/skills']) {
    for (const name of fs.existsSync(path.join(dir, place)) ? fs.readdirSync(path.join(dir, place)) : []) {
      const file = `${place}/${name}/SKILL.md`;
      if (now.has(file) || !read(path.join(dir, file))?.includes(MARK)) continue;
      fs.rmSync(path.join(dir, file));
      try {
        fs.rmdirSync(path.join(dir, place, name)); // only when nothing else is in it
      } catch {
        /* the person keeps something there */
      }
    }
  }
  return { written, kept };
}

/** At the start of the app: a folder made ready earlier gets this version's commands and this place of the program. */
export function keepReady(dir, mcp) {
  try {
    if (isReady(dir)) makeReady(dir, mcp);
  } catch {
    /* a folder that cannot be written now stays as it was */
  }
}

const LONGEST = 2000; // Windows opens links of up to 2,081 characters

/** The link that opens an AI app in a folder with a message written, not sent. */
export function appLink(app, { message, folder }) {
  const [m, f] = [encodeURIComponent(message), encodeURIComponent(folder)];
  const link = app === 'chatgpt' ? `codex://new?prompt=${m}&path=${f}` : app === 'claude' ? `claude://code/new?q=${m}&folder=${f}` : null;
  if (!link) throw new Error('Montaz can open Claude or ChatGPT.');
  if (link.length > LONGEST) throw new Error('The message is too long for a link: copy it instead.');
  return link;
}

/** The only links the desktop app opens for the window by itself: a new conversation in one of these two apps. */
export const isAppLink = (link) => /^(claude:\/\/code\/new\?|codex:\/\/new\?)[\x21-\x7e]+$/.test(String(link)) && String(link).length <= LONGEST;
