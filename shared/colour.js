// Colour correction of a clip ("grade"): the numbers and the maths. The preview and the export draw with the same
// curves, saturation and LUT (src/colour.ts on the graphics card; applyGrade below when there is none).

/** Every setting: smallest, largest and the value that changes nothing. */
export const GRADE = {
  exposure: { min: -4, max: 4, off: 0 }, // stops
  contrast: { min: -1, max: 1, off: 0 },
  gamma: { min: 0.3, max: 3, off: 1 }, // above 1 brightens the middle
  saturation: { min: 0, max: 2, off: 1 },
  temperature: { min: -1, max: 1, off: 0 }, // minus: bluer, plus: warmer
  tint: { min: -1, max: 1, off: 0 }, // minus: greener, plus: pinker
  shadows: { min: -1, max: 1, off: 0 },
  highlights: { min: -1, max: 1, off: 0 },
  black: { min: 0, max: 0.4, off: 0 }, // this brightness becomes black (washed-out footage)
  white: { min: 0.4, max: 1, off: 1 }, // this brightness becomes white
  lutAmount: { min: 0, max: 1, off: 1 },
};

/**
 * A clip's grade with `patch` applied: numbers kept in range, settings that change nothing left out, null for a setting
 * takes it away. `lut` is the id of a .cube file in the project. Returns null when nothing is left.
 */
export function normalGrade(patch, before = null) {
  if (patch == null) return null;
  if (typeof patch !== 'object' || Array.isArray(patch)) throw new Error('grade is an object, e.g. {exposure: 0.5, contrast: 0.1}.');
  const out = { ...(before || {}) };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    if (k === 'lut') {
      if (v) out.lut = String(v);
      else delete out.lut;
      continue;
    }
    const g = GRADE[k];
    if (!g) throw new Error(`Unknown colour setting "${k}". Settings: ${Object.keys(GRADE).join(', ')}, lut.`);
    if (v === null) {
      delete out[k];
      continue;
    }
    const n = Number(v);
    if (!Number.isFinite(n)) throw new Error(`grade.${k} must be a number from ${g.min} to ${g.max}.`);
    const r = Math.round(Math.min(g.max, Math.max(g.min, n)) * 1000) / 1000;
    if (r === g.off) delete out[k];
    else out[k] = r;
  }
  if (!out.lut) delete out.lutAmount;
  return Object.keys(out).length ? out : null;
}

const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toCoded = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * The curve of each channel over n input levels (0..1), as [r, g, b] Float32Arrays. In order: black and white points,
 * exposure with temperature and tint (in linear light, as a camera would), gamma, shadows and highlights, contrast.
 */
export function gradeCurves(grade, n = 256) {
  const g = (k) => grade?.[k] ?? GRADE[k].off;
  const black = g('black');
  const span = Math.max(0.05, g('white') - black);
  const light = 2 ** g('exposure');
  const temp = g('temperature');
  const tint = g('tint');
  // Gains that leave the brightness of grey where it was.
  let gains = [2 ** (temp * 0.6 + tint * 0.35), 2 ** (-tint * 0.5), 2 ** (-temp * 0.6 + tint * 0.35)];
  const luma = 0.2126 * gains[0] + 0.7152 * gains[1] + 0.0722 * gains[2];
  gains = gains.map((x) => (x / luma) * light);
  const gamma = 1 / g('gamma');
  const sh = g('shadows');
  const hi = g('highlights');
  const contrast = 1 + g('contrast');
  // These strengths keep the curve rising everywhere, so tones never swap.
  const shk = sh * (sh > 0 ? 1.5 : 0.9);
  const hik = hi * (hi > 0 ? 0.9 : 1.5);
  return gains.map((gain) => {
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let v = clamp01((i / (n - 1) - black) / span);
      if (gain !== 1) v = clamp01(toCoded(toLinear(v) * gain));
      if (gamma !== 1) v = v ** gamma;
      if (shk || hik) v = clamp01(v + shk * v * (1 - v) ** 2 + hik * v * v * (1 - v));
      if (contrast !== 1) v = 0.5 + (v - 0.5) * contrast;
      out[i] = clamp01(v);
    }
    return out;
  });
}

/** Reads a 3D LUT (.cube): { size, data } with data = r, g, b per point, red changing fastest. */
export function parseCube(text, name = 'The file') {
  let size = 0;
  let min = [0, 0, 0];
  let max = [1, 1, 1];
  const values = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    if (!line || /^TITLE/i.test(line)) continue;
    const p = line.split(/\s+/);
    if (/^LUT_1D_SIZE$/i.test(p[0])) throw new Error(`"${name}" is a 1D LUT; Montaz reads 3D LUTs (LUT_3D_SIZE).`);
    if (/^LUT_3D_SIZE$/i.test(p[0])) {
      size = Number(p[1]);
      if (!Number.isInteger(size) || size < 2 || size > 129) throw new Error(`"${name}" has a LUT size Montaz cannot read (${p[1]}).`);
    } else if (/^DOMAIN_MIN$/i.test(p[0])) min = p.slice(1, 4).map(Number);
    else if (/^DOMAIN_MAX$/i.test(p[0])) max = p.slice(1, 4).map(Number);
    else if (/^[-+.\d]/.test(p[0])) {
      if (p.length < 3) throw new Error(`"${name}" is not a 3D LUT: a line has fewer than three numbers.`);
      for (let k = 0; k < 3; k++) values.push(Number(p[k]));
      if (size && values.length > size ** 3 * 3) throw new Error(`"${name}" has more colours than its size says.`);
    }
  }
  if (!size) throw new Error(`"${name}" is not a 3D LUT (.cube): it has no LUT_3D_SIZE.`);
  if (values.length !== size ** 3 * 3 || values.some((v) => !Number.isFinite(v))) throw new Error(`"${name}" is damaged: ${size ** 3} colours expected, ${Math.floor(values.length / 3)} read.`);
  if ([0, 1, 2].some((k) => min[k] !== 0 || max[k] !== 1)) throw new Error(`"${name}" uses an input range other than 0–1, which Montaz does not read.`);
  return { size, data: Float32Array.from(values, clamp01) };
}

/**
 * The same colour change worked out on the processor, in place, over RGBA bytes (a Uint8ClampedArray, which rounds).
 * @param {Uint8ClampedArray} px
 * @param {any} grade
 * @param {{ size: number, data: Float32Array } | null} [lut]
 */
export function applyGrade(px, grade, lut = null) {
  const [cr, cg, cb] = gradeCurves(grade, 256);
  const sat = grade.saturation ?? 1;
  const amount = lut ? grade.lutAmount ?? 1 : 0;
  const n = lut?.size;
  const d = lut?.data;
  const c = [0, 0, 0];
  for (let i = 0; i < px.length; i += 4) {
    let r = cr[px[i]];
    let g = cg[px[i + 1]];
    let b = cb[px[i + 2]];
    if (sat !== 1) {
      const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = clamp01(y + (r - y) * sat);
      g = clamp01(y + (g - y) * sat);
      b = clamp01(y + (b - y) * sat);
    }
    if (amount) {
      const x = r * (n - 1), y = g * (n - 1), z = b * (n - 1);
      const x0 = Math.min(n - 2, x | 0), y0 = Math.min(n - 2, y | 0), z0 = Math.min(n - 2, z | 0);
      const fx = x - x0, fy = y - y0, fz = z - z0;
      const at = (x0 + n * (y0 + n * z0)) * 3;
      for (let k = 0; k < 3; k++) {
        const o = at + k, dy = n * 3, dz = n * n * 3;
        const a = (d[o] * (1 - fx) + d[o + 3] * fx) * (1 - fy) + (d[o + dy] * (1 - fx) + d[o + dy + 3] * fx) * fy;
        const e = (d[o + dz] * (1 - fx) + d[o + dz + 3] * fx) * (1 - fy) + (d[o + dz + dy] * (1 - fx) + d[o + dz + dy + 3] * fx) * fy;
        c[k] = a * (1 - fz) + e * fz;
      }
      r += (c[0] - r) * amount;
      g += (c[1] - g) * amount;
      b += (c[2] - b) * amount;
    }
    px[i] = r * 255;
    px[i + 1] = g * 255;
    px[i + 2] = b * 255;
  }
  return px;
}
