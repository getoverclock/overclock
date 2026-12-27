import { browser } from 'wxt/browser';

import { getSettings, onSettingsChanged } from '@/settings/settings';

import { designSystemFile, type LoadSkinMessage, normalizeDesignSystem, SKIN_KIT_FILE } from './design-systems';
import { startLookChange } from './look-change';

/** The site's own `localStorage` keeps the last design system so it applies before extension storage answers. */
const CACHE_KEY = 'oc-ds';

let saved: string | null = null;
let preview: string | null = null;
let onSystem: (id: string) => void = () => undefined;

/**
 * Development builds only: `?oc-ds=<id>` or `#oc-ds=<id>` pins a design system for the tab, like `?oc-theme` pins
 * a theme. The lab uses the hash form, because its mirror finds a saved page by path and query.
 */
function readDevPin(): string | null {
  if (!import.meta.env.DEV) return null;
  try {
    const pinned =
      new URLSearchParams(location.search).get('oc-ds') ?? new URLSearchParams(location.hash.slice(1)).get('oc-ds');
    if (pinned) sessionStorage.setItem('oc-dev-ds', pinned);
    return sessionStorage.getItem('oc-dev-ds');
  } catch {
    return null;
  }
}

function readCache(): string | null {
  try {
    return localStorage.getItem(CACHE_KEY);
  } catch {
    return null;
  }
}

function current(): string {
  return normalizeDesignSystem(preview ?? readDevPin() ?? saved ?? readCache());
}

/**
 * Asks for the stylesheets the page lacks. The browser injects the saved system's sheets before the first paint;
 * this covers the first page after an install, a live switch and a development pin.
 */
function loadMissingSheets(id: string): void {
  const style = getComputedStyle(document.documentElement);
  const files: string[] = [];
  if (style.getPropertyValue('--oc-kit-loaded').trim() === '') files.push(SKIN_KIT_FILE);
  if (style.getPropertyValue('--oc-ds-loaded').trim() !== id) files.push(designSystemFile(id));
  if (files.length === 0) return;
  const message: LoadSkinMessage = { type: 'oc-skin-load', files };
  // Until the sheets are in, the page still has the colors it had without them.
  startLookChange(browser.runtime.sendMessage(message));
}

/**
 * Sets `data-oc-ds` on `<html>` while a palette theme is drawn, and removes it in the Classic look, so
 * the skin's stylesheets never touch it.
 */
function apply(): void {
  const root = document.documentElement;
  if (!root.hasAttribute('data-oc-theme')) {
    delete root.dataset.ocDs;
    return;
  }
  const id = current();
  if (root.dataset.ocDs !== id) {
    if (root.dataset.ocDs) startLookChange();
    root.dataset.ocDs = id;
    onSystem(id);
  }
  if (document.readyState !== 'loading') loadMissingSheets(id);
}

/**
 * Shows design system `id` on the page without saving it, for live previews in pickers. `null` ends the preview.
 */
export function previewDesignSystem(id: string | null): void {
  preview = id;
  apply();
}

/**
 * Applies the saved design system as early as possible and keeps it in sync with the theme and the settings.
 * `loadFonts` runs with the id of each system the page starts to draw, and never in the Classic look.
 */
export function startDesignSystemController(loadFonts: (id: string) => void): void {
  onSystem = loadFonts;
  apply();
  new MutationObserver(apply).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-oc-theme'],
  });
  // Injected stylesheets are in place once the document is parsed; before that the check reports them missing.
  document.addEventListener('DOMContentLoaded', apply, { once: true });
  const remember = (id: string): void => {
    saved = id;
    try {
      localStorage.setItem(CACHE_KEY, id);
    } catch {
      // The site may block storage; the design system then applies a moment later from extension storage.
    }
    apply();
  };
  void getSettings()
    .then((settings) => {
      remember(settings.designSystem);
    })
    .catch(() => undefined);
  onSettingsChanged((settings) => {
    remember(settings.designSystem);
  });
}
