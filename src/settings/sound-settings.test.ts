import { DEFAULT_SETTINGS, type Settings } from './settings';
import { soundPreferencesFrom } from './sound-settings';

describe('soundPreferencesFrom', () => {
  it('keeps sound off by default', () => {
    expect(soundPreferencesFrom(DEFAULT_SETTINGS).enabled).toBe(false);
  });

  it('falls back to the default pack and groups for stale saved values', () => {
    const stale = {
      ...DEFAULT_SETTINGS,
      soundPack: 'removed-pack',
      soundVolume: 3,
      soundGroups: { verdicts: false },
    } as unknown as Settings;
    expect(soundPreferencesFrom(stale)).toEqual({
      enabled: false,
      volume: 1,
      pack: 'soft',
      groups: {
        verdicts: false,
        contest: true,
        actions: true,
        navigation: true,
        hover: false,
        voice: true,
        ambience: false,
      },
    });
  });
});
