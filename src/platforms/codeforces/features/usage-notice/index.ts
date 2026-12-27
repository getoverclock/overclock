import { browser } from 'wxt/browser';

import { whenDocumentReady } from '@/core/dom/document-ready';
import type { ContentFeature } from '@/core/features/content-feature';
import { readLiveState } from '@/platforms/codeforces/live-submissions';
import { whenIdleFor } from '@/platforms/codeforces/person-idle';
import { currentHandle } from '@/platforms/codeforces/session';
import { getSettings } from '@/settings/settings';
import { consentMode, isNoticeDue } from '@/telemetry/consent';
import { utcDay } from '@/telemetry/days';
import { isCardDue } from '@/telemetry/over-time';
import { readState, TELEMETRY_KEY, type TelemetryState } from '@/telemetry/state';

import { showConsentCard } from './consent-card';
import { showNotice } from './notice';
import { isCardPage, isQuietMoment } from './when';

/** The consent card waits until the person has touched nothing for this long. */
const IDLE_MS = 3000;

async function isJudging(): Promise<boolean> {
  return Object.values((await readLiveState()).subs).some((submission) => !submission.doneAt);
}

/**
 * The two cards about usage data. The welcome page asks first; an answer there means that nothing shows here. The first-run notice tells a person about the anonymous counts until they answer, for
 * at most 3 days, or asks first in time zones of the EU, the EEA and the UK. While `HANDLE_QUESTION_ON` is true, the
 * consent card asks much later whether the person also shares usage with their handle.
 */
export const usageNotice: ContentFeature = {
  name: 'usage-notice',
  topFrameOnly: true,
  matches: (url) => isCardPage(url.pathname),
  async start() {
    const { usageCounts } = await getSettings();
    if (usageCounts === 'off') return;
    const today = utcDay(new Date());
    const stored = await browser.storage.local.get<Record<string, Partial<TelemetryState> | undefined>>(TELEMETRY_KEY);
    const state = readState(stored[TELEMETRY_KEY], today);
    if (isNoticeDue(usageCounts, consentMode(), state, Date.now())) {
      await whenDocumentReady();
      await new Promise((resolve) => requestIdleCallback(resolve, { timeout: 2000 }));
      if (isQuietMoment()) showNotice();
      return;
    }
    if (!import.meta.env.OC_HANDLE_QUESTION) return;
    await whenDocumentReady();
    const handle = currentHandle();
    if (!isCardDue(state, usageCounts, today, handle)) return;
    await whenIdleFor(IDLE_MS);
    if (isQuietMoment() && !(await isJudging())) showConsentCard(handle);
  },
};
