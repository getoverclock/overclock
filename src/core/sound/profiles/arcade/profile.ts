import { chip, MELODY_SPREAD, NOTE, sound, TICK_SPREAD, tone } from '../../instruments';
import { defineSoundProfile } from '../../sound-profile';

export default defineSoundProfile({
  id: 'arcade',
  label: 'Arcade',
  description: 'Chiptune square waves and a short fanfare.',
  roles: {
    tick: sound([chip(NOTE.A6, 0, 0.012, 0.016)], TICK_SPREAD),
    tap: sound([chip(NOTE.B5, 0, 0.04, 0.06), chip(NOTE.E6, 0.04, 0.06, 0.06)]),
    'toggle-on': sound([chip(NOTE.G5, 0, 0.05, 0.06, NOTE.C6)]),
    confirm: sound([chip(NOTE.G6, 0, 0.03, 0.05), chip(NOTE.C7, 0.035, 0.05, 0.05)]),
    open: sound([chip(NOTE.C5, 0, 0.1, 0.06, NOTE.C6)]),
    send: sound([chip(NOTE.G4, 0, 0.14, 0.07, NOTE.G5)]),
    'success-small': sound([chip(NOTE.G5, 0, 0.06, 0.065), chip(NOTE.C6, 0.065, 0.12, 0.065)], MELODY_SPREAD),
    'failure-small': sound([chip(NOTE.E4, 0, 0.08, 0.07), chip(NOTE.B4 / 2, 0.09, 0.14, 0.07)], MELODY_SPREAD),
    'success-big': sound(
      [
        chip(NOTE.C5, 0, 0.05, 0.085),
        chip(NOTE.E5, 0.06, 0.05, 0.085),
        chip(NOTE.G5, 0.12, 0.05, 0.085),
        chip(NOTE.C6, 0.18, 0.32, 0.085),
        tone('triangle', NOTE.C4, 0.18, 0.003, 0.3, 0.07),
      ],
      MELODY_SPREAD,
    ),
    'failure-big': sound(
      [chip(NOTE.G4, 0, 0.3, 0.065, NOTE.G4 / 2), tone('triangle', NOTE.G4 / 2, 0, 0.003, 0.28, 0.1, { glideTo: 98 })],
      MELODY_SPREAD,
    ),
    alert: sound([chip(NOTE.C6, 0, 0.05, 0.06), chip(NOTE.C6, 0.14, 0.05, 0.06)]),
  },
  moments: {
    'selection-moved': sound([chip(NOTE.C6, 0, 0.018, 0.028)], TICK_SPREAD),
  },
});
