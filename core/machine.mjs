// What this computer can do and how busy it is: looked at before long work, so that Montaz (and Claude) can say how
// long something will take, see that there is room for it, and not start what would slow everything down.
// Nothing leaves the computer. What it is made of is asked once a day; how busy it is, each time (about half a second).
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HOME_DIR, cacheDir, workspaceDir } from './config.mjs';
import { planExport } from './direct.mjs';
import { run } from './media.mjs';
import { runningJobs } from './render-client.mjs';

const GB = 1024 ** 3;
const DAY = 86_400_000;
const r1 = (n) => Math.round(n * 10) / 10;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** What a program prints, or '' when it is not there, fails or takes too long. */
const ask = (cmd, args, ms = 8000) =>
  new Promise((res) => {
    try {
      execFile(cmd, args, { timeout: ms, windowsHide: true, maxBuffer: 1 << 20 }, (e, out) => res(e ? '' : String(out)));
    } catch {
      res('');
    }
  });

const readJson = (file, or) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return or;
  }
};

// ---------- what it is made of ----------

const WINDOWS = "$c=Get-CimInstance Win32_Processor|Select-Object -First 1;$g=@(Get-CimInstance Win32_VideoController|ForEach-Object{$_.Name});@{cores=$c.NumberOfCores;graphics=$g;battery=@(Get-CimInstance Win32_Battery).Count -gt 0}|ConvertTo-Json -Compress";

async function askSystem() {
  if (process.platform === 'win32') {
    const o = readJsonText(await ask('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WINDOWS]));
    return { cores: o.cores, graphics: [].concat(o.graphics || []), battery: !!o.battery };
  }
  if (process.platform === 'darwin') {
    const [cores, screen, batt] = await Promise.all([ask('sysctl', ['-n', 'hw.physicalcpu']), ask('system_profiler', ['SPDisplaysDataType', '-json']), ask('pmset', ['-g', 'batt'])]);
    return { cores: Number(cores) || 0, graphics: (readJsonText(screen).SPDisplaysDataType || []).map((x) => x.sppci_model || x._name).filter(Boolean), battery: /InternalBattery/.test(batt) };
  }
  const [cores, pci] = await Promise.all([ask('nproc', []), ask('lspci', [])]);
  let battery = false;
  try {
    battery = fs.readdirSync('/sys/class/power_supply').some((n) => /^BAT/.test(n));
  } catch {
    /* none */
  }
  return { cores: Number(cores) || 0, graphics: pci.split('\n').filter((l) => /VGA|3D controller/.test(l)).map((l) => l.replace(/^.*?: /, '')), battery };
}
function readJsonText(s) {
  try {
    return JSON.parse(s) || {};
  } catch {
    return {};
  }
}

let asking = null;
/**
 * { cpu, cores, threads, memory, graphics, battery, slowness }: `slowness` is how much longer than the computer Montaz
 * was made on it takes for the same short encoding (1 = the same, 2 = twice as long). `again`: measured anew. Measured
 * while something else kept the processor busy, it is `rough`: asked again after ten minutes instead of a day.
 */
export function hardware({ again = false } = {}) {
  const file = path.join(cacheDir('machine'), 'hardware.json');
  const cpu = (os.cpus()[0]?.model || 'unknown processor').replace(/\((R|TM)\)|CPU|@.*$/gi, '').replace(/\s+/g, ' ').trim();
  const known = readJson(file, null);
  if (!again && known?.cpu === cpu && known.memory === os.totalmem() && Date.now() - known.at < (known.rough ? DAY / 144 : DAY)) return Promise.resolve(known);
  asking ||= (async () => {
    const keep = !again && known?.cpu === cpu && known.slowness && !known.rough;
    const rough = !keep && (await busy(200)) > 0.35;
    const [sys, slowness] = await Promise.all([askSystem(), keep ? known.slowness : measure()]);
    const threads = os.cpus().length || 2;
    const h = { cpu, cores: sys.cores || threads, threads, memory: os.totalmem(), graphics: sys.graphics.filter((g) => !/basic (display|render)|remote|virtual/i.test(g)), battery: sys.battery, slowness, ...(rough && { rough }), at: Date.now() };
    fs.writeFileSync(file, JSON.stringify(h, null, 1));
    return h;
  })().finally(() => (asking = null));
  return asking;
}

/** The best of two short encodings, against what they take on an 8-core desktop of 2019. */
async function measure() {
  const args = ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=1920x1080:r=30:d=0.8,noise=alls=12:allf=t', '-c:v', 'libx264', '-preset', 'faster', '-crf', '18', '-f', 'null', '-'];
  let best = Infinity;
  for (let i = 0; i < 2; i++) {
    const t = performance.now();
    if ((await run(args)).code !== 0) return 1;
    best = Math.min(best, performance.now() - t);
  }
  return Math.min(20, Math.max(0.1, Math.round((best / 830) * 100) / 100));
}

// ---------- how it is right now ----------

const cpuTimes = () => os.cpus().reduce((s, c) => ({ idle: s.idle + c.times.idle, all: s.all + Object.values(c.times).reduce((a, b) => a + b, 0) }), { idle: 0, all: 0 });

/** How much of the processor is in use, 0–1, over the next moments. */
export async function busy(ms = 400) {
  const a = cpuTimes();
  await sleep(ms);
  const b = cpuTimes();
  return b.all > a.all ? Math.max(0, Math.min(1, 1 - (b.idle - a.idle) / (b.all - a.all))) : 0;
}

/** Memory programs can still take, in bytes. */
async function freeMemory() {
  if (process.platform === 'darwin') {
    // os.freemem() counts only what is quite unused; a Mac keeps old pages around and gives them back at once.
    const s = await ask('vm_stat', [], 2000);
    const page = Number(/page size of (\d+)/.exec(s)?.[1]) || 16384;
    const n = (k) => Number(new RegExp(`Pages ${k}:\\s+(\\d+)`).exec(s)?.[1]) || 0;
    const free = (n('free') + n('inactive') + n('speculative') + n('purgeable')) * page;
    if (free) return Math.min(free, os.totalmem());
  }
  return process.availableMemory?.() ?? os.freemem();
}

/** Bytes free where `dir` is (or will be), or null when it cannot be told. */
export function freeSpace(dir) {
  for (let d = path.resolve(dir); ; d = path.dirname(d)) {
    try {
      const s = fs.statfsSync(d);
      return s.bavail * s.bsize;
    } catch {
      if (path.dirname(d) === d) return null;
    }
  }
}

/** One name for the disk a folder is on. */
function diskOf(dir) {
  const root = path.parse(path.resolve(dir)).root;
  if (process.platform === 'win32') return root.replace(/\\$/, '').toUpperCase();
  for (let d = path.resolve(dir); ; d = path.dirname(d)) {
    try {
      return `dev${fs.statSync(d).dev}`;
    } catch {
      if (d === root) return root;
    }
  }
}

/** The disks Montaz writes to: [{ disk, free, uses: ['projects', …] }]. */
export function disks(more = {}) {
  const at = new Map();
  for (const [use, dir] of Object.entries({ projects: workspaceDir(), 'working copies': HOME_DIR, 'temporary files': os.tmpdir(), ...more })) {
    const id = diskOf(dir);
    if (!at.has(id)) at.set(id, { disk: /^dev/.test(id) ? path.resolve(dir) : id, free: freeSpace(dir), uses: [] });
    at.get(id).uses.push(use);
  }
  return [...at.values()].filter((d) => d.free != null);
}

async function onBattery(has) {
  if (!has) return false;
  if (process.platform === 'win32') return /^\s*1\b/.test(await ask('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '(Get-CimInstance Win32_Battery | Select-Object -First 1).BatteryStatus'], 4000));
  if (process.platform === 'darwin') return /Battery Power/.test(await ask('pmset', ['-g', 'batt'], 2000));
  try {
    return fs.readdirSync('/sys/class/power_supply').some((n) => /^BAT/.test(n) && /Discharging/.test(fs.readFileSync(`/sys/class/power_supply/${n}/status`, 'utf8')));
  } catch {
    return false;
  }
}

/** Everything together: { hardware, busy, memory, disks, battery (true when running on it), jobs, speeds, can, fit }. */
export async function look({ again = false } = {}) {
  const h = await hardware({ again });
  const [b, memory, battery] = await Promise.all([busy(), freeMemory(), onBattery(h.battery)]);
  return { hardware: h, busy: b, memory, battery, disks: disks(), jobs: runningJobs(), speeds: speeds(), can: canDo(h), fit: fitFor(h) };
}

/** How many short jobs (looking into files) to run at once: what is idle of the processor, between 2 and 8. */
export async function sideBySide() {
  const threads = os.cpus().length || 2;
  return Math.max(2, Math.min(8, Math.round(threads * (1 - (await busy(150)))) - 1));
}

/** Parts of an export that draw at the same time: each is a Montaz of its own, which needs memory. */
export async function partsFor(wanted, pixels) {
  if (wanted < 2) return wanted;
  const each = (0.5 + (pixels / 1e6) * 0.12) * GB;
  return Math.max(1, Math.min(wanted, 1 + Math.floor(((await freeMemory()) - 1.5 * GB) / each)));
}

// ---------- how long an export takes, and how big it gets ----------

// Milliseconds per million pixels, measured on the computer Montaz was made on: making pictures from footage (and
// encoding them), reading the recording, drawing a frame with something on it.
const COST = { straight: 10, source: 2.8, drawn: 21 };
const PRESET = { superfast: 0.6, veryfast: 0.7, faster: 1, fast: 1.3, medium: 1.6, slow: 2.9 };
const START = 1.5; // seconds until the first frame

/** Seconds the `work` of an export (planExport in direct.mjs) takes on that computer: its footage, and what is drawn. */
export const costOf = (w) => ({ footage: (w.straight * COST.straight * (PRESET[w.preset] ?? 1.6) + w.source * COST.source) / 1000, drawn: (w.drawn * COST.drawn) / 1000 });
const predicted = (w) => costOf(w).footage + costOf(w).drawn;

const logFile = () => path.join(cacheDir('machine'), 'exports.json');

/** Remembers how long an export took here. */
export function noteExport({ work, seconds, bytes }) {
  if (!(predicted(work) > 1.5) || !(seconds > START)) return; // too short to learn from
  const log = readJson(logFile(), []);
  log.push({ at: Date.now(), work, seconds: r1(seconds), bytes });
  try {
    fs.writeFileSync(logFile(), JSON.stringify(log.slice(-30)));
  } catch {
    /* only an estimate is lost */
  }
}

const median = (v) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];

/** What earlier exports say: { factor (against the computer Montaz was made on), known (how many), bits (per pixel) }. */
export function speeds() {
  const log = readJson(logFile(), []).slice(-12);
  if (!log.length) return { factor: null, known: 0, bits: null };
  return {
    factor: median(log.map((x) => (x.seconds - START) / predicted(x.work))),
    known: log.length,
    bits: median(log.map((x) => (x.bytes * 8) / ((x.work.straight + x.work.drawn) * 1e6))),
  };
}

/** { seconds, bytes } an export of this much work will take here. `h` is what hardware() gave. */
export function estimate(work, h) {
  const s = speeds();
  const factor = s.factor ?? h?.slowness ?? 1;
  return { seconds: START * Math.max(1, factor) + predicted(work) * factor, bytes: ((work.straight + work.drawn) * 1e6 * (s.bits ?? 0.2)) / 8, sure: s.known > 0 };
}

/** Seconds one finished minute (30 fps) takes to export: [{ name, plain (only footage), drawn (titles or graphics all along) }]. */
export const canDo = (h) =>
  [['1080p', 1920 * 1080], ['4K', 3840 * 2160]].map(([name, size]) => {
    const work = (w) => estimate({ straight: 0, source: 0, drawn: 0, preset: 'faster', ...w }, h).seconds;
    const mp = (1800 * size) / 1e6;
    return { name, plain: work({ straight: mp, source: mp }), drawn: work({ drawn: mp }) };
  });

/** What a computer is fit for: 'all' (4K too), 'hd' (1080p; 4K takes patience), 'small' (1080p, one thing at a time). */
export function fitFor(h) {
  const [hd, four] = canDo(h);
  return h.cores < 4 || h.memory < 7 * GB || hd.drawn > 300 ? 'small' : four.drawn > 900 ? 'hd' : 'all';
}

/** How long exporting a project takes here and how big it gets: { seconds, bytes, sure, length, footage (share, 0–1), room }. */
export async function estimateExport(p, settings, output) {
  const [plan, h] = await Promise.all([planExport(p, settings), hardware()]);
  const e = estimate(plan.work, h);
  const frames = plan.pieces.reduce((s, x) => s + (x.parts ? x.to - x.from : 0), 0);
  return { ...e, length: plan.total / plan.fps, width: plan.outW, height: plan.outH, footage: frames / plan.total, room: roomFor(e.bytes, output) };
}

/**
 * Whether there is room for an export: its pieces are made in the temporary folder, then joined into the file.
 * { ok, tight, need, free, disk }: `ok` is false when it can surely not be finished.
 */
export function roomFor(bytes, output) {
  let worst = { ok: true, tight: false, need: bytes, free: Infinity, disk: '' };
  for (const d of disks({ export: path.dirname(output) })) {
    const need = bytes * ((d.uses.includes('export') ? 1 : 0) + (d.uses.includes('temporary files') ? 1 : 0));
    if (!need) continue;
    const left = d.free - need;
    if (left < worst.free - worst.need) worst = { ok: d.free > need * 0.6, tight: left < Math.max(need, 1.5 * GB), need, free: d.free, disk: d.disk };
  }
  return worst;
}

// ---------- in words ----------

export const gigabytes = (b) => (b >= 10 * GB ? `${Math.round(b / GB)} GB` : b >= GB / 10 ? `${r1(b / GB)} GB` : `${Math.max(1, Math.round(b / 1024 ** 2))} MB`);
export const spell = (s) => (s < 55 ? `${Math.max(1, Math.round(s))} s` : s < 5400 ? `${Math.round(s / 60) || 1} min` : `${r1(s / 3600)} h`);

/** What look() found, in a few lines for an AI app, with what follows from it. */
export function describe(c) {
  const h = c.hardware;
  const lines = [`${h.cpu}, ${h.cores} cores${h.threads > h.cores ? ` (${h.threads} threads)` : ''}, ${gigabytes(h.memory)} of memory${h.graphics.length ? `, ${h.graphics.join(' + ')}` : ''}.`];
  lines.push(`Now: processor ${Math.round(c.busy * 100)}% in use, ${gigabytes(c.memory)} of memory free; free on disk: ${c.disks.map((d) => `${gigabytes(d.free)} on ${d.disk}`).join(', ')}.`);
  const [hd] = canDo(h);
  lines.push(`A minute of finished 1080p video takes about ${spell(hd.plain)} to export where it is plain footage, ${spell(hd.drawn)} where titles or graphics are on it (${c.speeds.known ? 'from earlier exports here' : 'a first guess, until something has been exported here'}). 60 fps takes twice as long, 4K about four times.`);
  const care = [];
  if (c.jobs.length) care.push(`Running already: ${c.jobs.map((j) => `${j.type === 'video' ? 'an export' : 'a render'}${j.name ? ` of "${j.name}"` : ''} (${Math.round((j.progress || 0) * 100)}%)`).join(', ')}. Start nothing heavy until it ends.`);
  else if (c.busy > 0.6) care.push('Another program keeps the processor busy: long work will take longer than this. Ask the person whether something can be closed.');
  if (c.memory < 2 * GB) care.push('Little memory is free: close other programs before a long export, above all browser windows.');
  for (const d of c.disks) if (d.free < 10 * GB) care.push(`Only ${gigabytes(d.free)} left on ${d.disk} (${d.uses.join(', ')}): a long export or repair may not fit. Tell the person.`);
  if (c.battery) care.push('It runs on battery, which slows it down: ask for the charger before long work.');
  if (fitFor(h) === 'small') care.push('A small computer: work in 1080p, one long job at a time, and export a draft first.');
  return [...lines, ...care.map((x) => `! ${x}`)].join('\n');
}
