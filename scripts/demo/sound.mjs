// The demo's soundtrack, computed here sample by sample: a low drone, a slow pad, booms on the cuts, risers before them.

const RATE = 44100;

/** A stereo 16-bit WAV file. `hits` are the seconds of the cuts, `risers` lead up to some of them, `speech` is when it steps back for the voice. */
export function soundtrack(seconds, hits, risers, speech = []) {
  const n = Math.round(seconds * RATE);
  const L = new Float64Array(n);
  const R = new Float64Array(n);
  const tau = Math.PI * 2;
  // Pad: A minor, F, D minor, A minor; each chord fades into the next.
  const chords = [[110, 164.81, 220, 261.63, 329.63], [87.31, 174.61, 220, 261.63, 349.23], [73.42, 146.83, 220, 293.66, 349.23], [55, 110, 164.81, 220, 329.63]];
  const span = seconds / chords.length;
  let seed = 7;
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 1073741823.5) - 1;
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    let l = 0;
    let r = 0;
    const drone = Math.sin(tau * 55 * t + 0.6 * Math.sin(tau * 0.13 * t)) * 0.2 + Math.sin(tau * 55.35 * t) * 0.13 + Math.sin(tau * 110.2 * t) * 0.05;
    l += drone;
    r += drone;
    chords.forEach((c, k) => {
      const x = (t - k * span) / span;
      const g = Math.max(0, Math.min(1, (x + 0.2) / 0.4)) * Math.max(0, Math.min(1, (1.2 - x) / 0.4));
      if (!g) return;
      c.forEach((f, j) => {
        const a = (0.045 / (1 + j * 0.25)) * g * (0.75 + 0.25 * Math.sin(tau * (0.11 + j * 0.037) * t + j));
        l += a * Math.sin(tau * f * 1.0015 * t + j);
        r += a * Math.sin(tau * f * 0.9985 * t + j * 1.7);
      });
    });
    L[i] = l;
    R[i] = r;
  }
  for (const at of hits) {
    for (let i = Math.round(at * RATE), t = 0; i < n && t < 3; i++, t += 1 / RATE) {
      const f = 34 * t + 5.2 * (1 - Math.exp(-t * 11)); // falls from about 90 Hz to 34 Hz
      const b = Math.sin(tau * f) * Math.exp(-t * 1.9) * 0.62 * Math.min(1, t * 300);
      L[i] += b;
      R[i] += b;
    }
  }
  for (const [from, to] of risers) {
    let a = 0;
    let b = 0;
    for (let i = Math.round(from * RATE); i < Math.min(n, Math.round(to * RATE)); i++) {
      const k = (i / RATE - from) / (to - from);
      const cut = 0.015 + 0.2 * k * k;
      a += cut * (noise() - a);
      b += cut * (noise() - b);
      const g = 0.42 * k ** 3;
      L[i] += a * g;
      R[i] += b * g;
    }
  }
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    const talk = speech.reduce((k, [a, b]) => Math.max(k, Math.min(1, (t - a + 0.35) / 0.35, (b + 0.5 - t) / 0.5)), 0);
    const g = Math.min(1, t / 0.6, (n - i) / RATE / 1.6) * (1 - 0.68 * talk);
    L[i] = Math.tanh(L[i] * 1.1) * g;
    R[i] = Math.tanh(R[i] * 1.1) * g;
    peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  }
  const buf = Buffer.alloc(44 + n * 4);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n * 4, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(RATE, 24);
  buf.writeUInt32LE(RATE * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n * 4, 40);
  const gain = (0.7 / peak) * 32767;
  for (let i = 0; i < n; i++) {
    buf.writeInt16LE(Math.round(L[i] * gain), 44 + i * 4);
    buf.writeInt16LE(Math.round(R[i] * gain), 46 + i * 4);
  }
  return buf;
}
