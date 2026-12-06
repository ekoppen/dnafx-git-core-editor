// Tone analysis for the listen panel: averaged spectrum in 1/3-octave bands, crest factor, comparison.
export const N = 8192;                                                    // FFT size (samples per frame)
export const BANDS = Array.from({ length: 24 }, (_, i) => 50 * 2 ** (i / 3));   // 50 Hz .. 10 kHz
const SILENCE = 0.003;                                                    // RMS ~ -50 dBFS: pauses don't count
const HANN = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));

export function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang), half = len / 2;
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < half; k++) {
        const a = i + k, b = a + half;
        const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        [cr, ci] = [cr * wr - ci * wi, cr * wi + ci * wr];
      }
    }
  }
}

export const toDb = (x) => 20 * Math.log10(Math.max(x, 1e-9));

export function levels(samples) {
  let peak = 0, sum = 0;
  for (const x of samples) { const a = Math.abs(x); if (a > peak) peak = a; sum += x * x; }
  return { peak, rms: Math.sqrt(sum / samples.length) };
}

// Collects frames of N samples (live or from a file) and averages their power spectrum.
export class Spectrum {
  constructor(rate) { this.rate = rate; this.sum = new Float64Array(N / 2); this.frames = 0; this.crest = 0; }

  add(samples) {
    const { peak, rms } = levels(samples);
    if (rms < SILENCE) return false;
    const re = Float64Array.from(samples, (x, i) => x * HANN[i]), im = new Float64Array(N);
    fft(re, im);
    for (let k = 0; k < N / 2; k++) this.sum[k] += re[k] * re[k] + im[k] * im[k];
    this.crest += toDb(peak) - toDb(rms);
    this.frames++;
    return true;
  }

  // dB per band, shifted so the 200 Hz - 5 kHz average is 0: loudness doesn't matter, only the shape.
  bands() {
    const binHz = this.rate / N;
    const db = BANDS.map((fc) => {
      const lo = Math.max(1, Math.ceil((fc * 2 ** (-1 / 6)) / binHz)), hi = Math.max(lo, Math.floor((fc * 2 ** (1 / 6)) / binHz));
      let p = 0;
      for (let k = lo; k <= hi; k++) p += this.sum[k];
      return 10 * Math.log10(Math.max(p / (hi - lo + 1), 1e-20));
    });
    const mid = BANDS.flatMap((f, i) => (f >= 200 && f <= 5000 ? [db[i]] : []));
    const ref = mid.reduce((a, b) => a + b, 0) / mid.length;
    return db.map((d) => d - ref);
  }

  get crestDb() { return this.frames ? this.crest / this.frames : 0; }

  static fromBuffer(buffer, maxSeconds = 120) {   // ponytail: first 2 minutes only, keeps the page responsive
    const s = new Spectrum(buffer.sampleRate);
    const len = Math.min(buffer.length, maxSeconds * buffer.sampleRate);
    const mono = new Float32Array(len);
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const ch = buffer.getChannelData(c);
      for (let i = 0; i < len; i++) mono[i] += ch[i] / buffer.numberOfChannels;
    }
    for (let i = 0; i + N <= len; i += N / 2) s.add(mono.subarray(i, i + N));
    return s;
  }
}

const RANGES = [[50, 250, 'bass (50-250 Hz)'], [250, 800, 'low mids (250-800 Hz)'], [800, 2000, 'mids (0.8-2 kHz)'],
  [2000, 5000, 'upper mids / presence (2-5 kHz)'], [5000, 10100, 'treble (5-10 kHz)']];

// Tone balance per broad range in dB (relative to the 200 Hz - 5 kHz average).
export function profile(spec) {
  const b = spec.bands();
  return RANGES.map(([lo, hi, name]) => {
    const idx = BANDS.flatMap((f, i) => (f >= lo && f < hi ? [i] : []));
    return { name, db: idx.reduce((sum, i) => sum + b[i], 0) / idx.length };
  });
}

// Text for the sound assistant when only the example is measured: build a sound from scratch.
export function describeExample(example, name) {
  const tone = profile(example).map((d) => `${d.name} ${d.db >= 0 ? '+' : ''}${Math.round(d.db) || 0} dB`).join(', ');
  return `Make a sound like this example${name ? ` (${name})` : ''}. I measured its tone balance, in dB relative to its ` +
    `200 Hz-5 kHz average: ${tone}. Crest factor (peak to average) ${example.crestDb.toFixed(0)} dB; lower means more ` +
    `distortion or compression (roughly: a clean picked guitar 12 dB or more, heavy distortion under 9 dB). ` +
    `A full mix (bass, drums) adds low end and lowers the crest factor. Build a complete sound for my pedal that gets close.`;
}

// Differences example - mine per broad range, in dB.
export function compare(example, mine) {
  const a = example.bands(), b = mine.bands();
  return RANGES.map(([lo, hi, name]) => {
    const idx = BANDS.flatMap((f, i) => (f >= lo && f < hi ? [i] : []));
    return { name, db: idx.reduce((sum, i) => sum + a[i] - b[i], 0) / idx.length };
  });
}

// Text for the sound assistant.
export function describe(example, mine) {
  const diffs = compare(example, mine).filter((d) => Math.abs(d.db) >= 2);
  const tone = diffs.length
    ? diffs.map((d) => `${Math.abs(d.db).toFixed(0)} dB ${d.db > 0 ? 'more' : 'less'} ${d.name}`).join(', ')
    : 'about the same tone balance';
  return `Tone match: I measured an example sound and my current sound. Compared with mine, the example has ${tone}. ` +
    `Crest factor (peak to average; lower means more compressed or distorted): example ${example.crestDb.toFixed(0)} dB, ` +
    `mine ${mine.crestDb.toFixed(0)} dB. Change my current sound to get closer to the example.`;
}
