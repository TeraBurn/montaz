// Project storage: one folder per project, one plain project.json, a versions folder for undo.
import fs from 'node:fs';
import path from 'node:path';
import { workspaceDir } from './config.mjs';
import { clipEnd, newProject, projectDuration } from '../shared/model.js';
import { shotsOf } from '../shared/check.js';
import { sourceAt } from '../shared/speed.js';

const MAX_VERSIONS = 80;

export const projectsDir = () => path.join(workspaceDir(), 'projects');
/** A project id is a single folder name inside the projects folder: no separators, no "..". */
export function checkId(id) {
  const s = String(id ?? '');
  if (!s || s === '.' || s === '..' || /[\\/:\x00]/.test(s) || s.length > 120) throw new Error(`"${s}" is not a valid project id.`);
  return s;
}
export const projectDir = (id) => path.join(projectsDir(), checkId(id));
export const projectFile = (id) => path.join(projectDir(id), 'project.json');

function slugify(name) {
  const s = String(name)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 60);
  return s || 'project';
}

/**
 * The picture a project is known by on the home screen: its first shot that lasts a second, else its largest picture.
 * { asset, at (second of the file), full (it fills the frame) } or null.
 */
function coverOf(p) {
  const shots = shotsOf(p);
  const shot = shots.find((s) => s.to - s.from >= 1) || shots[0];
  const rest = shot ? [] : p.tracks.filter((t) => t.kind === 'visual' && !t.hidden).flatMap((t) => t.clips.filter((c) => (c.type === 'video' || c.type === 'image') && p.assets[c.assetId]));
  const clip = shot?.clip || rest.sort((a, b) => (b.scale ?? 1) - (a.scale ?? 1))[0];
  if (!clip) return null;
  const into = shot ? shot.from - clip.start + Math.min(1, (shot.to - shot.from) / 2) : Math.min(1, (clipEnd(clip) - clip.start) / 2);
  return { asset: clip.assetId, at: clip.type === 'video' ? Math.round(sourceAt(clip, into) * 100) / 100 : 0, full: !!shot };
}

/** All projects, the last changed first; with covers: the picture each is known by. */
export function listProjects({ covers = false } = {}) {
  const dir = projectsDir();
  const out = [];
  for (const id of fs.readdirSync(dir)) {
    const file = path.join(dir, id, 'project.json');
    try {
      const stat = fs.statSync(file);
      const p = JSON.parse(fs.readFileSync(file, 'utf8'));
      out.push({ id, name: p.name, width: p.width, height: p.height, fps: p.fps, duration: projectDuration(p), modified: stat.mtimeMs, path: path.join(dir, id), ...(covers && { cover: coverOf(p) }) });
    } catch {
      /* not a project folder */
    }
  }
  return out.sort((a, b) => b.modified - a.modified);
}

/** Accepts a project id or its name (case-insensitive). With nothing given, the most recently changed project. */
export function resolveProjectId(ref) {
  const all = listProjects();
  if (!all.length) throw new Error('There are no projects yet. Create one with create_project.');
  if (!ref) return all[0].id;
  const exact = all.find((p) => p.id === ref);
  if (exact) return exact.id;
  const lower = String(ref).toLowerCase();
  const byName = all.filter((p) => p.name.toLowerCase() === lower || p.id.toLowerCase() === lower);
  if (byName.length === 1) return byName[0].id;
  const partial = all.filter((p) => p.name.toLowerCase().includes(lower));
  if (partial.length === 1) return partial[0].id;
  throw new Error(`No single project matches "${ref}". Projects: ${all.map((p) => `"${p.name}" (${p.id})`).join(', ')}`);
}

export function loadProject(id) {
  const file = projectFile(id);
  if (!fs.existsSync(file)) throw new Error(`Project "${id}" was not found.`);
  const p = JSON.parse(fs.readFileSync(file, 'utf8'));
  p.id = id;
  for (const a of Object.values(p.assets || {})) a.missing = !fs.existsSync(sourceFile(id, a)) || undefined;
  return p;
}

function writeAtomic(file, text) {
  const tmp = file + '.tmp-' + process.pid;
  fs.writeFileSync(tmp, text);
  for (let i = 0; ; i++) {
    try {
      fs.renameSync(tmp, file);
      return;
    } catch (e) {
      if (i >= 5) {
        fs.writeFileSync(file, text);
        fs.rmSync(tmp, { force: true });
        return;
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 40);
    }
  }
}

/**
 * Saves a project. `source` is "ai" or "user"; with `label` the state before this save is kept as a version,
 * so any change can be undone from the History panel.
 */
export function saveProject(p, { source = 'user', label = '' } = {}) {
  const dir = projectDir(p.id);
  fs.mkdirSync(path.join(dir, 'media'), { recursive: true });
  const file = projectFile(p.id);
  if (label && fs.existsSync(file)) snapshot(p.id, source, label);
  p.rev = (p.rev || 0) + 1;
  const clean = JSON.parse(JSON.stringify(p));
  for (const a of Object.values(clean.assets || {})) delete a.missing;
  writeAtomic(file, JSON.stringify(clean, null, 1));
  return p;
}

/** A project id made from a name that no project uses yet. */
export function freeId(name) {
  const base = slugify(name);
  let id = base;
  for (let n = 2; fs.existsSync(projectDir(id)); n++) id = `${base}-${n}`;
  return id;
}

export function createProject(name, format = '9:16', fps = 30) {
  const id = freeId(name);
  const p = newProject(name, format, fps);
  p.id = id;
  fs.mkdirSync(path.join(projectDir(id), 'media'), { recursive: true });
  saveProject(p);
  return p;
}

export function duplicateProject(id, newName) {
  const src = loadProject(id);
  const base = slugify(newName);
  let nid = base;
  for (let n = 2; fs.existsSync(projectDir(nid)); n++) nid = `${base}-${n}`;
  fs.mkdirSync(projectDir(nid), { recursive: true });
  const mediaSrc = path.join(projectDir(id), 'media');
  if (fs.existsSync(mediaSrc)) fs.cpSync(mediaSrc, path.join(projectDir(nid), 'media'), { recursive: true });
  src.id = nid;
  src.name = newName;
  src.rev = 0;
  saveProject(src);
  return src;
}

/** Deleting moves the project to the workspace's trash folder; nothing is erased. */
export function trashProject(id) {
  const trash = path.join(workspaceDir(), 'trash');
  fs.mkdirSync(trash, { recursive: true });
  const dest = path.join(trash, `${id}-${Date.now()}`);
  fs.renameSync(projectDir(id), dest);
  return dest;
}

export function assetPath(id, asset, { original = false } = {}) {
  const rel = !original && asset.proxy ? asset.proxy : asset.path;
  return path.isAbsolute(rel) ? rel : path.join(projectDir(id), rel);
}

/**
 * The file an asset is read from: the recording itself, or, when that is gone, the copy an older version made of it for
 * playing. A Lottie animation is always read from its copy, which has its pictures inside.
 */
export function sourceFile(id, asset) {
  const original = assetPath(id, asset, { original: true });
  return !asset.proxy || (asset.type !== 'lottie' && fs.existsSync(original)) ? original : assetPath(id, asset);
}

/** A free file name inside the project's media folder. */
export function mediaFile(id, name) {
  const dir = path.join(projectDir(id), 'media');
  fs.mkdirSync(dir, { recursive: true });
  const ext = path.extname(name);
  const stem = slugify(path.basename(name, ext)) || 'file';
  let file = path.join(dir, stem + ext);
  for (let n = 2; fs.existsSync(file); n++) file = path.join(dir, `${stem}-${n}${ext}`);
  return file;
}

// ---------- versions ----------

const versionsDir = (id) => path.join(projectDir(id), 'versions');

export function snapshot(id, source = 'user', label = '') {
  const file = projectFile(id);
  if (!fs.existsSync(file)) return null;
  const dir = versionsDir(id);
  fs.mkdirSync(dir, { recursive: true });
  const safe = String(label).replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 50) || 'change';
  const vid = `${new Date().toISOString().replace(/[:.]/g, '-')}__${source}__${safe}`;
  fs.copyFileSync(file, path.join(dir, vid + '.json'));
  const all = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
  for (const old of all.slice(0, Math.max(0, all.length - MAX_VERSIONS))) fs.rmSync(path.join(dir, old), { force: true });
  return vid;
}

export function listVersions(id) {
  const dir = versionsDir(id);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .reverse()
    .map((f) => {
      const vid = f.slice(0, -5);
      const [stamp, source, label] = vid.split('__');
      const iso = stamp.replace(/^(\d{4}-\d{2}-\d{2}T\d{2})-(\d{2})-(\d{2})-(\d{3})Z$/, '$1:$2:$3.$4Z');
      return { id: vid, time: iso, source, label: `before ${label}` };
    });
}

export function restoreVersion(id, versionId) {
  if (!/^[^\\/:\x00]+$/.test(String(versionId)) || String(versionId).includes('..')) throw new Error(`Version "${versionId}" was not found.`);
  const file = path.join(versionsDir(id), versionId + '.json');
  if (!fs.existsSync(file)) throw new Error(`Version "${versionId}" was not found.`);
  const old = JSON.parse(fs.readFileSync(file, 'utf8'));
  const current = loadProject(id);
  old.id = id;
  old.rev = current.rev;
  saveProject(old, { source: 'user', label: 'restore' });
  return old;
}
