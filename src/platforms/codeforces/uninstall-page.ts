import { browser } from 'wxt/browser';

import { supportLinks } from './support-links';

/** Tells the browser which page to open once Overclock is removed. The page receives the version and nothing else. */
export function setUninstallPage({ uninstall } = supportLinks()): void {
  if (!uninstall) return;
  const url = new URL(uninstall);
  url.searchParams.set('v', browser.runtime.getManifest().version);
  void browser.runtime.setUninstallURL(url.href);
}
