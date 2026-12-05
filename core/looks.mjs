// The person's own looks, kept as JSON next to their projects: <workspace>/looks/<name>.json.
// A saved look is { base: 'sea', description, brand: { text }, endCard: { default: {...} }, ... } — only what
// differs from the built-in look it starts from (shared/looks.js).
import fs from 'node:fs';
import path from 'node:path';
import { workspaceDir } from './config.mjs';
import { BUILTIN_LOOKS, resolveLook } from '../shared/looks.js';

const dir = () => path.join(workspaceDir(), 'looks');

export function checkLookName(name) {
  const n = String(name || '').normalize('NFC').trim();
  if (!/^[\p{L}\p{N}][\p{L}\p{N} _-]{0,59}$/u.test(n)) throw new Error('A look name is 1–60 letters, digits, spaces, "-" or "_".');
  if (BUILTIN_LOOKS[n]) throw new Error(`"${n}" is a built-in look; save yours under another name.`);
  return n;
}

export function savedLooks() {
  const out = {};
  if (!fs.existsSync(dir())) return out;
  for (const f of fs.readdirSync(dir())) {
    if (!f.endsWith('.json')) continue;
    try {
      out[f.slice(0, -5).normalize('NFC')] = JSON.parse(fs.readFileSync(path.join(dir(), f), 'utf8'));
    } catch {
      // a broken file is skipped, not fatal
    }
  }
  return out;
}

export function saveLook(name, look) {
  const n = checkLookName(name);
  const base = look.base || 'sea';
  const all = savedLooks();
  if (!BUILTIN_LOOKS[base] && !all[base]) throw new Error(`No look called "${base}" to start from.`);
  const clean = JSON.parse(JSON.stringify({ ...look, base }));
  resolveLook({ ...clean }, all); // must resolve
  fs.mkdirSync(dir(), { recursive: true });
  fs.writeFileSync(path.join(dir(), n + '.json'), JSON.stringify(clean, null, 2));
  return n;
}

export const getLook = (name) => resolveLook(name || 'sea', savedLooks());
export const allLookNames = () => [...Object.keys(BUILTIN_LOOKS), ...Object.keys(savedLooks())];
