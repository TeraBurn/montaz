// What the makers of changed video copies share (core/smooth.mjs, core/repair.mjs): one job at a time, with its progress
// and a way to stop it, and what a copy of a part of a file needs to know about it.

/** What is being made now: { kind, name, progress 0–1 }, or null. */
let current = null;
let stopper = null;
export const makingNow = () => current;
export const stopMaking = () => stopper?.abort(new Error('Stopped.'));

/** Runs `job({ signal, show, progress })` as the one job of this process. `signal` ends it from outside. */
export async function asOneJob(kind, signal, job) {
  if (stopper) throw new Error('Another long job is running (a video copy, or a search for moments). Wait for it to finish, or stop it.');
  const ctl = new AbortController();
  const onStop = () => ctl.abort(new Error('Stopped (the request was cancelled).'));
  stopper = ctl;
  signal?.aborted ? onStop() : signal?.addEventListener('abort', onStop, { once: true });
  try {
    return await job({
      signal: ctl.signal,
      show: (name) => (current = { kind, name, progress: 0 }),
      progress: (x) => current && (current.progress = Math.max(current.progress, Math.min(0.99, x))),
    });
  } finally {
    current = null;
    stopper = null;
    signal?.removeEventListener('abort', onStop);
  }
}

/** A frame rate as a fraction, so that 29.97 stays exact: [30000, 1001]. */
export function exactRate(fps) {
  const whole = Math.round(fps);
  if (Math.abs(fps - whole) < 0.005) return [whole, 1];
  if (Math.abs(fps - (whole * 1000) / 1001) < 0.01) return [whole * 1000, 1001];
  return [Math.round(fps * 1000), 1000];
}

const r3 = (x) => Math.round(x * 1000) / 1000;

/** The words of a file said between two of its seconds, timed for a copy of that part: {} or { transcript }. */
export function wordsBetween(asset, start, end) {
  if (!asset.transcript?.words) return {};
  const words = asset.transcript.words.filter((w) => w.end > start && w.start < end).map((w) => ({ ...w, start: r3(Math.max(0, w.start - start)), end: r3(w.end - start) }));
  return { transcript: { ...asset.transcript, words } };
}
