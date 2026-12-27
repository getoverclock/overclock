import { tone } from '../../instruments';
import { defineSoundProfile } from '../../sound-profile';

export default defineSoundProfile({
  id: 'mono',
  label: 'Mono',
  description: 'One soft tap, pitched up or down for every moment.',
  roles: {
    tap: { voices: [tone('sine', 1000, 0, 0.002, 0.026, 0.085)] },
  },
});
