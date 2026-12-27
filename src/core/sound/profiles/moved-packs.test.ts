import type { SoundMoment } from '../moments';
import { renderSound } from '../offline-render';
import type { SoundDefinition, ToneVoice, Voice, Waveform } from '../sound-definition';
import { resolveMoment } from '../sound-profile';
import { soundProfile } from '.';

/*
 * A frozen copy of src/core/sound/sound-packs.ts as it was before the packs moved into profile folders
 * (commit 2490e9c). Never edit it: it is the proof that the moved packs still sound exactly the same.
 */

type SoundEvent =
  | 'verdict-accepted'
  | 'verdict-rejected'
  | 'samples-passed'
  | 'samples-failed'
  | 'submit-sent'
  | 'item-chosen'
  | 'toggle-switched'
  | 'copied'
  | 'timer-nudge'
  | 'palette-open'
  | 'selection-move'
  | 'hover';

type SoundPackName = 'soft' | 'glass' | 'mechanical' | 'arcade' | 'minimal';

interface SoundPack {
  readonly label: string;
  readonly description: string;
  readonly sounds: Readonly<Record<SoundEvent, SoundDefinition>>;
}

/** Note frequencies in Hz, equal temperament with A4 at 440 Hz. */
const NOTE = {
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
  G5: 783.99,
  A5: 880,
  B5: 987.77,
  C6: 1046.5,
  D6: 1174.66,
  E6: 1318.51,
  G6: 1567.98,
  A6: 1760,
  C7: 2093,
  E7: 2637.02,
} as const;

/** One oscillator voice: `wave` at `frequency` Hz, starting at `at` s, with attack and release in seconds. */
function tone(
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
function noise(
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
function bell(frequency: number, at: number, release: number, gain: number): Voice[] {
  return [
    tone('sine', frequency, at, 0.0015, release, gain),
    tone('sine', frequency * 2.756, at, 0.0015, release * 0.45, gain * 0.32),
    tone('sine', frequency * 5.404, at, 0.0015, release * 0.22, gain * 0.12),
  ];
}

/** A key switch: a bright filtered-noise tick over a short low body. */
function keyClick(at: number, brightness: number, gain: number): Voice[] {
  return [
    noise('bandpass', brightness, 1.4, at, 0.0006, 0.018, gain),
    tone('sine', 170, at, 0.0008, 0.026, gain * 0.45, { glideTo: 110 }),
  ];
}

/** Arcade square waves pass a gentle lowpass, so they stay bright without buzzing. */
const ARCADE_FILTER = { type: 'lowpass', frequency: 3600, q: 0 } as const;

function chip(frequency: number, at: number, release: number, gain: number, glideTo?: number): ToneVoice {
  return tone('square', frequency, at, 0.002, release, gain, {
    filter: ARCADE_FILTER,
    ...(glideTo ? { glideTo } : {}),
  });
}

/** Gains above are written relative to each other; this lifts the loudest sounds to about -8 dBFS. */
const PACK_LEVEL = 2.2;

function sound(voices: readonly Voice[], pitchSpread?: number): SoundDefinition {
  const leveled = voices.map((voice) => ({ ...voice, gain: voice.gain * PACK_LEVEL }));
  return pitchSpread === undefined ? { voices: leveled } : { voices: leveled, pitchSpread };
}

/** Ticks repeat the most, so they vary the most. */
const TICK_SPREAD = 60;
/** Verdicts are short melodies; a small spread keeps them in tune with themselves. */
const MELODY_SPREAD = 15;

const SOFT: SoundPack = {
  label: 'Soft',
  description: 'Gentle sine taps and a warm rising chord.',
  sounds: {
    hover: sound([tone('sine', 1320, 0, 0.001, 0.016, 0.03)], TICK_SPREAD),
    'selection-move': sound([tone('sine', 980, 0, 0.0012, 0.022, 0.034, { glideTo: 900 })], TICK_SPREAD),
    'item-chosen': sound([tone('sine', 660, 0, 0.002, 0.07, 0.14), tone('sine', 990, 0.028, 0.002, 0.08, 0.12)]),
    'toggle-switched': sound([tone('sine', 820, 0, 0.0015, 0.05, 0.13, { glideTo: 760 })]),
    copied: sound([tone('sine', 1046.5, 0, 0.002, 0.05, 0.11), tone('sine', 1568, 0.035, 0.002, 0.07, 0.09)]),
    'palette-open': sound([
      tone('sine', NOTE.C5, 0, 0.008, 0.11, 0.13, { glideTo: NOTE.G5 }),
      tone('sine', NOTE.C6, 0, 0.008, 0.07, 0.03, { glideTo: NOTE.G6 }),
    ]),
    'submit-sent': sound([
      tone('sine', NOTE.G4, 0, 0.01, 0.16, 0.16, { glideTo: 587.33 }),
      noise('lowpass', 900, 0, 0, 0.02, 0.12, 0.05),
    ]),
    'samples-passed': sound(
      [tone('sine', NOTE.E5, 0, 0.003, 0.14, 0.17), tone('sine', NOTE.A5, 0.075, 0.003, 0.2, 0.17)],
      MELODY_SPREAD,
    ),
    'samples-failed': sound(
      [tone('sine', NOTE.A4, 0, 0.003, 0.14, 0.17), tone('sine', NOTE.Fs4, 0.09, 0.003, 0.2, 0.17)],
      MELODY_SPREAD,
    ),
    'verdict-accepted': sound(
      [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6].flatMap((frequency, i) => [
        tone('sine', frequency, i * 0.085, 0.003, i === 3 ? 0.3 : 0.2, 0.15),
        tone('sine', frequency * 2, i * 0.085, 0.003, 0.12, 0.025),
      ]),
      MELODY_SPREAD,
    ),
    'verdict-rejected': sound(
      [
        tone('triangle', NOTE.Eb4, 0, 0.004, 0.2, 0.15, { filter: { type: 'lowpass', frequency: 1500, q: 0 } }),
        tone('triangle', NOTE.Bb3, 0.13, 0.004, 0.28, 0.16, { filter: { type: 'lowpass', frequency: 1500, q: 0 } }),
      ],
      MELODY_SPREAD,
    ),
    'timer-nudge': sound([tone('sine', NOTE.G5, 0, 0.004, 0.16, 0.13), tone('sine', NOTE.G5, 0.2, 0.004, 0.22, 0.13)]),
  },
};

const GLASS: SoundPack = {
  label: 'Glass',
  description: 'Bright bell tones, like tapping a glass.',
  sounds: {
    hover: sound([tone('sine', NOTE.E7, 0, 0.001, 0.018, 0.022)], TICK_SPREAD),
    'selection-move': sound(
      [tone('sine', NOTE.C7, 0, 0.001, 0.028, 0.026), tone('sine', NOTE.C7 * 2.756, 0, 0.001, 0.012, 0.007)],
      TICK_SPREAD,
    ),
    'item-chosen': sound(bell(NOTE.G6, 0, 0.16, 0.1)),
    'toggle-switched': sound(bell(NOTE.A6, 0, 0.1, 0.09)),
    copied: sound([...bell(NOTE.C7, 0, 0.1, 0.07), ...bell(NOTE.E7, 0.04, 0.12, 0.06)]),
    'palette-open': sound([...bell(NOTE.E6, 0, 0.18, 0.09), ...bell(NOTE.B5 * 2, 0.03, 0.2, 0.05)]),
    'submit-sent': sound([...bell(NOTE.C6, 0, 0.22, 0.1), ...bell(NOTE.G6, 0.05, 0.24, 0.08)]),
    'samples-passed': sound([...bell(NOTE.E6, 0, 0.22, 0.11), ...bell(NOTE.A6, 0.07, 0.28, 0.11)], MELODY_SPREAD),
    'samples-failed': sound([...bell(NOTE.C6, 0, 0.22, 0.11), ...bell(NOTE.A5, 0.09, 0.28, 0.11)], MELODY_SPREAD),
    'verdict-accepted': sound(
      [NOTE.C6, NOTE.E6, NOTE.G6, NOTE.C7].flatMap((frequency, i) =>
        bell(frequency, i * 0.07, i === 3 ? 0.34 : 0.22, 0.1),
      ),
      MELODY_SPREAD,
    ),
    'verdict-rejected': sound([...bell(NOTE.E5, 0, 0.3, 0.1), ...bell(NOTE.C5, 0.12, 0.35, 0.105)], MELODY_SPREAD),
    'timer-nudge': sound([...bell(NOTE.A6, 0, 0.22, 0.09), ...bell(NOTE.A6, 0.2, 0.3, 0.09)]),
  },
};

const MECHANICAL: SoundPack = {
  label: 'Mechanical',
  description: 'Key switch clicks and a small typewriter bell.',
  sounds: {
    hover: sound([noise('highpass', 3500, 0, 0, 0.0005, 0.01, 0.05)], TICK_SPREAD),
    'selection-move': sound([noise('bandpass', 4200, 1.5, 0, 0.0006, 0.014, 0.11)], TICK_SPREAD),
    'item-chosen': sound([...keyClick(0, 3200, 0.22), ...keyClick(0.045, 2600, 0.15)]),
    'toggle-switched': sound([...keyClick(0, 3800, 0.2), ...keyClick(0.03, 3000, 0.12)]),
    copied: sound([...keyClick(0, 4400, 0.16), ...keyClick(0.05, 4400, 0.14)]),
    'palette-open': sound([...keyClick(0, 2400, 0.2), ...keyClick(0.06, 3400, 0.14)]),
    'submit-sent': sound([...keyClick(0, 2000, 0.22), noise('lowpass', 2500, 0, 0.02, 0.01, 0.14, 0.1)]),
    'samples-passed': sound([
      ...keyClick(0, 3600, 0.18),
      ...keyClick(0.06, 3600, 0.16),
      tone('sine', NOTE.C7, 0.1, 0.0015, 0.2, 0.08),
    ]),
    'samples-failed': sound([
      ...keyClick(0, 1800, 0.14),
      tone('sine', 140, 0.07, 0.002, 0.14, 0.13, { glideTo: 90 }),
      noise('lowpass', 600, 0, 0.07, 0.002, 0.1, 0.08),
    ]),
    'verdict-accepted': sound(
      [
        ...keyClick(0, 3400, 0.2),
        ...keyClick(0.06, 3400, 0.18),
        tone('sine', NOTE.C7, 0.13, 0.0015, 0.38, 0.13),
        tone('sine', NOTE.C7 * 2.756, 0.13, 0.0015, 0.2, 0.04),
      ],
      MELODY_SPREAD,
    ),
    'verdict-rejected': sound([
      tone('sine', 150, 0, 0.003, 0.25, 0.17, { glideTo: 80 }),
      noise('lowpass', 500, 0, 0, 0.002, 0.12, 0.12),
      tone('sine', 120, 0.12, 0.003, 0.25, 0.14, { glideTo: 70 }),
    ]),
    'timer-nudge': sound([...keyClick(0, 3000, 0.18), ...keyClick(0.1, 3000, 0.18), ...keyClick(0.2, 3000, 0.18)]),
  },
};

const ARCADE: SoundPack = {
  label: 'Arcade',
  description: 'Chiptune square waves and a short fanfare.',
  sounds: {
    hover: sound([chip(NOTE.A6, 0, 0.012, 0.016)], TICK_SPREAD),
    'selection-move': sound([chip(NOTE.C6, 0, 0.018, 0.028)], TICK_SPREAD),
    'item-chosen': sound([chip(NOTE.B5, 0, 0.04, 0.06), chip(NOTE.E6, 0.04, 0.06, 0.06)]),
    'toggle-switched': sound([chip(NOTE.G5, 0, 0.05, 0.06, NOTE.C6)]),
    copied: sound([chip(NOTE.G6, 0, 0.03, 0.05), chip(NOTE.C7, 0.035, 0.05, 0.05)]),
    'palette-open': sound([chip(NOTE.C5, 0, 0.1, 0.06, NOTE.C6)]),
    'submit-sent': sound([chip(NOTE.G4, 0, 0.14, 0.07, NOTE.G5)]),
    'samples-passed': sound([chip(NOTE.G5, 0, 0.06, 0.065), chip(NOTE.C6, 0.065, 0.12, 0.065)], MELODY_SPREAD),
    'samples-failed': sound([chip(NOTE.E4, 0, 0.08, 0.07), chip(NOTE.B4 / 2, 0.09, 0.14, 0.07)], MELODY_SPREAD),
    'verdict-accepted': sound(
      [
        chip(NOTE.C5, 0, 0.05, 0.085),
        chip(NOTE.E5, 0.06, 0.05, 0.085),
        chip(NOTE.G5, 0.12, 0.05, 0.085),
        chip(NOTE.C6, 0.18, 0.32, 0.085),
        tone('triangle', NOTE.C4, 0.18, 0.003, 0.3, 0.07),
      ],
      MELODY_SPREAD,
    ),
    'verdict-rejected': sound(
      [chip(NOTE.G4, 0, 0.3, 0.065, NOTE.G4 / 2), tone('triangle', NOTE.G4 / 2, 0, 0.003, 0.28, 0.1, { glideTo: 98 })],
      MELODY_SPREAD,
    ),
    'timer-nudge': sound([chip(NOTE.C6, 0, 0.05, 0.06), chip(NOTE.C6, 0.14, 0.05, 0.06)]),
  },
};

const MINIMAL: SoundPack = {
  label: 'Minimal',
  description: 'Barely there: short, quiet sine dots.',
  sounds: {
    hover: sound([tone('sine', 2000, 0, 0.001, 0.012, 0.012)], TICK_SPREAD),
    'selection-move': sound([tone('sine', 1500, 0, 0.001, 0.016, 0.022)], TICK_SPREAD),
    'item-chosen': sound([tone('sine', 1200, 0, 0.002, 0.05, 0.07)]),
    'toggle-switched': sound([tone('sine', 1000, 0, 0.002, 0.04, 0.065)]),
    copied: sound([tone('sine', 1400, 0, 0.002, 0.05, 0.06)]),
    'palette-open': sound([tone('sine', 800, 0, 0.004, 0.07, 0.06, { glideTo: 1000 })]),
    'submit-sent': sound([tone('sine', 600, 0, 0.006, 0.1, 0.08, { glideTo: 800 })]),
    'samples-passed': sound([tone('sine', NOTE.C6, 0, 0.003, 0.12, 0.08)], MELODY_SPREAD),
    'samples-failed': sound([tone('sine', NOTE.C5, 0, 0.003, 0.14, 0.09)], MELODY_SPREAD),
    'verdict-accepted': sound(
      [tone('sine', NOTE.G5, 0, 0.004, 0.16, 0.1), tone('sine', NOTE.D6, 0.08, 0.004, 0.24, 0.1)],
      MELODY_SPREAD,
    ),
    'verdict-rejected': sound(
      [tone('sine', NOTE.E4, 0, 0.005, 0.16, 0.1), tone('sine', NOTE.C4, 0.09, 0.005, 0.22, 0.1)],
      MELODY_SPREAD,
    ),
    'timer-nudge': sound([tone('sine', NOTE.C6, 0, 0.004, 0.18, 0.08)]),
  },
};

const SOUND_PACKS: Readonly<Record<SoundPackName, SoundPack>> = {
  soft: SOFT,
  glass: GLASS,
  mechanical: MECHANICAL,
  arcade: ARCADE,
  minimal: MINIMAL,
};

/** Where each old event's sound lives now: the moment that plays it. */
const NEW_MOMENT: Readonly<Record<SoundEvent, SoundMoment>> = {
  'item-chosen': 'item-chosen',
  'toggle-switched': 'toggle-on',
  copied: 'copied',
  'palette-open': 'palette-opened',
  'submit-sent': 'submit-sent',
  'samples-passed': 'samples-passed',
  'samples-failed': 'samples-failed',
  'verdict-accepted': 'verdict-accepted',
  'verdict-rejected': 'verdict-rejected',
  'timer-nudge': 'timer-nudge',
  hover: 'hover',
  'selection-move': 'selection-moved',
};

describe('moved packs', () => {
  it.each(Object.keys(SOUND_PACKS) as SoundPackName[])('%s sounds exactly as before the move', (pack) => {
    for (const [event, moment] of Object.entries(NEW_MOMENT) as [SoundEvent, SoundMoment][]) {
      const before = SOUND_PACKS[pack].sounds[event];
      const after = resolveMoment(soundProfile(pack), moment);
      expect(after?.pitchSpread, `${pack} ${event}`).toBe(before.pitchSpread);
      const [old, now] = [renderSound(before), after ? renderSound(after) : new Float32Array()];
      expect(now.length, `${pack} ${event}`).toBe(old.length);
      expect(
        now.every((sample, i) => sample === old[i]),
        `${pack} ${event}`,
      ).toBe(true);
    }
    expect(soundProfile(pack).label).toBe(SOUND_PACKS[pack].label);
    expect(soundProfile(pack).description).toBe(SOUND_PACKS[pack].description);
  });
});
