// A finished film looked at once more: is it as long as it should be, is anything black in the middle, does it have
// sound, how loud. Seconds of work: the sound is read whole, of the picture only the whole pictures (one every few
// seconds, and one at nearly every cut). What can be told from the timeline alone is in shared/check.js.
import { probe, run } from './media.mjs';
import { fmtTime } from '../shared/model.js';

const r1 = (n) => Math.round(n * 10) / 10;

/** { duration, width, height, fps, sound: { loudness, peak, silent: [[from, to]] } | null, black: [seconds] } */
export async function lookAtFilm(file) {
  const f = await probe(file);
  const listen = async () => {
    const { stderr } = await run(['-hide_banner', '-nostats', '-vn', '-i', file, '-map', '0:a:0', '-af', 'silencedetect=n=-55dB:d=3,ebur128=peak=true:framelog=quiet', '-f', 'null', '-'], { gentle: true });
    const end = stderr.slice(stderr.lastIndexOf('Summary:'));
    const starts = [...stderr.matchAll(/silence_start: (-?[\d.]+)/g)].map((x) => Math.max(0, +x[1]));
    const ends = [...stderr.matchAll(/silence_end: ([\d.]+)/g)].map((x) => +x[1]);
    return { loudness: +(/I:\s+(-?[\d.]+) LUFS/.exec(end)?.[1] ?? -99), peak: +(/Peak:\s+(-?[\d.]+) dBFS/.exec(end)?.[1] ?? -99), silent: starts.map((s, i) => [r1(s), r1(ends[i] ?? f.duration)]) };
  };
  const watch = async () => {
    if (!f.hasVideo) return [];
    const { stderr } = await run(['-hide_banner', '-nostats', '-skip_frame', 'nokey', '-an', '-i', file, '-map', '0:v:0', '-vf', 'scale=320:-2:flags=area,blackframe=amount=98:threshold=28', '-fps_mode', 'passthrough', '-f', 'null', '-'], { gentle: true });
    return [...stderr.matchAll(/pblack:\d+ .*?t:([\d.]+)/g)].map((x) => r1(+x[1]));
  };
  const [sound, black] = await Promise.all([f.hasAudio ? listen() : null, watch()]);
  return { duration: f.duration, width: f.width, height: f.height, fps: f.fps, sound, black };
}

/** The same in words, what is wrong first. `length`: how long it should be; `quiet`: a film that has no sound on purpose. */
export function tellFilm(x, { length = null, quiet = false } = {}) {
  const wrong = [];
  if (length && Math.abs(x.duration - length) > 0.25) wrong.push(`it is ${fmtTime(x.duration)} long, the timeline ${fmtTime(length)}`);
  const black = x.black.filter((t) => t > 1.5 && t < x.duration - 1.5);
  if (black.length) wrong.push(`black at ${black.slice(0, 8).map(fmtTime).join(', ')}: look there with render_frames, unless it is meant (a dip, a title on black)`);
  if (!quiet && (!x.sound || x.sound.loudness < -60)) wrong.push('it has no sound');
  else if (x.sound && x.sound.loudness > -60) {
    if (x.sound.loudness < -27) wrong.push(`the sound is very quiet (${x.sound.loudness} LUFS): update_project {loudness: -14} evens it out on export`);
    else if (x.sound.loudness > -9) wrong.push(`the sound is very loud (${x.sound.loudness} LUFS): turn clips down, or update_project {loudness: -14}`);
    const silent = x.sound.silent.filter(([a, b]) => b - a >= 4);
    if (silent.length) wrong.push(`silent at ${silent.slice(0, 6).map(([a, b]) => `${fmtTime(a)}–${fmtTime(b)}`).join(', ')}`);
  }
  const heard = x.sound && x.sound.loudness > -60;
  const facts = `${fmtTime(x.duration)}, ${x.width}x${x.height}, ${x.fps} fps${heard ? `, sound ${x.sound.loudness} LUFS` : ''}`;
  if (wrong.length) return `The finished file (${facts}):\n${wrong.map((w) => `- ${w}`).join('\n')}`;
  return heard ? `The finished file is in order: ${facts}, nothing black or silent in it.` : `The finished file: ${facts}, nothing black in it. It has NO SOUND, because nothing on the timeline has any: tell them, unless it is meant.`;
}
