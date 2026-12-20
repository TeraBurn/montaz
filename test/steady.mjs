// Steadying shaky footage: a made-up hand-held recording with a known shake, followed by a white mark in its scene.
// Needs FFmpeg only.
// Run: node test/steady.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'montaz-steady-test-'));
process.env.MONTAZ_HOME = path.join(tmp, 'home');
process.env.MONTAZ_WORKSPACE = path.join(tmp, 'workspace');
const { run, importMedia } = await import('../core/media.mjs');
const store = await import('../core/project.mjs');
const model = await import('../shared/model.js');
const sp = await import('../shared/speed.js');
const { smoothState } = await import('../shared/smooth.js');
const { steadyClips } = await import('../core/repair.mjs');
const { shakeOf, shakesMore } = await import('../core/shake.mjs');
const { smoothClips } = await import('../core/smooth.mjs');
const ok = (cond, msg) => {
  if (!cond) throw new Error('FAILED: ' + msg);
  console.log('  ok  ' + msg);
};
const ff = async (...args) => {
  const r = await run(['-y', '-v', 'error', ...args]);
  if (r.code) throw new Error(r.stderr.slice(-400));
};

// The camera glides to the right and trembles. In the scene: a white mark, and a second one that lights up at picture 60.
const W = 640, H = 360, N = W * H;
const still = path.join(tmp, 'scene.png');
const file = path.join(tmp, 'shaky.mp4');
await ff('-f', 'lavfi', '-i', 'mandelbrot=s=1100x520:maxiter=200:start_scale=0.3', '-frames:v', '1', '-vf', 'gblur=1,eq=contrast=0.8:brightness=-0.1,drawbox=x=500:y=230:w=40:h=40:color=black:t=fill,drawbox=x=510:y=240:w=20:h=20:color=white:t=fill,drawbox=x=500:y=300:w=40:h=24:color=black:t=fill', still);
const jx = '7*sin(2*PI*2.3*n/30)+3*sin(2*PI*5.1*n/30+1)+2*sin(2*PI*8.7*n/30+2)';
const jy = '6*sin(2*PI*1.9*n/30+0.5)+4*sin(2*PI*4.3*n/30+2)+1.5*sin(2*PI*9.1*n/30)';
await ff('-loop', '1', '-framerate', '30', '-t', '5', '-i', still, '-f', 'lavfi', '-t', '5', '-i', 'sine=440:r=48000', '-vf', `drawbox=x=508:y=306:w=24:h=12:color=white:t=fill:enable='gte(n,60)',crop=${W}:${H}:x='120+n+${jx}':y='80+${jy}',format=yuv420p`, '-c:v', 'libx264', '-crf', '12', '-preset', 'veryfast', '-c:a', 'aac', file);

/** Where the mark is in every picture, and from which one on the second mark is lit. */
async function follow(f) {
  const { stdout } = await run(['-v', 'error', '-i', f, '-vf', 'format=gray', '-fps_mode', 'passthrough', '-f', 'rawvideo', 'pipe:1'], { binary: true });
  const at = [];
  let lit = -1;
  for (let i = 0; i * N < stdout.length; i++) {
    const b = stdout.subarray(i * N, (i + 1) * N);
    let sx = 0, sy = 0, n = 0;
    const [px, py] = at[i - 1] || [390, 170];
    for (let y = Math.round(py) - 35; y < py + 35; y++) for (let x = Math.round(px) - 35; x < px + 35; x++) if (b[y * W + x] > 215) (sx += x), (sy += y), n++;
    at.push([sx / n, sy / n]);
    if (lit < 0 && b[Math.round(sy / n + 62) * W + Math.round(sx / n)] > 180) lit = i;
  }
  return { at, lit };
}
/** How much the mark trembles: the size of its changes of speed, in pixels. */
const tremble = ({ at }) => {
  let s = 0;
  for (let i = 1; i < at.length - 1; i++) for (const d of [0, 1]) s += (at[i + 1][d] - 2 * at[i][d] + at[i - 1][d]) ** 2;
  return Math.sqrt(s / (2 * (at.length - 2)));
};

let p = store.createProject('Steady', '16:9', 30);
const [a] = await importMedia(p.id, [file]);
p = store.loadProject(p.id);
const c = model.addClip(p, { assetId: a.id, start: 1, in: 1, duration: 3 }, 'V1');
const other = model.addClip(p, { assetId: a.id, start: 'end', in: 0, duration: 1 }, 'V1');
store.saveProject(p);
const was = structuredClone(c);
const clip = (q) => model.findClip(q, c.id).clip;
const fileOf = (q) => path.join(store.projectDir(q.id), q.assets[clip(q).assetId].path);

// A temporary folder with every character that means something inside a filter.
const odd = path.join(tmp, "it's, [odd]; 100%");
fs.mkdirSync(odd);
const keep = { TEMP: process.env.TEMP, TMP: process.env.TMP, TMPDIR: process.env.TMPDIR };
Object.assign(process.env, { TEMP: odd, TMP: odd, TMPDIR: odd });
let r = await steadyClips(p.id, [c.id], 'medium');
for (const [k, v] of Object.entries(keep)) v == null ? delete process.env[k] : (process.env[k] = v);
console.log('      ' + JSON.stringify(r.done));
p = r.project;
const copy = p.assets[clip(p).assetId];
ok(copy.repair?.of === a.id && copy.repair.steady === 'medium' && copy.hasAudio && copy.width === W && fs.readdirSync(odd).length === 0, 'the clip plays a steady copy with its sound, and no working files are left');
ok(clip(p).start === was.start && clip(p).duration === was.duration && Math.abs(clip(p).in + copy.repair.start - was.in) < 0.002 && model.findClip(p, other.id).clip.assetId === a.id, 'its place, length and moment are the same; the other clip is left alone');

const [before, after] = await Promise.all([follow(file), follow(fileOf(p))]);
const first = Math.round(copy.repair.start * 30);
ok(after.at.length === Math.round((copy.repair.end - copy.repair.start) * 30), `${after.at.length} pictures, none missing or extra`);
ok(before.lit === 60 && after.lit === 60 - first, 'every picture is at its own moment');
ok(tremble(after) < tremble(before) / 8, `it trembles ${tremble(after).toFixed(2)} px instead of ${tremble(before).toFixed(2)}`);
const way = (f, i, j) => f.at[j][0] - f.at[i][0];
ok(Math.abs(way(after, 15, 105) / way(before, first + 15, first + 105) - 1) < 0.2, 'the camera still glides to the right');
const [s0, s1] = copy.repair.shake;
ok(Math.abs(s0 / (tremble(before) * (1920 / W)) - 1) < 0.15 && s1 < s0 / 6, `Montaz measures it too, without the mark: ${s0} → ${s1} px in a picture 1920 wide`);
await ff('-loop', '1', '-framerate', '30', '-t', '2', '-i', still, '-vf', `crop=${W}:${H}:x='100+n*4':y=80,format=yuv420p`, path.join(tmp, 'pan.mp4'));
ok((await shakeOf(path.join(tmp, 'pan.mp4'), 0, 2)) < 1 && shakesMore(22.7, 35) && shakesMore(13.4, 15.6) && !shakesMore(2.6, 1.3) && !shakesMore(0.5, 0.7), 'an even pan does not count as shake; a result that shakes more is told apart');
ok(copy.repair.zoom > 0 && copy.repair.zoom <= 14, `enlarged by ${copy.repair.zoom}%`);

r = await steadyClips(p.id, [c.id], 'medium');
ok(!r.done.length && /already steady/.test(r.skipped[0].why), 'asked again: nothing to do');

// Slow motion on top of it, then another strength: made from the original again.
p = store.loadProject(p.id);
model.rampClip(p, c.id, sp.rampMoment(null, { at: clip(p).in + 1, speed: 0.25, hold: 0.2, ease: 0.1 }));
store.saveProject(p);
p = (await smoothClips(p.id, [c.id], 'smooth')).project;
const both = p.assets[clip(p).assetId];
ok(both.smooth.of === copy.id && smoothState(p, clip(p)) === 'on', 'in-between pictures are made from the steady copy');
const shown = [0, 1, 2].map((t) => sp.sourceAt(clip(p), t) + both.smooth.start + copy.repair.start);
r = await steadyClips(p.id, [c.id], 'light');
p = r.project;
const light = p.assets[clip(p).assetId];
ok(light.repair.of === a.id && light.repair.steady === 'light' && r.done[0].lost.join() === 'smooth' && smoothState(p, clip(p)) === 'off', 'another strength is made from the original, and says that the slow motion has to be made smooth again');
ok([0, 1, 2].every((t, i) => Math.abs(sp.sourceAt(clip(p), t) + light.repair.start - shown[i]) < 0.005), 'and shows the same moments');
const files = Object.keys(p.assets).length;
r = await steadyClips(p.id, [c.id], 'off');
p = r.project;
ok(clip(p).assetId === a.id && Math.abs(clip(p).in - was.in) < 0.003 && Object.keys(p.assets).length === files, 'off: the original picture is back');

const stop = new AbortController();
setTimeout(() => stop.abort(), 300);
const media = () => fs.readdirSync(path.join(store.projectDir(p.id), 'media')).length;
const n = media();
const error = await steadyClips(p.id, [other.id], 'strong', { signal: stop.signal }).then(() => '', (e) => e.message);
ok(/^Stopped/.test(error) && media() === n && model.findClip(store.loadProject(p.id), other.id).clip.assetId === a.id, 'stopped half way: nothing changed and nothing left behind');
fs.rmSync(tmp, { recursive: true, force: true });
console.log('\nsteady: all good');
