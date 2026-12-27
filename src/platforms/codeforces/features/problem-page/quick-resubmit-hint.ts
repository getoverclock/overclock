import { browser } from 'wxt/browser';

import { el } from '@/core/dom/create-element';
import { readStoredAbility } from '@/platforms/codeforces/analytics/skill-model';
import { isSentBy, type LiveSubmission } from '@/platforms/codeforces/live-submissions';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import { verdictStopsOnOneTest } from '@/platforms/codeforces/verdicts';

/** A resubmit within this time of a rejection counts as quick. */
const QUICK_RESUBMIT_MS = 120_000;

/**
 * A hint next to the submit button for two minutes after a rejection of this problem: quick resubmits pass less
 * often, with the user's own rate when the profile panel measured it. Also sets the submit button's tooltip.
 */
export function quickResubmitHint(problemKey: string, handle: string, submitButton: HTMLElement): HTMLElement {
  const hint = el('span', { class: 'oc-quick-hint', hidden: true });
  const usualTitle = submitButton.title;

  async function update(): Promise<void> {
    const stored = await browser.storage.local.get<Record<string, LiveSubmission | undefined>>(STORAGE_KEYS.lastFail);
    const lastFail = stored[STORAGE_KEYS.lastFail];
    // The samples find no compilation error, and a skipped submission says nothing about the code.
    const isRejectedOnTest =
      lastFail?.key === problemKey && isSentBy(lastFail, handle) && verdictStopsOnOneTest(lastFail.verdict);
    const failedAt = isRejectedOnTest ? lastFail.doneAt : undefined;
    if (!failedAt || Date.now() - failedAt >= QUICK_RESUBMIT_MS) {
      hint.hidden = true;
      submitButton.title = usualTitle;
      return;
    }
    const ability = await readStoredAbility(handle);
    const quickRate = ability?.resubmitQuick;
    const text = quickRate
      ? `Your quick resubmits pass ${Math.round(100 * quickRate)}%`
      : 'Quick resubmits pass less often';
    hint.replaceChildren(el('span', { class: 'oc-bar-words' }, `${text}. `), 'Run the samples first.');
    hint.hidden = false;
    submitButton.title = `${text}. Waiting a few minutes and testing passes more.\n${usualTitle}`;
    setTimeout(
      () => {
        void update();
      },
      Math.max(1000, QUICK_RESUBMIT_MS - (Date.now() - failedAt) + 500),
    );
  }

  void update();
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[STORAGE_KEYS.lastFail]) void update();
  });
  return hint;
}
