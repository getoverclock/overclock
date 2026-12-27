import { browser } from 'wxt/browser';

import { readAvailability } from '@/core/availability/availability';
import { SKIN_FLAG } from '@/core/availability/remote-flags';
import { getSettings, onSettingsChanged, type Settings } from '@/settings/settings';

import { barStyleFile } from './bar-styles';
import { designSystemFile, type LoadSkinMessage, normalizeDesignSystem, SKIN_KIT_FILE } from './design-systems';

const SCRIPT_ID = 'oc-skin';

/** Classic and a stopped Overclock draw without the skin, so no skin stylesheet is registered for them. */
async function usesSkin(settings: Settings): Promise<boolean> {
  const { isStopped, off } = await readAvailability();
  return settings.theme !== 'classic' && !isStopped && !off.has(SKIN_FLAG);
}

/** The sheets of the saved look in cascade order: the kit, the design system and the top bar style. */
function skinFiles(settings: Settings): string[] {
  const bar = barStyleFile(settings.topBar.style);
  return [SKIN_KIT_FILE, designSystemFile(normalizeDesignSystem(settings.designSystem)), ...(bar ? [bar] : [])];
}

/**
 * Registers the kit, the saved design system and the saved top bar style as content script stylesheets, so the
 * browser injects exactly those files before the first paint of every Codeforces page, and no other system's or
 * style's rules reach the page.
 */
async function registerSkin(settings: Settings): Promise<void> {
  // Without dynamic registration every page asks for its sheets with an `oc-skin-load` message instead.
  if (typeof browser.scripting.registerContentScripts !== 'function') return;
  // Every content script's pages, so neither the order of the manifest entries nor their file names matter.
  const matches = [
    ...new Set(browser.runtime.getManifest().content_scripts?.flatMap((script) => script.matches ?? [])),
  ];
  const registered = await browser.scripting.getRegisteredContentScripts({ ids: [SCRIPT_ID] });
  if (!(await usesSkin(settings)) || matches.length === 0) {
    if (registered.length > 0) await browser.scripting.unregisterContentScripts({ ids: [SCRIPT_ID] });
    return;
  }
  const css = skinFiles(settings);
  if (registered.length > 0) {
    await browser.scripting.updateContentScripts([{ id: SCRIPT_ID, css, matches }]);
  } else {
    await browser.scripting.registerContentScripts([{ id: SCRIPT_ID, css, matches, runAt: 'document_start' }]);
  }
}

/**
 * Keeps the registered skin stylesheets in step with the settings, and serves tabs that ask for a sheet now. Returns the
 * function that registers or removes them again, for a change that is not in the settings.
 */
export function startDesignSystemLoader(): () => Promise<void> {
  // Each registration reads the registered scripts before it writes them, so two at once both see none registered.
  let registrations = Promise.resolve();
  const sync = (settings?: Settings): Promise<void> => {
    registrations = registrations
      .then(async () => registerSkin(settings ?? (await getSettings())))
      .catch((error: unknown) => {
        console.error('[Overclock] skin registration failed', error);
      });
    return registrations;
  };
  browser.runtime.onInstalled.addListener(() => void sync());
  browser.runtime.onStartup.addListener(() => void sync());
  onSettingsChanged((settings) => void sync(settings));
  browser.runtime.onMessage.addListener(
    (message: Partial<LoadSkinMessage> | null, sender, sendResponse: () => void) => {
      const tabId = sender.tab?.id;
      if (message?.type !== 'oc-skin-load' || tabId === undefined || !Array.isArray(message.files)) return undefined;
      const files = (message.files as readonly unknown[]).filter(
        (file): file is string => typeof file === 'string' && /^skin\/[a-z0-9-]+\.css$/.test(file),
      );
      if (files.length === 0) return undefined;
      // The answer tells the page that its sheets are in. A tab closed since it asked has nothing to style.
      browser.scripting.insertCSS({ target: { tabId }, files }).then(sendResponse, () => {
        sendResponse();
      });
      return true;
    },
  );
  return sync;
}
