// Pictures of a video, read in order by FFmpeg and handed out by time: at(s) is the picture a player shows at second s
// of the file. The exporter uses it (core/feed.mjs) instead of seeking a <video>, which takes ten times as long, and it
// reads everything FFmpeg can (HEVC, ProRes, AVCHD…), so an export is made from the original recording.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ffmpegPath, run } from './media.mjs';

const EPS = 0.0015; // a picture counts as reached this much before its time (times are rounded in many files)
const QUEUE = 6; // pictures read ahead (half as many when they are RGB, which takes three times the memory)
const JUMP = 2.5; // seconds: further ahead than this, seeking is quicker than reading on
const KEEP = 3; // pictures kept after they were passed, for requests that cross each other

const looked = new Map();
/** What the page needs to know to draw a video's pictures: size as shown, rate, and how its colours are written. */
export function videoInfo(file) {
  const st = fs.statSync(file, { throwIfNoEntry: false });
  const key = `${file}|${st?.size}|${st?.mtimeMs}`;
  if (!looked.has(key)) {
    if (looked.size > 2000) looked.clear();
    looked.set(key, run(['-hide_banner', '-i', file]).then(({ stderr }) => parseVideoInfo(stderr)));
  }
  return looked.get(key);
}

/** The first video stream in FFmpeg's description of a file; null when there is none. */
export function parseVideoInfo(text) {
  const at = text.search(/Stream #\d+:\d+[^\n]*?: Video: /);
  if (at < 0) return null;
  const rest = text.slice(at);
  const next = rest.slice(1).search(/\n\s*Stream #\d+:\d+/);
  const part = next < 0 ? rest : rest.slice(0, next + 1);
  const line = part.split('\n', 1)[0].replace(/\r$/, '');
  const dims = /[ ,](\d{2,5})x(\d{2,5})(?=[ ,\r\n]|$)/.exec(line);
  if (!dims) return null;
  const info = { codec: /Video: (\w+)/.exec(line)[1], profile: '', pixFmt: '', width: +dims[1], height: +dims[2], lines: +dims[2], sar: 1, fps: 0, interlaced: false, range: null, matrix: null, primaries: null, transfer: null, alpha: /^\s*alpha_mode\s*:\s*1/m.test(part) };
  const prof = /Video: \w+ \(([^)/]+)\)/.exec(line);
  if (prof) info.profile = prof[1];
  const fmt = /, (\w+)(?:\(([^)]*)\))?(?=, \d{2,5}x\d{2,5})/.exec(line);
  if (fmt) {
    info.pixFmt = fmt[1];
    for (const x of (fmt[2] || '').split(', ')) {
      if (x === 'tv' || x === 'pc') info.range = x;
      else if (/top|bottom/.test(x)) info.interlaced = true;
      else if (x && x !== 'progressive') [info.matrix, info.primaries, info.transfer] = x.includes('/') ? x.split('/') : [x, x, x];
    }
  }
  if (/^yuvj/.test(info.pixFmt)) info.range = 'pc';
  const sar = /SAR (\d+):(\d+)/.exec(line);
  if (sar && +sar[1] > 0 && +sar[2] > 0) info.sar = sar[1] / sar[2];
  const num = (m) => (m ? +m[1] * (m[2] ? 1000 : 1) : 0);
  info.fps = num(/([\d.]+)(k)? fps/.exec(line)) || num(/([\d.]+)(k)? tbr/.exec(line));
  // FFmpeg turns the picture upright before any filter.
  const rot = /rotation of (-?[\d.]+) degrees/.exec(part);
  if (rot && Math.abs(Math.round(+rot[1])) % 180 === 90) {
    [info.width, info.height] = [info.height, info.width];
    info.sar = 1 / info.sar;
  }
  return info;
}

const known = (v) => (v && !/^(unknown|reserved|unspecified)$/.test(v) ? v : null);

/**
 * The colour space of a video in WebCodecs' words, so the browser turns it into the picture it would show in a player.
 * A file that says nothing, or only part of it, is taken the way Chromium's player does: BT.601 below 720 lines, else
 * BT.709. Null: not one the browser can be told (the player is used then).
 */
export function colourSpace(info) {
  const fullRange = info.range === 'pc';
  const usual = info.lines < 720 ? 'smpte170m' : 'bt709';
  if (!(known(info.matrix) && known(info.primaries) && known(info.transfer))) return { matrix: usual, primaries: usual, transfer: usual, fullRange };
  const matrix = { bt709: 'bt709', smpte170m: 'smpte170m', bt470bg: 'bt470bg', bt2020nc: 'bt2020-ncl' }[info.matrix];
  if (!matrix) return null;
  const primaries = { bt709: 'bt709', smpte170m: 'smpte170m', bt470bg: 'bt470bg', bt2020: 'bt2020', smpte432: 'smpte432' }[info.primaries] || usual;
  const transfer = { smpte2084: 'pq', 'arib-std-b67': 'hlg', 'iec61966-2-1': 'iec61966-2-1', smpte170m: 'smpte170m' }[info.transfer] || 'bt709';
  return { matrix, primaries, transfer, fullRange };
}

/** What the pictures of a video are, whatever their colours: see-through, and written as RGB. */
export const picturesOf = (info) => ({
  alpha: info.alpha || /^(yuva|gbrap|argb|abgr|rgba|bgra|ya\d|ayuv|pal8)/.test(info.pixFmt),
  rgb: /^(gbr|rgb|bgr|argb|abgr|0rgb|0bgr|pal8|monow|monob)/.test(info.pixFmt),
});

export const isHdr = (info) => info.transfer === 'smpte2084' || info.transfer === 'arib-std-b67';

/**
 * Reads pictures of one video. `filter` cuts and scales them (it must give `width` × `height`); `every` ({ from, step }
 * in seconds of the file) says that only the pictures shown at those moments are wanted, so the rest of a
 * 120-pictures-a-second recording is thrown away before it is scaled.
 */
export class FrameReader {
  constructor(file, { filter = '', width, height, pixFmt = 'yuv420p', fps = 0, every = null, dir = undefined } = {}) {
    Object.assign(this, { file, filter, width, height, fps, every, dir }); // dir: where the filter's own files are
    this.pixFmt = pixFmt;
    this.bytes = width * height * { yuv420p: 1.5, yuva420p: 2.5, yuv420p10le: 3, bgr0: 4 }[pixFmt];
    this.room = pixFmt === 'bgr0' ? QUEUE / 2 : QUEUE;
    this.child = null;
    this.busy = Promise.resolve();
    this.waiting = 0; // pictures asked for and not given yet
    this.closed = false;
  }

  /** The picture shown at second `s`: { t, data }. Calls are answered in order. */
  at(s) {
    this.waiting++;
    const mine = this.busy.then(() => this.#find(Math.max(0, s))).finally(() => this.waiting--);
    this.busy = mine.catch(() => {});
    return mine;
  }

  /** Starts reading near second `s`, so the first at() finds its picture ready. */
  prepare(s) {
    if (!this.child && !this.closed) this.#open(Math.max(0, s), this.#margins()[0]);
  }

  /** Ends reading for good. Who still waits for a picture gets an error. */
  close() {
    this.closed = true;
    this.#stop();
    this.wake?.();
  }

  #stop() {
    const { child } = this;
    this.child = null;
    this.queue = [];
    this.times = [];
    if (!child) return;
    // Ended, not asked to end: on a Mac FFmpeg would first want to write the pictures that nobody takes any more, and
    // stay for ever, one for every clip of a long film.
    child.kill('SIGKILL');
    child.stdout?.destroy();
    child.stderr?.destroy();
  }

  #alive() {
    if (this.closed) throw new Error(`"${path.basename(this.file)}" is not read any more.`);
  }

  // How far before the wanted moment reading starts. The picture shown there may have begun earlier (a phone that
  // records fewer pictures in the dark): then again from further back.
  #margins() {
    return [this.fps > 1 ? 2.5 / this.fps : 0.1, 1.5, 12, Infinity];
  }

  async #find(s) {
    this.#alive();
    const want = s + EPS;
    if (this.cur && want < this.cur.t) {
      const k = this.past.findLastIndex((f) => f.t <= want);
      if (k >= 0) return this.past[k];
    }
    const off = this.thin && Math.abs((s - this.every.from) / this.every.step - Math.round((s - this.every.from) / this.every.step)) * this.every.step > 1e-4;
    if (off) this.every = null; // a moment that was not announced
    if (!this.child || off || (this.cur && want < this.cur.t) || s < this.from || s - this.asked > JUMP) this.#open(s, this.#margins()[0]);
    this.asked = s;
    for (let back = 0; ; ) {
      while (this.next === undefined || (this.next && this.next.t <= want)) {
        if (this.next) {
          if (this.cur) this.past.push(this.cur);
          if (this.past.length > KEEP) this.past.shift();
          this.cur = this.next;
        }
        this.next = await this.#read();
      }
      // Thrown-away pictures (`every`) were chosen by the usual length of one; in a longer gap, look at all of them.
      if (this.thin && this.cur && want - this.cur.t >= this.span) {
        this.every = null;
        this.#open(s, this.#margins()[back]);
        continue;
      }
      if (this.cur && this.cur.t <= want) return this.cur;
      // Nothing at or before the moment: it began before the place where reading started, or the video is over.
      if (this.start > 0) {
        this.#open(s, this.#margins()[++back]);
        continue;
      }
      if (this.next) return (this.cur = this.next); // the file's first picture comes later than this moment
      throw new Error(`No picture could be read from "${path.basename(this.file)}": ${this.errors.slice(-300) || 'the file has no video'}`);
    }
  }

  #open(s, margin) {
    this.#stop();
    const start = Math.max(0, s - margin);
    Object.assign(this, { start, from: start, asked: s, cur: null, past: [], next: undefined, queue: [], times: [], ended: false, errors: '', wake: null, tb: 0, fill: 0, part: null });
    const chain = [];
    this.span = this.fps > 1 ? 1.5 / this.fps : 0;
    this.thin = !!this.every && this.span > 0 && this.every.step * this.fps > 1.3;
    if (this.thin) {
      // Keep a picture when one of the wanted moments falls in its time (with half a length to spare).
      const { from, step } = this.every;
      const shift = (start - EPS - from).toFixed(6);
      chain.push(`select='gte(floor((t+${shift}+${this.span.toFixed(6)})/${step.toFixed(9)}+0.000001),ceil((t+${shift})/${step.toFixed(9)}-0.000001))'`);
    }
    if (this.filter) chain.push(this.filter);
    chain.push(`format=${this.pixFmt}`, 'showinfo=checksum=0');
    const args = ['-hide_banner', '-nostats', '-loglevel', 'info', ...(start > 0 ? ['-ss', start.toFixed(6)] : []), '-i', this.file, '-map', '0:v:0', '-an', '-sn', '-dn', '-vf', chain.join(','), '-fps_mode', 'passthrough', '-f', 'rawvideo', 'pipe:1'];
    const child = spawn(ffmpegPath(), args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], cwd: this.dir });
    this.child = child;
    const mine = () => this.child === child;
    const wake = () => {
      const w = this.wake;
      this.wake = null;
      w?.();
    };
    // showinfo writes a line per picture, in the order of the pictures: that is where their times come from.
    let text = '';
    child.stderr.on('data', (d) => {
      if (!mine()) return;
      text += d;
      const lines = text.split('\n');
      text = lines.pop();
      for (const l of lines) {
        const p = / n: *\d+ pts: *(-?\d+|NOPTS) /.exec(l);
        const tb = p ? null : /config in time_base: (\d+)\/(\d+)/.exec(l);
        if (p) this.times.push(p[1] === 'NOPTS' ? null : start + p[1] * this.tb);
        else if (tb) this.tb = tb[1] / tb[2];
        else if (/error|invalid|fail/i.test(l)) this.errors = (this.errors + l + '\n').slice(-1000);
      }
      wake();
    });
    child.stdout.on('data', (d) => {
      if (!mine()) return;
      for (let o = 0; o < d.length; ) {
        this.part ??= Buffer.allocUnsafeSlow(this.bytes);
        const n = Math.min(this.bytes - this.fill, d.length - o);
        d.copy(this.part, this.fill, o, o + n);
        this.fill += n;
        o += n;
        if (this.fill === this.bytes) {
          this.queue.push(this.part);
          this.part = null;
          this.fill = 0;
        }
      }
      if (this.queue.length >= this.room) child.stdout.pause();
      wake();
    });
    child.on('error', (e) => {
      if (!mine()) return;
      this.errors += e.message;
      this.ended = true;
      wake();
    });
    child.on('close', () => {
      if (!mine()) return;
      this.ended = true;
      wake();
    });
  }

  /** The next picture of the file, or null at its end. */
  async #read() {
    while (!(this.queue.length && this.times.length)) {
      if (this.ended) return null;
      await new Promise((r) => (this.wake = r));
      this.#alive();
    }
    const data = this.queue.shift();
    const t = this.times.shift();
    if (this.queue.length < this.room / 2) this.child?.stdout.resume();
    return { t: t ?? (this.cur ? this.cur.t + (this.fps ? 1 / this.fps : 0.04) : this.start), data };
  }
}
