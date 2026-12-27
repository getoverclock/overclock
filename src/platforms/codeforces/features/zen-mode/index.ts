import { whenDocumentReady, whenElementParsed } from '@/core/dom/document-ready';
import { shortcutKey } from '@/core/dom/keyboard';
import type { ContentFeature } from '@/core/features/content-feature';
import { isExtensionGone, letKeyWorkAlone, showReloadNotice } from '@/core/features/extension-context';
import { playSound } from '@/core/sound/sound-player';
import { emitPageEvent, onPageEvent } from '@/platforms/codeforces/page-events';
import { parseProblemRoute } from '@/platforms/codeforces/page-routes';
import {
  followSingleKeySetting,
  G_SHORTCUT_MS,
  isKeyboardOverlayOpen,
  isSingleKeyPress,
} from '@/platforms/codeforces/shortcut-keys';
import { applyZenToRoot, cacheZen, readCachedZen } from '@/platforms/codeforces/zen-state';
import { getSettings, onSettingsChanged, saveSettings, type ZenItems } from '@/settings/settings';
import { count } from '@/telemetry/count';

import { hasLeftZen, rememberLeftZen } from './left-zen';
import { createZenBar, type ZenBar } from './zen-bar';

/**
 * Zen mode on problem pages: only the statement stays, with a bar that hides while the user reads and a slim submit
 * strip. The root carries `data-oc-zen` from a local copy before the first paint, so a page load never flashes the
 * header.
 */
export const zenMode: ContentFeature = {
  name: 'zen-mode',
  topFrameOnly: true,
  matches: (url) => parseProblemRoute(url.pathname) !== null,
  async start(url) {
    const problem = parseProblemRoute(url.pathname);
    if (!problem) return;
    let items: ZenItems | null = readCachedZen();
    applyZenToRoot(items);
    let bar: ZenBar | null = null;
    let ready = false;

    /** The shift that puts the statement in the middle of the page grid of a palette look; Classic uses margins. */
    const centerColumn = (): void => {
      const root = document.documentElement;
      const content = document.querySelector('#pageContent');
      const columns = content?.parentElement;
      if (!root.hasAttribute('data-oc-zen') || !content || !columns) {
        root.style.removeProperty('--oc-zen-shift');
        return;
      }
      const applied = parseFloat(root.style.getPropertyValue('--oc-zen-shift')) || 0;
      const frame = columns.getBoundingClientRect();
      const main = (document.querySelector('.problem-statement') ?? content).getBoundingClientRect();
      const shift = Math.round(frame.left + frame.width / 2 - (main.left - applied + main.width / 2));
      if (shift !== applied) root.style.setProperty('--oc-zen-shift', `${shift}px`);
    };

    const showBar = (next: ZenItems, atLoad: boolean): void => {
      bar ??= createZenBar(problem);
      bar.show(next, atLoad);
      void hasLeftZen().then((left) => {
        if (items && !left) bar?.offerLeave();
      });
    };

    const paintToggles = (): void => {
      for (const button of document.querySelectorAll('.oc-zen-toggle'))
        button.setAttribute('aria-pressed', String(items !== null));
    };

    const show = (next: ZenItems | null, animate: boolean): void => {
      const wasOn = items !== null;
      items = next;
      cacheZen(next);
      const change = (): void => {
        applyZenToRoot(next);
        centerColumn();
        paintToggles();
      };
      const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (animate && ready && !reduceMotion && 'startViewTransition' in document) {
        document.documentElement.setAttribute('data-oc-zen-moving', '');
        const transition = document.startViewTransition(change);
        void transition.finished.finally(() => {
          document.documentElement.removeAttribute('data-oc-zen-moving');
        });
      } else change();
      if (ready && next) showBar(next, false);
      else bar?.hide();
      if (wasOn !== (next !== null)) emitPageEvent('oc-zen-toggled', { on: next !== null });
    };

    const settings = await getSettings();
    let saved: ZenItems | null = settings.zenMode ? settings.zenItems : null;
    if (JSON.stringify(saved) !== JSON.stringify(items)) show(saved, false);

    const toggle = (): void => {
      if (isExtensionGone()) {
        if (items) show(null, true);
        else showReloadNotice();
        return;
      }
      void getSettings().then((current) => {
        const next = items ? null : current.zenItems;
        saved = next;
        show(next, true);
        playSound(next ? 'zen-entered' : 'zen-exited');
        if (next) count('zen.enter');
        else void rememberLeftZen();
        void saveSettings({ zenMode: next !== null });
      });
    };
    onSettingsChanged((changed) => {
      const next = changed.zenMode ? changed.zenItems : null;
      if (JSON.stringify(next) === JSON.stringify(saved)) return;
      const toggled = (next === null) !== (saved === null);
      saved = next;
      show(next, toggled);
    });
    onPageEvent('oc-zen-request', toggle);

    letKeyWorkAlone('z');
    let chordStartedAt = 0;
    followSingleKeySetting();
    document.addEventListener('keydown', (event) => {
      if (!event.isTrusted || event.repeat || !isSingleKeyPress(event)) return;
      const key = shortcutKey(event);
      if (key === 'g') {
        chordStartedAt = Date.now();
        return;
      }
      if (key !== 'z' && key !== 'Z') return;
      if (Date.now() - chordStartedAt < G_SHORTCUT_MS) {
        chordStartedAt = 0;
        return;
      }
      if (isKeyboardOverlayOpen()) return;
      event.preventDefault();
      toggle();
    });

    void whenElementParsed('#pageContent').then(() => {
      const columns = document.querySelector('#pageContent')?.parentElement;
      if (columns) new ResizeObserver(centerColumn).observe(columns);
    });

    await whenDocumentReady();
    ready = true;
    paintToggles();
    if (items) showBar(items, true);
  },
};
