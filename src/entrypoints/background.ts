import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';

import { startRemoteFlags } from '@/core/availability/flags-keeper';
import { startPauseKeeper } from '@/core/availability/pause-keeper';
import { startDataPageOpener } from '@/platforms/codeforces/data-page';
import { startEditorSubmitKeeper } from '@/platforms/codeforces/editor-submit/keeper';
import { startExpiredDataCleanup } from '@/platforms/codeforces/expired-data';
import { startWindowFullScreen } from '@/platforms/codeforces/features/full-screen/window-full-screen';
import { startVerdictSignals } from '@/platforms/codeforces/features/live-verdict/background-signals';
import { answerNotificationsAllowed } from '@/platforms/codeforces/features/settings-panel/notification-permission';
import { isFlagName } from '@/platforms/codeforces/flag-names';
import { startHomeMarkLoader } from '@/platforms/codeforces/home-marks/drawing-loader';
import { startNoticesOpener } from '@/platforms/codeforces/notices-page';
import { savePackagedPictures, startPackKeeper } from '@/platforms/codeforces/pictures/pack-keeper';
import { CODEFORCES_PAGES } from '@/platforms/codeforces/site-pages';
import { startTabScriptLoader } from '@/platforms/codeforces/tab-scripts';
import { setUninstallPage } from '@/platforms/codeforces/uninstall-page';
import { startWelcomePage } from '@/platforms/codeforces/welcome-page';
import { startUsageCounts } from '@/telemetry/usage-counts';
import { startDesignSystemLoader } from '@/themes/design-system-loader';

export default defineBackground(() => {
  startPauseKeeper(startDesignSystemLoader());
  startRemoteFlags(isFlagName);
  // A reload of an unpacked build orphans the content scripts in open tabs, so reload those tabs too.
  browser.runtime.onInstalled.addListener(({ reason }) => {
    if (reason !== 'update' || 'update_url' in browser.runtime.getManifest()) return;
    browser.tabs
      .query({ url: CODEFORCES_PAGES })
      .then((tabs) => {
        // A tab closed since the query has nothing to reload.
        for (const tab of tabs) if (tab.id !== undefined) browser.tabs.reload(tab.id).catch(() => undefined);
      })
      .catch((error: unknown) => {
        console.error('[Overclock] reloading Codeforces tabs failed', error);
      });
  });
  startWelcomePage();
  if (import.meta.env.OC_PICTURES_APART) startPackKeeper();
  if (import.meta.env.OC_PICTURES_SAVED) {
    savePackagedPictures().catch((error: unknown) => {
      console.error('[Overclock] saving the pictures of the package failed', error);
    });
  }
  startVerdictSignals(CODEFORCES_PAGES);
  startExpiredDataCleanup();
  startWindowFullScreen();
  startTabScriptLoader();
  startHomeMarkLoader();
  startDataPageOpener();
  startNoticesOpener();
  answerNotificationsAllowed();
  startUsageCounts();
  setUninstallPage();
  if (import.meta.env.OC_EDITOR_SUBMIT) startEditorSubmitKeeper();
  if (import.meta.env.DEV) {
    browser.runtime.onMessage.addListener((message: { type?: string } | null) => {
      if (message?.type === 'oc-dev-reload') browser.runtime.reload();
    });
  }
});
