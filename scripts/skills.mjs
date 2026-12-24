// Writes the ready commands (/hunting, /family…) into this repository for Claude and for ChatGPT / Codex, from
// shared/kinds.js and core/assistants.mjs:  npm run skills
// The Montaz app writes the same ones into a person's projects' folder. test/kinds.mjs fails when these are out of date.
import fs from 'node:fs';
import path from 'node:path';
import { APP_ROOT } from '../core/config.mjs';
import { codexConfig, commandFiles } from '../core/assistants.mjs';

for (const { file, text } of [...commandFiles(), { file: '.codex/config.toml', text: codexConfig({ command: 'node', args: ['mcp/server.mjs'] }) }]) {
  const at = path.join(APP_ROOT, file);
  fs.mkdirSync(path.dirname(at), { recursive: true });
  fs.writeFileSync(at, text);
  console.log(file);
}
