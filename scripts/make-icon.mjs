// Draws the Montaz app icon (build/icon.png, 1024×1024) with no image tools needed.
// electron-builder turns it into the Windows .ico and the macOS .icns.
// Run: node scripts/make-icon.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const SIZE = 1024;
const SS = 4; // samples per pixel side, for smooth edges
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'build', 'icon.png');

const lerp = (a, b, t) => a + (b - a) * t;
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const top = hex('#2dd4bf');
const bottom = hex('#0e7490');

// Shapes in unit coordinates (0..1).
const margin = 0.06;
const radius = 0.2;
function inRoundedSquare(x, y) {
  const lo = margin, hi = 1 - margin;
  if (x < lo || x > hi || y < lo || y > hi) return false;
  const cx = Math.min(Math.max(x, lo + radius), hi - radius);
  const cy = Math.min(Math.max(y, lo + radius), hi - radius);
  return (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2;
}
// A play triangle, slightly right of centre so it looks centred.
const tri = [[0.4, 0.3], [0.4, 0.7], [0.72, 0.5]];
function inTriangle(x, y) {
  const [a, b, c] = tri;
  const s = (p, q) => (x - q[0]) * (p[1] - q[1]) - (p[0] - q[0]) * (y - q[1]);
  const d1 = s(a, b), d2 = s(b, c), d3 = s(c, a);
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
}
// Two "cut" bars on the left: the editing part.
const inBars = (x, y) => (x >= 0.24 && x <= 0.3 && y >= 0.3 && y <= 0.7) || (x >= 0.32 && x <= 0.35 && y >= 0.36 && y <= 0.64);

const rows = Buffer.alloc((SIZE * 4 + 1) * SIZE);
for (let py = 0; py < SIZE; py++) {
  rows[py * (SIZE * 4 + 1)] = 0; // filter: none
  for (let px = 0; px < SIZE; px++) {
    let bg = 0, fg = 0;
    for (let sy = 0; sy < SS; sy++) {
      for (let sx = 0; sx < SS; sx++) {
        const x = (px + (sx + 0.5) / SS) / SIZE;
        const y = (py + (sy + 0.5) / SS) / SIZE;
        if (!inRoundedSquare(x, y)) continue;
        bg++;
        if (inTriangle(x, y) || inBars(x, y)) fg++;
      }
    }
    const n = SS * SS;
    const t = (px / SIZE + py / SIZE) / 2;
    const base = top.map((v, i) => lerp(v, bottom[i], t));
    const a = bg / n;
    const f = bg ? fg / bg : 0;
    const o = py * (SIZE * 4 + 1) + 1 + px * 4;
    for (let i = 0; i < 3; i++) rows[o + i] = Math.round(lerp(base[i], 255, f));
    rows[o + 3] = Math.round(a * 255);
  }
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(body) >>> 0);
  return Buffer.concat([len, body, crc]);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]));
console.log('Wrote', out);
