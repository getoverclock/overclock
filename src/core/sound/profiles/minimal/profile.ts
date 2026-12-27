import { MELODY_SPREAD, NOTE, sound, TICK_SPREAD, tone } from '../../instruments';
import { defineSoundProfile } from '../../sound-profile';

export default defineSoundProfile({
  id: 'minimal',
  label: 'Minimal',
  description: 'Barely there: short, quiet sine dots.',
  roles: {
    tick: sound([tone('sine', 2000, 0, 0.001, 0.012, 0.012)], TICK_SPREAD),
    tap: sound([tone('sine', 1200, 0, 0.002, 0.05, 0.07)]),
    'toggle-on': sound([tone('sine', 1000, 0, 0.002, 0.04, 0.065)]),
    confirm: sound([tone('sine', 1400, 0, 0.002, 0.05, 0.06)]),
    open: sound([tone('sine', 800, 0, 0.004, 0.07, 0.06, { glideTo: 1000 })]),
    send: sound([tone('sine', 600, 0, 0.006, 0.1, 0.08, { glideTo: 800 })]),
    'success-small': sound([tone('sine', NOTE.C6, 0, 0.003, 0.12, 0.08)], MELODY_SPREAD),
    'failure-small': sound([tone('sine', NOTE.C5, 0, 0.003, 0.14, 0.09)], MELODY_SPREAD),
    'success-big': sound(
      [tone('sine', NOTE.G5, 0, 0.004, 0.16, 0.1), tone('sine', NOTE.D6, 0.08, 0.004, 0.24, 0.1)],
      MELODY_SPREAD,
    ),
    'failure-big': sound(
      [tone('sine', NOTE.E4, 0, 0.005, 0.16, 0.1), tone('sine', NOTE.C4, 0.09, 0.005, 0.22, 0.1)],
      MELODY_SPREAD,
    ),
    alert: sound([tone('sine', NOTE.C6, 0, 0.004, 0.18, 0.08)]),
  },
  moments: {
    'selection-moved': sound([tone('sine', 1500, 0, 0.001, 0.016, 0.022)], TICK_SPREAD),
  },
});
