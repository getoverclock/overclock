import type { SoundDefinition, ToneVoice, Voice, Waveform } from './sound-definition';

/** Note frequencies in Hz, equal temperament with A4 at 440 Hz. */
export const NOTE = {
  A3: 220,
  Bb3: 233.08,
  C4: 261.63,
  D4: 293.66,
  Eb4: 311.13,
  E4: 329.63,
  Fs4: 369.99,
  G4: 392,
  A4: 440,
  B4: 493.88,
  C5: 523.25,
  E5: 659.25,
  Fs5: 739.99,
  G5: 783.99,
  A5: 880,
  B5: 987.77,
  C6: 1046.5,
  D6: 1174.66,
  E6: 1318.51,
  Fs6: 1479.98,
  G6: 1567.98,
  A6: 1760,
  C7: 2093,
  Cs7: 2217.46,
  E7: 2637.02,
} as const;

/** One oscillator voice: `wave` at `frequency` Hz, starting at `at` s, with attack and release in seconds. */
export function tone(
  wave: Waveform,
  frequency: number,
  at: number,
  attack: number,
  release: number,
  gain: number,
  extra: Partial<Pick<ToneVoice, 'glideTo' | 'filter'>> = {},
): ToneVoice {
  return { kind: 'tone', wave, frequency, at, attack, release, gain, ...extra };
}

/** One noise burst through a filter. */
export function noise(
  type: 'lowpass' | 'highpass' | 'bandpass',
  frequency: number,
  q: number,
  at: number,
  attack: number,
  release: number,
  gain: number,
): Voice {
  return { kind: 'noise', filter: { type, frequency, q }, at, attack, release, gain };
}

/** A small bell: a sine with two inharmonic partials that fade faster, as a struck glass or metal bar does. */
export function bell(frequency: number, at: number, release: number, gain: number): Voice[] {
  return [
    tone('sine', frequency, at, 0.0015, release, gain),
    tone('sine', frequency * 2.756, at, 0.0015, release * 0.45, gain * 0.32),
    tone('sine', frequency * 5.404, at, 0.0015, release * 0.22, gain * 0.12),
  ];
}

/** A key switch: a bright filtered-noise tick over a short low body. */
export function keyClick(at: number, brightness: number, gain: number): Voice[] {
  return [
    noise('bandpass', brightness, 1.4, at, 0.0006, 0.018, gain),
    tone('sine', 170, at, 0.0008, 0.026, gain * 0.45, { glideTo: 110 }),
  ];
}

/** Arcade square waves pass a gentle lowpass, so they stay bright without buzzing. */
const ARCADE_FILTER = { type: 'lowpass', frequency: 3600, q: 0 } as const;

export function chip(frequency: number, at: number, release: number, gain: number, glideTo?: number): ToneVoice {
  return tone('square', frequency, at, 0.002, release, gain, {
    filter: ARCADE_FILTER,
    ...(glideTo ? { glideTo } : {}),
  });
}

/** Gains above are written relative to each other; this lifts the loudest sounds to about -8 dBFS. */
const PACK_LEVEL = 2.2;

export function sound(voices: readonly Voice[], pitchSpread?: number): SoundDefinition {
  const leveled = voices.map((voice) => ({ ...voice, gain: voice.gain * PACK_LEVEL }));
  return pitchSpread === undefined ? { voices: leveled } : { voices: leveled, pitchSpread };
}

/** Ticks repeat the most, so they vary the most. */
export const TICK_SPREAD = 60;
/** Verdicts are short melodies; a small spread keeps them in tune with themselves. */
export const MELODY_SPREAD = 15;
