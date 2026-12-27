import { featureFlag } from '@/core/availability/remote-flags';
import { isSettingOff } from '@/platforms/codeforces/settings-ui/setting-features';

import type { PaletteItem } from './palette-list';

/** A row with the feature that answers it. A row that changes a setting names that `setting` instead. */
export type FeatureRow = PaletteItem & { readonly feature?: string };

/** `rows` without the ones that would do nothing, because the remote flags `switchedOff` keep their feature off. */
export const offeredRows = (rows: readonly FeatureRow[], switchedOff?: ReadonlySet<string>): PaletteItem[] =>
  rows.filter(
    ({ feature, setting }) =>
      !(setting !== undefined && isSettingOff(switchedOff, setting)) &&
      !(feature !== undefined && switchedOff?.has(featureFlag(feature))),
  );
