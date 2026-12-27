import {
  ACTIVITY_COLOR_LABELS,
  ACTIVITY_COLORS,
  ACTIVITY_LOOK_LABELS,
  ACTIVITY_LOOKS,
  CARD_VARIANT_LABELS,
  CARD_VARIANTS,
} from '@/platforms/codeforces/profile-layout';
import type { Settings } from '@/settings/settings';
import { appearanceMode } from '@/themes/themes';

import type { PaletteItem } from './palette-list';
import type { ChangeSettings } from './setting-commands';

/** A command per profile card, activity look and activity colour. Their pickers are on profiles only, and Classic draws none of them. */
export function profileStyleCommands(settings: Settings, change: ChangeSettings): Omit<PaletteItem, 'kind'>[] {
  if (appearanceMode(settings) === 'classic') return [];
  const sub = (isCurrent: boolean): string => (isCurrent ? 'Current' : 'On profiles');
  return [
    ...CARD_VARIANTS.map((profileCardVariant) => {
      const title = `Profile card: ${CARD_VARIANT_LABELS[profileCardVariant]}`;
      return {
        title,
        sub: sub(settings.profileCardVariant === profileCardVariant),
        setting: 'profileCardVariant',
        keywords: 'card style layout poster',
        ...change({ profileCardVariant }, title),
      };
    }),
    ...ACTIVITY_LOOKS.map((activityLook) => {
      const title = `Activity look: ${ACTIVITY_LOOK_LABELS[activityLook]}`;
      return {
        title,
        sub: sub(settings.activityLook === activityLook),
        setting: 'activityLook',
        keywords: 'heatmap calendar grid days style profile',
        ...change({ activityLook }, title),
      };
    }),
    ...ACTIVITY_COLORS.map((activityColour) => {
      const title = `Activity colour: ${ACTIVITY_COLOR_LABELS[activityColour]}`;
      return {
        title,
        sub: sub(settings.activityColour === activityColour),
        setting: 'activityColour',
        keywords: 'color heatmap calendar grid days profile',
        ...change({ activityColour }, title),
      };
    }),
  ];
}
