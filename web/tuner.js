// Tuner: pitch detection (YIN) and tunings. Pure functions, no DOM.
export const NOTES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
export const noteName = (midi) => NOTES[((midi % 12) + 12) % 12] + (Math.floor(midi / 12) - 1);
export const midiOf = (hz, a4 = 440) => 69 + 12 * Math.log2(hz / a4);

// Strings low to high as MIDI notes (E2 = 40). "Chromatic" has no strings: nearest semitone.
export const TUNINGS = {
  'Chromatic': null,
  'Standard E': [40, 45, 50, 55, 59, 64],
  'E♭ standard': [39, 44, 49, 54, 58, 63],
  'D standard': [38, 43, 48, 53, 57, 62],
  'C standard': [36, 41, 46, 51, 55, 60],
  'Drop D': [38, 45, 50, 55, 59, 64],
  'Drop C♯': [37, 44, 49, 54, 58, 63],
  'Drop C': [36, 43, 48, 53, 57, 62],
  'Drop B': [35, 42, 47, 52, 56, 61],
  'DADGAD': [38, 45, 50, 55, 57, 62],
  'Open D': [38, 45, 50, 54, 57, 62],
  'Open E': [40, 47, 52, 56, 59, 64],
  'Open G': [38, 43, 50, 55, 59, 62],
  'Open C': [36, 43, 48, 55, 60, 64],
};

// Frequency of the strongest periodic tone, or null. YIN: cumulative mean normalised difference, first dip
// below the threshold, parabolic interpolation. minHz 55 covers drop B / low A.
export function detectPitch(x, rate, minHz = 55, maxHz = 1200, threshold = 0.12) {
  let energy = 0;
  for (const v of x) energy += v * v;
  if (Math.sqrt(energy / x.length) < 0.01) return null;           // too quiet
  const maxLag = Math.floor(rate / minHz), minLag = Math.max(2, Math.floor(rate / maxHz));
  const w = x.length - maxLag;
  if (w < maxLag) return null;                                    // window too short for the lowest note
  const c = new Float32Array(maxLag + 2);
  let run = 0;
  c[0] = 1;
  for (let lag = 1; lag <= maxLag + 1; lag++) {
    let s = 0;
    for (let i = 0; i < w; i++) { const v = x[i] - x[i + lag]; s += v * v; }
    run += s;
    c[lag] = run ? (s * lag) / run : 1;
  }
  for (let lag = minLag; lag <= maxLag; lag++) {
    if (c[lag] >= threshold) continue;
    while (lag < maxLag && c[lag + 1] < c[lag]) lag++;
    const a = c[lag - 1], b = c[lag], d = c[lag + 1];
    const den = a - 2 * b + d;
    return rate / (lag + (den ? (a - d) / (2 * den) : 0));
  }
  return null;
}

// Target for a frequency: the nearest string of the tuning (or nearest semitone), and the offset in cents.
export function target(hz, tuning, a4 = 440) {
  const m = midiOf(hz, a4);
  const strings = TUNINGS[tuning];
  const note = strings ? strings.reduce((best, s) => (Math.abs(s - m) < Math.abs(best - m) ? s : best)) : Math.round(m);
  return { note, name: noteName(note), cents: (m - note) * 100, string: strings ? strings.indexOf(note) : -1 };
}
