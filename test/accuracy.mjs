// Frame accuracy check for the exporter. The source video is plain gray whose brightness encodes the frame number,
// so every exported frame can be traced back to the exact source frame it shows.
// Run: npm run build && node test/accuracy.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'montaz-acc-'));
process.env.MONTAZ_HOME = path.join(tmp, 'home');
process.env.MONTAZ_WORKSPACE = path.join(tmp, 'workspace');
const { run, importMedia } = await import('../core/media.mjs');
const store = await import('../core/project.mjs');
const model = await import('../shared/model.js');
const jobs = await import('../core/render-client.mjs');

// Mean of the luma plane of every frame (read as raw YUV so no range conversion gets in the way).
const levels = async (file) => {
  const { stdout } = await run(['-v', 'error', '-i', file, '-vf', 'scale=8:8', '-pix_fmt', 'yuv420p', '-f', 'rawvideo', 'pipe:1'], { binary: true });
  const out = [];
  for (let i = 0; i + 96 <= stdout.length; i += 96) out.push(stdout.subarray(i, i + 64).reduce((a, b) => a + b, 0) / 64);
  return out;
};

const src = path.join(tmp, 'ramp.mp4');
let r = await run(['-y', '-f', 'lavfi', '-i', 'color=c=gray:s=320x180:r=30:d=3', '-vf', "geq=lum='20+N*2.4':cb=128:cr=128", '-c:v', 'libx264', '-g', '30', '-pix_fmt', 'yuv420p', src]);
if (r.code !== 0) throw new Error(r.stderr);
const table = await levels(src); // level of source frame N
const nearest = (v) => table.reduce((best, lv, i) => (Math.abs(lv - v) < Math.abs(table[best] - v) ? i : best), 0);

let p = store.createProject('accuracy', '16:9', 30);
const [a] = await importMedia(p.id, [src]);
p = store.loadProject(p.id);
model.addClip(p, { assetId: a.id, start: 0, in: 0, duration: 1 });          // frames 0..29
model.addClip(p, { assetId: a.id, start: 1, in: 2, duration: 0.5 });        // frames 60..74
model.addClip(p, { assetId: a.id, start: 1.5, in: 0.5, duration: 1, speed: 2 }); // frames 15,17,19…
store.saveProject(p);
const want = [];
for (let f = 0; f < 75; f++) want.push(f < 30 ? f : f < 45 ? 60 + (f - 30) : 15 + (f - 45) * 2);
let failed = false;
// Once in one piece, once drawn in three parts by three processes and joined: both must show the same frames.
for (const workers of [1, 3]) {
  const output = path.join(tmp, `out-${workers}.mp4`);
  const st = await jobs.startJob({ type: 'video', projectId: p.id, output, audio: false, workers }).done;
  if (st.state !== 'done') throw new Error(JSON.stringify(st));
  const got = (await levels(output)).map(nearest);
  let wrong = 0;
  got.forEach((g, f) => { if (g !== want[f]) { wrong++; if (wrong <= 12) console.log(`  frame ${f}: shows source frame ${g}, expected ${want[f]}`); } });
  console.log(`${got.length} frames exported in ${st.seconds}s by ${st.workers} process(es), ${wrong} wrong`);
  if (wrong || got.length !== 75) failed = true;
}
process.exit(failed ? 1 : 0);
