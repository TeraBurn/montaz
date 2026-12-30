// The ready graphics (shared/graphics.js, shared/graphics-draw.js): what they take and refuse, that each one draws in
// every format, that nothing a file brings gets out of its text, and that the exporter really shows each of them.
//   npm run build && node test/graphics.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'montaz-graphics-'));
process.env.MONTAZ_HOME = path.join(tmp, 'home');
process.env.MONTAZ_WORKSPACE = path.join(tmp, 'workspace');
const g = await import('../shared/graphics.js');
const { pieceHtml, pieceProblem, problemText, iconSvg } = await import('../shared/graphics-draw.js');
const { ICONS } = await import('../shared/icon-data.js');
const m = await import('../shared/model.js');
const store = await import('../core/project.mjs');
const jobs = await import('../core/render-client.mjs');
const { run } = await import('../core/media.mjs');
const ids = Object.keys(g.PIECES);

console.log('1. the catalogue');
for (const id of ids) {
  const d = g.PIECES[id];
  assert(d.name.length === 2 && d.about && g.PIECE_GROUPS[d.group] && d.duration > 0, `${id}: name, group, duration`);
  for (const [k, f] of Object.entries(d.fields)) {
    assert(f.name?.[0] && f.name?.[1], `${id}.${k}: a name in both languages`);
    if (f.type === 'choice') assert(f.options[f.value], `${id}.${k}: its own value is one of its options`);
    if (f.type === 'number') assert(f.value >= f.min && f.value <= f.max, `${id}.${k}: its own value is within its limits`);
    if (f.type === 'icon') assert(f.value === '' || ICONS[f.value], `${id}.${k}: its icon exists`);
  }
  for (const greek of [false, true]) assert.equal(pieceProblem(g.samplePiece(id, greek)), null, `${id}: its sample can be drawn`);
  assert.deepEqual(g.normalPiece(g.samplePiece(id, true)), g.samplePiece(id, true), `${id}: its sample is accepted as it is`);
}

console.log('2. what is given to a piece');
assert.throws(() => g.normalPiece({ id: 'nothing' }), /No ready graphic "nothing"\. There are: label-bar/);
assert.throws(() => g.normalPiece({ id: 'constructor' }), /No ready graphic/);
assert.throws(() => g.normalPiece({ id: 'counter', too: 5 }), /"counter" has no "too"\. It takes: from, to/);
assert.throws(() => g.normalPiece({ id: 'counter', to: 'many' }), /to cannot be "many"/);
assert.throws(() => g.normalPiece({ id: 'place', title: 'x', place: 'left' }), /One of: bottom-left/);
assert.throws(() => g.normalPiece({ id: 'icon', icon: 'dragon' }), /One of: map-pin/);
assert.throws(() => g.normalPiece({ id: 'icon', color: 'url(http://x)' }), /CSS colour/);
assert.deepEqual(g.normalPiece({ id: 'bars', rows: ['a: 1', 'b: 2'] }), { id: 'bars', rows: 'a: 1\nb: 2' });
assert.deepEqual(g.normalPiece({ color: null, title: 'B' }, { id: 'place', title: 'A', color: '#fff', sub: 's' }), { id: 'place', title: 'B', sub: 's' }, 'null puts a field back, the rest stays');
assert.deepEqual(g.normalPiece({ id: 'label-bar' }, { id: 'place', title: 'A', icon: 'fish' }), { id: 'label-bar', title: 'A' }, 'another piece keeps the words both have');
for (const [s, n] of [['1.250', 1250], ['1,250', 1250], ['1.250,5', 1250.5], ['1,250.5', 1250.5], ['14,5', 14.5], ['0.125', 0.125], ['12', 12], ['1.250.000', 1250000]]) assert.equal(g.readNumber(s), n, s);
assert.deepEqual(g.chartRows('Σάββατο: 14,5 χλμ\nnothing\nx = 3'), [{ name: 'Σάββατο', value: 14.5 }, { name: 'x', value: 3 }]);
assert.match(problemText({ id: 'route', stops: 'Αθήνα\nΚαλύβα' }), /does not know "Καλύβα": write the latitude/);
assert.equal(problemText({ id: 'route', stops: 'Rhodes\nκερκυρα\nΚαλύβα 39,30 21,75\nHut (39.3, 21.7)' }), '');
assert.match(problemText({ id: 'route', stops: 'Far 60.1, 100' }), /outside the map/);
assert.match(problemText({ id: 'place', title: ' ' }), /needs "title"/);

console.log('3. on the timeline');
{
  const p = { width: 1920, height: 1080, fps: 30, tracks: [], assets: {} };
  const c = m.addClip(p, { piece: { id: 'place', title: 'Old harbour' }, start: 2 });
  assert.deepEqual([c.type, c.duration, c.name, c.html, m.findClip(p, c.id).track.id], ['graphic', 4, 'Place', undefined, 'V2']);
  m.updateClip(p, c.id, { piece: { sub: 'May' } });
  assert.deepEqual(c.piece, { id: 'place', title: 'Old harbour', sub: 'May' });
  m.updateClip(p, c.id, { piece: { id: 'label-bar' } });
  assert.deepEqual([c.name, c.piece.title], ['Name with a bar', 'Old harbour']);
  m.updateClip(p, c.id, { html: '<b>own</b>' });
  assert.deepEqual([c.piece, c.html], [undefined, '<b>own</b>'], 'HTML of its own takes its place');
  const n = m.addClip(p, { piece: { id: 'countdown', seconds: 10, end: 'Go' }, start: 0 }, 'V3');
  assert.equal(n.duration, 11);
  m.updateClip(p, n.id, { piece: { seconds: 5 } });
  assert.equal(n.duration, 6);
  assert.throws(() => m.addClip(p, { type: 'text', piece: { id: 'icon' } }), /graphic clip, not text/);
  m.addClip(p, { piece: 'grain', start: 0 });
  m.addClip(p, { type: 'text', text: 'x', start: 0 }, 'V5');
  m.addClip(p, { type: 'text', text: 'x', start: 0 }, 'A caption');
  assert.deepEqual(p.tracks.map((t) => t.id), ['A caption', 'V9', 'V5', 'V3', 'V2'], 'a higher number lies above a lower one');
  assert.match(m.describeProject(p), /piece=\{"id":"grain"\}/);
}

console.log('4. drawn on a stand-in page, with words that try to get out');
const nasty = '</script><img src=x onerror=alert(1)>"\'`${1}\\';
const page = (html, w, h, d) => {
  const els = {};
  const ctx = new Proxy({}, { get: (t, k) => t[k] ?? (k === 'createImageData' ? () => ({ data: new Uint8ClampedArray(16) }) : () => ({})), set: (t, k, v) => ((t[k] = v), true) });
  const node = () => ({ style: {}, setAttribute() {}, appendChild: (c) => c, querySelector: node, getContext: () => ctx, offsetWidth: 300, offsetHeight: 80, scrollWidth: 3000, scrollHeight: 90 });
  const document = { getElementById: (id) => (html.includes(`id="${id}"`) || html.includes(`id=${id}`) ? (els[id] ||= node()) : null), querySelectorAll: (css) => Array.from(body.matchAll(new RegExp(`class="?[^">]*\\b${css.slice(1)}\\b`, 'g')), node), createElementNS: node, createElement: node };
  const win = {};
  const body = html.slice(html.indexOf('</style>'), html.indexOf('<script>'));
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((x) => x[1]);
  assert.equal(scripts.length, 1, 'one script');
  new Function('window', 'document', 'innerWidth', 'innerHeight', 'getComputedStyle', scripts[0])(win, document, w, h, () => ({ fontSize: '50px' }));
  for (const t of [0, 0.4, d / 2, d - 0.01, d]) win.onFrame(t, d);
};
for (const id of ids) {
  const fields = g.PIECES[id].fields;
  const evil = Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, f.type === 'lines' ? `${nasty}: 5\n[fish] ${nasty}\nΡόδος\n${nasty} 38, 24` : f.type === 'number' ? '1);alert(1' : nasty]));
  for (const [w, h] of [[1920, 1080], [1080, 1920], [1080, 1080], [0, 0]]) {
    for (const piece of [g.samplePiece(id, true), { id }, { ...evil, id }]) {
      const html = pieceHtml(piece, { width: w || 1920, height: h || 1080, duration: 4 });
      assert(html.length > 200 && !/<img src=x|https?:\/\/(?!www\.w3\.org)|url\(http/i.test(html), `${id} stays inside its text`);
      assert(!/undefined|NaN/.test(html), `${id} has no hole in it`);
      page(html, w, h, 4);
    }
  }
}
assert.equal(pieceHtml({ id: 'from-the-future' }), '');
for (const n of Object.keys(ICONS)) assert(/^<svg[^]*<\/svg>$/.test(iconSvg(n, 'k')) && !iconSvg(n).includes('~'), n);
assert.equal(iconSvg('toString'), '');

console.log('5. drawn by the exporter, wide, square and tall');
// Words far longer than anybody writes: they get smaller, they do not leave the picture.
const word = 'Ηλεκτροεγκεφαλογράφημα';
const long = [
  { id: 'title-frame', title: word, size: 2, shade: 0 }, { id: 'title-rise', title: word + word, size: 2.5, shade: 0 }, { id: 'label-line', title: word + word }, { id: 'label-pill', title: `${word} ${word} ${word}` },
  { id: 'counter', to: 123456789, unit: 'χιλιόμετρα', shade: 0 }, { id: 'bars', unit: 'χιλιόμετρα', rows: Array.from({ length: 8 }, (_, i) => `${word}: ${i * 1000 + 5}`) },
];
const seen = async (format) => {
  const p = store.createProject(`graphics ${format}`, format, 30);
  p.background = '#808080'; // grain and bars show on grey, not on black
  const times = ids.map((id, i) => {
    const words = ['labels', 'titles', 'numbers'].includes(g.PIECES[id].group);
    const c = m.addClip(p, { piece: { ...g.samplePiece(id, true), ...(words && 'shade' in g.PIECES[id].fields && id !== 'bars' && id !== 'facts' ? { shade: 0 } : {}) }, start: i * 10, duration: 4 }, 'V2');
    return c.start + (id === 'confetti' ? 1 : 2);
  });
  for (const piece of long) times.push(m.addClip(p, { piece, start: times.length * 10, duration: 4 }, 'V2').start + 3);
  const drawn = [...ids, ...long.map((x) => x.id)];
  store.saveProject(p);
  const frames = await jobs.renderFrames(p.id, times, { maxSize: 480 });
  await Promise.all(frames.map(async (jpeg, i) => {
    const file = path.join(tmp, `${format.replace(':', '-')}-${i}.jpg`);
    fs.writeFileSync(file, jpeg);
    const { stdout: d } = await run(['-v', 'error', '-i', file, '-pix_fmt', 'gray', '-f', 'rawvideo', 'pipe:1'], { binary: true, maxBuffer: 1 << 24 });
    let lit = 0;
    for (const v of d) if (Math.abs(v - 128) > 6) lit++;
    assert(lit / d.length > 0.002, `${drawn[i]} in ${format} shows nothing (${lit} of ${d.length} points)`);
    // Words and numbers keep off the sides of the picture.
    if (!['labels', 'titles', 'numbers'].includes(g.PIECES[drawn[i]].group)) return;
    const width = format === '9:16' ? 270 : 480;
    for (let k = 0; k < d.length; k++) assert(!(k % width < 5 || k % width >= width - 5) || Math.abs(d[k] - 128) < 12, `${drawn[i]}${i < ids.length ? '' : ' with long words'} in ${format} is cut at the side`);
  }));
};
await Promise.all([seen('16:9'), seen('1:1'), seen('9:16')]);

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`graphics: all good (${ids.length} graphics, ${Object.keys(ICONS).length} icons)`);
process.exit(0);
