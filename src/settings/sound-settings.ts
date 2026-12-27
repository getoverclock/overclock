import { hasSoundProfile } from '@/core/sound/profiles';
import { setSoundPreferences, type SoundPreferences } from '@/core/sound/sound-player';

import { DEFAULT_SETTINGS, getSettings, onSettingsChanged, type Settings } from './settings';

/** The player's preferences from the saved settings; a profile id that no longer exists falls back to the default. */
export function soundPreferencesFrom(settings: Settings): SoundPreferences {
  return {
    enabled: settings.soundEnabled,
    volume: Math.min(1, Math.max(0, settings.soundVolume)),
    pack: hasSoundProfile(settings.soundPack) ? settings.soundPack : DEFAULT_SETTINGS.soundPack,
    groups: { ...DEFAULT_SETTINGS.soundGroups, ...settings.soundGroups },
  };
}

/** Feeds the sound player the saved settings now and after every change. */
export async function startSoundSettings(): Promise<void> {
  setSoundPreferences(soundPreferencesFrom(await getSettings()));
  onSettingsChanged((settings) => {
    setSoundPreferences(soundPreferencesFrom(settings));
  });
}
