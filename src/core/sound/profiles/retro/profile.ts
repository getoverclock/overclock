import { noise, NOTE, tone } from '../../instruments';
import type { FilterSpec, SoundDefinition, Voice } from '../../sound-definition';
import { defineSoundProfile } from '../../sound-profile';

/** The small speaker of a desk computer: square waves lose their lows and highs in it. */
const SPEAKER: FilterSpec = { type: 'bandpass', frequency: 1800, q: 1.1 };
/** A PC speaker beep: a square with its harshest harmonics taken off. */
const BEEPER: FilterSpec = { type: 'lowpass', frequency: 4200, q: 0 };

const sound = (voices: readonly Voice[], pitchSpread?: number): SoundDefinition =>
  pitchSpread === undefined ? { voices } : { voices, pitchSpread };

/** A plastic click: bandpass noise around `brightness` Hz. */
function click(at: number, brightness: number, gain: number, length = 0.01): Voice {
  return noise('bandpass', brightness, 1.6, at, 0.0005, length, gain);
}

/** A floppy drive head step: a short pitched knock with a little noise. */
function stepperTick(at: number, frequency: number, gain: number): Voice[] {
  return [
    tone('square', frequency, at, 0.0005, 0.011, gain, { filter: { type: 'bandpass', frequency, q: 4 } }),
    click(at, frequency * 2.2, gain * 0.5, 0.009),
  ];
}

function beep(frequency: number, at: number, length: number, gain: number): Voice {
  return { ...tone('square', frequency, at, 0.002, 0.01, gain, { filter: BEEPER }), hold: length - 0.012 };
}

/** The startup chime: B5, F#6 and C#7, two stacked fifths, with soft second harmonics, 12 ms apart. */
function chime(at: number, gain: number): Voice[] {
  return [NOTE.B5, NOTE.Fs6, NOTE.Cs7].flatMap((frequency, i) => [
    { ...tone('sine', frequency, at + i * 0.012, 0.004, 0.86, gain), hold: 0.2 },
    tone('sine', frequency * 2, at + i * 0.012, 0.004, 0.45, gain * 0.14),
  ]);
}

/** A tone sliding down to 30 Hz, as the picture of a CRT collapses. */
function subDrop(at: number, from: number, length: number, gain: number): Voice {
  return { ...tone('sine', from, at, 0.006, length * 0.4, gain, { glideTo: 30 }), hold: length * 0.6 - 0.006 };
}

function thump(at: number, gain: number): Voice[] {
  return [
    tone('sine', 90, at, 0.002, 0.08, gain, { glideTo: 45 }),
    noise('lowpass', 320, 0, at, 0.001, 0.06, gain * 0.8),
  ];
}

const TICKS = 40;

export default defineSoundProfile({
  id: 'retro',
  label: 'Retro',
  description: 'A 1980s desk computer: key clicks, disk chatter, a startup chime and a mumbling voice.',
  roles: {
    tick: sound([click(0, 3500, 0.07, 0.0085)], TICKS),
    tap: sound([
      click(0, 2400, 0.16),
      tone('sine', 180, 0, 0.001, 0.03, 0.045, { glideTo: 140 }),
      click(0.045, 2900, 0.09, 0.009),
    ]),
    'toggle-on': sound([
      click(0, 3000, 0.13, 0.009),
      tone('square', 700, 0.012, 0.002, 0.05, 0.075, { glideTo: 1000, filter: SPEAKER }),
    ]),
    'toggle-off': sound([
      click(0, 2600, 0.13, 0.009),
      tone('square', 1000, 0.012, 0.002, 0.05, 0.075, { glideTo: 700, filter: SPEAKER }),
    ]),
    open: sound([
      click(0, 1300, 0.15, 0.014),
      tone('sine', 120, 0, 0.001, 0.025, 0.04),
      tone('square', 600, 0.016, 0.003, 0.075, 0.07, { glideTo: 900, filter: SPEAKER }),
    ]),
    close: sound([
      click(0, 1100, 0.15, 0.014),
      tone('sine', 110, 0, 0.001, 0.025, 0.04),
      tone('square', 900, 0.016, 0.003, 0.075, 0.07, { glideTo: 600, filter: SPEAKER }),
    ]),
    'page-turn': sound([
      ...stepperTick(0, 1200, 0.1),
      ...stepperTick(0.022, 1400, 0.1),
      ...stepperTick(0.044, 1600, 0.1),
    ]),
    confirm: sound(
      [
        ...[0, 0.022, 0.044, 0.066].flatMap((at, i) => stepperTick(at, 1300 + (i % 2) * 200, 0.12)),
        { ...tone('sine', 1500, 0.1, 0.004, 0.1, 0.16), hold: 0.04 },
      ],
      15,
    ),
    send: sound([
      click(0, 2600, 0.15),
      { ...tone('square', 400, 0.02, 0.004, 0.03, 0.17, { glideTo: 2000, filter: SPEAKER }), hold: 0.106 },
    ]),
    progress: sound(stepperTick(0, 1450, 0.05), TICKS),
    alert: sound([beep(1000, 0, 0.06, 0.13), beep(1000, 0.1, 0.06, 0.13)], 0),
    error: sound([beep(220, 0, 0.16, 0.14)], 0),
    'success-small': sound([beep(NOTE.B5, 0, 0.09, 0.2), beep(NOTE.Fs6, 0.11, 0.14, 0.2)], 0),
    'failure-small': sound([beep(NOTE.Fs5, 0, 0.09, 0.2), beep(NOTE.B4, 0.11, 0.16, 0.2)], 0),
    'success-big': sound(chime(0, 0.12), 0),
    'failure-big': sound([subDrop(0, 1000, 0.45, 0.27), ...thump(0, 0.17)], 0),
    start: sound(
      [
        {
          ...tone('sawtooth', 120, 0, 0.26, 0.05, 0.1, { filter: { type: 'lowpass', frequency: 700, q: 0 } }),
          hold: 0.01,
        },
        { ...tone('sine', 60, 0, 0.26, 0.06, 0.12), hold: 0.01 },
        ...chime(0.3, 0.12),
      ],
      0,
    ),
    end: sound(
      [
        tone('sine', 9000, 0, 0.002, 0.25, 0.05, { glideTo: 400 }),
        subDrop(0.2, 700, 0.4, 0.28),
        click(0.62, 1800, 0.2, 0.012),
      ],
      0,
    ),
  },
  voice: { basePitch: 190, wave: 'sawtooth' },
  ambience: {
    tones: [
      { frequency: 60, gain: 0.0048 },
      { frequency: 120, gain: 0.0027 },
      { frequency: 132, gain: 0.0009 },
    ],
    fadeIn: 2,
    fadeOut: 0.6,
  },
});
