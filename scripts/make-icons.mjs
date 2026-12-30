// Builds shared/icon-data.js: the icons of the ready graphics, from the line style of Kubai Icons (MIT), one version
// of the npm package kubai-icons-static. Run it only to change the choice of icons:
//   node scripts/make-icons.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const VERSION = '0.39.1';

// The icon's name there, and what it is called in Montaz's window, in English and in Greek.
const ICONS = [
  ['map-pin', 'Place', 'Τοποθεσία'], ['map', 'Map', 'Χάρτης'], ['compass', 'Compass', 'Πυξίδα'], ['route', 'Route', 'Διαδρομή'], ['flag', 'Flag', 'Σημαία'],
  ['mountain', 'Mountain', 'Βουνό'], ['mountain-snow', 'Snowy mountain', 'Χιονισμένο βουνό'], ['tree-pine', 'Pine', 'Πεύκο'], ['trees', 'Woods', 'Δάσος'], ['leaf', 'Leaf', 'Φύλλο'], ['tree-palm', 'Palm', 'Φοίνικας'],
  ['tent', 'Tent', 'Σκηνή'], ['campfire', 'Campfire', 'Φωτιά'], ['footprints', 'Footprints', 'Πατημασιές'], ['paw', 'Paw', 'Πατούσα'], ['dog', 'Dog', 'Σκύλος'], ['bird', 'Bird', 'Πουλί'], ['target', 'Target', 'Στόχος'],
  ['fish', 'Fish', 'Ψάρι'], ['waves', 'Waves', 'Κύματα'], ['anchor', 'Anchor', 'Άγκυρα'], ['sailboat', 'Sailing boat', 'Ιστιοφόρο'], ['ship', 'Ship', 'Πλοίο'], ['lighthouse', 'Lighthouse', 'Φάρος'],
  ['sun', 'Sun', 'Ήλιος'], ['sunrise', 'Sunrise', 'Ανατολή'], ['sunset', 'Sunset', 'Δύση'], ['moon', 'Moon', 'Φεγγάρι'], ['cloud-sun', 'Sun and clouds', 'Ήλιος και σύννεφα'], ['cloud-rain', 'Rain', 'Βροχή'], ['snowflake', 'Snow', 'Χιόνι'], ['wind', 'Wind', 'Άνεμος'], ['thermometer', 'Temperature', 'Θερμοκρασία'],
  ['car', 'Car', 'Αυτοκίνητο'], ['camper-van', 'Camper', 'Τροχόσπιτο'], ['plane', 'Plane', 'Αεροπλάνο'], ['train', 'Train', 'Τρένο'], ['road', 'Road', 'Δρόμος'],
  ['home', 'Home', 'Σπίτι'], ['users', 'People', 'Άνθρωποι'], ['user', 'Person', 'Πρόσωπο'], ['baby', 'Baby', 'Μωρό'], ['heart', 'Heart', 'Καρδιά'], ['cake', 'Cake', 'Τούρτα'], ['gift', 'Gift', 'Δώρο'], ['balloon', 'Balloon', 'Μπαλόνι'], ['coffee', 'Coffee', 'Καφές'],
  ['calendar', 'Date', 'Ημερομηνία'], ['clock', 'Time', 'Ώρα'], ['camera', 'Camera', 'Κάμερα'], ['music', 'Music', 'Μουσική'], ['star', 'Star', 'Αστέρι'], ['trophy', 'Trophy', 'Κύπελλο'], ['flame', 'Flame', 'Φλόγα'], ['soccer-ball', 'Football', 'Μπάλα'], ['volleyball', 'Volleyball', 'Βόλεϊ'],
  ['phone', 'Phone', 'Τηλέφωνο'], ['mail', 'Mail', 'Email'], ['globe', 'Website', 'Ιστοσελίδα'], ['shopping-cart', 'Cart', 'Καλάθι'], ['tag', 'Price', 'Τιμή'], ['bell', 'Bell', 'Καμπανάκι'], ['thumbs-up', 'Like', 'Μου αρέσει'], ['play', 'Play', 'Αναπαραγωγή'], ['check', 'Done', 'Έτοιμο'], ['info', 'Information', 'Πληροφορία'],
];

// What nearly every shape carries; iconSvg in shared/graphics-draw.js writes it back.
const LINE = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
const names = [...new Set(ICONS.map((x) => x[0]))];
const out = {};
for (let i = 0; i < names.length; i += 8) {
  await Promise.all(names.slice(i, i + 8).map(async (n) => {
    const res = await fetch(`https://cdn.jsdelivr.net/npm/kubai-icons-static@${VERSION}/svg-line/${n}.svg`);
    if (!res.ok) return console.warn(`No icon "${n}" (${res.status}).`);
    const svg = await res.text();
    const box = svg.match(/viewBox="([^"]+)"/)?.[1];
    const inner = svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').replace(/>\s+</g, '><').trim();
    // Shapes and masks in the text's colour, nothing else: these strings go into pages as they are.
    const tags = new Set([...inner.matchAll(/<([a-z]+)/gi)].map((m) => m[1]));
    const strange = [...tags].filter((t) => !['path', 'g', 'circle', 'ellipse', 'rect', 'line', 'defs', 'mask', 'clipPath'].includes(t));
    if (strange.length || /\son\w+=|href|style=/i.test(inner)) throw new Error(`"${n}" holds more than shapes: ${strange.join(', ')}`);
    out[n] = { box, inner: inner.replaceAll(LINE, '~') };
  }));
}
const kept = ICONS.filter(([n]) => out[n]);
const boxes = new Set(kept.map(([n]) => out[n].box));
console.log(`${kept.length} icons, boxes: ${[...boxes].join(' | ')}`);
if (boxes.size !== 1) throw new Error('The icons do not share one viewBox.');
fs.writeFileSync(path.join(root, 'shared', 'icon-data.js'), `// Made by scripts/make-icons.mjs from Kubai Icons ${VERSION}, line style (MIT, see THIRD-PARTY-NOTICES.md). Do not edit by hand.
export const ICON_BOX = '${[...boxes][0]}';
/** name: [English, Greek, shapes; ~ stands for a line in the text's colour] */
export const ICONS = {
${kept.map(([n, en, el]) => `  '${n}': [${[en, el, out[n].inner].map((x) => `'${x}'`).join(', ')}],`).join('\n')}
};
`);
