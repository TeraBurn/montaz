// The export's own way of showing video (core/feed.mjs): each picture comes from FFmpeg by its time, as raw YUV, and is
// drawn on a canvas. The page never waits for a player to seek, which was most of the time an export took.
import { useEffect, useState } from 'react';
import { token } from './api';
import { loadLut, looks, paintNow } from './colour';

export interface FeedPlan {
  /** feed: draw its pictures · video: use a <video> · none: nothing to show (missing, or never in the frame). */
  kind: 'feed' | 'video' | 'none';
  width: number;
  height: number;
  /** Where the picture lies in the clip's box, as fractions of it. */
  box: { x: number; y: number; w: number; h: number };
  format: 'I420' | 'I420A' | 'I420P10' | 'BGRX';
  space: VideoColorSpaceInit;
}

const plans = new Map<string, Promise<FeedPlan>>();
const ready = new Map<string, FeedPlan>();
const drawn = new WeakMap<HTMLCanvasElement, { at: string; t: string }>();
const address = (clipId: string, query: string) => `/feed/${encodeURIComponent(clipId)}?token=${token}&${query}`;

/** HDR recordings need 10 bits; where the browser does not take such pictures they are played as before. */
const deep = (() => {
  try {
    new VideoFrame(new Uint8Array(2 * 2 * 3), { format: 'I420P10' as any, codedWidth: 2, codedHeight: 2, timestamp: 0 }).close();
    return true;
  } catch {
    return false;
  }
})();

/**
 * Without a graphics card the browser turns HD video into RGB with a factor for blue that stops at 2 (it should be 2.11):
 * a blue sky would come out paler wherever something is drawn on it. Pure blue shows which of the two this one does.
 */
let rough: boolean | null = null;
function isRough() {
  if (rough !== null) return rough;
  const frame = new VideoFrame(new Uint8Array([32, 32, 32, 32, 240, 118]), { format: 'I420', codedWidth: 2, codedHeight: 2, timestamp: 0, colorSpace: { matrix: 'bt709', primaries: 'bt709', transfer: 'bt709', fullRange: false } });
  const ctx = document.createElement('canvas').getContext('2d')!;
  ctx.drawImage(frame, 0, 0);
  frame.close();
  return (rough = ctx.getImageData(0, 0, 1, 1).data[2] < 250);
}

function planOf(clipId: string, at: number) {
  let p = plans.get(clipId);
  if (!p) {
    p = fetch(address(clipId, `plan=1&at=${at}${isRough() ? '&rgb=1' : ''}`)).then(async (r) => {
      const plan = await r.json();
      if (!r.ok) throw new Error(plan.error || `The video of ${clipId} could not be read.`);
      if (plan.format === 'I420P10' && !deep) plan.kind = 'video';
      ready.set(clipId, plan);
      return plan as FeedPlan;
    });
    plans.set(clipId, p);
  }
  return p;
}

/** How to show this clip's video; null until it is known (settle waits for it). `clipId` null: not exporting. */
export function useFeedPlan(clipId: string | null, at: number) {
  const [plan, setPlan] = useState<FeedPlan | null>(() => (clipId && ready.get(clipId)) || null);
  useEffect(() => {
    if (!clipId || plan) return;
    let gone = false;
    planOf(clipId, at).then(
      (p) => !gone && setPlan(p),
      (e) => console.error(e),
    );
    return () => void (gone = true);
  }, [clipId]);
  return plan;
}

interface Got {
  t: string;
  /** Null: the canvas has this picture already (slow motion shows one several times). */
  data: ArrayBuffer | null;
}
const ahead = new Map<string, { at: string; got: Promise<Got> }>();

async function ask(clipId: string, at: string, have: string | undefined): Promise<Got> {
  const r = await fetch(address(clipId, `at=${at}${have ? `&have=${have}` : ''}`));
  if (r.status === 204) return { t: have!, data: null };
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `A picture of ${clipId} could not be read.`);
  return { t: r.headers.get('x-montaz-t') || '', data: await r.arrayBuffer() };
}

/** Asks for the picture this canvas shows next, while the one on it is being captured. */
export function askAhead(canvas: HTMLCanvasElement, second: number) {
  const clipId = canvas.dataset.feed!;
  const at = String(second);
  if (!ready.has(clipId) || drawn.get(canvas)?.at === at) return;
  const got = ask(clipId, at, drawn.get(canvas)?.t);
  got.catch(() => {}); // told when it is drawn
  ahead.set(clipId, { at, got });
}

/** Draws the picture a canvas asks for (data-feed: the clip, data-at: the second of the file). */
export async function drawFed(canvas: HTMLCanvasElement) {
  const { feed: clipId = '', at = '0' } = canvas.dataset;
  const plan = ready.get(clipId)!;
  const was = drawn.get(canvas);
  if (was?.at === at) return;
  const early = ahead.get(clipId);
  ahead.delete(clipId);
  const { t, data } = await (early?.at === at ? early.got : ask(clipId, at, was?.t));
  if (!data) return void drawn.set(canvas, { at, t });
  const frame = new VideoFrame(data, { format: plan.format as any, codedWidth: plan.width, codedHeight: plan.height, timestamp: 0, colorSpace: plan.space });
  try {
    const ctx = canvas.getContext('2d')!;
    const look = looks.get(canvas);
    if (look?.lutUrl) await loadLut(look.lutUrl);
    if (look) paintNow(ctx, frame, plan.width, plan.height, look);
    else {
      if (plan.format === 'I420A') ctx.clearRect(0, 0, plan.width, plan.height); // the last picture would show through
      ctx.drawImage(frame, 0, 0);
    }
  } finally {
    frame.close();
  }
  drawn.set(canvas, { at, t });
}
