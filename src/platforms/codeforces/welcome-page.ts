import { browser } from 'wxt/browser';

import { hasSavedSettings } from '@/settings/settings';

/** The page that helps a new person choose a look and the first settings (`src/entrypoints/welcome/`). */
export async function openWelcomePage(): Promise<void> {
  await browser.tabs.create({ url: browser.runtime.getURL('/welcome.html') });
}

/** Opens the page now, or in the first window that comes: an install at the start of Chrome can be done before it. */
async function openInFirstWindow(): Promise<void> {
  const windows = await browser.windows.getAll({ windowTypes: ['normal'] });
  if (windows.length > 0) {
    await openWelcomePage();
    return;
  }
  const open = (): void => {
    browser.windows.onCreated.removeListener(open);
    void openWelcomePage();
  };
  browser.windows.onCreated.addListener(open, { windowTypes: ['normal'] });
}

/**
 * Background side: opens the page once, after the first install. An update of Overclock or of Chrome and a reload of an
 * unpacked build give other reasons. Settings that Chrome sync brought from another computer mean that the person chose
 * already.
 */
export function startWelcomePage(): void {
  browser.runtime.onInstalled.addListener(({ reason }) => {
    if (reason !== 'install') return;
    hasSavedSettings()
      .then((isKnownPerson) => (isKnownPerson ? undefined : openInFirstWindow()))
      .catch((error: unknown) => {
        console.error('[Overclock] opening the welcome page failed', error);
      });
  });
}
