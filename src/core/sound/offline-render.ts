import { createSeededRandom } from '../math/random';
import {
  envelopeAt,
  type FilterSpec,
  frequencyAt,
  type SoundDefinition,
  soundDuration,
  type ToneVoice,
  type Voice,
  voiceEnd,
} from './sound-definition';

export const RENDER_SAMPLE_RATE = 48_000;

/** Fourier sine coefficient of harmonic `n` for each waveform, as the Web Audio specification defines them. */
function harmonicCoefficient(wave: ToneVoice['wave'], n: number): number {
  switch (wave) {
    case 'sine':
      return n === 1 ? 1 : 0;
    case 'square':
      return n % 2 ? 4 / (n * Math.PI) : 0;
    case 'sawtooth':
      return ((n % 2 ? 1 : -1) * 2) / (n * Math.PI);
    case 'triangle':
      return (8 * Math.sin((n * Math.PI) / 2)) / (n * Math.PI) ** 2;
  }
}

/** A band-limited oscillator: harmonics up to Nyquist at the voice's highest pitch, peak normalized to 1. */
function oscillator(voice: ToneVoice, sampleRate: number, pitch: number): (phase: number) => number {
  if (voice.wave === 'sine') return Math.sin;
  const highest = Math.max(voice.frequency, voice.glideTo ?? 0) * pitch;
  const count = Math.max(1, Math.floor(sampleRate / 2 / highest));
  const coefficients = Array.from({ length: count }, (_, i) => harmonicCoefficient(voice.wave, i + 1));
  const raw = (phase: number): number => coefficients.reduce((sum, b, i) => sum + b * Math.sin((i + 1) * phase), 0);
  let peak = 0;
  for (let i = 0; i < 2048; i++) peak = Math.max(peak, Math.abs(raw((2 * Math.PI * i) / 2048)));
  return (phase) => raw(phase) / peak;
}

/** A biquad with the Web Audio specification's coefficients, run in direct form I. */
function biquad(spec: FilterSpec, sampleRate: number, pitch: number): (x: number) => number {
  const w0 = (2 * Math.PI * Math.min(spec.frequency * pitch, sampleRate / 2 - 1)) / sampleRate;
  const cos = Math.cos(w0);
  const alpha = spec.type === 'bandpass' ? Math.sin(w0) / (2 * spec.q) : Math.sin(w0) / (2 * Math.pow(10, spec.q / 20));
  let b0: number, b1: number, b2: number;
  if (spec.type === 'lowpass') [b0, b1, b2] = [(1 - cos) / 2, 1 - cos, (1 - cos) / 2];
  else if (spec.type === 'highpass') [b0, b1, b2] = [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2];
  else [b0, b1, b2] = [alpha, 0, -alpha];
  const a0 = 1 + alpha;
  const a1 = -2 * cos;
  const a2 = 1 - alpha;
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  return (x) => {
    const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    return y;
  };
}

function addVoice(out: Float32Array, voice: Voice, sampleRate: number, pitch: number, seed: number): void {
  const first = Math.ceil(voice.at * sampleRate);
  const last = Math.min(out.length - 1, Math.floor(voiceEnd(voice) * sampleRate));
  const filter = voice.filter ? biquad(voice.filter, sampleRate, pitch) : (x: number) => x;
  if (voice.kind === 'noise') {
    const random = createSeededRandom(seed);
    for (let i = first; i <= last; i++)
      out[i] = (out[i] ?? 0) + filter(random() * 2 - 1) * envelopeAt(voice, i / sampleRate);
    return;
  }
  const wave = oscillator(voice, sampleRate, pitch);
  let phase = 0;
  for (let i = first; i <= last; i++) {
    const t = i / sampleRate;
    out[i] = (out[i] ?? 0) + filter(wave(phase)) * envelopeAt(voice, t);
    phase += (2 * Math.PI * frequencyAt(voice, t, pitch)) / sampleRate;
  }
}

/** Renders a sound to mono samples, the way the browser player schedules it, at full volume and before the limiter. */
export function renderSound(
  sound: SoundDefinition,
  { sampleRate = RENDER_SAMPLE_RATE, pitch = 1, seed = 1 }: { sampleRate?: number; pitch?: number; seed?: number } = {},
): Float32Array {
  const out = new Float32Array(Math.ceil(soundDuration(sound) * sampleRate) + 1);
  sound.voices.forEach((voice, i) => {
    addVoice(out, voice, sampleRate, pitch, seed + i);
  });
  return out;
}
