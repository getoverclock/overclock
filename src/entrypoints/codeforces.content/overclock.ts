import type { ContentScriptContext } from 'wxt/utils/content-script-context';

import { flagsOnPage } from '@/core/availability/page-start';
import { adapterFlag } from '@/core/availability/remote-flags';
import { startFeatures } from '@/core/features/content-feature';
import { logError } from '@/core/features/error-log';
import { watchExtensionContext } from '@/core/features/extension-context';
import { startContestsLayoutController } from '@/platforms/codeforces/contests-layout';
import { startDevBridge } from '@/platforms/codeforces/dev/dev-bridge';
import { startPerfProbe } from '@/platforms/codeforces/dev/perf-probe';
import { startFavouriteIconController } from '@/platforms/codeforces/favourite-icon';
import { CODEFORCES_FEATURES } from '@/platforms/codeforces/features';
import { startHoverSounds } from '@/platforms/codeforces/hover-sounds';
import { startNativeSounds } from '@/platforms/codeforces/native-sounds';
import { storeNotesKeptForReload } from '@/platforms/codeforces/notes/reload-notes';
import { startPalettePeopleSearch } from '@/platforms/codeforces/palette-people-search';
import { startProblemIdController } from '@/platforms/codeforces/problem-id';
import { startProblemLayoutController } from '@/platforms/codeforces/problem-layout';
import { startProblemRowsController } from '@/platforms/codeforces/problem-rows';
import { startProfileLayoutController } from '@/platforms/codeforces/profile-layout';
import { startOrganizationCardController } from '@/platforms/codeforces/ratings/organization-cards';
import { startPlacePicturesController } from '@/platforms/codeforces/ratings/place-pictures';
import { startReadingWidthController } from '@/platforms/codeforces/reading-width';
import { watchSignedInAccount } from '@/platforms/codeforces/signed-in-account';
import { SKIN_ADAPTERS, startSkinAdapters } from '@/platforms/codeforces/skin/adapters';
import { loadFirstScreenFonts } from '@/platforms/codeforces/skin/early-fonts';
import { startPageStorageTrim } from '@/platforms/codeforces/stored-data';
import { startColumnChoiceController } from '@/platforms/codeforces/table-column-choice';
import { buildPaletteStylesheet } from '@/platforms/codeforces/themes/palette-css';
import { startPageCounts } from '@/platforms/codeforces/usage-facts';
import { startClaimingValuesWithoutHandle } from '@/platforms/codeforces/values-without-handle';
import { startVirtualContestHiding } from '@/platforms/codeforces/virtual-contest';
import { startSoundSettings } from '@/settings/sound-settings';
import { startBarStyleController } from '@/themes/bar-style-controller';
import { startContrastGuard } from '@/themes/contrast-guard';
import { startDesignSystemController } from '@/themes/design-system-controller';
import { startThemeController } from '@/themes/theme-controller';

/** A message window with text: messages are never kept (D262), so the person must copy it before a reload. */
const UNKEPT_TEXT = 'form[data-oc-talk-written]';

const RUNS_HERE = 'data-oc-runs';

/** Everything Overclock does on a Codeforces page. All of it starts here, so a paused page never runs any of it. */
export function startOverclock(ctx: ContentScriptContext): void {
  // A new version can start its script in a page that an old one has drawn: two of everything would stand there.
  if (document.documentElement.hasAttribute(RUNS_HERE)) return;
  document.documentElement.setAttribute(RUNS_HERE, '');
  if (import.meta.env.DEV) startPerfProbe();
  watchExtensionContext(ctx, UNKEPT_TEXT);
  const off = flagsOnPage();
  const parts: readonly (readonly [name: string, start: () => unknown])[] = [
    ['signed-in-account', watchSignedInAccount],
    ['values-without-handle', startClaimingValuesWithoutHandle],
    ['virtual-contest', startVirtualContestHiding],
    [
      'theme',
      () => {
        startThemeController(buildPaletteStylesheet);
      },
    ],
    [
      'design-system',
      () => {
        startDesignSystemController(loadFirstScreenFonts);
      },
    ],
    ['bar-style', startBarStyleController],
    ['reading-width', startReadingWidthController],
    ['problem-id', startProblemIdController],
    ['problem-rows', startProblemRowsController],
    ['problem-layout', startProblemLayoutController],
    ...(location.pathname.startsWith('/profile/') ? [['profile-layout', startProfileLayoutController] as const] : []),
    [
      'contests-layout',
      () => {
        startContestsLayoutController();
      },
    ],
    ['columns', startColumnChoiceController],
    ['favourite-icon', startFavouriteIconController],
    ...(location.pathname.startsWith('/ratings')
      ? [
          ['place-pictures', startPlacePicturesController] as const,
          ['organization-cards', startOrganizationCardController] as const,
        ]
      : []),
    [
      'kept-notes',
      () => {
        storeNotesKeptForReload().catch((error: unknown) => {
          logError('kept-notes', error);
        });
      },
    ],
    ['people-search', startPalettePeopleSearch],
    ['adapters', () => startSkinAdapters(SKIN_ADAPTERS.filter(({ name }) => !off.has(adapterFlag(name))))],
    ['contrast', startContrastGuard],
    ...(import.meta.env.DEV
      ? [
          [
            'dev-bridge',
            () => {
              startDevBridge(ctx);
            },
          ] as const,
        ]
      : []),
    ['page-counts', startPageCounts],
    ['page-storage', startPageStorageTrim],
    ['sounds', () => void startSoundSettings()],
    ['hover-sounds', startHoverSounds],
    ['native-sounds', startNativeSounds],
    [
      'features',
      () => {
        startFeatures(CODEFORCES_FEATURES, new URL(location.href), off);
      },
    ],
  ];
  for (const [name, start] of parts) {
    try {
      start();
    } catch (error) {
      // One broken part must not take the others with it.
      logError(`start-${name}`, error);
    }
  }
}
