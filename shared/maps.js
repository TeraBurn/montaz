// A map of the Mediterranean as a motion graphic: real coastlines (shared/medmap-data.js), a camera that glides
// and zooms, labels for seas, countries and places that appear at given moments, and routes that draw themselves.
// Everything is drawn from the time it is given (window.onFrame), so the timeline can scrub it.
import { MAP_AREA, MAP_BORDERS, MAP_LAND } from './medmap-data.js';
import { normWord } from './model.js';

const merc = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const K = MAP_AREA.width / (((MAP_AREA.east - MAP_AREA.west) * Math.PI) / 180);
const TOP = merc(MAP_AREA.north);

/** Longitude/latitude → map units (MAP_AREA.width wide). */
export function projectLonLat([lon, lat]) {
  return [(((lon - MAP_AREA.west) * Math.PI) / 180) * K, (TOP - merc(lat)) * K];
}

// Places by their Greek name: [lon, lat, kind]. kind: sea (italic, on water), country (on land), pin (a dot).
const P = (lon, lat, kind) => [lon, lat, kind];
export const PLACES = {
  'Μεσόγειος': P(15.5, 34.2, 'sea'),
  'Αιγαίο': P(25.2, 38.9, 'sea'),
  'Αιγαίο Πέλαγος': P(25.2, 38.9, 'sea'),
  'Ιόνιο': P(19, 38, 'sea'),
  'Ιόνιο Πέλαγος': P(19, 38, 'sea'),
  'Αδριατική': P(15.3, 43, 'sea'),
  'Τυρρηνικό': P(12, 40, 'sea'),
  'Λιγυρικό': P(8.6, 43.7, 'sea'),
  'Κρητικό Πέλαγος': P(25, 35.95, 'sea'),
  'Λιβυκό Πέλαγος': P(24, 34, 'sea'),
  'Μαύρη Θάλασσα': P(34, 43.3, 'sea'),
  'Θάλασσα του Μαρμαρά': P(28, 40.75, 'sea'),
  'Ερυθρά Θάλασσα': P(38.2, 21.5, 'sea'),
  'Ατλαντικός': P(-13.5, 37, 'sea'),
  'Ατλαντικός Ωκεανός': P(-13.5, 37, 'sea'),
  'Ελλάδα': P(21.9, 39.6, 'country'),
  'Ιταλία': P(12.8, 42.9, 'country'),
  'Ισπανία': P(-3.7, 40.2, 'country'),
  'Πορτογαλία': P(-8, 39.7, 'country'),
  'Γαλλία': P(2.5, 46.4, 'country'),
  'Τουρκία': P(34.5, 39.2, 'country'),
  'Αλβανία': P(20.1, 41, 'country'),
  'Κροατία': P(16.2, 45.3, 'country'),
  'Βουλγαρία': P(25.3, 42.7, 'country'),
  'Κύπρος': P(33.1, 35.05, 'country'),
  'Αίγυπτος': P(30, 26.6, 'country'),
  'Λιβύη': P(17.5, 28, 'country'),
  'Τυνησία': P(9.4, 34, 'country'),
  'Αλγερία': P(3, 31, 'country'),
  'Μαρόκο': P(-6.2, 32, 'country'),
  'Ισραήλ': P(34.9, 31, 'country'),
  'Λίβανος': P(35.9, 33.9, 'country'),
  'Συρία': P(38.5, 35, 'country'),
  'Σαουδική Αραβία': P(41.5, 25, 'country'),
  'Κρήτη': P(24.9, 35.25, 'pin'),
  'Ρόδος': P(28, 36.2, 'pin'),
  'Κέρκυρα': P(19.9, 39.6, 'pin'),
  'Λέσβος': P(26.3, 39.2, 'pin'),
  'Χίος': P(26, 38.4, 'pin'),
  'Σάμος': P(26.8, 37.75, 'pin'),
  'Κυκλάδες': P(25.2, 37, 'pin'),
  'Δωδεκάνησα': P(27.3, 36.6, 'pin'),
  'Εύβοια': P(23.8, 38.6, 'pin'),
  'Πελοπόννησος': P(22.3, 37.4, 'pin'),
  'Χαλκιδική': P(23.5, 40.25, 'pin'),
  'Αθήνα': P(23.73, 37.98, 'pin'),
  'Πειραιάς': P(23.64, 37.94, 'pin'),
  'Θεσσαλονίκη': P(22.94, 40.64, 'pin'),
  'Πάτρα': P(21.73, 38.25, 'pin'),
  'Ηράκλειο': P(25.13, 35.34, 'pin'),
  'Σικελία': P(14.1, 37.5, 'pin'),
  'Σαρδηνία': P(9, 40.1, 'pin'),
  'Κορσική': P(9.1, 42.15, 'pin'),
  'Μάλτα': P(14.4, 35.9, 'pin'),
  'Βαλεαρίδες': P(2.9, 39.6, 'pin'),
  'Βενετία': P(12.33, 45.44, 'pin'),
  'Μασσαλία': P(5.37, 43.3, 'pin'),
  'Κωνσταντινούπολη': P(28.98, 41.01, 'pin'),
  'Σμύρνη': P(27.14, 38.42, 'pin'),
  'Αλεξάνδρεια': P(29.92, 31.2, 'pin'),
  'Πορτ Σάιντ': P(32.3, 31.26, 'pin'),
  'Σουέζ': P(32.55, 29.97, 'pin'),
  'Διώρυγα του Σουέζ': P(32.35, 30.6, 'pin'),
  'Γιβραλτάρ': P(-5.6, 36.05, 'pin'),
  'Στενά του Γιβραλτάρ': P(-5.6, 35.95, 'pin'),
  'Βόσπορος': P(29.06, 41.12, 'pin'),
  'Δαρδανέλια': P(26.4, 40.2, 'pin'),
  'Ιωάννινα': P(20.85, 39.66, 'pin'),
  'Μέτσοβο': P(21.18, 39.77, 'pin'),
  'Τρίκαλα': P(21.77, 39.56, 'pin'),
  'Καλαμπάκα': P(21.63, 39.7, 'pin'),
  'Μετέωρα': P(21.63, 39.72, 'pin'),
  'Λίμνη Πλαστήρα': P(21.74, 39.3, 'pin'),
  'Καρδίτσα': P(21.92, 39.36, 'pin'),
  'Λάρισα': P(22.42, 39.64, 'pin'),
  'Βόλος': P(22.94, 39.36, 'pin'),
  'Πήλιο': P(23.05, 39.44, 'pin'),
  'Όλυμπος': P(22.35, 40.08, 'pin'),
  'Κατερίνη': P(22.5, 40.27, 'pin'),
  'Κοζάνη': P(21.79, 40.3, 'pin'),
  'Γρεβενά': P(21.43, 40.08, 'pin'),
  'Καστοριά': P(21.27, 40.52, 'pin'),
  'Φλώρινα': P(21.41, 40.78, 'pin'),
  'Σέρρες': P(23.55, 41.09, 'pin'),
  'Δράμα': P(24.15, 41.15, 'pin'),
  'Καβάλα': P(24.41, 40.94, 'pin'),
  'Ξάνθη': P(24.88, 41.13, 'pin'),
  'Κομοτηνή': P(25.4, 41.12, 'pin'),
  'Αλεξανδρούπολη': P(25.87, 40.85, 'pin'),
  'Λαμία': P(22.43, 38.9, 'pin'),
  'Καρπενήσι': P(21.79, 38.91, 'pin'),
  'Δελφοί': P(22.5, 38.48, 'pin'),
  'Χαλκίδα': P(23.6, 38.46, 'pin'),
  'Κόρινθος': P(22.93, 37.94, 'pin'),
  'Ναύπλιο': P(22.8, 37.57, 'pin'),
  'Τρίπολη': P(22.37, 37.51, 'pin'),
  'Σπάρτη': P(22.43, 37.07, 'pin'),
  'Καλαμάτα': P(22.11, 37.04, 'pin'),
  'Μονεμβασιά': P(23.05, 36.69, 'pin'),
  'Χανιά': P(24.02, 35.51, 'pin'),
  'Ρέθυμνο': P(24.47, 35.37, 'pin'),
  'Λευκάδα': P(20.65, 38.72, 'pin'),
  'Κεφαλονιά': P(20.55, 38.2, 'pin'),
  'Ζάκυνθος': P(20.8, 37.78, 'pin'),
  'Θάσος': P(24.7, 40.7, 'pin'),
  'Λήμνος': P(25.2, 39.9, 'pin'),
  'Σκιάθος': P(23.48, 39.17, 'pin'),
  'Σκόπελος': P(23.7, 39.12, 'pin'),
  'Μύκονος': P(25.35, 37.45, 'pin'),
  'Πάρος': P(25.18, 37.06, 'pin'),
  'Νάξος': P(25.48, 37.05, 'pin'),
  'Σαντορίνη': P(25.43, 36.4, 'pin'),
  'Μήλος': P(24.43, 36.7, 'pin'),
  'Κως': P(27.2, 36.85, 'pin'),
  'Κάρπαθος': P(27.15, 35.55, 'pin'),
  'Λευκωσία': P(33.36, 35.17, 'pin'),
  'Λεμεσός': P(33.03, 34.69, 'pin'),
  'Τίρανα': P(19.82, 41.33, 'pin'),
  'Σόφια': P(23.32, 42.7, 'pin'),
  'Βουκουρέστι': P(26.1, 44.43, 'pin'),
  'Βελιγράδι': P(20.46, 44.8, 'pin'),
  'Βουδαπέστη': P(19.04, 47.5, 'pin'),
  'Βιέννη': P(16.37, 48.21, 'pin'),
  'Πράγα': P(14.42, 50.09, 'pin'),
  'Βερολίνο': P(13.4, 52.52, 'pin'),
  'Μόναχο': P(11.58, 48.14, 'pin'),
  'Ζυρίχη': P(8.54, 47.37, 'pin'),
  'Ρώμη': P(12.5, 41.9, 'pin'),
  'Νάπολη': P(14.27, 40.85, 'pin'),
  'Μπάρι': P(16.87, 41.12, 'pin'),
  'Μιλάνο': P(9.19, 45.46, 'pin'),
  'Παρίσι': P(2.35, 48.86, 'pin'),
  'Βρυξέλλες': P(4.35, 50.85, 'pin'),
  'Άμστερνταμ': P(4.9, 52.37, 'pin'),
  'Λονδίνο': P(-0.13, 51.51, 'pin'),
  'Βαρκελώνη': P(2.17, 41.39, 'pin'),
  'Μαδρίτη': P(-3.7, 40.42, 'pin'),
  'Λισαβόνα': P(-9.14, 38.72, 'pin'),
  'Κάιρο': P(31.24, 30.04, 'pin'),
};
// The same places by their English names.
const ENGLISH = {
  'Mediterranean': 'Μεσόγειος', 'Aegean': 'Αιγαίο', 'Ionian': 'Ιόνιο', 'Adriatic': 'Αδριατική', 'Black Sea': 'Μαύρη Θάλασσα', 'Red Sea': 'Ερυθρά Θάλασσα',
  'Greece': 'Ελλάδα', 'Italy': 'Ιταλία', 'Spain': 'Ισπανία', 'Portugal': 'Πορτογαλία', 'France': 'Γαλλία', 'Turkey': 'Τουρκία', 'Albania': 'Αλβανία', 'Croatia': 'Κροατία', 'Bulgaria': 'Βουλγαρία', 'Cyprus': 'Κύπρος', 'Egypt': 'Αίγυπτος', 'Tunisia': 'Τυνησία', 'Morocco': 'Μαρόκο',
  'Crete': 'Κρήτη', 'Rhodes': 'Ρόδος', 'Corfu': 'Κέρκυρα', 'Lesbos': 'Λέσβος', 'Chios': 'Χίος', 'Samos': 'Σάμος', 'Cyclades': 'Κυκλάδες', 'Peloponnese': 'Πελοπόννησος', 'Athens': 'Αθήνα', 'Piraeus': 'Πειραιάς', 'Thessaloniki': 'Θεσσαλονίκη', 'Patras': 'Πάτρα', 'Heraklion': 'Ηράκλειο', 'Chania': 'Χανιά', 'Ioannina': 'Ιωάννινα', 'Larissa': 'Λάρισα', 'Volos': 'Βόλος', 'Meteora': 'Μετέωρα', 'Olympus': 'Όλυμπος', 'Kavala': 'Καβάλα', 'Delphi': 'Δελφοί', 'Corinth': 'Κόρινθος', 'Nafplio': 'Ναύπλιο', 'Sparta': 'Σπάρτη', 'Kalamata': 'Καλαμάτα',
  'Kefalonia': 'Κεφαλονιά', 'Zakynthos': 'Ζάκυνθος', 'Thassos': 'Θάσος', 'Skiathos': 'Σκιάθος', 'Mykonos': 'Μύκονος', 'Paros': 'Πάρος', 'Naxos': 'Νάξος', 'Santorini': 'Σαντορίνη', 'Milos': 'Μήλος', 'Kos': 'Κως',
  'Sicily': 'Σικελία', 'Sardinia': 'Σαρδηνία', 'Corsica': 'Κορσική', 'Malta': 'Μάλτα', 'Venice': 'Βενετία', 'Marseille': 'Μασσαλία', 'Istanbul': 'Κωνσταντινούπολη', 'Izmir': 'Σμύρνη', 'Alexandria': 'Αλεξάνδρεια', 'Suez': 'Σουέζ', 'Gibraltar': 'Γιβραλτάρ',
  'Nicosia': 'Λευκωσία', 'Limassol': 'Λεμεσός', 'Tirana': 'Τίρανα', 'Sofia': 'Σόφια', 'Bucharest': 'Βουκουρέστι', 'Belgrade': 'Βελιγράδι', 'Budapest': 'Βουδαπέστη', 'Vienna': 'Βιέννη', 'Prague': 'Πράγα', 'Berlin': 'Βερολίνο', 'Munich': 'Μόναχο', 'Zurich': 'Ζυρίχη', 'Rome': 'Ρώμη', 'Naples': 'Νάπολη', 'Bari': 'Μπάρι', 'Milan': 'Μιλάνο', 'Paris': 'Παρίσι', 'Brussels': 'Βρυξέλλες', 'Amsterdam': 'Άμστερνταμ', 'London': 'Λονδίνο', 'Barcelona': 'Βαρκελώνη', 'Madrid': 'Μαδρίτη', 'Lisbon': 'Λισαβόνα', 'Cairo': 'Κάιρο',
};
// Routes and waterways drawn often enough to have a name (as in a story project's MedMap).
export const ROUTES = {
  // Red Sea → Gulf of Suez → the canal → Eastern Mediterranean → Aegean (the way Lessepsian species came).
  suez: [[43.2, 12.8], [42.0, 14.5], [40.6, 17.0], [39.0, 19.8], [37.6, 22.3], [36.2, 24.6], [35.0, 26.4], [34.2, 27.5], [33.7, 28.15], [33.15, 28.95], [32.56, 29.92],
    [32.36, 30.35], [32.33, 30.85], [32.31, 31.3], [32.4, 32.2], [31.2, 33.4], [29.0, 34.0], [27.2, 34.7], [26.6, 35.45], [25.9, 36.3], [25.3, 37.2]],
};
ROUTES['σουεζ'] = ROUTES.suez;
// The Suez Canal, from Suez to Port Said.
export const CANAL = [[32.56, 29.92], [32.36, 30.35], [32.33, 30.85], [32.31, 31.3]];

const BY_NORM = new Map([...Object.entries(ENGLISH).map(([en, k]) => [normWord(en), [en, PLACES[k]]]), ...Object.entries(PLACES).map(([k, v]) => [normWord(k), [k, v]])]);

/** A place by name (accents and case ignored), or null. */
export function findPlace(name) {
  return BY_NORM.get(normWord(name)) || null;
}

/** A label from { text, place?, lon?, lat?, kind? }: its position and kind, or an error message. */
export function resolveLabel(l) {
  if (l.lon != null && l.lat != null) return { ...l, lonlat: [l.lon, l.lat], kind: l.kind || 'pin' };
  const found = findPlace(l.place || l.text);
  if (!found) return { error: `No place called "${l.place || l.text}": give lon and lat. Known places: ${Object.keys(PLACES).join(', ')}.` };
  return { ...l, text: l.text || found[0], lonlat: [found[1][0], found[1][1]], kind: l.kind || found[1][2] };
}

/** A camera that shows all these points (lon/lat) with room around them. zoom 1 = 60° of longitude across the frame. */
export function fitCamera(points, aspect) {
  if (!points.length) return { lon: 18, lat: 37, zoom: 1 };
  const xy = points.map(projectLonLat);
  const xs = xy.map((p) => p[0]);
  const ys = xy.map((p) => p[1]);
  const w = Math.max(60, (Math.max(...xs) - Math.min(...xs)) * 1.5);
  const h = Math.max(60, (Math.max(...ys) - Math.min(...ys)) * 1.6);
  const unitsPerZoom1 = (MAP_AREA.width / (MAP_AREA.east - MAP_AREA.west)) * 60;
  const visibleW = Math.max(w, h * aspect);
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
  const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
  const lon = MAP_AREA.west + (cx / K) * (180 / Math.PI);
  const lat = (Math.atan(Math.exp(TOP - cy / K)) * 360) / Math.PI - 90;
  return { lon: Math.round(lon * 100) / 100, lat: Math.round(lat * 100) / 100, zoom: Math.round((unitsPerZoom1 / visibleW) * 100) / 100 };
}

/**
 * The map's HTML for a graphic clip.
 * opts: { camera: [{ t, lon, lat, zoom }], labels: [{ text, lonlat, kind, t, until?, rotate?, size? }],
 *         routes: [{ points: [[lon, lat]…], t0, t1, color?, from?, fish? (an image URL that swims at the tip) }],
 *         canal?: { t0, t1 }, bounds?: [[west, south], [east, north]], fontCss?, colors? }
 * Times are seconds from the clip's start. With bounds, zoom 1 shows exactly that area (as MedMap);
 * without, zoom 1 is 60° of longitude across the frame.
 */
export function mapHtml(opts) {
  const c = { sea0: '#11608a', sea1: '#08385a', sea2: '#04203a', land: '#efe3c4', landEdge: '#c9b78b', border: 'rgba(120,98,60,0.55)', accent: '#ffcf4a', ...(opts.colors || {}) };
  const cfg = {
    area: MAP_AREA,
    camera: (opts.camera?.length ? opts.camera : [{ t: 0, lon: 18, lat: 37, zoom: 1 }]).map((k) => ({ t: k.t || 0, xy: projectLonLat([k.lon, k.lat]), zoom: k.zoom || 1 })),
    labels: (opts.labels || []).map((l) => ({ text: l.text, xy: projectLonLat(l.lonlat), kind: l.kind, t: l.t || 0, until: l.until ?? null })),
    routes: (opts.routes || []).map((r) => ({ xy: r.points.map(projectLonLat), t0: r.t0 || 0, t1: r.t1 ?? (r.t0 || 0) + 2, color: r.color || c.accent, from: r.from || 0, fish: !!r.fish })),
    canal: opts.canal ? { xy: CANAL.map(projectLonLat), t0: opts.canal.t0 || 0, t1: opts.canal.t1 ?? (opts.canal.t0 || 0) + 1 } : null,
    bounds: opts.bounds ? (() => { const a = projectLonLat(opts.bounds[0]); const b = projectLonLat(opts.bounds[1]); return [Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])]; })() : null,
    accent: c.accent,
  };
  cfg.labels.forEach((l, i) => { const o = opts.labels[i]; if (o.rotate) l.rotate = +o.rotate; if (o.size) l.size = +o.size; });
  const esc = (s) => String(s).replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[ch]);
  const labelEls = cfg.labels.map((l, i) => `<div class="l ${l.kind}" id="l${i}">${l.kind === 'pin' ? '<i></i>' : ''}<span>${esc(l.text)}</span></div>`).join('');
  const routeEls = (cfg.canal ? '<path id="cg" class="cg"/><path id="cl" class="cl"/>' : '') + cfg.routes.map((r, i) => `<path id="rg${i}" class="rg" stroke="${esc(r.color)}"/><path id="r${i}" class="r" stroke="${esc(r.color)}"/><path id="ra${i}" class="ra" fill="${esc(r.color)}" d="M0 -1L2.2 0L0 1z"/>`).join('');
  const fishEls = (opts.routes || []).map((r, i) => (r.fish ? `<img id="rf${i}" class="rf" src="${esc(r.fish)}">` : '')).join('');
  return `<style>${opts.fontCss || ''}
#m{position:absolute;inset:0;overflow:hidden;background:radial-gradient(ellipse at 60% 40%,${c.sea0} 0%,${c.sea1} 55%,${c.sea2} 100%)}
#s{position:absolute;left:0;top:0;transform-origin:0 0;overflow:visible}
.shadow{fill:#001222;opacity:.35}.land{fill:${c.land};stroke:${c.landEdge};stroke-linejoin:round}.borders{fill:none;stroke:${c.border};stroke-dasharray:4 3}
.rg{fill:none;opacity:.25;stroke-linecap:round;stroke-linejoin:round}.r{fill:none;stroke-linecap:round;stroke-linejoin:round}
.cg{fill:none;stroke:#7fe3ff;opacity:.35;stroke-linecap:round}.cl{fill:none;stroke:#bff3ff;stroke-linecap:round}
.rf{position:absolute;left:0;top:0;object-fit:contain;filter:drop-shadow(0 8px 12px rgba(0,0,0,.5));visibility:hidden}
.l{position:absolute;left:0;top:0;white-space:nowrap;will-change:transform,opacity;display:flex;align-items:center}
.l span{display:block}
.sea span{font-family:"Literata Variable",Georgia,serif;font-style:italic;font-weight:700;color:#d8f4ff;letter-spacing:.03em;text-shadow:0 2px 12px rgba(0,20,40,.8)}
.country span{font-family:"Commissioner Variable",system-ui,sans-serif;font-weight:600;color:#5b4a2a;letter-spacing:.12em;text-transform:uppercase}
.pin span{font-family:"Commissioner Variable",system-ui,sans-serif;font-weight:600;color:#fff;background:rgba(4,28,46,.78);border-radius:.6em;padding:.12em .45em;box-shadow:0 .3em 1em rgba(0,0,0,.3)}
.pin i{display:block;border-radius:50%;background:${c.accent};box-shadow:0 0 0 .25em rgba(255,207,74,.35);flex:none}
</style><div id="m"><svg id="s" width="${MAP_AREA.width}" height="${MAP_AREA.height}" viewBox="0 0 ${MAP_AREA.width} ${MAP_AREA.height}"><path class="shadow" id="sh" d="${MAP_LAND}"/><path class="land" id="land" d="${MAP_LAND}"/><path class="borders" id="bd" d="${MAP_BORDERS}"/>${routeEls}</svg>${labelEls}${fishEls}<div style="position:absolute;opacity:0;pointer-events:none"><span style="font-family:'Literata Variable';font-style:italic;font-weight:700">Αα</span><span style="font-family:'Commissioner Variable';font-weight:600">Αα</span></div></div>
<script>(function(){
var C=${JSON.stringify(cfg).replace(/</g, "\\u003c")};
var A=C.area,PER=A.width/(A.east-A.west)*60;
function ease(k){k=Math.max(0,Math.min(1,k));return k<.5?4*k*k*k:1-Math.pow(-2*k+2,3)/2}
function cam(t){var ks=C.camera;if(t<=ks[0].t||ks.length<2)return ks[0];for(var i=1;i<ks.length;i++){if(t<=ks[i].t){var a=ks[i-1],b=ks[i],k=ease((t-a.t)/Math.max(.001,b.t-a.t));return{xy:[a.xy[0]+(b.xy[0]-a.xy[0])*k,a.xy[1]+(b.xy[1]-a.xy[1])*k],zoom:Math.exp(Math.log(a.zoom)+(Math.log(b.zoom)-Math.log(a.zoom))*k)}}}return ks[ks.length-1]}
function smooth(p){if(p.length<3)return p;var o=[];for(var i=0;i<p.length-1;i++){var p0=p[Math.max(0,i-1)],p1=p[i],p2=p[i+1],p3=p[Math.min(p.length-1,i+2)];for(var s=0;s<16;s++){var t=s/16,t2=t*t,t3=t2*t;var f=function(a,b,c,d){return .5*(2*b+(-a+c)*t+(2*a-5*b+4*c-d)*t2+(-a+3*b-3*c+d)*t3)};o.push([f(p0[0],p1[0],p2[0],p3[0]),f(p0[1],p1[1],p2[1],p3[1])])}}o.push(p[p.length-1]);return o}
function line(xy,r){var p=smooth(xy),L=[0];for(var i=1;i<p.length;i++)L.push(L[i-1]+Math.hypot(p[i][0]-p[i-1][0],p[i][1]-p[i-1][1]));return{p:p,L:L,r:r}}
var R=C.routes.map(function(r){return line(r.xy,r)}),CN=C.canal?line(C.canal.xy,C.canal):null;
function cut(q,f){var tot=q.L[q.L.length-1]*f,o=[q.p[0]];for(var i=1;i<q.p.length;i++){if(q.L[i]<=tot){o.push(q.p[i]);continue}var k=(tot-q.L[i-1])/((q.L[i]-q.L[i-1])||1);o.push([q.p[i-1][0]+(q.p[i][0]-q.p[i-1][0])*k,q.p[i-1][1]+(q.p[i][1]-q.p[i-1][1])*k]);break}return o}
var svg=document.getElementById('s'),els=C.labels.map(function(l,i){return document.getElementById('l'+i)});
window.onFrame=function(t){
  var W=innerWidth,H=innerHeight,u=Math.min(W,H)/1080,c=cam(t);
  var s=C.bounds?c.zoom*Math.min(W/C.bounds[0],H/C.bounds[1]):W/(PER/c.zoom);s=Math.max(s,W/A.width,H/A.height);
  var tx=W/2-c.xy[0]*s,ty=H/2-c.xy[1]*s;
  tx=Math.min(0,Math.max(W-A.width*s,tx));ty=Math.min(0,Math.max(H-A.height*s,ty));
  svg.style.transform='translate('+tx+'px,'+ty+'px) scale('+s+')';
  document.getElementById('sh').setAttribute('transform','translate(0 '+(6*u/s)+')');
  document.getElementById('land').style.strokeWidth=(1.4*u/s)+'px';
  var bd=document.getElementById('bd');bd.style.strokeWidth=(1.6*u/s)+'px';bd.style.strokeDasharray=(7*u/s)+' '+(5*u/s);
  var path=function(pts){return pts.length>1?'M'+pts.map(function(p){return p[0].toFixed(1)+' '+p[1].toFixed(1)}).join('L'):''};
  if(CN){var cf=Math.max(0,Math.min(1,(t-C.canal.t0)/Math.max(.001,C.canal.t1-C.canal.t0))),cd=cf>0?path(cut(CN,cf)):'',cg=document.getElementById('cg'),cl=document.getElementById('cl');cg.setAttribute('d',cd);cl.setAttribute('d',cd);cg.style.strokeWidth=(14*u/s)+'px';cl.style.strokeWidth=(6*u/s)+'px'}
  R.forEach(function(q,i){var k=(t-q.r.t0)/Math.max(.001,q.r.t1-q.r.t0),f=t<q.r.t0&&!q.r.from?0:q.r.from+(1-q.r.from)*ease(k),pts=f>0?cut(q,f):[];var d=path(pts);
    var g=document.getElementById('rg'+i),r=document.getElementById('r'+i),a=document.getElementById('ra'+i);g.setAttribute('d',d);r.setAttribute('d',d);
    g.style.strokeWidth=(16*u/s)+'px';r.style.strokeWidth=(6*u/s)+'px';r.style.strokeDasharray=(18*u/s)+' '+(12*u/s);r.style.strokeDashoffset=(-t*36*u/s)+'';
    var b=pts[pts.length-1],a0=pts[Math.max(0,pts.length-2)],h=pts.length>1?Math.atan2(b[1]-a0[1],b[0]-a0[0])*180/Math.PI:0;
    if(pts.length>1&&f<1&&!q.r.fish){a.setAttribute('transform','translate('+b[0]+' '+b[1]+') rotate('+h+') scale('+(16*u/s)+')');a.style.opacity=1}else a.style.opacity=0;
    var im=document.getElementById('rf'+i);if(im){if(pts.length>1){var fw=190*u,deg=h-180;while(deg<-180)deg+=360;while(deg>180)deg-=360;var fl=Math.abs(deg)>90;if(fl)deg=deg>0?deg-180:deg+180;deg=Math.max(-50,Math.min(50,deg));
      im.style.width=fw+'px';im.style.height=(fw*2/3)+'px';im.style.transform='translate('+(tx+b[0]*s-fw/2)+'px,'+(ty+b[1]*s-fw/3)+'px) rotate('+deg+'deg) scale('+(fl?-1:1)+',1)';im.style.visibility='visible'}else im.style.visibility='hidden'}});
  C.labels.forEach(function(l,i){var e=els[i],k=Math.max(0,Math.min(1,(t-l.t)/.6));if(l.until!=null)k=Math.min(k,Math.max(0,Math.min(1,1-(t-l.until)/.6)));
    e.style.opacity=k;if(!k){e.style.visibility='hidden';return}e.style.visibility='visible';
    var size=(l.size||(l.kind==='sea'?40:36))*u;e.style.fontSize=size+'px';
    var x=tx+l.xy[0]*s,y=ty+l.xy[1]*s,rise=0;
    if(l.rotate){var wr=e.offsetWidth,hr=e.offsetHeight;e.style.transformOrigin='50% 50%';var xr=Math.max(24*u,Math.min(W-24*u-wr,x-wr/2));e.style.transform='translate('+xr+'px,'+(y-hr/2)+'px) rotate('+l.rotate+'deg)';return}
    if(l.kind==='pin'){var dot=e.querySelector('i');dot.style.width=dot.style.height=(18*u)+'px';dot.style.marginRight=(12*u)+'px';var w=e.offsetWidth,left=x+w-9*u>W-24*u;e.style.flexDirection=left?'row-reverse':'row';if(left)dot.style.marginLeft=dot.style.marginRight,dot.style.marginRight='0';else dot.style.marginLeft='0';
      e.style.transform='translate('+(left?x-w+9*u:x-9*u)+'px,'+(y-e.offsetHeight/2+rise)+'px)'}
    else{var w2=e.offsetWidth,xx=Math.max(24*u,Math.min(W-24*u-w2,x-w2/2));e.style.transform='translate('+xx+'px,'+(y-e.offsetHeight/2+rise)+'px)'}});
};
})();</script>`;
}
