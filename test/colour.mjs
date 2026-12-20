// Colour correction: the sums, LUT files, and that the stage (graphics card) draws what the sums say, for videos and
// pictures, in still frames and in an exported video. Nothing needed but FFmpeg and a build.
// Run: npm run build && node test/colour.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'montaz-colour-'));
process.env.MONTAZ_HOME = path.join(tmp, 'home');
process.env.MONTAZ_WORKSPACE = path.join(tmp, 'workspace');
const { run, importMedia } = await import('../core/media.mjs');
const store = await import('../core/project.mjs');
const model = await import('../shared/model.js');
const colour = await import('../shared/colour.js');
const jobs = await import('../core/render-client.mjs');
const ok = (cond, msg) => {
  if (!cond) throw new Error('FAILED: ' + msg);
  console.log('  ok  ' + msg);
};
const fails = (fn) => {
  try { fn(); } catch (e) { return e.message; }
  return '';
};

console.log('1. the sums');
const px = (grade, rgb, lut = null) => [...colour.applyGrade(new Uint8ClampedArray([...rgb, 255]), grade, lut)].slice(0, 3);
const same = new Uint8ClampedArray(256 * 4).map((_, i) => i >> 2);
ok(colour.applyGrade(same.slice(), {}).every((v, i) => v === same[i]), 'no settings: every level stays exactly as it is');
const grey = [90, 90, 90];
ok(px({ exposure: 1 }, grey)[0] > 115 && px({ exposure: -1 }, grey)[0] < 70, `exposure: 90 → ${px({ exposure: 1 }, grey)[0]} / ${px({ exposure: -1 }, grey)[0]}`);
const warm = px({ temperature: 0.5 }, grey), cool = px({ temperature: -0.5 }, grey);
ok(warm[0] > 95 && warm[2] < 85 && cool[2] > 95 && cool[0] < 85, `temperature: ${warm} / ${cool}`);
const pink = px({ tint: 1 }, grey), green = px({ tint: -1 }, grey);
ok(pink[0] - pink[1] > 15 && pink[2] - pink[1] > 15 && green[1] - green[0] > 15, `tint: ${pink} / ${green}`);
ok(new Set(px({ saturation: 0 }, [200, 80, 40])).size === 1, 'saturation 0 is black and white');
ok(px({ black: 0.1, white: 0.9 }, [26, 26, 26])[0] <= 1 && px({ black: 0.1, white: 0.9 }, [230, 230, 230])[0] >= 254, 'washed-out footage: black and white points');
let rising = true;
for (const shadows of [-1, 0, 1]) for (const highlights of [-1, 0, 1]) for (const c of colour.gradeCurves({ shadows, highlights }, 256)) for (let i = 1; i < 256; i++) if (c[i] < c[i - 1] - 1e-6) rising = false;
ok(rising, 'shadows and highlights never turn tones around');
ok(colour.normalGrade({ exposure: 9, contrast: 0, gamma: null }).exposure === 4 && colour.normalGrade({ contrast: 0 }) === null, 'numbers are kept in range; settings that change nothing are left out');
ok(/Unknown colour setting "brightnes"/.test(fails(() => colour.normalGrade({ brightnes: 1 }))), 'a wrong name is an error');

console.log('2. LUT files');
// Turns red into blue and back, so a mistake in the order of the axes shows.
const N = 17;
let cube = `TITLE "swap"\n# test\nLUT_3D_SIZE ${N}\n`;
for (let b = 0; b < N; b++) for (let g = 0; g < N; g++) for (let r = 0; r < N; r++) cube += `${b / (N - 1)} ${g / (N - 1)} ${r / (N - 1)}\n`;
const lut = colour.parseCube(cube);
ok(px({}, [200, 80, 40], lut).every((v, i) => Math.abs(v - [40, 80, 200][i]) <= 1), `a LUT that swaps red and blue: ${px({}, [200, 80, 40], lut)}`);
ok(px({ lutAmount: 0.5 }, [200, 80, 40], lut).every((v, i) => Math.abs(v - [120, 80, 120][i]) <= 1), 'half of it');
ok(/1D LUT/.test(fails(() => colour.parseCube('LUT_1D_SIZE 4'))) && /damaged/.test(fails(() => colour.parseCube('LUT_3D_SIZE 2\n0 0 0'))) && /no LUT_3D_SIZE/.test(fails(() => colour.parseCube('hello'))), 'other files are refused with a reason');

console.log('3. project');
// Bars of known colours, as a lossless-looking video and as a picture.
const bars = [[200, 80, 40], [60, 60, 60], [40, 120, 200], [220, 210, 160]];
const pic = path.join(tmp, 'bars.png');
let r = await run(['-y', ...bars.flatMap((c) => ['-f', 'lavfi', '-i', `color=c=0x${c.map((v) => v.toString(16).padStart(2, '0')).join('')}:s=160x360:r=30`]), '-filter_complex', 'hstack=inputs=4', '-frames:v', '1', pic]);
ok(r.code === 0, 'picture made');
const vid = path.join(tmp, 'bars.mp4');
r = await run(['-y', '-loop', '1', '-framerate', '30', '-t', '2', '-i', pic, '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-crf', '6', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', vid]);
ok(r.code === 0, 'video made');
const cubeFile = path.join(tmp, 'swap.cube');
fs.writeFileSync(cubeFile, cube);
let p = store.createProject('Colour', '16:9', 30);
const [va, ia, la] = await importMedia(p.id, [vid, pic, cubeFile]);
ok(la.type === 'lut', 'a .cube file is imported as a LUT');
p = store.loadProject(p.id);
ok(/is a LUT/.test(fails(() => model.addClip(p, { assetId: la.id }))), 'a LUT cannot be put on the timeline');
ok(/videos and pictures/.test(fails(() => model.addClip(p, { type: 'text', text: 'x', grade: { exposure: 1 } }))), 'text has no colour correction');
const look = { exposure: 0.5, contrast: 0.2, gamma: 1.2, saturation: 1.3, temperature: -0.3, shadows: 0.3, highlights: -0.2, black: 0.03 };
model.addClip(p, { assetId: va.id, start: 0, duration: 0.5 }, 'V1');
const graded = model.addClip(p, { assetId: va.id, start: 0.5, duration: 0.5, grade: look }, 'V1');
model.addClip(p, { assetId: va.id, start: 1, duration: 0.5, grade: { ...look, lut: la.id, lutAmount: 0.8 } }, 'V1');
model.addClip(p, { assetId: ia.id, start: 1.5, duration: 0.5, grade: look }, 'V1');
model.addClip(p, { assetId: ia.id, start: 2, duration: 0.5, fit: 'contain', grade: { lut: la.id } }, 'V1');
ok(/grade=\{exposure:0\.5/.test(model.describeProject(p)), 'Claude reads it in the project description');
model.updateClip(p, graded.id, { grade: { exposure: 1 } });
ok(graded.grade.exposure === 1 && graded.grade.contrast === 0.2, 'one setting changes, the others stay');
model.updateClip(p, graded.id, { grade: { exposure: 0.5 } });
store.saveProject(p);

console.log('4. what is drawn'); // within 12 levels: JPEG and H.264 alone move these colours by up to 6
const want = [bars, bars.map((c) => px(look, c)), bars.map((c) => px({ ...look, lutAmount: 0.8 }, c, lut)), bars.map((c) => px(look, c)), bars.map((c) => px({}, c, lut))];
const names = ['a video without correction', 'a video', 'a video with a LUT', 'a picture', 'a whole picture with a LUT'];
const times = [0.2, 0.7, 1.2, 1.7, 2.2];
/** The colour in the middle of each bar of a picture file or of a video at a time. */
const read = async (file, t = null) => {
  const { stdout } = await run(['-v', 'error', ...(t == null ? [] : ['-ss', String(t)]), '-i', file, '-frames:v', '1', '-vf', 'scale=640:360:flags=area,scale=8:1:flags=area', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], { binary: true });
  return bars.map((_, i) => [...stdout.subarray((i * 2) * 3, (i * 2) * 3 + 3)].map((v, k) => Math.round((v + stdout[(i * 2 + 1) * 3 + k]) / 2)));
};
const far = (a, b) => Math.max(...a.flatMap((c, i) => c.map((v, k) => Math.abs(v - b[i][k]))));
const frames = await jobs.renderFrames(p.id, times, { maxSize: 1280 });
for (let i = 0; i < times.length; i++) {
  const f = path.join(tmp, `f${i}.jpg`);
  fs.writeFileSync(f, frames[i]);
  const got = await read(f);
  ok(far(got, want[i]) <= 12, `${names[i]}: at most ${far(got, want[i])} of 255 from the sums`);
}
const output = path.join(tmp, 'colour.mp4');
const st = await jobs.startJob({ type: 'video', projectId: p.id, output, audio: false, workers: 1 }).done;
ok(st.state === 'done', `exported in ${st.seconds}s`);
const probe = (await run(['-hide_banner', '-i', output])).stderr.match(/Video:.*/)[0];
console.log('      ' + probe);
for (let i = 0; i < times.length; i++) {
  const got = await read(output, times[i]);
  ok(far(got, want[i]) <= 12, `exported, ${names[i]}: at most ${far(got, want[i])} of 255 from the sums`);
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log('\ncolour: all good');
