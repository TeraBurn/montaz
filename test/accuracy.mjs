// Frame accuracy check for the exporter. Every picture of the source video says its own number, so each exported frame
// can be traced back to the exact source frame it shows: drawn by the page in one and in three processes, sent
// straight from the file to the encoder (core/direct.mjs), and both joined in one export.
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
const { exportPieces, plainFrames } = await import('../shared/plain.js');
const jobs = await import('../core/render-client.mjs');

// The left half counts 0–15 in shades of grey, the right half how many sixteens.
const src = path.join(tmp, 'count.mp4');
const r = await run(['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=black:s=320x180:r=30:d=8', '-vf', "format=yuv420p,geq=lum='20+if(lt(X,W/2),13*mod(N,16),13*floor(N/16))':cb=128:cr=128", '-c:v', 'libx264', '-crf', '4', '-g', '40', '-pix_fmt', 'yuv420p', src]);
if (r.code !== 0) throw new Error(r.stderr);
/** The numbers the pictures of a file show, read well inside each half (raw YUV, so no range conversion). */
const numbers = async (file) => {
  const { code, stderr, stdout: d } = await run(['-v', 'error', '-i', file, '-vf', 'crop=iw:ih/4:0:ih*3/8,scale=16:2:flags=area', '-pix_fmt', 'yuv420p', '-f', 'rawvideo', 'pipe:1'], { binary: true, maxBuffer: 1 << 26 });
  if (code !== 0) throw new Error(`The film could not be read (code ${code}): ${stderr}`);
  const digit = (i, at) => Math.round(((d[i + at] + d[i + at + 1]) / 2 - 20) / 13);
  return Array.from({ length: Math.floor(d.length / 48) }, (_, f) => digit(f * 48, 3) + 16 * digit(f * 48, 11));
};

let failed = false;
let usual = 0; // seconds for 75 plain pictures on this computer, as busy as it is
const check = (name, st, got, want) => {
  let wrong = 0;
  want.forEach((w, f) => {
    if (w == null || got[f] === w) return;
    if (++wrong <= 12) console.log(`  frame ${f}: shows source frame ${got[f]}, expected ${w}`);
  });
  console.log(`${got.length} frames ${name} in ${st.seconds}s, ${wrong} wrong`);
  if (wrong || got.length !== want.length) failed = true;
};
let made = 0;
const exported = async (p, opts) => {
  const output = path.join(tmp, `out-${++made}.mp4`);
  const st = await jobs.startJob({ type: 'video', projectId: p.id, output, audio: false, ...opts }).done;
  if (st.state !== 'done') throw new Error(JSON.stringify(st));
  if (st.unverifiedFrames) throw new Error(`${st.unverifiedFrames} pictures were taken without proof that they are the right ones`);
  return { st, got: await numbers(output) };
};
const steps = (n, from, step = 1) => Array.from({ length: n }, (_, k) => from + k * step);

{
  let p = store.createProject('accuracy', '16:9', 30);
  const [a] = await importMedia(p.id, [src]);
  p = store.loadProject(p.id);
  model.addClip(p, { assetId: a.id, start: 0, in: 0, duration: 1 });
  model.addClip(p, { assetId: a.id, start: 1, in: 2, duration: 0.5 });
  model.addClip(p, { assetId: a.id, start: 1.5, in: 0.5, duration: 1, speed: 2 });
  store.saveProject(p);
  const want = [...steps(30, 0), ...steps(15, 60), ...steps(30, 15, 2)];
  const [one, three, straight] = await Promise.all([{ direct: false, workers: 1 }, { direct: false, workers: 3 }, {}].map((o) => exported(p, o)));
  check('drawn by one process', one.st, one.got, want);
  usual = one.st.seconds;
  check(`drawn by ${three.st.workers} processes`, three.st, three.got, want);
  check('sent straight from the file', straight.st, straight.got, want);
}
{
  // Pieces of both kinds: a title in the corner, a dissolve, double speed, a fade-out.
  let p = store.createProject('mixed', '16:9', 30);
  const [a] = await importMedia(p.id, [src]);
  p = store.loadProject(p.id);
  model.addClip(p, { assetId: a.id, start: 0, in: 0, duration: 2.5 });
  model.addClip(p, { assetId: a.id, start: 2.5, in: 4, duration: 2, transition: { kind: 'crossfade', duration: 0.3 } });
  model.addClip(p, { assetId: a.id, start: 4.5, in: 1, duration: 1.5, speed: 2 });
  model.addClip(p, { assetId: a.id, start: 6, in: 6.1, duration: 1.7, fadeOut: 0.2 });
  model.addClip(p, { type: 'text', text: 'Title', start: 1.2, duration: 0.2, y: 0.9 });
  store.saveProject(p);
  const want = [...steps(75, 0), ...steps(9, 0).map(() => null), ...steps(51, 129), ...steps(45, 30, 2), ...steps(45, 183), ...steps(6, 0).map(() => null)];
  const pieces = exportPieces(plainFrames(p, { fps: 30, total: want.length }), 30);
  const kinds = pieces.map((x) => `${x.parts ? 'straight' : 'drawn'} ${x.from}–${x.to - 1}`).join(', ');
  if (kinds !== 'straight 0–35, drawn 36–41, straight 42–74, drawn 75–83, straight 84–224, drawn 225–230') {
    console.log('  not the pieces expected: ' + kinds);
    failed = true;
  }
  const both = await exported(p, {});
  check(`in ${pieces.length} pieces, straight and drawn in turn`, both.st, both.got, want);
}
{
  // A moment that takes long to draw (a heavy recording, a slow disk; here a graphic that thinks for 4.6 s): the
  // exporter waits for it, and does not take the picture before it instead.
  let p = store.createProject('slow', '16:9', 30);
  const [a] = await importMedia(p.id, [src]);
  p = store.loadProject(p.id);
  model.addClip(p, { assetId: a.id, start: 0, in: 1, duration: 0.3 });
  model.addClip(p, { type: 'graphic', html: '<i>.</i><script>for (const t = Date.now(); Date.now() - t < 4600; );</script>', start: 0.1, duration: 0.2 });
  store.saveProject(p);
  const slow = await exported(p, { workers: 1 });
  check('of a film with a moment that takes long to draw', slow.st, slow.got, steps(9, 30));
}
{
  // Graphics are drawn by another process, and a heavy one needs long: every exported picture must still show the
  // graphic at its own moment. This one counts like the recording above, over 260 words that all change.
  let p = store.createProject('heavy graphic', '16:9', 30);
  const words = Array.from({ length: 260 }, (_, i) => `<b>word${i} </b>`).join('');
  const html = (from) => `<style>i{position:absolute;top:0;width:50%;height:66%}#w{position:absolute;top:66%;width:100%;height:34%;overflow:hidden;font:700 40px sans-serif;color:#fff;text-shadow:0 4px 18px #000}</style><i id="a"></i><i id="b" style="left:50%"></i><div id="w">${words}</div><script>
    var q=document.querySelectorAll('b');function grey(d){var v=Math.round((4+13*d)*255/219);return'rgb('+v+','+v+','+v+')'}
    window.onFrame=function(t){var n=Math.round(t*30)+${from};a.style.background=grey(n%16);b.style.background=grey(n>>4);for(var i=0;i<q.length;i++){q[i].style.fontSize=30+((n+i)%9)*2.3+'px'}}</script>`;
  for (let i = 0; i < 3; i++) model.addClip(p, { type: 'graphic', html: html(i * 30), start: i, duration: 1 });
  // Beside them: one quite and one mostly outside the picture, and one that is not seen yet at its first moment. None
  // of them may keep the export waiting.
  model.addClip(p, { type: 'graphic', html: '<p>.</p>', start: 0, duration: 1, x: 1.6 }, 'V3');
  model.addClip(p, { type: 'graphic', html: '<p>.</p>', start: 0, duration: 1, x: 1.4, y: 1.4 }, 'V4');
  model.addClip(p, { type: 'graphic', html: '<p>.</p>', start: 1, duration: 2, fadeIn: 0.5 }, 'V3');
  store.saveProject(p);
  const heavy = await exported(p, { workers: 1 });
  check('of a heavy graphic', heavy.st, heavy.got, steps(90, 0));
  // Waiting for one that is not seen costs seconds for every picture: far more than a busy computer makes of it.
  if (heavy.st.seconds > Math.max(150, usual * 8)) {
    console.log(`  ${heavy.st.seconds} s for 3 s of film: the export waited for graphics that are not seen`);
    failed = true;
  }
}
fs.rmSync(tmp, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
