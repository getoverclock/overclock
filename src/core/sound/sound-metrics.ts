export interface SoundMetrics {
  readonly durationMs: number;
  /** Highest absolute sample, in dBFS. */
  readonly peakDb: number;
  /** Root mean square over the whole sound, in dBFS. */
  readonly rmsDb: number;
  readonly dominantHz: number;
  /** Highest absolute sample in the last 2 ms, in dBFS. */
  readonly tailDb: number;
}

const toDb = (level: number): number => (level > 0 ? 20 * Math.log10(level) : -Infinity);

/** In-place radix-2 FFT; `re.length` must be a power of two. */
function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j] ?? 0, re[i] ?? 0];
      [im[i], im[j]] = [im[j] ?? 0, im[i] ?? 0];
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const angle = (-2 * Math.PI) / size;
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < size / 2; k++) {
        const cos = Math.cos(angle * k);
        const sin = Math.sin(angle * k);
        const a = start + k;
        const b = a + size / 2;
        const tr = (re[b] ?? 0) * cos - (im[b] ?? 0) * sin;
        const ti = (re[b] ?? 0) * sin + (im[b] ?? 0) * cos;
        re[b] = (re[a] ?? 0) - tr;
        im[b] = (im[a] ?? 0) - ti;
        re[a] = (re[a] ?? 0) + tr;
        im[a] = (im[a] ?? 0) + ti;
      }
    }
  }
}

/** Magnitudes of the first half of the spectrum of `samples`, zero-padded to a power of two. */
export function spectrum(samples: Float32Array, size: number): Float64Array {
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  for (let i = 0; i < Math.min(size, samples.length); i++) {
    const window = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / Math.max(1, Math.min(size, samples.length) - 1));
    re[i] = (samples[i] ?? 0) * window;
  }
  fft(re, im);
  const out = new Float64Array(size / 2);
  for (let i = 0; i < size / 2; i++) out[i] = Math.hypot(re[i] ?? 0, im[i] ?? 0);
  return out;
}

export function measureSound(samples: Float32Array, sampleRate: number): SoundMetrics {
  let peak = 0;
  let energy = 0;
  for (const sample of samples) {
    peak = Math.max(peak, Math.abs(sample));
    energy += sample * sample;
  }
  let tail = 0;
  for (let i = Math.max(0, samples.length - Math.round(sampleRate * 0.002)); i < samples.length; i++) {
    tail = Math.max(tail, Math.abs(samples[i] ?? 0));
  }
  let size = 1;
  while (size < samples.length) size <<= 1;
  const magnitudes = spectrum(samples, size);
  let best = 1;
  for (let i = 1; i < magnitudes.length; i++) if ((magnitudes[i] ?? 0) > (magnitudes[best] ?? 0)) best = i;
  return {
    durationMs: (samples.length * 1000) / sampleRate,
    peakDb: toDb(peak),
    rmsDb: toDb(Math.sqrt(energy / Math.max(1, samples.length))),
    dominantHz: (best * sampleRate) / size,
    tailDb: toDb(tail),
  };
}

/** The targets every sound must meet, measured at full volume before the limiter. */
export const SOUND_TARGETS = {
  /** No sound comes near clipping on its own, so the limiter only acts when sounds overlap. */
  maxPeakDb: -3,
  /** The last 2 ms reach silence, so nothing ends with a click. */
  maxTailDb: -60,
} as const;
