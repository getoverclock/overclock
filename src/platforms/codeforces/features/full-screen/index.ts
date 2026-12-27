import { browser } from 'wxt/browser';

import { el } from '@/core/dom/create-element';
import { IS_MAC, shortcutKey } from '@/core/dom/keyboard';
import type { ContentFeature } from '@/core/features/content-feature';
import { isExtensionGone } from '@/core/features/extension-context';
import { updateStoredValue } from '@/core/storage/stored-value';
import { onPageEvent } from '@/platforms/codeforces/page-events';
import {
  areSingleKeysOn,
  focusedElement,
  followSingleKeySetting,
  G_SHORTCUT_MS,
  isKeyboardOverlayOpen,
  isSingleKeyPress,
  isTypingField,
} from '@/platforms/codeforces/shortcut-keys';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import { count } from '@/telemetry/count';

import { type FullScreenHints, isFullScreenKey, NO_FULL_SCREEN_HINTS, shouldShowZenHint } from './full-screen-rules';
import type { FullScreenAnswer, FullScreenMessage } from './window-full-screen';

const PILL_MS = 4000;
const MAC_NOTE_MS = 9000;
const PILL_FADE_MS = 400;

const fullScreenQuery = matchMedia('(display-mode: fullscreen)');

async function readHints(): Promise<FullScreenHints> {
  const key = STORAGE_KEYS.fullScreenHints;
  const stored = (await browser.storage.local.get<Record<string, FullScreenHints | undefined>>(key))[key];
  return { ...NO_FULL_SCREEN_HINTS, ...stored };
}

async function saveHints(patch: Partial<FullScreenHints>): Promise<void> {
  if (isExtensionGone()) return;
  await updateStoredValue<FullScreenHints>(STORAGE_KEYS.fullScreenHints, (stored) => ({
    ...NO_FULL_SCREEN_HINTS,
    ...stored,
    ...patch,
  }));
}

const keyCap = (): HTMLElement => el('kbd', { class: 'oc-kbd' }, 'F');

/** Shows a pill for `ms`, then fades it out. Only one pill of each place shows at a time. */
function showPill(pill: HTMLElement, ms: number): void {
  const place = pill.dataset.ocPlace ?? '';
  document.querySelector(`.oc-fs-pill[data-oc-place="${place}"]`)?.remove();
  document.body.append(pill);
  requestAnimationFrame(() => {
    pill.setAttribute('data-oc-shown', '');
  });
  setTimeout(() => {
    pill.removeAttribute('data-oc-shown');
    setTimeout(() => {
      pill.remove();
    }, PILL_FADE_MS);
  }, ms);
}

async function toggleWindowFullScreen(): Promise<void> {
  if (isExtensionGone()) return;
  const message: FullScreenMessage = { type: 'oc-full-screen', toggle: true };
  const answer = await browser.runtime.sendMessage<FullScreenMessage, FullScreenAnswer | undefined>(message);
  if (answer?.fullScreen) count('fullscreen.enter');
  const hints = await readHints();
  const showMacNote = answer?.fullScreen === true && IS_MAC && !hints.macNoteShown;
  await saveHints({ usedKey: true, macNoteShown: hints.macNoteShown || showMacNote });
  if (!showMacNote) return;
  showPill(
    el('div', { class: 'oc oc-fs-pill', 'data-oc-place': 'bottom', role: 'status' }, [
      areSingleKeysOn()
        ? el('div', { class: 'oc-fs-pill__line' }, ['Press ', keyCap(), ' again to leave full screen'])
        : null,
      el(
        'div',
        { class: 'oc-fs-pill__note' },
        'Chrome keeps its toolbar in full screen while View > Always Show Toolbar in Full Screen is checked. Uncheck it there to hide the toolbar.',
      ),
    ]),
    MAC_NOTE_MS,
  );
}

function showExitPill(): void {
  if (document.querySelector('.oc-fs-pill[data-oc-hint="exit"][data-oc-shown]')) return;
  showPill(
    el('div', { class: 'oc oc-fs-pill', 'data-oc-place': 'bottom', 'data-oc-hint': 'exit', role: 'status' }, [
      el(
        'button',
        {
          type: 'button',
          class: 'oc-button oc-button--sm',
          onclick: () => {
            void toggleWindowFullScreen();
          },
        },
        'Exit full screen',
      ),
      areSingleKeysOn() ? el('span', { class: 'oc-fs-pill__line' }, ['or press ', keyCap()]) : null,
    ]),
    PILL_MS,
  );
}

const removeZenHint = (): void => {
  document.querySelector('.oc-fs-pill[data-oc-hint="zen"]')?.remove();
};

async function showZenHint(isZenOn: () => boolean): Promise<void> {
  const hints = await readHints();
  if (!isZenOn() || !shouldShowZenHint(hints, fullScreenQuery.matches, areSingleKeysOn())) return;
  void saveHints({ zenHints: hints.zenHints + 1 });
  showPill(
    el('div', { class: 'oc oc-fs-pill', 'data-oc-place': 'bottom', 'data-oc-hint': 'zen', role: 'status' }, [
      el('span', { class: 'oc-fs-pill__line' }, ['Press ', keyCap(), ' for full screen']),
    ]),
    PILL_MS,
  );
}

/**
 * F switches the browser window's full screen on every page. Entering Zen shows a short hint; in full screen Esc
 * shows how to leave. Nothing shows at the top edge, because the pointer goes there for the tabs of the site.
 */
export const fullScreen: ContentFeature = {
  name: 'full-screen',
  topFrameOnly: true,
  matches: () => true,
  start() {
    let lastG = 0;
    let zenOn = false;
    followSingleKeySetting();
    document.addEventListener('keydown', (event) => {
      const key = shortcutKey(event);
      const singleKey = isSingleKeyPress(event);
      const secondKeyOfShortcut = Date.now() - lastG < G_SHORTCUT_MS;
      lastG = key === 'g' && singleKey ? Date.now() : 0;
      if (event.key === 'Escape') {
        const free = !event.defaultPrevented && !isTypingField(focusedElement()) && !isKeyboardOverlayOpen();
        if (free && fullScreenQuery.matches) showExitPill();
        return;
      }
      if (key !== 'f' && key !== 'F') return;
      const press = {
        key,
        singleKey,
        overlayOpen: isKeyboardOverlayOpen(),
        secondKeyOfShortcut,
        handled: event.defaultPrevented,
      };
      if (!isFullScreenKey(press)) return;
      event.preventDefault();
      void toggleWindowFullScreen();
    });
    onPageEvent('oc-toggle-full-screen', () => {
      void toggleWindowFullScreen();
    });
    onPageEvent('oc-zen-toggled', ({ on }) => {
      zenOn = on;
      if (on) void showZenHint(() => zenOn);
      else removeZenHint();
    });
    fullScreenQuery.addEventListener('change', removeZenHint);
  },
};
