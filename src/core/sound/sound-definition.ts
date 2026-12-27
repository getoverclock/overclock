/**
 * A sound is data: a few voices, each an oscillator or a noise burst through an optional filter, shaped by an
 * envelope. The browser player and the offline renderer both read these definitions and both use the envelope and
 * glide math below, so what the renderer measures is what the browser plays.
 */

export type Waveform = 'sine' | 'triangle' | 'square' | 'sawtooth';

/** A biquad filter with the Web Audio meaning of `q`: decibels for lowpass and highpass, plain Q for bandpass. */
export interface FilterSpec {
  readonly type: 'lowpass' | 'highpass' | 'bandpass';
  readonly frequency: number;
  readonly q: number;
}

interface VoiceBase {
  /** Start, in seconds from the start of the sound. */
  readonly at: number;
  /** Linear rise from silence to `gain`, in seconds. */
  readonly attack: number;
  /** Time held at `gain` between the attack and the release, in seconds; none when left out. */
  readonly hold?: number;
  /** Exponential fall from `gain` to silence, in seconds. */
  readonly release: number;
  readonly gain: number;
  readonly filter?: FilterSpec;
}

export interface ToneVoice extends VoiceBase {
  readonly kind: 'tone';
  readonly wave: Waveform;
  readonly frequency: number;
  /** Frequency at the end of the voice; the pitch glides there exponentially. */
  readonly glideTo?: number;
}

export interface NoiseVoice extends VoiceBase {
  readonly kind: 'noise';
  readonly filter: FilterSpec;
}

export type Voice = ToneVoice | NoiseVoice;

export interface SoundDefinition {
  readonly voices: readonly Voice[];
  /** Largest random pitch change per play, in cents. */
  readonly pitchSpread?: number;
}

/** Default random pitch change per play, in cents: enough that repeats do not tire, too small to hear as a new note. */
export const DEFAULT_PITCH_SPREAD = 30;

/** The release ends with a short linear ramp to exact silence, so no sound stops with a click. */
export const RELEASE_TAIL_S = 0.004;
/** Level, relative to `gain`, where the exponential release hands over to the final linear ramp. */
export const RELEASE_FLOOR = 0.001;

export function voiceEnd(voice: Voice): number {
  return voice.at + voice.attack + (voice.hold ?? 0) + voice.release;
}

/** Length of the whole sound in seconds. */
export function soundDuration(sound: SoundDefinition): number {
  return Math.max(0, ...sound.voices.map(voiceEnd));
}

/** The voice's envelope level at `t` seconds from the start of the sound. */
export function envelopeAt(voice: Voice, t: number): number {
  const local = t - voice.at;
  if (local <= 0) return 0;
  if (local < voice.attack) return (voice.gain * local) / voice.attack;
  const decayStart = voice.attack + (voice.hold ?? 0);
  if (local < decayStart) return voice.gain;
  const decayEnd = decayStart + voice.release - RELEASE_TAIL_S;
  const floor = voice.gain * RELEASE_FLOOR;
  if (local < decayEnd) {
    const progress = (local - decayStart) / (decayEnd - decayStart);
    return voice.gain * Math.pow(RELEASE_FLOOR, progress);
  }
  const end = decayStart + voice.release;
  if (local >= end) return 0;
  return floor * ((end - local) / RELEASE_TAIL_S);
}

/** The tone's frequency at `t` seconds from the start of the sound, with `pitch` as a ratio. */
export function frequencyAt(voice: ToneVoice, t: number, pitch: number): number {
  const start = voice.frequency * pitch;
  if (voice.glideTo === undefined) return start;
  const length = voice.attack + (voice.hold ?? 0) + voice.release;
  const progress = Math.min(1, Math.max(0, (t - voice.at) / length));
  return start * Math.pow(voice.glideTo / voice.frequency, progress);
}

/** A random pitch ratio within `spread` cents either way. */
export function randomPitch(spread: number, random: () => number = Math.random): number {
  return Math.pow(2, ((random() * 2 - 1) * spread) / 1200);
}
