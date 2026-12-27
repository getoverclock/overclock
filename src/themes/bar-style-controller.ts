import { browser } from 'wxt/browser';

import { getSettings, onSettingsChanged } from '@/settings/settings';

import {
  BAR_STYLES,
  barAttributes,
  barLoadedProperty,
  barStyleFile,
  DEFAULT_TOP_BAR,
  isDefaultTopBar,
  normalizeTopBar,
  type TopBarSettings,
} from './bar-styles';
import type { LoadSkinMessage } from './design-systems';

/** The site's own `localStorage` keeps a choice other than the default, so it applies before the first paint. */
const CACHE_KEY = 'oc-bar-style';

/** Under this height a page opens with its rows closer together. The width it also needs is in kit/topbar-modes.css. */
const CLOSE_ROWS_UNDER_PX = 880;

/**
 * Decided once, when the page opens: Chrome does not hold the text under a reader while the window is resized, so rows
 * that followed the height would move the text as full screen starts. 0 is a tab without a window yet.
 */
let opensWithCloseRows = false;

const listeners = new Set<() => void>();
let saved: TopBarSettings | null = null;

/**
 * Development builds only: `#oc-bar=dock,labels=icons,sticky=never` pins a style and its options for the tab, like
 * `#oc-ds` pins a design system.
 */
function readDevPin(): TopBarSettings | null {
  if (!import.meta.env.DEV) return null;
  try {
    const pinned = new URLSearchParams(location.hash.slice(1)).get('oc-bar');
    if (pinned) sessionStorage.setItem('oc-dev-bar', pinned);
    const pin = sessionStorage.getItem('oc-dev-bar');
    if (!pin) return null;
    const [style, ...options] = pin.split(',');
    const values = new Map(options.map((option) => option.split('=', 2) as [string, string]));
    return normalizeTopBar({ ...Object.fromEntries(values), style });
  } catch {
    return null;
  }
}

function readCache(): TopBarSettings {
  try {
    return normalizeTopBar(JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null'));
  } catch {
    return DEFAULT_TOP_BAR;
  }
}

function writeCache(topBar: TopBarSettings): void {
  try {
    if (!isDefaultTopBar(topBar)) localStorage.setItem(CACHE_KEY, JSON.stringify(topBar));
    else if (localStorage.getItem(CACHE_KEY) !== null) localStorage.removeItem(CACHE_KEY);
  } catch {
    // The site may block storage; the style then applies a moment later from extension storage.
  }
}

/** Asks the service worker for the stylesheets of `ids` that the page does not have yet. */
export function loadBarStyleSheets(ids: readonly string[] = BAR_STYLES.map((style) => style.id)): void {
  const files = ids.flatMap((id) => {
    const file = barStyleFile(id);
    if (!file) return [];
    const loaded = getComputedStyle(document.documentElement).getPropertyValue(barLoadedProperty(id));
    return loaded.trim() === '' ? [file] : [];
  });
  if (files.length === 0) return;
  const message: LoadSkinMessage = { type: 'oc-skin-load', files };
  void browser.runtime.sendMessage(message).catch(() => undefined);
}

/** Puts the choice on `<html>` while a palette theme is drawn, and takes it off in Classic. */
function apply(): void {
  const root = document.documentElement;
  const drawn = root.hasAttribute('data-oc-ds');
  const topBar = readDevPin() ?? saved ?? readCache();
  root.toggleAttribute('data-oc-close-rows', drawn && opensWithCloseRows);
  let changed = false;
  for (const [name, wanted] of Object.entries(barAttributes(topBar))) {
    const value = drawn ? wanted : null;
    if (root.getAttribute(name) === value) continue;
    if (value === null) root.removeAttribute(name);
    else root.setAttribute(name, value);
    changed = true;
  }
  if (drawn && document.readyState !== 'loading') loadBarStyleSheets([topBar.style]);
  if (changed) for (const listener of listeners) listener();
}

/** Calls `listener` after the style or an option on `<html>` changed. */
export function onBarStyleApplied(listener: () => void): void {
  listeners.add(listener);
}

/**
 * Applies the saved top bar style as early as possible and keeps it in step with the look and the settings. Runs after
 * the design system controller, whose attribute says whether Overclock's bar is drawn at all.
 */
export function startBarStyleController(): void {
  opensWithCloseRows = innerHeight > 0 && innerHeight < CLOSE_ROWS_UNDER_PX;
  apply();
  new MutationObserver(apply).observe(document.documentElement, { attributes: true, attributeFilter: ['data-oc-ds'] });
  // The browser injects the saved style's sheet before the first paint; before the page is parsed it reads as missing.
  document.addEventListener('DOMContentLoaded', apply, { once: true });
  const remember = ({ topBar }: { topBar: TopBarSettings }): void => {
    saved = topBar;
    writeCache(topBar);
    apply();
  };
  void getSettings()
    .then(remember)
    .catch(() => undefined);
  onSettingsChanged(remember);
}
