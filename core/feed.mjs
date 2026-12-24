// The pictures of an export's video clips. The page that draws the timeline asks for them by clip and by second of the
// file (src/feed.ts); they come from the original recording, already cut and sized for what the clip shows
// (shared/feed.js), as raw YUV with the file's own colour space, so the browser colours them as it does a <video>.
import fs from 'node:fs';
import { FrameReader, colourSpace, isHdr, picturesOf, videoInfo } from './frames.mjs';
import { sourceFile } from './project.mjs';
import { feedPlan } from '../shared/feed.js';
import { clipEnd, findClip } from '../shared/model.js';
import { fileTime, sourceAt } from '../shared/speed.js';

const BT709 = { matrix: 'bt709', primaries: 'bt709', transfer: 'bt709', fullRange: false };
const SRGB = { matrix: 'rgb', primaries: 'bt709', transfer: 'iec61966-2-1', fullRange: true };
const OPEN = 7; // recordings read at the same time, more when the film shows more of them at once; one not used any more is closed
const OPEN_STILLS = 12; // for single moments, where the next ones are opened early

/**
 * For one export or a set of still frames: `project` as it was when the job started, drawn `scale` times larger, at
 * `fps` (0: single moments, in any order).
 */
export function createFeed(project, { scale = 1, fps = 0, start = 0 } = {}) {
  const infos = new Map();
  const plans = new Map();
  const readers = new Map(); // clip id → { reader, used }
  let clock = 0;
  let rgb = false; // the page cannot turn HD video into RGB well (src/feed.ts): FFmpeg does it

  async function makePlan(clipId) {
    const clip = findClip(project, clipId)?.clip;
    const asset = clip && project.assets[clip.assetId];
    if (!asset) return { kind: 'none' };
    const file = sourceFile(project.id, asset);
    if (!fs.existsSync(file)) return { kind: 'none' };
    if (!infos.has(file)) infos.set(file, videoInfo(file));
    const info = await infos.get(file);
    if (!info) return { kind: 'none' };
    const { alpha, rgb: written } = picturesOf(info);
    const space = written ? BT709 : colourSpace(info);
    // Colours the browser cannot be told about, and see-through WebM: its own player shows those.
    if (/^(h264|vp8|vp9|av1)$/.test(info.codec) && (!space || info.alpha)) return { kind: 'video' };
    const plan = feedPlan(project, clip, { ...info, fullRange: !!space?.fullRange && !written }, scale);
    if (!plan) return { kind: 'none' };
    const tenBit = isHdr(info) && !alpha && !written;
    const { matrix, primaries } = space || BT709;
    const mixed = rgb && !alpha && !tenBit && matrix === 'bt709' && primaries === 'bt709';
    const pixFmt = alpha ? 'yuva420p' : tenBit ? 'yuv420p10le' : mixed ? 'bgr0' : 'yuv420p';
    const colours = mixed ? 'scale=in_color_matrix=bt709:in_range=tv:out_range=pc:flags=bicubic+accurate_rnd+full_chroma_int' : '';
    const filter = [info.interlaced ? 'yadif' : '', plan.filter, written ? 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p' : '', colours].filter(Boolean).join(',');
    // The moments an export will ask for are known when the speed does not change: the rest need not be scaled.
    const speed = clip.speed > 0 ? Number(clip.speed) : 1;
    const every = fps && !clip.ramp?.length ? { from: sourceAt(clip, start - clip.start), step: speed / fps } : null;
    return { kind: 'feed', width: plan.width, height: plan.height, box: plan.box, format: { yuv420p: 'I420', yuva420p: 'I420A', yuv420p10le: 'I420P10', bgr0: 'BGRX' }[pixFmt], space: mixed ? SRGB : { ...(space || BT709), fullRange: false }, file, filter, pixFmt, fps: info.fps, every };
  }

  const planOf = (clipId) => {
    if (!plans.has(clipId)) plans.set(clipId, makePlan(clipId));
    return plans.get(clipId);
  };

  function readerOf(clipId, plan) {
    let r = readers.get(clipId);
    if (!r) {
      while (readers.size >= (fps ? OPEN : OPEN_STILLS)) {
        const [oldest, o] = [...readers].reduce((a, b) => (b[1].used < a[1].used ? b : a));
        // One that had its turn in the last rounds belongs to a picture that is being drawn: it is needed again at once.
        if (o.reader.waiting || clock - o.used < readers.size * 2) break;
        o.reader.close();
        readers.delete(oldest);
      }
      r = { reader: new FrameReader(plan.file, plan), used: 0 };
      readers.set(clipId, r);
    }
    r.used = ++clock;
    return r.reader;
  }

  return {
    /** How the page draws this clip; when it is given, reading starts at second `at` of the file. */
    async plan(clipId, at, wantsRgb = false) {
      if (wantsRgb && !rgb) {
        // The page has just told: what was opened before it could (`ahead`) is of the other kind.
        rgb = true;
        plans.clear();
        this.close();
      }
      const mine = planOf(clipId);
      const plan = await mine;
      if (plan.kind === 'feed' && at != null && plans.get(clipId) === mine) readerOf(clipId, plan).prepare(at);
      const { file, filter, pixFmt, every, ...told } = plan;
      return told;
    },
    /** The picture of a clip at second `at` of its file: { t, data }. */
    async frame(clipId, at) {
      const plan = await planOf(clipId);
      if (plan.kind !== 'feed') throw new Error(`The clip ${clipId} has no pictures to read.`);
      return readerOf(clipId, plan).at(at);
    },
    /** Starts reading what the film shows at second `t`, before the page comes to it. */
    ahead(t) {
      for (const track of project.tracks) {
        if (track.kind !== 'visual' || track.hidden) continue;
        for (const c of track.clips) if (c.type === 'video' && c.start <= t && t < clipEnd(c)) this.plan(c.id, fileTime(c, project.assets[c.assetId], t)).catch(() => {}); // told when it is asked for
      }
    },
    close() {
      for (const { reader } of readers.values()) reader.close();
      readers.clear();
    },
  };
}

/** Answers the page's requests: /feed/<clip>?plan&at=…[&rgb=1] (JSON) and /feed/<clip>?at=… (a picture; 204 when it has it). */
export async function serveFeed(feed, req, res, url) {
  const clipId = decodeURIComponent(url.pathname.split('/')[2] || '');
  const at = url.searchParams.has('at') ? Number(url.searchParams.get('at')) : null;
  if (url.searchParams.has('plan')) {
    const body = JSON.stringify(await feed.plan(clipId, Number.isFinite(at) ? at : null, url.searchParams.has('rgb')));
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    return void res.end(body);
  }
  const { t, data } = await feed.frame(clipId, Number.isFinite(at) ? at : 0);
  if (url.searchParams.get('have') === String(t)) return void res.writeHead(204, { 'cache-control': 'no-store' }).end();
  res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': data.length, 'cache-control': 'no-store', 'x-montaz-t': String(t) });
  res.end(data);
}

