// Draws a video frame or picture with a clip's colour correction (shared/colour.js) onto a canvas. One WebGL canvas is
// shared by all clips (a page may only have a few); without WebGL the same sums are done on the processor.
import { useEffect, useState } from 'react';
import { applyGrade, gradeCurves, parseCube } from '../shared/colour.js';
import type { Grade } from './types';

export interface Lut {
  size: number;
  data: Float32Array;
}

const luts = new Map<string, Promise<Lut>>();
const ready = new Map<string, Lut>();

/** A LUT file of the project, read once. */
export function loadLut(url: string): Promise<Lut> {
  let p = luts.get(url);
  if (!p) {
    p = fetch(url).then(async (r) => {
      if (!r.ok) throw new Error(`The LUT file could not be read (${r.status}).`);
      const lut = parseCube(await r.text()) as Lut;
      ready.set(url, lut);
      return lut;
    });
    p.catch(() => luts.delete(url));
    luts.set(url, p);
  }
  return p;
}

const VERT = `#version 300 es
in vec2 p; out vec2 uv;
void main() { uv = vec2(p.x, 1.0 - p.y); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
precision highp sampler3D;
in vec2 uv; out vec4 o;
uniform sampler2D img; uniform sampler2D curve; uniform sampler3D lut;
uniform float sat; uniform float amount; uniform float size;
float at(float v, int ch) { return texelFetch(curve, ivec2(int(v * 255.0 + 0.5), 0), 0)[ch]; }
void main() {
  vec4 s = texture(img, uv);
  vec3 c = vec3(at(s.r, 0), at(s.g, 1), at(s.b, 2));
  float y = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = clamp(y + (c - y) * sat, 0.0, 1.0);
  if (amount > 0.0) c = mix(c, texture(lut, (c * (size - 1.0) + 0.5) / size).rgb, amount);
  o = vec4(c * s.a, s.a);
}`;

interface Painter {
  gl: WebGL2RenderingContext;
  canvas: HTMLCanvasElement;
  img: WebGLTexture;
  curve: WebGLTexture;
  sat: WebGLUniformLocation | null;
  amount: WebGLUniformLocation | null;
  size: WebGLUniformLocation | null;
  curves: string;
  cubes: Map<Lut, WebGLTexture>;
}

let painter: Painter | null | undefined;

function makePainter(): Painter | null {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, preserveDrawingBuffer: true });
  if (!gl) return null;
  const prog = gl.createProgram()!;
  for (const [kind, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
    const sh = gl.createShader(kind)!;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    gl.attachShader(prog, sh);
  }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const p = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(p);
  gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
  const tex = (unit: number, filter: number) => {
    const t = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, filter);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    return t;
  };
  const img = tex(0, gl.NEAREST);
  const curve = tex(1, gl.NEAREST);
  gl.uniform1i(gl.getUniformLocation(prog, 'img'), 0);
  gl.uniform1i(gl.getUniformLocation(prog, 'curve'), 1);
  gl.uniform1i(gl.getUniformLocation(prog, 'lut'), 2);
  // The graphics driver can take the context away (sleep, a driver update): start afresh at the next frame.
  canvas.addEventListener('webglcontextlost', () => (painter = undefined), { once: true });
  return { gl, canvas, img, curve, sat: gl.getUniformLocation(prog, 'sat'), amount: gl.getUniformLocation(prog, 'amount'), size: gl.getUniformLocation(prog, 'size'), curves: '', cubes: new Map() };
}

function paintGl(pt: Painter, src: TexImageSource, w: number, h: number, grade: Grade, lut: Lut | null): boolean {
  const { gl, canvas } = pt;
  if (w > gl.getParameter(gl.MAX_TEXTURE_SIZE) || h > gl.getParameter(gl.MAX_TEXTURE_SIZE)) return false;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  gl.viewport(0, 0, w, h);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, pt.img);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
  const key = JSON.stringify(grade);
  if (pt.curves !== key) {
    const c = gradeCurves(grade, 256) as Float32Array[];
    const px = new Float32Array(256 * 4);
    for (let i = 0; i < 256; i++) for (let k = 0; k < 3; k++) px[i * 4 + k] = c[k][i];
    gl.activeTexture(gl.TEXTURE1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, 256, 1, 0, gl.RGBA, gl.FLOAT, px);
    pt.curves = key;
  }
  if (lut) {
    gl.activeTexture(gl.TEXTURE2);
    const known = pt.cubes.get(lut);
    if (known) gl.bindTexture(gl.TEXTURE_3D, known);
    else {
      const t = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_3D, t);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, k, gl.LINEAR);
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, k, gl.CLAMP_TO_EDGE);
      const n = lut.size ** 3;
      const px = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) px[i * 4 + k] = lut.data[i * 3 + k];
      gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, lut.size, lut.size, lut.size, 0, gl.RGBA, gl.FLOAT, px);
      pt.cubes.set(lut, t);
    }
  }
  gl.uniform1f(pt.sat, grade.saturation ?? 1);
  gl.uniform1f(pt.amount, lut ? (grade.lutAmount ?? 1) : 0);
  gl.uniform1f(pt.size, lut?.size || 2);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  return !gl.isContextLost() && gl.getError() === gl.NO_ERROR;
}

/** Draws `src` (w × h) on a 2D canvas with the grade. */
export function paintGraded(ctx: CanvasRenderingContext2D, src: TexImageSource & CanvasImageSource, w: number, h: number, grade: Grade, lut: Lut | null) {
  if (painter === undefined) painter = makePainter();
  ctx.clearRect(0, 0, w, h);
  if (painter && paintGl(painter, src, w, h, grade, lut)) {
    ctx.drawImage(painter.canvas, 0, 0);
    return;
  }
  ctx.drawImage(src, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h);
  applyGrade(d.data, grade, lut);
  ctx.putImageData(d, 0, 0);
}

/** How a canvas in the stage is to be coloured (read by the exporter just before it copies a frame there). */
export interface Look {
  grade: Grade;
  lutUrl: string | null;
}
export const looks = new WeakMap<HTMLCanvasElement, Look>();

/** Draws when the LUT is there already; otherwise returns false (and starts reading it). */
export function paintNow(ctx: CanvasRenderingContext2D, src: TexImageSource & CanvasImageSource, w: number, h: number, look: Look): boolean {
  const lut = look.lutUrl ? ready.get(look.lutUrl) : null;
  if (look.lutUrl && !lut) return false;
  paintGraded(ctx, src, w, h, look.grade, lut || null);
  return true;
}

/**
 * The address of a picture with its colour corrected (a copy made in memory). Until it is made, `busy` is true and the
 * address is the original's; the exporter waits for it.
 */
export function useGradedPicture(url: string, grade: Grade | undefined, lutUrl: string | null) {
  const key = grade ? JSON.stringify(grade) + (lutUrl || '') + url : '';
  const [made, setMade] = useState<{ key: string; url: string } | null>(null);
  useEffect(() => {
    if (!grade) return setMade(null);
    let gone = false;
    // A short wait, so dragging a slider does not make a copy for every step.
    const timer = setTimeout(async () => {
      try {
        const img = new Image();
        img.src = url;
        await img.decode();
        const lut = lutUrl ? await loadLut(lutUrl) : null;
        if (gone) return;
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        paintGraded(c.getContext('2d')!, img, c.width, c.height, grade, lut);
        const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
        if (gone || !blob) return;
        setMade({ key, url: URL.createObjectURL(blob) });
      } catch (e) {
        console.error('The picture could not be coloured:', e);
      }
    }, 60);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [key]);
  useEffect(() => () => void (made && URL.revokeObjectURL(made.url)), [made]);
  return { src: grade && made ? made.url : url, busy: !!grade && made?.key !== key };
}
