// Builds shared/medmap-data.js: the coastlines and borders around the Mediterranean (Natural Earth 1:50m, public
// domain, via world-atlas), in Mercator, clipped to the area and simplified. Run it only to change the area:
//   node scripts/make-map.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { feature, mesh } from 'topojson-client';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const read = (f) => JSON.parse(fs.readFileSync(path.join(root, 'node_modules', 'world-atlas', f), 'utf8'));

// From the Atlantic to the Persian Gulf, from the equator to Denmark: tall enough for a vertical video to show the whole sea.
export const AREA = { west: -20, east: 50, north: 58, south: -5, width: 2400 };
const merc = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const k = AREA.width / (((AREA.east - AREA.west) * Math.PI) / 180);
const top = merc(AREA.north);
const height = Math.round((top - merc(AREA.south)) * k);
const project = ([lon, lat]) => [((lon - AREA.west) * Math.PI) / 180 * k, (top - merc(Math.max(-85, Math.min(85, lat)))) * k];

const M = 30; // keep a little outside the frame so clipped edges never show
const box = { x0: -M, y0: -M, x1: AREA.width + M, y1: height + M };

// Sutherland–Hodgman against the box.
function clipRing(pts) {
  const edges = [
    [(p) => p[0] >= box.x0, (a, b) => [box.x0, a[1] + ((b[1] - a[1]) * (box.x0 - a[0])) / (b[0] - a[0])]],
    [(p) => p[0] <= box.x1, (a, b) => [box.x1, a[1] + ((b[1] - a[1]) * (box.x1 - a[0])) / (b[0] - a[0])]],
    [(p) => p[1] >= box.y0, (a, b) => [a[0] + ((b[0] - a[0]) * (box.y0 - a[1])) / (b[1] - a[1]), box.y0]],
    [(p) => p[1] <= box.y1, (a, b) => [a[0] + ((b[0] - a[0]) * (box.y1 - a[1])) / (b[1] - a[1]), box.y1]],
  ];
  let out = pts;
  for (const [inside, cross] of edges) {
    const input = out;
    out = [];
    for (let i = 0; i < input.length; i++) {
      const a = input[(i + input.length - 1) % input.length];
      const b = input[i];
      if (inside(b)) {
        if (!inside(a)) out.push(cross(a, b));
        out.push(b);
      } else if (inside(a)) out.push(cross(a, b));
    }
    if (!out.length) break;
  }
  return out;
}

// Drops points closer than tol to the last kept one.
function simplify(pts, tol, closed) {
  if (pts.length < 3) return pts;
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const l = out[out.length - 1];
    if (Math.hypot(pts[i][0] - l[0], pts[i][1] - l[1]) >= tol) out.push(pts[i]);
  }
  out.push(pts[pts.length - 1]);
  return closed && out.length < 4 ? [] : out;
}

const f1 = (n) => (Math.round(n * 10) / 10).toString();
const pathOf = (rings, closed) =>
  rings
    .filter((r) => r.length > (closed ? 3 : 1))
    .map((r) => {
      let d = `M${f1(r[0][0])} ${f1(r[0][1])}`;
      let [px, py] = r[0];
      for (let i = 1; i < r.length; i++) {
        // Relative steps are much shorter than absolute coordinates.
        const dx = Math.round((r[i][0] - px) * 10) / 10;
        const dy = Math.round((r[i][1] - py) * 10) / 10;
        if (!dx && !dy) continue;
        d += `l${f1(dx)}${dy < 0 ? '' : ' '}${f1(dy)}`;
        px += dx;
        py += dy;
      }
      return d + (closed ? 'z' : '');
    })
    .join('');

// Land
const land = read('land-50m.json');
const geo = feature(land, land.objects.land);
const rings = [];
for (const f of geo.features) {
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  for (const poly of polys) {
    for (const ring of poly) {
      const xy = ring.map(project);
      const xs = xy.map((p) => p[0]);
      const ys = xy.map((p) => p[1]);
      if (Math.max(...xs) < box.x0 || Math.min(...xs) > box.x1 || Math.max(...ys) < box.y0 || Math.min(...ys) > box.y1) continue;
      const c = simplify(clipRing(xy), 1.3, true);
      if (c.length > 3) rings.push(c);
    }
  }
}

// Borders between countries (lines, not shapes): cut where they leave the box.
const countries = read('countries-50m.json');
const borders = mesh(countries, countries.objects.countries, (a, b) => a !== b);
const lines = [];
for (const line of borders.coordinates) {
  let cur = [];
  for (const p of line.map(project)) {
    const inside = p[0] >= box.x0 && p[0] <= box.x1 && p[1] >= box.y0 && p[1] <= box.y1;
    if (inside) cur.push(p);
    else if (cur.length) (lines.push(cur), (cur = []));
  }
  if (cur.length) lines.push(cur);
}

const landPath = pathOf(rings, true);
const borderPath = pathOf(lines.map((l) => simplify(l, 2.4, false)), false);
const out = `// Made by scripts/make-map.mjs from Natural Earth 1:50m (public domain) via world-atlas (ISC). Do not edit by hand.
export const MAP_AREA = ${JSON.stringify({ ...AREA, height })};
export const MAP_LAND = ${JSON.stringify(landPath)};
export const MAP_BORDERS = ${JSON.stringify(borderPath)};
`;
fs.writeFileSync(path.join(root, 'shared', 'medmap-data.js'), out);
console.log(`shared/medmap-data.js: ${AREA.width}×${height}, land ${Math.round(landPath.length / 1024)} KB (${rings.length} shapes), borders ${Math.round(borderPath.length / 1024)} KB`);
