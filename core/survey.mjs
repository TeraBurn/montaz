// Looks at a whole folder of footage before anything is chosen: every file with its date, camera, length and size, a few
// small pictures of it, how dark, shaky or silent it is, and which files are copies of the same recording, already
// edited, or not on this computer at all (OneDrive and the like keep some only online). Files are only read.
//
// Every file gets a number that stays: "A17" is file 17 of the first folder that was looked at on this computer, also
// tomorrow and in another conversation. What was learned about a file is kept (~/.montaz/cache/survey) until it changes.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cacheDir } from './config.mjs';
import { keyOf, run, typeOfFile } from './media.mjs';
import { AUDIO_EXT, IMAGE_EXT, VIDEO_EXT, localTime, resolvePath } from './paths.mjs';
import { inPool } from './pool.mjs';
import { shakeOf } from './shake.mjs';
import { sideBySide } from './machine.mjs';
import { TURN, clock, fromJpegs, layOut, moments, picturesOf, seconds } from './sheet.mjs';
import { groupBy } from '../shared/model.js';

export const TILE = { width: 240, height: 135, across: 6, down: 11 }; // a page: 1460 × 1525, read without being made smaller
const MOST = 3000; // files of one folder
const VERSION = 1; // of what is kept about a file
const WHEN = /(?<!\d)((?:19|20)\d\d)[-_.]?(0[1-9]|1[0-2])[-_.]?(0[1-9]|[12]\d|3[01])(?:[-_ T.]*(?:at )?([01]\d|2[0-3])[-_.:h ]?([0-5]\d)[-_.:m ]?([0-5]\d)?)?(?!\d)/;

// ---------- numbers that stay ----------

const listFile = () => path.join(cacheDir('survey'), 'folders.json');
const readList = () => {
  try {
    return JSON.parse(fs.readFileSync(listFile(), 'utf8'));
  } catch {
    return [];
  }
};
function writeList(list) {
  const tmp = `${listFile()}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(list));
  fs.renameSync(tmp, listFile());
}
const lettersOf = (n) => (n < 26 ? String.fromCharCode(65 + n) : lettersOf(Math.floor(n / 26) - 1) + String.fromCharCode(65 + (n % 26)));
const samePlace = (a, b) => a === b || (process.platform === 'win32' && a.toLowerCase() === b.toLowerCase());

/** Gives the files of a folder (paths inside it, in the order they should be counted) their numbers: { letter, numbers }. */
function numbersFor(folder, inside) {
  const list = readList();
  let mine = list.find((x) => samePlace(x.folder, folder));
  if (!mine) list.push((mine = { letter: lettersOf(list.length), folder, next: 1, numbers: {} }));
  let changed = false;
  for (const f of inside) if (!mine.numbers[f]) (mine.numbers[f] = mine.next++), (changed = true);
  if (changed) writeList(list);
  return mine;
}

export const isNumber = (s) => /^#?[A-Z]{1,2}\d{1,4}$/i.test(String(s).trim());

/** "A17" → the path of that file. */
export function fileOf(number) {
  const [, letter, n] = /^#?([A-Z]{1,2})(\d{1,4})$/i.exec(String(number).trim()) || [];
  const mine = readList().find((x) => x.letter === letter?.toUpperCase());
  const inside = mine && Object.keys(mine.numbers).find((f) => mine.numbers[f] === +n);
  if (!inside) throw new Error(`There is no file ${number}: survey_footage gives the numbers.`);
  const file = resolvePath(path.join(mine.folder, inside));
  if (!fs.existsSync(file)) throw new Error(`${number} is no longer where it was: ${file}`);
  return file;
}

/** The numbers of these files; null for one that has not been looked at. */
export function numbersOf(files) {
  const list = readList();
  return files.map((file) => {
    for (const { folder, letter, numbers } of list) {
      const n = numbers[path.relative(folder, file).split(path.sep).join('/')];
      if (n) return `${letter}${n}`;
    }
    return null;
  });
}

/** Whether a number belongs to a file that has been looked at. */
export function isFile(number) {
  try {
    return Boolean(fileOf(number));
  } catch {
    return false;
  }
}

// ---------- which files there are ----------

function filesIn(folder) {
  const out = [];
  const unread = {}; // kinds of pictures Montaz cannot read yet: how many
  const walk = (dir, level) => {
    let names;
    try {
      names = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const n of names) {
      if (out.length >= MOST) return;
      if (n.name.startsWith('.') || n.name === 'node_modules') continue;
      const full = path.join(dir, n.name);
      if (n.isDirectory()) {
        if (level < 6) walk(full, level + 1);
        continue;
      }
      const ext = path.extname(n.name).toLowerCase();
      if (VIDEO_EXT.includes(ext) || IMAGE_EXT.includes(ext) || AUDIO_EXT.includes(ext)) out.push(full);
      else if (/^\.(heic|heif|cr2|cr3|nef|arw|dng|raf|rw2|orf)$/.test(ext)) unread[ext.slice(1)] = (unread[ext.slice(1)] || 0) + 1;
    }
  };
  walk(folder, 0);
  return { files: out, unread, cut: out.length >= MOST };
}

// ---------- what a file says about itself ----------

const EDITORS = [
  ['CapCut', /capcut|^lv_\d+_\d{8}/i], ['InShot', /inshot/i], ['VN', /^VN_?\d{8}/], ['KineMaster', /kinemaster/i], ['YouCut', /youcut/i],
  ['Filmora', /filmora|wondershare/i], ['Adobe Premiere', /premiere/i], ['DaVinci Resolve', /davinci|blackmagic/i], ['iMovie', /imovie/i],
  ['Final Cut', /final cut/i], ['VEGAS', /\bvegas\b/i], ['Shotcut', /shotcut/i], ['Kdenlive', /kdenlive/i], ['VivaVideo', /vivavideo/i],
  ['VLLO', /\bvllo\b/i], ['Montaz', /made with montaz/i],
];

/** Dates and names inside a JPEG (EXIF): { date, camera, turn (1–8) }. */
function exifOf(file) {
  const fd = fs.openSync(file, 'r');
  const b = Buffer.alloc(131072);
  const n = fs.readSync(fd, b, 0, b.length, 0);
  fs.closeSync(fd);
  const at = b.subarray(0, n).indexOf('Exif\0\0', 0, 'latin1');
  if (at < 0) return {};
  const t = b.subarray(at + 6, n);
  const little = t.toString('latin1', 0, 2) === 'II';
  const u16 = (i) => (i + 2 > t.length ? 0 : little ? t.readUInt16LE(i) : t.readUInt16BE(i));
  const u32 = (i) => (i + 4 > t.length ? 0 : little ? t.readUInt32LE(i) : t.readUInt32BE(i));
  const tags = (i) => new Map(Array.from({ length: Math.min(200, u16(i)) }, (_, k) => i + 2 + k * 12).map((e) => [u16(e), e]));
  const words = (e) => (e ? t.toString('latin1', u32(e + 8), u32(e + 8) + Math.min(64, u32(e + 4))).replace(/\0.*$/s, '').trim() : '');
  const first = tags(u32(4));
  const more = first.has(0x8769) ? tags(u32(first.get(0x8769) + 8)) : new Map();
  const d = /^(\d{4}):(\d\d):(\d\d) (\d\d:\d\d:\d\d)/.exec(words(more.get(0x9003)) || words(first.get(0x0132)));
  const [make, model] = [words(first.get(0x010f)), words(first.get(0x0110))];
  return { date: d ? `${d[1]}-${d[2]}-${d[3]}T${d[4]}` : null, camera: model.toLowerCase().startsWith(make.split(' ')[0].toLowerCase()) ? model : `${make} ${model}`.trim(), turn: first.has(0x0112) ? u16(first.get(0x0112) + 8) : 1 };
}

const sane = (iso) => iso && iso > '1995' && Date.parse(iso) < Date.now() + 864e5;

/** What a file says without being played: kind, length, size, date, camera, whether a video editor wrote it. */
async function askFile(file, st) {
  const name = path.basename(file);
  const type = typeOfFile(file);
  const { stderr } = await run(['-hide_banner', '-i', file], { gentle: true });
  const tag = (k) => new RegExp(`^\\s*${k}\\s*:\\s*(.+)$`, 'im').exec(stderr)?.[1].trim() || '';
  const d = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderr);
  const v = /Stream #\d+:\d+[^\n]*?Video:\s*(\w+)[^\n]*?[ ,](\d{2,5})x(\d{2,5})[^\n]*/.exec(stderr);
  const f = { type, duration: d && type !== 'image' ? +d[1] * 3600 + +d[2] * 60 + +d[3] : 0, width: +(v?.[2] || 0), height: +(v?.[3] || 0), fps: +(/([\d.]+)\s*fps/.exec(v?.[0] || '')?.[1] || 0), codec: v?.[1] || '', sound: /Stream #\d+:\d+[^\n]*?Audio:/.test(stderr) };
  if (type === 'video' && !v) f.type = f.sound ? 'audio' : 'broken';
  if (type === 'video' && v && !f.duration) f.type = 'broken';
  if (type === 'image' && !v && !/\.svg$/i.test(name)) f.type = 'broken';
  const turned = Math.abs(Math.round(+(/rotation of (-?[\d.]+) degrees/.exec(stderr)?.[1] || 0))) % 180 === 90;
  const exif = /\.jpe?g$/i.test(name) ? exifOf(file) : {};
  if (turned || exif.turn >= 5) [f.width, f.height] = [f.height, f.width];
  if (exif.turn > 1) f.turn = exif.turn;

  const maker = `${tag('com\\.apple\\.quicktime\\.make') || tag('com\\.android\\.manufacturer') || tag('make')} ${tag('com\\.apple\\.quicktime\\.model') || tag('com\\.android\\.model') || tag('model')}`.trim();
  f.camera = exif.camera || maker || (/GoPro/i.test(stderr) ? 'GoPro' : /handler_name\s*:.*DJI|encoder\s*:.*DJI/i.test(stderr) ? 'DJI' : /brand\s*:\s*XAVC/i.test(stderr) ? 'Sony' : '');

  // When it was recorded: what the phone or camera wrote, else what the name says, else the date of the file.
  const n = WHEN.exec(name);
  const named = n && n[4] ? `${n[1]}-${n[2]}-${n[3]}T${n[4]}:${n[5]}:${n[6] || '00'}` : null;
  const apple = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)/.exec(tag('com\\.apple\\.quicktime\\.creationdate'))?.[1];
  const written = /^(\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d)/.exec(tag('creation_time'))?.[1].replace(' ', 'T');
  const near = named && written && Math.abs(Date.parse(named) - Date.parse(written)) < 15 * 36e5;
  // Phones write the time of Greenwich, action cameras their own clock (and call it Greenwich).
  const made = written && (/GoPro|DJI/i.test(f.camera) ? written : localTime(new Date(`${written}Z`)));
  const said = [exif.date, apple, near || !written ? named : null, made, named].find(sane);
  const day = n && `${n[1]}-${n[2]}-${n[3]}`;
  if (said) f.date = said;
  else if (sane(day)) [f.date, f.dayOnly] = [`${day}T12:00:00`, true];
  else [f.date, f.guessed] = [localTime(new Date(Math.min(st.mtimeMs, st.birthtimeMs || Infinity))), true];

  const signs = [name, ...['comment', 'encoder', 'software', 'description', 'com\\.apple\\.quicktime\\.software', 'encoded_by', 'title'].map(tag)];
  f.edited = EDITORS.find(([, is]) => signs.some((s) => s && is.test(s)))?.[0];
  if (/WhatsApp|-WA\d{4}/i.test(name)) f.from = 'WhatsApp';
  if (/^(Lavf|HandBrake)/i.test(tag('encoder'))) f.saved = true; // written by a program (FFmpeg is in most of them), not by a camera
  return f;
}

const CLOUD = /onedrive|icloud|dropbox|google ?drive|cloudstorage|mobile documents|nextcloud|owncloud|pcloud|\bmega\b|proton ?drive|\bbox\b/i;
/** Whether a file is really on this computer: OneDrive, iCloud and the like can keep only its name here. */
export const onDisk = (file, st) => !(st.size > 4096 && st.blocks === 0 && (process.platform === 'darwin' || CLOUD.test(file)));

const kept = new Map(); // what this process knows already: key → facts
const factsFile = (key) => path.join(cacheDir('survey'), `${key}.json`);
const tilesFile = (key) => path.join(cacheDir('survey'), `${key}.mjpg`);
function known(key) {
  if (kept.has(key)) return kept.get(key);
  try {
    const f = JSON.parse(fs.readFileSync(factsFile(key), 'utf8'));
    if (f.version === VERSION) return kept.set(key, f), f;
  } catch {
    /* not looked at yet */
  }
  return null;
}
function keep(key, facts) {
  kept.set(key, facts);
  fs.writeFileSync(factsFile(key), JSON.stringify(facts));
}

// ---------- looking at the picture and listening ----------

const tilesFor = (f) => (f.type === 'image' ? 1 : f.duration <= 90 ? 3 : f.duration <= 300 ? 6 : 12);

/** How light a small picture is: { mean, high } (0–1), without the bars beside it. */
function lightOf(rgb, W, H, shape) {
  const [w, h] = shape > W / H ? [W, Math.max(9, Math.round(W / shape))] : [Math.max(9, Math.round(H * shape)), H];
  const [x0, y0] = [(W - w) >> 1, (H - h) >> 1];
  const levels = new Uint32Array(256);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = ((y0 + y) * W + x0 + x) * 3;
      levels[Math.round(0.2126 * rgb[i] + 0.7152 * rgb[i + 1] + 0.0722 * rgb[i + 2])]++;
    }
  }
  const all = w * h;
  let sum = 0;
  let high = 255;
  for (let l = 255, n = 0; l >= 0; l--) if ((n += levels[l]) >= all * 0.05) (high = l), (l = -1);
  for (let l = 0; l < 256; l++) sum += l * levels[l];
  return { mean: sum / all / 255, high: high / 255 };
}

/** How loud a file is in three short places: { mean, peak } in dB below full scale. */
async function hear(file, duration, signal) {
  const each = Math.min(2, duration / 3);
  const inputs = moments(0, duration, 3).flatMap((t) => ['-ss', Math.max(0, t - each / 2).toFixed(3), '-t', each.toFixed(3), '-i', file]);
  const { stdout } = await run(['-v', 'error', ...inputs, '-filter_complex', '[0:a:0][1:a:0][2:a:0]concat=n=3:v=0:a=1,aresample=16000,aformat=sample_fmts=s16:channel_layouts=mono[a]', '-map', '[a]', '-f', 's16le', 'pipe:1'], { binary: true, signal, gentle: true });
  let sum = 0;
  let peak = 0;
  const n = stdout.length >> 1;
  for (let i = 0; i < n; i++) {
    const v = stdout.readInt16LE(i * 2) / 32768;
    sum += v * v;
    if (Math.abs(v) > peak) peak = Math.abs(v);
  }
  const db = (x) => Math.round(Math.max(-99, 20 * Math.log10(x || 1e-9)));
  return n ? { mean: db(Math.sqrt(sum / n)), peak: db(peak) } : null;
}

async function lookInto(s, x, signal) {
  const { file, key } = x;
  const f = { ...x.facts };
  const { times, pictures } = await picturesOf(file, f, f.type === 'image' ? [0] : moments(0, f.duration, tilesFor(f)), { width: TILE.width, height: TILE.height, out: tilesFile(key), signal, apart: f.duration / tilesFor(f) });
  Object.assign(f, { times, tiles: pictures.length });
  const read = pictures.map((t) => lightOf(t, TILE.width, TILE.height, f.width / f.height || 16 / 9));
  if (read.length) {
    const mean = read.map((r) => r.mean).sort((a, b) => a - b)[read.length >> 1];
    if (read.every((r) => r.high < 0.08)) f.light = 'black';
    else if (mean < 0.17) f.light = 'dark';
  }
  if (f.type === 'video' && f.sound) f.loud = await hear(file, f.duration, signal).catch(() => null);
  signal?.throwIfAborted();
  x.facts = f;
  x.seen = true;
  const same = await copiesOf(s, x, signal);
  signal?.throwIfAborted();
  x.facts = { ...f, ...(same.length && { sameAs: same }), looked: true };
  keep(key, x.facts);
}

/** How much a recording shakes in two seconds of its middle. As much work as everything else together, so it comes last. */
async function measureShake(x, signal) {
  const middle = x.facts.duration / 2;
  const shake = await shakeOf(x.file, Math.max(0, middle - 1), Math.min(x.facts.duration, middle + 1), { signal, sure: true });
  signal?.throwIfAborted();
  x.facts = { ...x.facts, shake, shakeAt: Math.round(middle) };
  keep(x.key, x.facts);
}
const mayShake = (x) => !x.away && x.facts.type === 'video' && x.facts.shake === undefined && x.facts.duration >= 1.5 && x.facts.light !== 'black';

// ---------- copies of the same recording ----------

/** Whether two files may be the same recording: as long, of the same shape, and not made at different times. */
function mayBeSame({ facts: f }, { facts: g }) {
  if (f.type !== g.type || !f.width || !g.width || Math.abs(f.duration - g.duration) > 0.15 || (f.type === 'video' && f.duration < 1)) return false;
  if (Math.abs(Math.log(f.width / f.height / (g.width / g.height))) > 0.02) return false;
  if (f.guessed || g.guessed || f.dayOnly || g.dayOnly) return true;
  const apart = (Math.abs(Date.parse(f.date) - Date.parse(g.date)) / 1000) % 900; // clocks of other time zones: whole quarters of an hour
  return Math.min(apart, 900 - apart) <= 3;
}

/**
 * Three moments of a recording, three frames of each, as light and dark in 16 × 9 fields. A copy that was made smaller
 * and pressed hard still differs by less than 7 of 255 in every field; two recordings of one place, taken one after the
 * other, by more than 70 in some (measured).
 */
async function fieldsOf(x, signal) {
  const kept = path.join(cacheDir('survey'), `${x.key}.same`);
  const [W, H] = [96, 54];
  if (!fs.existsSync(kept)) {
    const { type, duration, turn } = x.facts;
    const from = type === 'image' ? [['-noautorotate']] : [0.2, 0.5, 0.8].map((k) => ['-threads', '2', '-ss', (duration * k).toFixed(3)]);
    const r = await run(['-v', 'error', ...from.flatMap((o) => [...o, '-i', x.file]), '-filter_complex', `${from.map((_, i) => `[${i}:v:0]trim=end_frame=${type === 'image' ? 1 : 3},setpts=N/TB${turn > 1 ? `,${TURN[turn]}` : ''},scale=${W}:${H}:flags=area,format=gray[c${i}]`).join(';')};${from.map((_, i) => `[c${i}]`).join('')}${from.length > 1 ? `concat=n=${from.length},` : ''}setpts=N/TB[p]`, '-map', '[p]', '-fps_mode', 'passthrough', '-f', 'rawvideo', 'pipe:1'], { binary: true, signal, gentle: true });
    signal?.throwIfAborted();
    fs.writeFileSync(kept, r.stdout);
  }
  const all = fs.readFileSync(kept);
  return Array.from({ length: Math.floor(all.length / W / H) }, (_, n) => {
    const fields = new Float64Array(144);
    for (let i = 0; i < W * H; i++) fields[Math.floor(i / W / 6) * 16 + Math.floor((i % W) / 6)] += all[n * W * H + i] / 36;
    const mean = fields.reduce((a, b) => a + b, 0) / 144;
    return fields.map((v) => v - mean);
  });
}

/** The keys of the files that show the same as this one, moment by moment. */
async function copiesOf(s, x, signal) {
  const like = s.list.filter((y) => y !== x && (y.seen || y.facts?.looked) && !y.copyOf && y.facts.light !== 'black' && mayBeSame(x, y));
  // A camera that always records the same length and writes no dates: only files that are the same byte by byte are told.
  if (x.copyOf || x.facts.light === 'black' || !like.length || like.length > 60) return [];
  const mine = await fieldsOf(x, signal);
  const out = [];
  for (const y of like) {
    const other = await fieldsOf(y, signal);
    const each = x.facts.type === 'image' ? 1 : 3;
    if (!mine.length || mine.length !== other.length || mine.length % each) continue;
    const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 14);
    if (Array.from({ length: mine.length / each }, (_, p) => p * each).every((p) => mine.slice(p, p + each).some((a) => other.slice(p, p + each).some((b) => near(a, b))))) out.push(y.key);
  }
  return out;
}

const ends = new Map();
function endsOf(x) {
  if (!ends.has(x.key)) {
    const size = x.size;
    const fd = fs.openSync(x.file, 'r');
    const part = Buffer.alloc(Math.min(65536, size));
    const h = crypto.createHash('sha1');
    for (const at of [0, Math.max(0, (size >> 1) - 32768), Math.max(0, size - part.length)]) h.update(part.subarray(0, fs.readSync(fd, part, 0, part.length, at)));
    fs.closeSync(fd);
    ends.set(x.key, h.digest('hex'));
  }
  return ends.get(x.key);
}

/** Marks the copies: x.copyOf = the number of the better one (more pixels, then the bigger file, then the shorter name). */
export function findCopies(list) {
  for (const x of list) delete x.copyOf;
  const usable = list.filter((x) => x.facts && !x.away && x.facts.type !== 'broken');
  const better = (a, b) => (a.facts.width * a.facts.height || 0) - (b.facts.width * b.facts.height || 0) || a.size - b.size || b.inside.length - a.inside.length || b.n - a.n;
  const mark = (a, b) => {
    const [good, copy] = better(a, b) >= 0 ? [a, b] : [b, a];
    let root = good;
    while (root.copyOf) root = list.find((y) => y.number === root.copyOf);
    if (root !== copy) copy.copyOf = root.number;
  };
  const bySize = groupBy(usable, (x) => x.size);
  for (const same of bySize.values()) for (let i = 1; i < same.length; i++) for (let j = 0; j < i; j++) if (!same[i].copyOf && endsOf(same[i]) === endsOf(same[j])) mark(same[i], same[j]);
  // The same recording made smaller or saved again (copiesOf).
  for (const x of usable) for (const key of x.facts.sameAs || []) {
    const y = usable.find((z) => z.key === key);
    if (y && !x.copyOf && !y.copyOf) mark(x, y);
  }
  return list;
}

/**
 * Marks the pieces cut out of other files here, left over from an earlier film: x.pieceOf = the number of the recording
 * (and x.copyOf when all of it was saved again). They are known by their names: programs that cut a recording call the
 * piece after it ("07_GX010342_14.mp4").
 */
export function findPieces(list) {
  const nameOf = (x) => path.parse(x.inside).name.toLowerCase();
  const originals = new Map(list.filter((x) => x.facts.type === 'video' && !x.facts.saved && nameOf(x).length >= 6 && /\d{3}/.test(nameOf(x))).map((x) => [nameOf(x), x]));
  for (const x of list) {
    delete x.pieceOf;
    if (x.away || x.facts.type !== 'video' || !x.facts.saved) continue;
    const words = nameOf(x).split(/[^\p{L}\p{N}]+/u);
    // Names have these signs in them too ("PXL_20250817_101112345"): try longer and longer runs of words.
    for (let i = 0; i < words.length && !x.pieceOf; i++) for (let j = i + 1; j <= words.length && !x.pieceOf; j++) {
      const o = [...originals].find(([n]) => n.split(/[^\p{L}\p{N}]+/u).join(' ') === words.slice(i, j).join(' '))?.[1];
      if (!o || o === x || x.copyOf) continue;
      const number = o.copyOf || o.number;
      if (Math.abs(x.facts.duration - o.facts.duration) <= 0.5) x.copyOf = number;
      else if (x.facts.duration < o.facts.duration) x.pieceOf = number;
    }
  }
  return list;
}

// ---------- the survey ----------

const surveys = new Map(); // folder → { letter, folder, list, queue, busy, ctl, … }

/**
 * Lists a folder, or some files, and asks every file about itself (seconds); looking into them goes on in the background.
 * Returns the survey: { letter, folder, list: [{ number, n, file, inside, size, away (only online), facts }], unread, cut }.
 */
export async function survey(place, { signal = null } = {}) {
  const at = resolvePath(place);
  if (!fs.existsSync(at)) throw new Error(`Nothing at ${place}`);
  const folder = fs.statSync(at).isDirectory() ? at : path.dirname(at);
  if (path.parse(folder).root === folder) throw new Error('Name the folder with the footage, not a whole disk.');
  const { files, unread, cut } = filesIn(folder);
  const before = surveys.get(folder);
  const list = [];
  for (const file of files) {
    let st;
    try {
      st = fs.statSync(file);
    } catch {
      continue;
    }
    const key = keyOf(file, 'survey');
    const away = !onDisk(file, st);
    const place = path.relative(folder, file).split(path.sep).join('/'); // as the disk spells it: accents may be letters of their own (Mac)
    list.push({ file, place, inside: place.normalize('NFC'), size: st.size, key, away, st, facts: away ? null : known(key) });
  }
  // Nothing has changed since the last look: the same survey, so that the pages hold what they held.
  if (before && !before.ctl.signal.aborted && before.list.length === list.length) {
    const had = new Map(before.list.map((x) => [x.key, x.away]));
    if (list.every((x) => had.get(x.key) === x.away)) return before;
  }
  await inPool(list.filter((x) => !x.away && !x.facts), await sideBySide(), async (x) => {
    signal?.throwIfAborted();
    x.facts = { version: VERSION, ...(await askFile(x.file, x.st)) };
    keep(x.key, x.facts);
  });
  for (const x of list) if (x.away) x.facts = { type: typeOfFile(x.file), duration: 0, date: WHEN.exec(path.basename(x.file)) ? WHEN.exec(path.basename(x.file)).slice(1, 4).join('-') + 'T12:00:00' : localTime(x.st.mtime), guessed: true };
  const order = { video: 0, image: 1, audio: 2, broken: 3 };
  list.sort((a, b) => order[a.facts.type] - order[b.facts.type] || a.facts.date.localeCompare(b.facts.date) || a.inside.localeCompare(b.inside));
  const { letter, numbers } = numbersFor(folder, list.map((x) => x.place));
  for (const x of list) {
    x.n = numbers[x.place];
    x.number = `${letter}${x.n}`;
  }
  findPieces(findCopies(list));
  // What there is to look at. It stays as it is while the pages are shown, also when more copies are found.
  const worth = list.filter((x) => !x.copyOf && !x.pieceOf);
  const s = { letter, folder, list, worth, unread, cut, ctl: new AbortController(), queue: worth.filter((x) => !x.away && !x.facts.looked && (x.facts.type === 'video' || x.facts.type === 'image')), later: worth.filter(mayShake), busy: 0, waiting: new Set() };
  before?.ctl.abort(new Error('Looked at anew.'));
  surveys.set(folder, s);
  work(s);
  return s;
}

/** Looks into the files of a survey one after the other, several at a time, those somebody waits for first. */
async function work(s) {
  const { signal } = s.ctl;
  const n = s.queue.length || s.later.length ? await sideBySide() : 0;
  const one = async () => {
    while (!signal.aborted && (s.queue.length || s.later.length)) {
      const x = s.queue.shift();
      if (x) {
        s.busy++;
        await lookInto(s, x, signal).catch((e) => signal.aborted || (x.facts = { ...x.facts, looked: true, tiles: 0, why: e.message }));
        s.busy--;
        for (const f of s.waiting) f();
      } else {
        const y = s.later.shift();
        if (mayShake(y)) await measureShake(y, signal).catch(() => signal.aborted || (y.facts = { ...y.facts, shake: null }));
      }
    }
  };
  await Promise.all(Array.from({ length: n }, one));
}

/** Waits (at most `ms`) until these files have been looked into; they are taken before all others. */
export async function ready(s, some, ms = 40000) {
  const missing = () => some.filter((x) => !x.away && !x.facts.looked && (x.facts.type === 'video' || x.facts.type === 'image'));
  const first = new Set(missing());
  const sort = (q, front) => [...q.filter((x) => front.has(x)), ...q.filter((x) => !front.has(x))];
  if (first.size) {
    const idle = !toGo(s) && !s.later.length;
    s.queue = sort([...new Set([...s.queue, ...first])], first); // copies and pieces are not in it by themselves
    if (idle) work(s);
  }
  s.later = sort(s.later, new Set(some));
  await new Promise((ok) => {
    const check = () => {
      if (!missing().length || s.ctl.signal.aborted) done();
    };
    const timer = setTimeout(() => done(), ms);
    const done = () => (clearTimeout(timer), s.waiting.delete(check), ok());
    s.waiting.add(check);
    check();
  });
  findPieces(findCopies(s.list));
  return missing().length;
}

/** How many files are still to be looked into. */
export const toGo = (s) => s.queue.length + s.busy;

/** Stops looking (the program ends). What was learned stays. */
export const stopSurveys = () => surveys.forEach((s) => s.ctl.abort(new Error('Stopped.')));

// ---------- telling ----------

const perPage = TILE.across * TILE.down;

/** The files in pages that fit one picture sheet each: videos first, then photographs, both by date. */
export function pagesOf(list) {
  const pages = [[]];
  let used = 0;
  for (const x of list) {
    if (x.away || (x.facts.type !== 'video' && x.facts.type !== 'image')) continue;
    const n = tilesFor(x.facts);
    // A file's pictures stand together: no group is broken at the end of a row.
    const free = TILE.across - (used % TILE.across);
    const start = n > 1 && free < Math.min(n, TILE.across) ? used + free : used;
    if (start + n > perPage) (pages.push([]), (used = 0));
    else used = start;
    pages.at(-1).push({ x, at: used });
    used += n;
  }
  return pages[0].length ? pages : [];
}

/** The picture sheet of a page: { jpeg, width, height }. */
export async function sheetOf(page) {
  const tiles = [];
  for (const { x, at } of page) {
    const rgb = x.facts.tiles && fs.existsSync(tilesFile(x.key)) ? await fromJpegs(fs.readFileSync(tilesFile(x.key)), TILE.width, TILE.height) : [];
    const n = tilesFor(x.facts);
    for (let i = 0; i < n; i++) tiles[at + i] = { rgb: rgb[i], name: i % TILE.across ? '' : x.number, time: x.facts.type === 'video' && rgb[i] ? x.facts.times[i] : null };
  }
  return layOut(Array.from(tiles, (t) => t || {}), { ...TILE });
}

const tidy = (number) => String(number).trim().replace('#', '').toUpperCase();
const LARGE = { image: { width: 1200, height: 900, across: 1, pictures: 1 }, upright: { width: 240, height: 426, across: 6, pictures: 15 }, wide: { width: 480, height: 270, across: 3, pictures: 15 } };
const STRIP = { image: { width: 480, height: 360, across: 3, pictures: 1 }, upright: { width: 144, height: 256, across: 10, pictures: 10 }, wide: { width: 240, height: 135, across: 6, pictures: 12 } };

/** Pictures of a stretch of one file, in one of the sizes above. */
async function stretch(number, sizes, { from = 0, to = null, threads }) {
  const file = fileOf(number);
  const f = known(keyOf(file, 'survey')) || { ...(await askFile(file, fs.statSync(file))) };
  if (f.type !== 'video' && f.type !== 'image') throw new Error(`${number} (${path.basename(file)}) has no picture.`);
  const end = Math.min(to ?? f.duration, f.duration);
  if (f.type === 'video' && from >= end) throw new Error(`${number} is ${clock(f.duration)} long.`);
  const kind = f.type === 'image' ? 'image' : f.height > f.width ? 'upright' : 'wide';
  const size = sizes[kind];
  const wanted = f.type === 'image' ? [0] : moments(from, end, Math.min(size.pictures, Math.max(1, Math.round((end - from) * (f.fps || 30)))));
  const { times, pictures } = await picturesOf(file, f, wanted, { ...size, threads, apart: (end - from) / wanted.length });
  if (!pictures.length) throw new Error(`Could not read pictures from ${number} (${path.basename(file)}).`);
  return { number: tidy(number), file, facts: f, kind, times, tiles: pictures.map((rgb, i) => ({ rgb, name: i ? '' : tidy(number), time: f.type === 'video' ? seconds(times[i], (end - from) / wanted.length) : null })) };
}

/** One file, closer: up to 15 large pictures of a stretch, with their seconds. */
export async function closer(number, { from = 0, to = null } = {}) {
  const x = await stretch(number, LARGE, { from, to, threads: Math.max(2, os.availableParallelism() >> 1) });
  return { ...x, ...(await layOut(x.tiles, LARGE[x.kind])) };
}

/**
 * Several files at once, a strip of a dozen small pictures for each, five files in one large picture (photographs: nine).
 * Returns { files: [{ number, file, facts, times } or { number, error }], sheets: [jpeg] }.
 */
export async function strips(numbers, { from = 0, to = null } = {}) {
  const files = await inPool([...new Set(numbers.map(tidy))], 3, (number) => stretch(number, STRIP, { from, to, threads: 2 }).catch((e) => ({ number, error: e.message })));
  const sheets = [];
  for (const [kind, size] of Object.entries(STRIP)) {
    const some = files.filter((x) => x.kind === kind);
    const each = kind === 'image' ? 9 : 5;
    for (let i = 0; i < some.length; i += each) {
      // Every recording begins a row of its own.
      const tiles = some.slice(i, i + each).flatMap((x) => (kind === 'image' ? x.tiles : Array.from({ length: Math.ceil(x.tiles.length / size.across) * size.across }, (_, k) => x.tiles[k] || {})));
      sheets.push((await layOut(tiles, size)).jpeg);
    }
  }
  return { files, sheets };
}

const spellSize = (f) => {
  if (!f.width) return '';
  const short = Math.min(f.width, f.height);
  const name = short >= 2000 ? '4K' : short >= 1500 && f.width / f.height > 1.7 && f.width < 3000 && f.width !== 2560 ? '2.7K' : `${short}p`;
  return `${f.height > f.width ? 'upright ' : ''}${f.type === 'image' ? `${f.width}x${f.height}` : name + (f.fps ? Math.round(f.fps) : '')}`;
};
const SHAKY = 8; // from here on the camera is thrown about; a hand-held recording has 1–6 (core/shake.mjs)

/** What nearly all videos of a folder have in common is told once (overview) and not in every line. */
function common(s) {
  const videos = s?.worth.filter((x) => x.facts.type === 'video' && !x.away) || [];
  const most = (is) => videos.length > 4 && videos.filter(is).length > videos.length * 0.7;
  return { mute: most((x) => !x.facts.sound), saved: most((x) => x.facts.saved) };
}

/** Videos without any sound, and no sound beside them. */
export function silent(s) {
  const videos = s.worth.filter((x) => x.facts.type === 'video' && !x.away);
  return videos.length > 0 && !videos.some((x) => x.facts.sound) && !s.worth.some((x) => x.facts.type === 'audio');
}

/** One file in one line; `s`: the survey it belongs to. */
export function lineOf(x, s = null) {
  const f = x.facts;
  const all = common(s);
  const marks = [
    x.away && 'ONLY ONLINE, not on this computer',
    x.copyOf ? `copy of ${x.copyOf}` : x.pieceOf && `cut out of ${x.pieceOf}`,
    f.edited ? (f.edited === 'Montaz' ? 'a film made with Montaz' : `already edited (${f.edited})`) : f.saved && !all.saved && !x.pieceOf && !x.copyOf && 'saved by a program, not by a camera',
    f.type === 'broken' && 'cannot be read',
    f.light,
    f.shake >= SHAKY && `${f.shake >= SHAKY * 3 ? 'very ' : ''}shaky at ${clock(f.shakeAt)}`,
    f.type === 'video' && !x.away && (!f.sound ? !all.mute && 'no sound' : f.loud && f.loud.peak < -45 ? 'silent' : all.mute && 'WITH SOUND'),
    f.from,
    f.looked && f.tiles === 0 && 'no pictures could be read',
  ].filter(Boolean);
  return [x.number, f.duration ? clock(f.duration) : '', spellSize(f), `${f.guessed ? '~' : ''}${(f.date || '').slice(0, f.dayOnly ? 10 : 16).replace('T', ' ')}`, f.camera].filter(Boolean).join(' ') + (marks.length ? ` · ${marks.join(' · ')}` : '') + ` | ${x.inside}`;
}

const listed = (a, most = 40) => a.slice(0, most).join(', ') + (a.length > most ? ` … and ${a.length - most} more` : '');
const length = (s) => (s < 60 ? `${Math.round(s)} s` : s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`);

/** What there is in the folder, in a few lines, for an AI app. */
export function overview(s) {
  const is = (type) => s.list.filter((x) => x.facts.type === type && !x.copyOf && !x.pieceOf);
  const [videos, photos, sounds, broken, away] = [is('video'), is('image'), is('audio'), is('broken'), s.list.filter((x) => x.away)];
  if (!s.list.length) return `No videos, pictures or sounds in ${s.folder}.`;
  const here = videos.filter((x) => !x.away);
  const dated = [...videos, ...photos];
  const count = (a, of) => [...groupBy(a, of)].filter(([k]) => k).sort((x, y) => y[1].length - x[1].length).map(([k, v]) => `${k} (${v.length})`);
  // By day; many days are told by month, many months by year.
  let by = (x) => x.facts.date.slice(0, 10);
  for (const cut of [7, 4]) if (new Set(dated.map(by)).size > 24) by = (x) => x.facts.date.slice(0, cut);
  const span = (a) => {
    const n = a.map((x) => x.n).sort((x, y) => x - y);
    const ends = `${s.letter}${n[0]}–${s.letter}${n.at(-1)}`;
    return a.length < 2 ? a[0].number : n.at(-1) - n[0] === n.length - 1 ? ends : a.length < 6 ? n.map((x) => s.letter + x).join(', ') : `${a.length} files in ${ends}`;
  };
  const days = [...groupBy(dated, by)].sort((x, y) => x[0].localeCompare(y[0]));
  const cameras = count(videos, (x) => x.facts.camera);
  const nameless = videos.filter((x) => !x.away && !x.facts.camera).length;
  const copies = s.list.filter((x) => x.copyOf);
  const edited = s.list.filter((x) => x.facts.edited);
  const pieces = s.list.filter((x) => x.pieceOf);
  const saved = here.filter((x) => x.facts.saved && !x.facts.edited);
  const all = common(s);
  const loud = here.filter((x) => x.facts.sound);
  const upright = here.filter((x) => x.facts.height > x.facts.width).length;
  const shape = !upright ? 'All landscape: a 16:9 project.' : upright === here.length ? 'All upright: a 9:16 project.' : `${here.length - upright} landscape, ${upright} upright.`;
  return [
    `Footage in ${s.folder} (its files are ${s.letter}1, ${s.letter}2, …): ${[videos.length && `${videos.length} videos${here.length ? `, ${length(here.reduce((n, x) => n + x.facts.duration, 0))} in all` : ''}`, photos.length && `${photos.length} pictures`, sounds.length && `${sounds.length} sounds (${listed(sounds.map((x) => x.number), 12)})`].filter(Boolean).join('; ')}.${s.cut ? ` Only the first ${MOST} files were counted: name a smaller folder for the rest.` : ''}`,
    days.length && `When: ${listed(days.map(([d, a]) => `${a.every((x) => x.facts.guessed) ? '~' : ''}${d} (${span(a)})`), 24)}.${dated.some((x) => x.facts.guessed) ? ' Dates with ~ are only the date of the file.' : ''}`,
    here.length && `Sizes: ${count(here, (x) => spellSize(x.facts)).slice(0, 8).join(', ')}.${cameras.length ? ` Cameras: ${cameras.slice(0, 8).join(', ')}${nameless ? `, not said (${nameless})` : ''}.` : ''} ${shape}`,
    copies.length && `Not counted, copies of the same recording: ${listed(copies.map((x) => `${x.number} = ${x.copyOf}`))}.`,
    pieces.length && `Not counted, pieces cut out of these files for an earlier film: ${span(pieces)}. Use the originals.`,
    edited.length && `Already edited or finished films, leave them out unless asked: ${listed(edited.map((x) => `${x.number} (${x.facts.edited})`))}.`,
    silent(s) ? 'NO SOUND in any of these files: the film will be silent, unless they give music or the original recordings (programs that cut or convert often drop the sound). Tell them and ask.' : all.mute && `Without sound: all videos${loud.length ? ` but ${listed(loud.map((x) => x.number), 20)}` : ''}.`,
    saved.length && `Saved by a program, not by a camera (pieces of earlier films, downloads or converted copies): ${saved.length === here.length ? 'all of them' : listed(saved.map((x) => x.number))}. Pieces without titles, logos or app marks can be used; look first whether their colours are finished already.`,
    away.length && `NOT ON THIS COMPUTER (OneDrive or a similar service keeps them only online): ${listed(away.map((x) => x.number))}. They cannot be used until the person downloads them (right click on the folder → "Always keep on this device"). Tell them.`,
    broken.length && `Cannot be read: ${listed(broken.map((x) => `${x.number} ${x.inside}`), 12)}.`,
    Object.keys(s.unread).length && `Pictures of kinds Montaz does not read yet: ${Object.entries(s.unread).map(([k, n]) => `${n} ${k.toUpperCase()}`).join(', ')} (as JPEG they can be used).`,
  ].filter(Boolean).join('\n');
}
