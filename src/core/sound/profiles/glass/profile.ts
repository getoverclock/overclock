import { bell, MELODY_SPREAD, NOTE, sound, TICK_SPREAD, tone } from '../../instruments';
import { defineSoundProfile } from '../../sound-profile';

export default defineSoundProfile({
  id: 'glass',
  label: 'Glass',
  description: 'Bright bell tones, like tapping a glass.',
  roles: {
    tick: sound([tone('sine', NOTE.E7, 0, 0.001, 0.018, 0.022)], TICK_SPREAD),
    tap: sound(bell(NOTE.G6, 0, 0.16, 0.1)),
    'toggle-on': sound(bell(NOTE.A6, 0, 0.1, 0.09)),
    confirm: sound([...bell(NOTE.C7, 0, 0.1, 0.07), ...bell(NOTE.E7, 0.04, 0.12, 0.06)]),
    open: sound([...bell(NOTE.E6, 0, 0.18, 0.09), ...bell(NOTE.B5 * 2, 0.03, 0.2, 0.05)]),
    send: sound([...bell(NOTE.C6, 0, 0.22, 0.1), ...bell(NOTE.G6, 0.05, 0.24, 0.08)]),
    'success-small': sound([...bell(NOTE.E6, 0, 0.22, 0.11), ...bell(NOTE.A6, 0.07, 0.28, 0.11)], MELODY_SPREAD),
    'failure-small': sound([...bell(NOTE.C6, 0, 0.22, 0.11), ...bell(NOTE.A5, 0.09, 0.28, 0.11)], MELODY_SPREAD),
    'success-big': sound(
      [NOTE.C6, NOTE.E6, NOTE.G6, NOTE.C7].flatMap((frequency, i) =>
        bell(frequency, i * 0.07, i === 3 ? 0.34 : 0.22, 0.1),
      ),
      MELODY_SPREAD,
    ),
    'failure-big': sound([...bell(NOTE.E5, 0, 0.3, 0.1), ...bell(NOTE.C5, 0.12, 0.35, 0.105)], MELODY_SPREAD),
    alert: sound([...bell(NOTE.A6, 0, 0.22, 0.09), ...bell(NOTE.A6, 0.2, 0.3, 0.09)]),
  },
  moments: {
    'selection-moved': sound(
      [tone('sine', NOTE.C7, 0, 0.001, 0.028, 0.026), tone('sine', NOTE.C7 * 2.756, 0, 0.001, 0.012, 0.007)],
      TICK_SPREAD,
    ),
  },
});
