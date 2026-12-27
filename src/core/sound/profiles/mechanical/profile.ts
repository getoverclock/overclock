import { keyClick, MELODY_SPREAD, noise, NOTE, sound, TICK_SPREAD, tone } from '../../instruments';
import { defineSoundProfile } from '../../sound-profile';

export default defineSoundProfile({
  id: 'mechanical',
  label: 'Mechanical',
  description: 'Key switch clicks and a small typewriter bell.',
  roles: {
    tick: sound([noise('highpass', 3500, 0, 0, 0.0005, 0.01, 0.05)], TICK_SPREAD),
    tap: sound([...keyClick(0, 3200, 0.22), ...keyClick(0.045, 2600, 0.15)]),
    'toggle-on': sound([...keyClick(0, 3800, 0.2), ...keyClick(0.03, 3000, 0.12)]),
    confirm: sound([...keyClick(0, 4400, 0.16), ...keyClick(0.05, 4400, 0.14)]),
    open: sound([...keyClick(0, 2400, 0.2), ...keyClick(0.06, 3400, 0.14)]),
    send: sound([...keyClick(0, 2000, 0.22), noise('lowpass', 2500, 0, 0.02, 0.01, 0.14, 0.1)]),
    'success-small': sound([
      ...keyClick(0, 3600, 0.18),
      ...keyClick(0.06, 3600, 0.16),
      tone('sine', NOTE.C7, 0.1, 0.0015, 0.2, 0.08),
    ]),
    'failure-small': sound([
      ...keyClick(0, 1800, 0.14),
      tone('sine', 140, 0.07, 0.002, 0.14, 0.13, { glideTo: 90 }),
      noise('lowpass', 600, 0, 0.07, 0.002, 0.1, 0.08),
    ]),
    'success-big': sound(
      [
        ...keyClick(0, 3400, 0.2),
        ...keyClick(0.06, 3400, 0.18),
        tone('sine', NOTE.C7, 0.13, 0.0015, 0.38, 0.13),
        tone('sine', NOTE.C7 * 2.756, 0.13, 0.0015, 0.2, 0.04),
      ],
      MELODY_SPREAD,
    ),
    'failure-big': sound([
      tone('sine', 150, 0, 0.003, 0.25, 0.17, { glideTo: 80 }),
      noise('lowpass', 500, 0, 0, 0.002, 0.12, 0.12),
      tone('sine', 120, 0.12, 0.003, 0.25, 0.14, { glideTo: 70 }),
    ]),
    alert: sound([...keyClick(0, 3000, 0.18), ...keyClick(0.1, 3000, 0.18), ...keyClick(0.2, 3000, 0.18)]),
  },
  moments: {
    'selection-moved': sound([noise('bandpass', 4200, 1.5, 0, 0.0006, 0.014, 0.11)], TICK_SPREAD),
  },
});
