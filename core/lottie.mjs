// Lottie animations: a .json file (After Effects through Bodymovin, LottieFiles…) or a .lottie file (a ZIP with the
// animation and its pictures). Montaz keeps each as one .json with its pictures inside, so it can be drawn in a
// sandboxed frame that may not load files.
import fs from 'node:fs';
import path from 'node:path';
import { readZipFiles } from './bundle.mjs';

export const LOTTIE_EXT = new Set(['.json', '.lottie']);

const IMAGE_TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml' };

/** Whether a parsed JSON looks like a Lottie animation. */
export function isLottie(anim) {
  return !!anim && typeof anim === 'object' && Array.isArray(anim.layers) && [anim.w, anim.h, anim.fr, anim.ip, anim.op].every((v) => Number.isFinite(Number(v)));
}

/** Size, frame rate and length of an animation; an error when it is not one. */
export function lottieInfo(anim, name = 'The file') {
  if (!isLottie(anim)) throw new Error(`"${name}" is not a Lottie animation (no layers, size or frame rate in it).`);
  const fps = Number(anim.fr);
  const frames = Number(anim.op) - Number(anim.ip);
  if (!(fps > 0) || !(frames > 0)) throw new Error(`"${name}" has no frames to play.`);
  const external = (anim.assets || []).filter((a) => a && a.p && !a.e && !String(a.p).startsWith('data:')).length;
  return { width: Math.round(Number(anim.w)), height: Math.round(Number(anim.h)), fps, duration: Math.round((frames / fps) * 1000) / 1000, frames, external };
}

/** Puts the pictures an animation refers to inside it (as data: URLs), read through read(relativePath) → Buffer. */
function inlineImages(anim, read) {
  let changed = false;
  for (const a of anim.assets || []) {
    if (!a || !a.p || a.e || String(a.p).startsWith('data:')) continue;
    const rel = path.posix.join(String(a.u || ''), String(a.p));
    const type = IMAGE_TYPES[path.extname(rel).toLowerCase()];
    const data = type ? read(rel) : null;
    if (!data) continue;
    a.u = '';
    a.p = `data:${type};base64,${data.toString('base64')}`;
    a.e = 1;
    changed = true;
  }
  return changed;
}

/** A path inside a folder that cannot leave it. */
function inside(dir, rel) {
  const p = path.resolve(dir, rel);
  return p.startsWith(path.resolve(dir) + path.sep) ? p : null;
}

/**
 * Reads an animation file. Returns { anim, changed }: changed when Montaz must keep its own copy (a .lottie file,
 * or a .json whose pictures were next to it).
 */
export async function readLottie(file) {
  const ext = path.extname(file).toLowerCase();
  const name = path.basename(file);
  if (ext === '.lottie') {
    const files = await readZipFiles(file, (n) => /\.(json|png|jpe?g|webp|gif|svg)$/i.test(n), 64 * 1024 * 1024);
    let id = null;
    try {
      const manifest = JSON.parse(files.get('manifest.json')?.toString('utf8') || '{}');
      id = manifest.animations?.[0]?.id || null;
    } catch {
      /* no manifest: take the first animation */
    }
    const key = (id && [`animations/${id}.json`, `a/${id}.json`].find((k) => files.has(k))) || [...files.keys()].find((k) => /^(animations|a)\/[^/]+\.json$/.test(k));
    if (!key) throw new Error(`"${name}" has no animation in it.`);
    const anim = JSON.parse(files.get(key).toString('utf8').replace(/^﻿/, ''));
    lottieInfo(anim, name);
    inlineImages(anim, (rel) => {
      const base = path.posix.basename(rel);
      return files.get(`images/${base}`) || files.get(`i/${base}`) || files.get(rel.replace(/^\/+/, '')) || null;
    });
    return { anim, changed: true };
  }
  let anim;
  try {
    anim = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
  } catch {
    throw new Error(`"${name}" is not a Lottie animation (not readable JSON).`);
  }
  lottieInfo(anim, name);
  const dir = path.dirname(file);
  const changed = inlineImages(anim, (rel) => {
    const p = inside(dir, rel);
    return p && fs.existsSync(p) && fs.statSync(p).size < 32 * 1024 * 1024 ? fs.readFileSync(p) : null;
  });
  return { anim, changed };
}

/** Whether a file is a Lottie animation (for folder imports, where other .json files may sit). */
export async function isLottieFile(file) {
  try {
    await readLottie(file);
    return true;
  } catch {
    return false;
  }
}
