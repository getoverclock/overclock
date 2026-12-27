import { whenDocumentReady } from '@/core/dom/document-ready';
import type { ContentFeature } from '@/core/features/content-feature';
import { count } from '@/telemetry/count';

/**
 * Codeforces' back-to-top control is a plain div that only answers mouse clicks. This makes it a labelled button
 * that Tab reaches and Enter or Space presses.
 */
export const backToTopKeyboard: ContentFeature = {
  name: 'back-to-top-keyboard',
  topFrameOnly: true,
  matches: () => true,
  async start() {
    await whenDocumentReady();
    const button = document.querySelector<HTMLElement>('.button-up');
    if (!button) return;
    button.setAttribute('role', 'button');
    if (!button.hasAttribute('aria-label')) button.setAttribute('aria-label', 'Back to top');
    button.tabIndex = 0;
    button.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      count('key.top');
      button.click();
    });
  },
};
