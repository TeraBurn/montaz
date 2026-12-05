// Fonts for motion graphics. A graphic runs in a sandboxed frame that may not load anything from Montaz itself
// (see GRAPHIC_CSP in src/Stage.tsx), so the few font files a graphic needs travel inside it as data: URLs.
// They are taken from the built UI (dist/assets), where Vite put them, so this works in a packaged app too.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const assets = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), 'dist', 'assets');
const cache = new Map();

/**
 * @font-face rules (data: URLs) for files of the built UI whose names start with these prefixes,
 * e.g. ['commissioner-greek-wght-normal', 'literata-greek-opsz-italic']. Missing files are left out.
 */
export function embeddedFontCss(prefixes) {
  const key = prefixes.join('|');
  if (cache.has(key)) return cache.get(key);
  let css = '';
  try {
    const files = fs.readdirSync(assets);
    const sheet = files.filter((f) => f.endsWith('.css')).map((f) => fs.readFileSync(path.join(assets, f), 'utf8')).join('\n');
    for (const prefix of prefixes) {
      const file = files.find((f) => f.startsWith(prefix + '-') && f.endsWith('.woff2'));
      if (!file) continue;
      const rule = sheet.match(new RegExp(`@font-face\\{[^}]*${file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^}]*\\}`));
      if (!rule) continue;
      const data = fs.readFileSync(path.join(assets, file)).toString('base64');
      css += rule[0].replace(/url\([^)]*\)/, `url(data:font/woff2;base64,${data})`).replace(/font-family:([^;"']+);/, 'font-family:"$1";');
    }
  } catch {
    // No built UI (only in a bare checkout): the graphic falls back to system fonts.
  }
  cache.set(key, css);
  return css;
}

/** The fonts of the fish look's map labels: Commissioner (countries, places) and Literata italic (seas), Greek. */
export const mapFontCss = () => embeddedFontCss(['commissioner-greek-wght-normal', 'commissioner-latin-wght-normal', 'literata-greek-opsz-italic']);
