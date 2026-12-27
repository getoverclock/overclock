import type { BrowserContext, Page } from 'playwright';

import { gotoLabPage } from '../browser';
import { assertOverclockRan } from '../build-check';
import { labOrigin } from '../paths';
import { watchPage } from '../settle';

/**
 * Saves settings the way another tab does, and waits until the skin of a look other than Classic is registered. Pages
 * then have their stylesheets before the first paint, as a person with a saved look has them; the theme pin of
 * `openLabPage` gets them after it.
 */
export async function saveLook(context: BrowserContext, settings: Readonly<Record<string, unknown>>): Promise<void> {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  await worker.evaluate(async (saved) => {
    const { chrome } = globalThis as unknown as {
      chrome: {
        storage: { sync: { set(items: unknown): Promise<void> } };
        scripting: { getRegisteredContentScripts(filter: { ids: string[] }): Promise<unknown[]> };
      };
    };
    await chrome.storage.sync.set({ settings: saved });
    while (
      saved.theme !== 'classic' &&
      !(await chrome.scripting.getRegisteredContentScripts({ ids: ['oc-skin'] })).length
    )
      await new Promise((done) => setTimeout(done, 20));
  }, settings);
}

/** Opens a lab page with the saved settings and no pin, and waits until it is settled. */
export async function openSavedLook(
  context: BrowserContext,
  path: string,
  prepare?: (page: Page) => Promise<void>,
): Promise<Page> {
  const page = await context.newPage();
  await prepare?.(page);
  const settler = watchPage(page);
  await gotoLabPage(page, new URL(path, labOrigin()));
  await settler.settle();
  await assertOverclockRan(page);
  return page;
}
