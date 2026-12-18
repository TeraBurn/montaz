// A whole project in one file: "Name.montaz", an ordinary ZIP archive.
//
//   montaz.json      what this is (format, version, which app wrote it)
//   project.json     the timeline; media paths are relative when the media is inside
//   media/…          the media files (optional: leave them out for a small file that works on the same computer)
//   versions/…       the history, so "Restore" still works after opening
//
// Saving a copy never changes the project. Opening a file always makes a new project in the workspace, so
// opening the same file twice gives two projects and nothing is overwritten.
// Media files are stored as they are (videos are already compressed); the JSON files are deflated.
// No ZIP64: one file, and the whole archive, must stay under 4 GB. Bigger projects can be saved without media.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import * as store from './project.mjs';
import { typeOfFile } from './media.mjs';

const LIMIT = 0xffffffff;
const VERSION = 1;

function dosTime(d = new Date()) {
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { time, date };
}

class ZipWriter {
  constructor(fh) {
    this.fh = fh;
    this.pos = 0;
    this.entries = [];
    this.stamp = dosTime();
  }
  async write(buf) {
    await this.fh.write(buf, 0, buf.length, this.pos);
    this.pos += buf.length;
    if (this.pos > LIMIT) throw new Error('The project file would be over 4 GB. Save it without the media files instead.');
  }
  header(name, method) {
    const n = Buffer.from(name, 'utf8');
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0);
    h.writeUInt16LE(20, 4);
    h.writeUInt16LE(0x0808, 6); // sizes in a data descriptor; UTF-8 names
    h.writeUInt16LE(method, 8);
    h.writeUInt16LE(this.stamp.time, 10);
    h.writeUInt16LE(this.stamp.date, 12);
    h.writeUInt16LE(n.length, 26);
    return Buffer.concat([h, n]);
  }
  async finishEntry(name, method, offset, crc, csize, usize) {
    const d = Buffer.alloc(16);
    d.writeUInt32LE(0x08074b50, 0);
    d.writeUInt32LE(crc >>> 0, 4);
    d.writeUInt32LE(csize, 8);
    d.writeUInt32LE(usize, 12);
    await this.write(d);
    this.entries.push({ name, method, offset, crc: crc >>> 0, csize, usize });
  }
  async addBuffer(name, data) {
    const offset = this.pos;
    const packed = zlib.deflateRawSync(data);
    await this.write(this.header(name, 8));
    await this.write(packed);
    await this.finishEntry(name, 8, offset, zlib.crc32(data), packed.length, data.length);
  }
  async addFile(name, file) {
    const size = fs.statSync(file).size;
    if (size >= LIMIT) throw new Error(`"${path.basename(file)}" is over 4 GB. Save the project without the media files instead.`);
    const offset = this.pos;
    await this.write(this.header(name, 0));
    let crc = 0;
    for await (const chunk of fs.createReadStream(file, { highWaterMark: 1 << 20 })) {
      crc = zlib.crc32(chunk, crc);
      await this.write(chunk);
    }
    await this.finishEntry(name, 0, offset, crc, size, size);
  }
  async close() {
    const start = this.pos;
    for (const e of this.entries) {
      const n = Buffer.from(e.name, 'utf8');
      const c = Buffer.alloc(46);
      c.writeUInt32LE(0x02014b50, 0);
      c.writeUInt16LE(20, 4);
      c.writeUInt16LE(20, 6);
      c.writeUInt16LE(0x0808, 8);
      c.writeUInt16LE(e.method, 10);
      c.writeUInt16LE(this.stamp.time, 12);
      c.writeUInt16LE(this.stamp.date, 14);
      c.writeUInt32LE(e.crc, 16);
      c.writeUInt32LE(e.csize, 20);
      c.writeUInt32LE(e.usize, 24);
      c.writeUInt16LE(n.length, 28);
      c.writeUInt32LE(e.offset, 42);
      await this.write(Buffer.concat([c, n]));
    }
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(this.entries.length, 8);
    end.writeUInt16LE(this.entries.length, 10);
    end.writeUInt32LE(this.pos - start, 12);
    end.writeUInt32LE(start, 16);
    await this.write(end);
  }
}

/** The entries of a ZIP file: name, method, sizes and where the data starts. */
async function readZip(file) {
  const fh = await fs.promises.open(file, 'r');
  try {
    const size = (await fh.stat()).size;
    const tailLen = Math.min(size, 65557);
    const tail = Buffer.alloc(tailLen);
    await fh.read(tail, 0, tailLen, size - tailLen);
    let at = -1;
    for (let i = tailLen - 22; i >= 0; i--) if (tail.readUInt32LE(i) === 0x06054b50) { at = i; break; }
    if (at < 0) throw new Error('This is not a Montaz project file (no ZIP directory found).');
    const count = tail.readUInt16LE(at + 10);
    const cdSize = tail.readUInt32LE(at + 12);
    const cdOffset = tail.readUInt32LE(at + 16);
    const cd = Buffer.alloc(cdSize);
    await fh.read(cd, 0, cdSize, cdOffset);
    const entries = [];
    let p = 0;
    for (let i = 0; i < count; i++) {
      if (cd.readUInt32LE(p) !== 0x02014b50) throw new Error('The project file is damaged (bad ZIP directory).');
      const method = cd.readUInt16LE(p + 10);
      const crc = cd.readUInt32LE(p + 16);
      const csize = cd.readUInt32LE(p + 20);
      const usize = cd.readUInt32LE(p + 24);
      const nlen = cd.readUInt16LE(p + 28);
      const xlen = cd.readUInt16LE(p + 30);
      const clen = cd.readUInt16LE(p + 32);
      const local = cd.readUInt32LE(p + 42);
      const name = cd.toString('utf8', p + 46, p + 46 + nlen);
      p += 46 + nlen + xlen + clen;
      const lh = Buffer.alloc(30);
      await fh.read(lh, 0, 30, local);
      if (lh.readUInt32LE(0) !== 0x04034b50) throw new Error('The project file is damaged (bad entry header).');
      const dataStart = local + 30 + lh.readUInt16LE(26) + lh.readUInt16LE(28);
      entries.push({ name, method, crc, csize, usize, dataStart });
    }
    return entries;
  } finally {
    await fh.close();
  }
}

async function readEntry(file, e) {
  const fh = await fs.promises.open(file, 'r');
  try {
    const buf = Buffer.alloc(e.csize);
    await fh.read(buf, 0, e.csize, e.dataStart);
    const data = e.method === 8 ? zlib.inflateRawSync(buf) : e.method === 0 ? buf : null;
    if (!data) throw new Error(`Unsupported compression in "${e.name}".`);
    if ((zlib.crc32(data) >>> 0) !== e.crc) throw new Error(`"${e.name}" is damaged (checksum mismatch).`);
    return data;
  } finally {
    await fh.close();
  }
}

async function extractEntry(file, e, dest) {
  if (e.method !== 0 && e.method !== 8) throw new Error(`Unsupported compression in "${e.name}".`);
  if (e.csize === 0) return fs.writeFileSync(dest, '');
  const src = fs.createReadStream(file, { start: e.dataStart, end: e.dataStart + e.csize - 1 });
  const out = fs.createWriteStream(dest);
  let crc = 0;
  const { pipeline } = await import('node:stream/promises');
  const { Transform } = await import('node:stream');
  const check = new Transform({
    transform(chunk, _enc, done) {
      crc = zlib.crc32(chunk, crc);
      done(null, chunk);
    },
  });
  await pipeline(src, ...(e.method === 8 ? [zlib.createInflateRaw()] : []), check, out);
  if ((crc >>> 0) !== e.crc) throw new Error(`"${e.name}" is damaged (checksum mismatch).`);
}

/**
 * The small files of a ZIP (a .lottie animation) whose names pass the filter, as a Map name → Buffer. Names that
 * could point outside the archive are skipped; more than maxTotal bytes in all is refused.
 */
export async function readZipFiles(file, filter = () => true, maxTotal = 64 * 1024 * 1024) {
  const out = new Map();
  let total = 0;
  for (const e of await readZip(file)) {
    const name = safeEntry(e.name);
    if (!name || name.endsWith('/') || !filter(name)) continue;
    total += e.usize;
    if (total > maxTotal) throw new Error(`"${path.basename(file)}" is too big to read.`);
    out.set(name, await readEntry(file, e));
  }
  return out;
}

/** A name inside the archive that cannot point outside the folder it is unpacked into. */
function safeEntry(name) {
  const n = name.replace(/\\/g, '/');
  if (n.startsWith('/') || /^[A-Za-z]:/.test(n) || n.split('/').some((s) => s === '..' || s === '')) return null;
  return n;
}

/**
 * Saves a copy of a project as one .montaz file.
 * includeMedia: put every media file inside (also ones imported by reference from elsewhere on the computer).
 */
export async function saveBundle(id, output, { includeMedia = true, includeVersions = true } = {}) {
  if (!/\.montaz$/i.test(output)) output += '.montaz';
  const p = store.loadProject(id);
  const dir = store.projectDir(id);
  const files = [];
  const used = new Set();
  const project = JSON.parse(JSON.stringify(p));
  delete project.rev;
  // Each media file (and its playback proxy, if it has one) goes in as media/<name>, or stays outside with a full path.
  const place = (rel) => {
    const src = path.isAbsolute(rel) ? rel : path.join(dir, rel);
    if (!includeMedia || !fs.existsSync(src)) return path.isAbsolute(rel) ? rel : src;
    let name = `media/${path.basename(src)}`;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `media/${path.parse(src).name}-${n}${path.extname(src)}`;
    used.add(name.toLowerCase());
    files.push([name, src]);
    return name;
  };
  for (const a of Object.values(project.assets)) {
    delete a.missing;
    a.path = place(a.path);
    if (a.proxy) a.proxy = place(a.proxy);
  }
  const tmp = output + '.part';
  fs.mkdirSync(path.dirname(output), { recursive: true });
  const fh = await fs.promises.open(tmp, 'w');
  let bytes = 0;
  try {
    const zip = new ZipWriter(fh);
    await zip.addBuffer('montaz.json', Buffer.from(JSON.stringify({ format: 'montaz-project', version: VERSION, name: p.name, saved: new Date().toISOString(), includesMedia: includeMedia }, null, 1)));
    await zip.addBuffer('project.json', Buffer.from(JSON.stringify(project, null, 1)));
    for (const [name, src] of files) await zip.addFile(name, src);
    const vdir = path.join(dir, 'versions');
    if (includeVersions && fs.existsSync(vdir)) for (const f of fs.readdirSync(vdir).filter((f) => f.endsWith('.json'))) await zip.addBuffer(`versions/${f}`, fs.readFileSync(path.join(vdir, f)));
    await zip.close();
    bytes = zip.pos;
  } catch (e) {
    await fh.close();
    fs.rmSync(tmp, { force: true });
    throw e;
  }
  await fh.close();
  fs.renameSync(tmp, output);
  return { file: output, bytes, mediaFiles: files.length };
}

/** Opens a .montaz file as a new project in the workspace. Returns the new project. */
export async function openBundle(file) {
  const entries = await readZip(file);
  const manifestEntry = entries.find((e) => e.name === 'montaz.json');
  const projectEntry = entries.find((e) => e.name === 'project.json');
  if (!projectEntry) throw new Error('This is not a Montaz project file (project.json is missing).');
  if (manifestEntry) {
    const manifest = JSON.parse((await readEntry(file, manifestEntry)).toString('utf8'));
    if (manifest.format !== 'montaz-project') throw new Error('This is not a Montaz project file.');
    if (manifest.version > VERSION) throw new Error('This project was saved by a newer Montaz. Update Montaz to open it.');
  }
  const project = JSON.parse((await readEntry(file, projectEntry)).toString('utf8'));
  if (!project || !Array.isArray(project.tracks) || typeof project.assets !== 'object') throw new Error('project.json is not a Montaz project.');
  const id = store.freeId(project.name || path.basename(file, path.extname(file)));
  const dir = store.projectDir(id);
  fs.mkdirSync(path.join(dir, 'media'), { recursive: true });
  try {
    for (const e of entries) {
      const name = safeEntry(e.name);
      if (!name || name.endsWith('/') || !(name.startsWith('media/') || name.startsWith('versions/'))) continue;
      if (name.startsWith('versions/') && !name.endsWith('.json')) continue;
      const dest = path.join(dir, ...name.split('/'));
      if (!dest.startsWith(dir + path.sep)) continue;
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      await extractEntry(file, e, dest);
    }
  } catch (e) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw e;
  }
  // Media paths inside the bundle must stay inside the new project folder.
  // Full paths are kept only when they are local; a network path (\\server\share) from someone else's file is
  // turned into a missing file, so opening a project never makes Windows connect to another computer.
  const local = (p) => path.isAbsolute(p) && !/^(\\\\|\/\/)/.test(p);
  const inside = (rel) => (local(String(rel)) ? rel : safeEntry(String(rel).replace(/^[\\/]+/, '')) || `media/${path.basename(String(rel))}`);
  for (const a of Object.values(project.assets)) {
    a.path = inside(a.path);
    if (a.proxy) a.proxy = inside(a.proxy);
    if (!a.type) a.type = typeOfFile(a.path);
  }
  project.id = id;
  project.rev = 0;
  store.saveProject(project);
  return store.loadProject(id);
}

/** Opens a project folder (one with a project.json) from anywhere, by copying it into the workspace. */
export function openFolder(folder) {
  const pj = fs.statSync(folder).isDirectory() ? path.join(folder, 'project.json') : folder;
  const src = path.dirname(pj);
  if (!fs.existsSync(pj)) throw new Error('No project.json in that folder.');
  const project = JSON.parse(fs.readFileSync(pj, 'utf8'));
  if (!Array.isArray(project.tracks)) throw new Error('That project.json is not a Montaz project.');
  const id = store.freeId(project.name || path.basename(src));
  const dir = store.projectDir(id);
  for (const sub of ['media', 'versions']) if (fs.existsSync(path.join(src, sub))) fs.cpSync(path.join(src, sub), path.join(dir, sub), { recursive: true });
  fs.mkdirSync(path.join(dir, 'media'), { recursive: true });
  for (const a of Object.values(project.assets || {})) {
    for (const k of ['path', 'proxy']) {
      const rel = a[k];
      if (!rel || path.isAbsolute(rel)) continue;
      const copied = path.join(dir, rel);
      if (!copied.startsWith(dir + path.sep) || !fs.existsSync(copied)) a[k] = path.resolve(src, rel);
    }
  }
  project.id = id;
  project.rev = 0;
  store.saveProject(project);
  return store.loadProject(id);
}

/** Opens either kind: a .montaz file, a project folder or a project.json. */
export async function openAny(target) {
  if (!fs.existsSync(target)) throw new Error(`"${target}" was not found.`);
  if (fs.statSync(target).isDirectory() || path.basename(target).toLowerCase() === 'project.json') return openFolder(target);
  return openBundle(target);
}
