import { ALL_FLAG, featureFlag, SKIN_FLAG } from '@/core/availability/remote-flags';
import { isSettingOff } from '@/platforms/codeforces/settings-ui/setting-features';
import type { Settings } from '@/settings/settings';
import type { PaletteTheme } from '@/themes/theme-model';
import { resolveLook, settingsForAppearanceMode, settingsForKeptTheme, type ThemeChoice } from '@/themes/themes';

export type StepName = 'look' | 'practice' | 'counts' | 'ready';

/** What the page may offer. A part that a remote flag keeps off is left out, since a choice of it would change nothing. */
export interface Offer {
  readonly steps: readonly StepName[];
  readonly themes: boolean;
  has(key: keyof Settings): boolean;
}

export function offerFor(switchedOff: ReadonlySet<string>): Offer {
  const isAllOff = switchedOff.has(ALL_FLAG);
  const asks = !isAllOff && !switchedOff.has(featureFlag('usage-notice'));
  return {
    steps: asks ? ['look', 'practice', 'counts', 'ready'] : ['look', 'practice', 'ready'],
    themes: !isAllOff && !switchedOff.has(SKIN_FLAG),
    has: (key) => !isAllOff && !isSettingOff(switchedOff, key),
  };
}

/** The settings to save for a look of step 1: `classic`, `auto` or a theme id. The kept themes never get lost. */
export function settingsForLook(look: string, choice: ThemeChoice): ThemeChoice {
  if (look === 'classic') return settingsForAppearanceMode('classic', choice);
  if (look === 'auto') return settingsForAppearanceMode('system', choice);
  // From Match system a kept theme goes on following the system. Here the person chose this theme itself.
  return settingsForKeptTheme(look, settingsForAppearanceMode('classic', choice));
}

/** The theme a Codeforces page shows with `choice`, or null in Classic. */
export function themeOnScreen(choice: ThemeChoice, systemDark: boolean): PaletteTheme | null {
  const look = resolveLook(choice, systemDark);
  return typeof look === 'string' ? null : look;
}
