// Finding files whose names were written with a different Unicode form.
//
// Folders made on a Mac (and synced through OneDrive, iCloud or a USB stick) store accented letters
// decomposed (NFD: "ά" = "α" + U+0301). The same name typed on Windows is composed (NFC), so a path that looks
// identical does not open. resolvePath() walks the path and matches each part in either form.
import fs from 'node:fs';
import path from 'node:path';

const same = (a, b) => a.normalize('NFC').toLowerCase() === b.normalize('NFC').toLowerCase();

export function resolvePath(p) {
  if (!p || fs.existsSync(p)) return p;
  const abs = path.resolve(p);
  const { root } = path.parse(abs);
  let cur = root;
  for (const part of abs.slice(root.length).split(/[\\/]+/).filter(Boolean)) {
    const direct = path.join(cur, part);
    if (fs.existsSync(direct)) { cur = direct; continue; }
    let match = null;
    try {
      match = fs.readdirSync(cur).find((n) => same(n, part));
    } catch {
      return p;
    }
    if (!match) return p; // let the caller report the original path
    cur = path.join(cur, match);
  }
  return cur;
}

/** Whether what stands behind an existing place is the rest of a path ("… - Firm\\clips") and not a wish. */
function goesOn(at, rest) {
  if (/^\S*[\\/]/.test(rest)) return true; // "2025\clips"
  const own = rest.split(/["'“«]?(?:\b[A-Za-z]:[\\/]|\\\\)/)[0]; // up to another path that the wish names ("music D:\song.mp3")
  if (own.includes('\\')) return true;
  if (!own.includes('/')) return false;
  // "for Reels/TikTok" is a wish, unless a folder beside this one is called so.
  const name = `${path.basename(at)} ${own.split('/')[0]}`;
  try {
    return fs.readdirSync(path.dirname(at)).some((n) => same(n, name));
  } catch {
    return false;
  }
}

/**
 * A folder or file as somebody wrote it, perhaps with a wish behind it ("D:\Videos up to 3 minutes") or in quotes:
 * { at, rest }. `at` is the longest beginning that exists; when none does, all of it.
 */
export function placeAndRest(words) {
  const said = String(words).trim();
  const [, quoted, behind] = /^["'“«]([^"'”»]+)["'”»]\s*(.*)$/s.exec(said) || [];
  if (quoted && fs.existsSync(resolvePath(quoted))) return { at: resolvePath(quoted), rest: behind.trim() };
  for (let end = said.length; end > 0; end = said.lastIndexOf(' ', end - 1)) {
    const at = resolvePath(said.slice(0, end).replace(/[\s,;]+$/, ''));
    const rest = said.slice(end).trim();
    if (path.isAbsolute(at) && fs.existsSync(at) && !goesOn(at, rest)) return { at, rest };
  }
  return { at: said, rest: '' };
}

const two = (n) => String(n).padStart(2, '0');
/** A date as this computer's clock shows it: "2026-12-24T08:36:05". */
export const localTime = (d = new Date()) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;

export const VIDEO_EXT = ['.mp4', '.mov', '.m4v', '.webm', '.mkv', '.avi', '.mts', '.m2ts', '.ts', '.mpg', '.mpeg', '.vob', '.3gp', '.wmv', '.flv', '.mxf', '.insv', '.360'];
export const IMAGE_EXT = ['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.avif', '.gif', '.svg'];
export const AUDIO_EXT = ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.oga', '.flac', '.opus', '.wma', '.aif', '.aiff'];
const MATERIAL = new Set([...VIDEO_EXT, ...IMAGE_EXT, ...AUDIO_EXT, '.lottie', '.cube', '.srt', '.vtt', '.txt', '.montaz']);

/**
 * Lists media, subtitle and text files under a folder (names in composed form, paths that open).
 * Skips hidden files and node_modules. depth 0 = only the folder itself.
 */
export function listMaterial(folder, { depth = 3, match = '', limit = 400 } = {}) {
  const start = resolvePath(folder);
  if (!fs.existsSync(start) || !fs.statSync(start).isDirectory()) throw new Error(`No folder at ${folder}`);
  const needle = match.normalize('NFC').toLowerCase();
  const out = [];
  const walk = (dir, level) => {
    let names;
    try {
      names = fs.readdirSync(dir).sort((a, b) => a.normalize('NFC').localeCompare(b.normalize('NFC')));
    } catch {
      return;
    }
    for (const n of names) {
      if (out.length >= limit) return;
      if (n.startsWith('.') || n === 'node_modules') continue;
      const full = path.join(dir, n);
      let st;
      try {
        st = fs.statSync(full);
      } catch {
        continue;
      }
      if (st.isDirectory()) {
        if (level < depth) walk(full, level + 1);
        continue;
      }
      if (!MATERIAL.has(path.extname(n).toLowerCase())) continue;
      const shown = full.normalize('NFC');
      if (needle && !shown.toLowerCase().includes(needle)) continue;
      // Shown composed; every tool that takes a path runs it through resolvePath, so either form opens.
      out.push({ path: shown, name: shown.slice(start.normalize('NFC').length + 1), bytes: st.size });
    }
  };
  walk(start, 0);
  return { folder: start, files: out, truncated: out.length >= limit };
}
