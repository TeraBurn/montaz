// Which part of a video's picture a clip ever shows, and at what size it is needed. The exporter reads just that from
// the file: a zoom into a corner of a 4K recording comes at the recording's full detail, a small picture-in-picture
// does not cost a 4K frame. Pure sums, so they can be tested without a video.
import { pictureRect, trackTransitions, transformAt } from './model.js';

const even = (v) => Math.max(2, Math.round(v / 2) * 2);
const down = (v) => Math.floor(v / 2 + 1e-6) * 2;
const up = (v) => Math.ceil(v / 2 - 1e-6) * 2;

/** The window of a clip's own W × H box (0–1 each way) that the frame shows with this move and scale. */
function windowOf(tr, flip) {
  const side = (at, mirrored) => {
    const a = (0 - at) / tr.scale;
    const b = (1 - at) / tr.scale;
    return mirrored ? [0.5 - b, 0.5 - a] : [0.5 + a, 0.5 + b];
  };
  const [x0, x1] = side(tr.x, flip);
  const [y0, y1] = side(tr.y, false);
  return [x0, y0, x1, y1];
}

/**
 * How to read a video for a clip. `size` is the picture in the file: { width, height, sar, fullRange } (sar: how wide
 * a pixel is); `scale` how much larger than the project the export is drawn. Returns null when the clip never shows any
 * of it, else { filter, width, height, box }: FFmpeg's filter, the size it gives, and where that picture lies in the
 * clip's own box (left, top, width, height as fractions of it). Action cameras and phones often write brightness over
 * the full range of values: the filter brings it to the usual limited one, as in every exported file.
 */
export function feedPlan(p, clip, size, scale = 1) {
  const W = p.width;
  const H = p.height;
  const rect = pictureRect({ width: size.width * (size.sar || 1), height: size.height }, clip.fit, W, H);
  const track = p.tracks.find((t) => t.clips.includes(clip));
  const tx = track ? trackTransitions(track) : { into: new Map(), out: new Map() };
  const joins = [tx.into.get(clip.id), tx.out.get(clip.id)].filter(Boolean);
  const slides = joins.some((j) => j.kind.startsWith('slide-')); // the picture moves as a whole: its hidden sides show
  const tilted = !!clip.rotation || !!clip.swim;
  const moving = !!clip.motion || tilted;

  // The window over the clip's life, and the largest it is drawn.
  let win = [Infinity, Infinity, -Infinity, -Infinity];
  let zoom = 0;
  const end = clip.duration + (tx.out.get(clip.id)?.duration || 0);
  const steps = clip.motion ? Math.min(4000, Math.ceil(end * (p.fps || 30))) : 0;
  for (let i = 0; i <= steps; i++) {
    const tr = transformAt(clip, steps ? (end * i) / steps : 0);
    if (!(tr.scale > 0)) continue;
    zoom = Math.max(zoom, tr.scale);
    const w = windowOf(tr, clip.flip);
    win = [Math.min(win[0], w[0]), Math.min(win[1], w[1]), Math.max(win[2], w[2]), Math.max(win[3], w[3])];
  }
  if (!zoom) return null;
  if (tilted || slides) win = [0, 0, 1, 1];
  if (tilted) zoom *= 1.02;

  // One pixel of the file is this many pixels of the exported frame.
  const kx = (rect.w * zoom * scale) / size.width;
  const ky = (rect.h * zoom * scale) / size.height;
  // The window cut by the box and by the picture, in pixels of the file.
  const src = (u, L, r0, r1, n) => ((Math.min(1, Math.max(0, u)) * L - r0) / r1) * n;
  let x0 = Math.max(0, src(win[0], W, rect.x, rect.w, size.width));
  let x1 = Math.min(size.width, src(win[2], W, rect.x, rect.w, size.width));
  let y0 = Math.max(0, src(win[1], H, rect.y, rect.h, size.height));
  let y1 = Math.min(size.height, src(win[3], H, rect.y, rect.h, size.height));
  if (x1 - x0 < 0.5 || y1 - y0 < 0.5) return null;
  const boxOf = (a0, b0, a1, b1) => ({
    x: (rect.x + (a0 / size.width) * rect.w) / W,
    y: (rect.y + (b0 / size.height) * rect.h) / H,
    w: (((a1 - a0) / size.width) * rect.w) / W,
    h: (((b1 - b0) / size.height) * rect.h) / H,
  });
  const flags = (kx > 1 || ky > 1 ? 'lanczos' : 'bicubic') + '+accurate_rnd';
  const cut = (w, h, x, y, fw, fh) => (x || y || w < fw || h < fh ? `crop=${w}:${h}:${x}:${y}` : '');
  const range = size.fullRange ? 'in_range=pc:out_range=tv' : '';
  const resize = (w, h) => [`scale=${w}:${h}:flags=${flags}`, range].filter(Boolean).join(':');
  const chain = (...f) => f.filter(Boolean).join(',');

  const px = (x1 - x0) * kx * (y1 - y0) * ky;
  const frame = W * H * scale * scale;
  if (!moving && !slides && px < frame * 1.05) {
    // A picture that stays put: read exactly the pixels of the frame, one for one, so nothing is resampled twice.
    const axis = (s0, s1, k, n) => {
      const c0 = Math.max(0, down(s0 - 4));
      const c1 = Math.min(down(n), up(s1 + 4));
      const scaled = even((c1 - c0) * k);
      const real = scaled / (c1 - c0);
      const out = Math.max(2, Math.min(scaled, up((s1 - s0) * k - 1e-3)));
      const off = Math.min(scaled - out, Math.max(0, even((s0 - c0) * real + 2) - 2));
      return { c0, len: c1 - c0, scaled, out, off };
    };
    const ax = axis(x0, x1, kx, size.width);
    const ay = axis(y0, y1, ky, size.height);
    // It is laid where those pixels belong, on whole pixels of the frame.
    const seen = boxOf(x0, y0, x1, y1);
    const tr = transformAt(clip, 0);
    const snap = (u, at, L, dir) => {
      const pos = (at + (u - 0.5) * zoom * dir) * L * scale;
      return u + ((Math.round(pos) - pos) / (L * scale * zoom)) * dir;
    };
    return {
      width: ax.out,
      height: ay.out,
      filter: chain(cut(ax.len, ay.len, ax.c0, ay.c0, size.width, size.height), resize(ax.scaled, ay.scaled), cut(ax.out, ay.out, ax.off, ay.off, ax.scaled, ay.scaled)),
      box: { x: snap(seen.x, tr.x, W, clip.flip ? -1 : 1), y: snap(seen.y, tr.y, H, 1), w: ax.out / (W * zoom * scale), h: ay.out / (H * zoom * scale) },
    };
  }

  // One that moves: a little more than it shows, at the size it reaches; never less than the file has when that is needed.
  [x0, y0, x1, y1] = [down(x0 - 2), down(y0 - 2), up(x1 + 2), up(y1 + 2)];
  x0 = Math.max(0, x0);
  y0 = Math.max(0, y0);
  x1 = Math.min(down(size.width), x1);
  y1 = Math.min(down(size.height), y1);
  const room = Math.sqrt((frame * 1.3) / ((x1 - x0) * (y1 - y0)));
  const fit = (k) => Math.min(k, Math.max(1, room));
  const width = even((x1 - x0) * fit(kx));
  const height = even((y1 - y0) * fit(ky));
  return {
    width,
    height,
    filter: chain(cut(x1 - x0, y1 - y0, x0, y0, size.width, size.height), width !== x1 - x0 || height !== y1 - y0 ? resize(width, height) : range && `scale=${range}`),
    box: boxOf(x0, y0, x1, y1),
  };
}
