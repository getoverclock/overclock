import { flagsOnPage } from '@/core/availability/page-start';
import { settingFlag } from '@/core/availability/remote-flags';
import { getSettings, onSettingsChanged, type Settings } from '@/settings/settings';

/**
 * Keeps `name` as an attribute on `<html>` while a setting is off, for the stylesheets. The site's own `localStorage`
 * has a copy under the same name without `data-`, so the first paint knows it. It follows changes from every tab.
 */
export function startEarlySwitch(setting: 'placePictures' | 'organizationCard', name: `data-oc-${string}-off`): void {
  const root = document.documentElement;
  const key = name.slice('data-'.length);
  try {
    root.toggleAttribute(name, localStorage.getItem(key) === '1' || flagsOnPage().has(settingFlag(setting)));
  } catch {
    // The site may block storage; the switch then applies a moment later from extension storage.
  }
  const follow = (settings: Settings): void => {
    const isOn = settings[setting];
    root.toggleAttribute(name, !isOn);
    try {
      if (isOn) localStorage.removeItem(key);
      else localStorage.setItem(key, '1');
    } catch {
      // As above.
    }
  };
  void getSettings().then(follow);
  onSettingsChanged(follow);
}
