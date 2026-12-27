import { flagsOnPage } from '@/core/availability/page-start';
import { featureFlag } from '@/core/availability/remote-flags';
import { el } from '@/core/dom/create-element';
import { whenDocumentReady } from '@/core/dom/document-ready';
import { shortcutKey, shortcutLabel } from '@/core/dom/keyboard';
import { byUser } from '@/core/dom/user-gesture';
import type { ContentFeature } from '@/core/features/content-feature';
import { profilePath } from '@/platforms/codeforces/components/user-handle/user-handle';
import { isContestRunningOnPage } from '@/platforms/codeforces/contest-clock';
import { emitPageEvent, onPageEvent } from '@/platforms/codeforces/page-events';
import { PROBLEM_LAYOUT_KEY, toggleProblemLayout } from '@/platforms/codeforces/problem-layout';
import { READING_WIDTH_KEY, switchReadingWidthWithNotice } from '@/platforms/codeforces/reading-width';
import { currentHandle } from '@/platforms/codeforces/session';
import {
  followSingleKeySetting,
  G_SHORTCUT_MS,
  isKeyboardOverlayOpen,
  isSingleKeyPress,
} from '@/platforms/codeforces/shortcut-keys';
import { showMessageToast } from '@/platforms/codeforces/ui/toast-stack';
import { getSettings, onSettingsChanged } from '@/settings/settings';

import { nextContestHref } from './next-contest';
import { editorialHref, stepProblem } from './page-navigation';
import { type CommandPalette, createCommandPalette } from './palette';
import { type PageContext, parsePageContext } from './palette-query';

/** What the key after "g" does on `page`: the address it opens, the action it runs, or null when it means nothing here. */
/** An answer of the cache comes within a few ms, and a message for it would only flash. */
const SHOW_LOOKING_AFTER_MS = 100;
const NEXT_CONTEST_WAIT_MS = 2500;

/** Opens the next contest, or the list of contests when Codeforces does not name one soon. */
export async function openNextContest(palette: CommandPalette): Promise<void> {
  const message = setTimeout(() => {
    showMessageToast('Looking for the next contest\u2026');
  }, SHOW_LOOKING_AFTER_MS);
  const waited = new Promise<null>((resolve) => {
    setTimeout(resolve, NEXT_CONTEST_WAIT_MS, null);
  });
  const contest = await Promise.race([palette.nextContest(), waited]);
  clearTimeout(message);
  location.href = contest ? nextContestHref(contest) : '/contests';
}

function targetAfterG(key: string, page: PageContext, palette: CommandPalette): string | (() => void) | null {
  const handle = currentHandle();
  const everywhere: Partial<Record<string, string | (() => void) | null>> = {
    p: '/problemset',
    o: '/contests',
    u: handle ? profilePath(handle) : null,
    r: flagsOnPage().has(featureFlag('practice-view'))
      ? null
      : () => {
          emitPageEvent('oc-open-practice');
        },
    n: () => {
      void openNextContest(palette);
    },
  };
  if (page.kind === 'other') return everywhere[key] ?? null;
  const inContest: Partial<Record<string, string | null>> = {
    e: editorialHref(),
    s: `${page.base}/standings`,
    f: `${page.base}/standings/friends/true`,
    m: `${page.base}/my`,
    c: page.base,
    a: page.kind === 'problem' && !isContestRunningOnPage() ? `${page.base}/status/${page.idx}` : null,
  };
  return inContest[key] ?? everywhere[key] ?? null;
}

/**
 * The key map of every page. Every pair after "g" is here, whichever feature it opens, so two features cannot take the
 * same one. Only the keys that open the palette need `opensPalette`, the setting "Command palette".
 */
function listenForShortcuts(page: PageContext, palette: CommandPalette, opensPalette: () => boolean): void {
  followSingleKeySetting();
  let pendingG = 0;
  document.addEventListener(
    'keydown',
    byUser((event) => {
      const key = shortcutKey(event);
      if (opensPalette() && (event.metaKey || event.ctrlKey) && !event.shiftKey && key.toLowerCase() === 'k') {
        // In a note with words selected, or the caret on a link, the key makes or edits the link.
        if (event.target instanceof Element && event.target.closest('[data-oc-link-key]')) return;
        event.preventDefault();
        palette.toggle();
        return;
      }
      if (
        !isSingleKeyPress(event) ||
        palette.isOpen() ||
        isKeyboardOverlayOpen(document.querySelector('.oc-sheet[data-oc-sheet]'))
      ) {
        return;
      }
      if (opensPalette() && key === '/') {
        event.preventDefault();
        palette.toggle();
        return;
      }
      if (opensPalette() && key === '?') {
        event.preventDefault();
        void palette.show('?');
        return;
      }
      if (pendingG && Date.now() - pendingG < G_SHORTCUT_MS) {
        pendingG = key === 'g' ? Date.now() : 0;
        const target = targetAfterG(key, page, palette);
        if (!target) return;
        event.preventDefault();
        if (typeof target === 'string') location.href = target;
        else target();
        return;
      }
      if (key === 'g') {
        pendingG = Date.now();
        return;
      }
      if (key === READING_WIDTH_KEY && document.documentElement.hasAttribute('data-oc-ds')) {
        event.preventDefault();
        switchReadingWidthWithNotice();
        return;
      }
      if (
        page.kind === 'problem' &&
        key === PROBLEM_LAYOUT_KEY &&
        document.documentElement.hasAttribute('data-oc-ds')
      ) {
        event.preventDefault();
        toggleProblemLayout();
        return;
      }
      if (page.kind === 'problem' && (key === ']' || key === '[')) {
        event.preventDefault();
        void stepProblem(page, key === ']' ? 1 : -1);
      }
      if (page.kind === 'problem' && key === 's') {
        if (!emitPageEvent('oc-focus-editor')) event.preventDefault();
      }
    }),
    true,
  );
}

function addHeaderButton(palette: CommandPalette): HTMLElement {
  const searchForm = document.querySelector('.menu-list-container form[action="/search"]');
  const button = el(
    'button',
    {
      type: 'button',
      class: 'oc oc-k-btn',
      title: 'Search problems, contests, people and commands',
      onclick: byUser((event) => {
        event.preventDefault();
        palette.toggle();
      }),
    },
    [el('span', {}, 'Jump to…'), el('kbd', { class: 'oc-kbd' }, shortcutLabel('Mod-k'))],
  );
  if (searchForm) {
    searchForm.prepend(button);
    searchForm.closest('.menu-list-container')?.setAttribute('data-oc-menu-enhanced', '');
    searchForm.closest('.roundbox.menu-box')?.setAttribute('data-oc-menu-enhanced', '');
  }
  const field = searchForm?.querySelector('input.search');
  const container = searchForm?.closest('.menu-list-container');
  if (!field || !container) return button;
  // Classic lays the button over the menu (every-look.css), left of the search field, measured only after layout.
  const placeLeftOfSearchField = (): void => {
    if (document.documentElement.hasAttribute('data-oc-ds')) return;
    const frame = button.offsetParent;
    if (!frame) return;
    const gap = frame.getBoundingClientRect().right - field.getBoundingClientRect().left + 8;
    button.style.right = `${String(Math.round(gap))}px`;
  };
  const watch = new ResizeObserver(placeLeftOfSearchField);
  watch.observe(container);
  watch.observe(field);
  return button;
}

/** The Ctrl K palette (jump to problems, contests and people, filter problems, run commands) and the keys of every page. */
export const commandPalette: ContentFeature = {
  name: 'command-palette',
  topFrameOnly: true,
  matches: () => true,
  start: async (url) => {
    let opensPalette = (await getSettings()).palette;
    const page = parsePageContext(url.pathname);
    const palette = createCommandPalette(page);
    listenForShortcuts(page, palette, () => opensPalette);
    onPageEvent('oc-toggle-palette', () => {
      if (opensPalette) palette.toggle();
    });
    let button: HTMLElement | null = null;
    // The bar shows Jump to while the setting is on and follows it live, so the palette and its button do too.
    const followSetting = (): void => {
      if (opensPalette) button ??= addHeaderButton(palette);
      if (button) button.style.display = opensPalette ? '' : 'none';
    };
    void whenDocumentReady().then(() => {
      followSetting();
      onSettingsChanged((settings) => {
        opensPalette = settings.palette;
        followSetting();
      });
    });
  },
};
