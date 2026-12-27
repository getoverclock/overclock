import { MELODY_SPREAD, noise, NOTE, sound, TICK_SPREAD, tone } from '../../instruments';
import { defineSoundProfile } from '../../sound-profile';

export default defineSoundProfile({
  id: 'soft',
  label: 'Soft',
  description: 'Gentle sine taps and a warm rising chord.',
  roles: {
    tick: sound([tone('sine', 1320, 0, 0.001, 0.016, 0.03)], TICK_SPREAD),
    tap: sound([tone('sine', 660, 0, 0.002, 0.07, 0.14), tone('sine', 990, 0.028, 0.002, 0.08, 0.12)]),
    'toggle-on': sound([tone('sine', 820, 0, 0.0015, 0.05, 0.13, { glideTo: 760 })]),
    confirm: sound([tone('sine', 1046.5, 0, 0.002, 0.05, 0.11), tone('sine', 1568, 0.035, 0.002, 0.07, 0.09)]),
    open: sound([
      tone('sine', NOTE.C5, 0, 0.008, 0.11, 0.13, { glideTo: NOTE.G5 }),
      tone('sine', NOTE.C6, 0, 0.008, 0.07, 0.03, { glideTo: NOTE.G6 }),
    ]),
    send: sound([
      tone('sine', NOTE.G4, 0, 0.01, 0.16, 0.16, { glideTo: 587.33 }),
      noise('lowpass', 900, 0, 0, 0.02, 0.12, 0.05),
    ]),
    'success-small': sound(
      [tone('sine', NOTE.E5, 0, 0.003, 0.14, 0.17), tone('sine', NOTE.A5, 0.075, 0.003, 0.2, 0.17)],
      MELODY_SPREAD,
    ),
    'failure-small': sound(
      [tone('sine', NOTE.A4, 0, 0.003, 0.14, 0.17), tone('sine', NOTE.Fs4, 0.09, 0.003, 0.2, 0.17)],
      MELODY_SPREAD,
    ),
    'success-big': sound(
      [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6].flatMap((frequency, i) => [
        tone('sine', frequency, i * 0.085, 0.003, i === 3 ? 0.3 : 0.2, 0.15),
        tone('sine', frequency * 2, i * 0.085, 0.003, 0.12, 0.025),
      ]),
      MELODY_SPREAD,
    ),
    'failure-big': sound(
      [
        tone('triangle', NOTE.Eb4, 0, 0.004, 0.2, 0.15, { filter: { type: 'lowpass', frequency: 1500, q: 0 } }),
        tone('triangle', NOTE.Bb3, 0.13, 0.004, 0.28, 0.16, { filter: { type: 'lowpass', frequency: 1500, q: 0 } }),
      ],
      MELODY_SPREAD,
    ),
    alert: sound([tone('sine', NOTE.G5, 0, 0.004, 0.16, 0.13), tone('sine', NOTE.G5, 0.2, 0.004, 0.22, 0.13)]),
  },
  moments: {
    'selection-moved': sound([tone('sine', 980, 0, 0.0012, 0.022, 0.034, { glideTo: 900 })], TICK_SPREAD),
  },
});
