import { MOMENTS, type SoundMoment } from './moments';
import { type ClipRole, ROLES, type SoundRole } from './roles';
import type { SoundDefinition, Waveform } from './sound-definition';
import { speechSound } from './speech';

/** A profile's gibberish voice: the `speak` role is silent without one. */
export interface VoiceSpec {
  /** Pitch of a plain syllable, in Hz. */
  readonly basePitch: number;
  readonly wave: Waveform;
}

/** A steady bed of sine tones that loops while the tab is visible and the background hum group is on. */
export interface AmbienceDefinition {
  readonly tones: readonly { readonly frequency: number; readonly gain: number }[];
  /** Seconds from silence to full level when the bed starts. */
  readonly fadeIn: number;
  /** Seconds from full level to silence when the bed stops. */
  readonly fadeOut: number;
}

export interface SoundProfile {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  /** Sounds for any subset of roles; `tap` is required because every fallback chain ends there. */
  readonly roles: Readonly<Partial<Record<ClipRole, SoundDefinition>>> & { readonly tap: SoundDefinition };
  /** Sounds for single moments, used before the moment's role. */
  readonly moments?: Readonly<Partial<Record<SoundMoment, SoundDefinition>>>;
  readonly voice?: VoiceSpec;
  readonly ambience?: AmbienceDefinition;
}

export interface SpeechOptions {
  /** The words of a `message-spoken` moment. */
  readonly text?: string;
}

/** Spoken when a `speak` plays without words, such as a preview of the role. */
const SAMPLE_SPEECH = 'Accepted. Nice work!';

export function defineSoundProfile(profile: SoundProfile): SoundProfile {
  return profile;
}

/** `sound` with every frequency times `pitch` and every gain times `level`; the same object when both are 1. */
export function scaleSound(sound: SoundDefinition, pitch: number, level: number): SoundDefinition {
  if (pitch === 1 && level === 1) return sound;
  return {
    ...sound,
    voices: sound.voices.map((voice) => {
      const filter = voice.filter ? { ...voice.filter, frequency: voice.filter.frequency * pitch } : undefined;
      if (voice.kind === 'noise') return { ...voice, gain: voice.gain * level, filter: filter ?? voice.filter };
      return {
        ...voice,
        gain: voice.gain * level,
        frequency: voice.frequency * pitch,
        ...(voice.glideTo === undefined ? {} : { glideTo: voice.glideTo * pitch }),
        ...(filter ? { filter } : {}),
      };
    }),
  };
}

/**
 * The profile's sound for `role`. A role the profile leaves out falls back along `ROLES` to `tap`, with the pitch and
 * level of each step. Null means silent: `speak` without a voice, and `ambience`, which loops instead of playing.
 */
export function resolveRole(
  profile: SoundProfile,
  role: SoundRole,
  options: SpeechOptions = {},
): SoundDefinition | null {
  if (role === 'ambience') return null;
  if (role === 'speak') return profile.voice ? speechSound(options.text ?? SAMPLE_SPEECH, profile.voice) : null;
  let current: ClipRole = role;
  let pitch = 1;
  let level = 1;
  for (;;) {
    const own = profile.roles[current];
    if (own) return scaleSound(own, pitch, level);
    const fallback = ROLES[current].fallback;
    if (!fallback) return profile.roles.tap;
    pitch *= fallback.pitch;
    level *= fallback.level;
    current = fallback.role;
  }
}

/** The profile's sound for `moment`: its own sound for that moment, else the sound of the moment's role. */
export function resolveMoment(
  profile: SoundProfile,
  moment: SoundMoment,
  options: SpeechOptions = {},
): SoundDefinition | null {
  return profile.moments?.[moment] ?? resolveRole(profile, MOMENTS[moment].role, options);
}
