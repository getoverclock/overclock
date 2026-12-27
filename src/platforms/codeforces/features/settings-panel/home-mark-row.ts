import { browser } from 'wxt/browser';

import { el } from '@/core/dom/create-element';
import { formForHeight, LIST_MESSAGE } from '@/platforms/codeforces/home-marks/drawing';
import { emitPageEvent } from '@/platforms/codeforces/page-events';
import { TOP_BAR_ROWS } from '@/platforms/codeforces/settings-ui/top-bar-names';
import { loadTabScript } from '@/platforms/codeforces/tab-scripts';
import { findBarStyle, type TopBarSettings } from '@/themes/bar-styles';
import { findHomeMark, marksInPicker } from '@/themes/home-marks';

import { emptyChoices } from './home-mark-colors';
import type { HomeMarkPicker, HomeMarkPickerHost } from './home-mark-picker';

export interface HomeMarkRow {
  readonly element: HTMLElement;
  /** Loads the picker into the row, once. Classic has no row, so it loads nothing. */
  readonly fill: () => void;
  readonly update: (topBar: TopBarSettings) => void;
  readonly close: () => void;
}

/** A tile without its mark, as large as the real one, for the moment before the picker is there. */
function emptyTile(name: string): HTMLElement {
  return el('span', { class: 'oc-home-mark-tile' }, [
    el('span', { class: 'oc-home-mark-tile__bar' }),
    el('span', { class: 'oc-home-mark-tile__name' }, name),
  ]);
}

/**
 * The row "Home logo" of the Top bar group: every mark in one grid. The code of the picker and the drawings load after
 * the panel is on the page, so no page waits for them; until then empty tiles hold their places. One row serves the panel while it is open: the panel draws its other rows anew after each choice, and
 * the picker keeps its focus and its preview.
 */
export function homeMarkRow(topBar: TopBarSettings, save: HomeMarkPickerHost['save']): HomeMarkRow {
  let current = topBar;
  let picker: HomeMarkPicker | null = null;
  const hint = el('small', { class: 'oc-home-mark-setting__hint' });
  const describe = (tried: string | null = null): void => {
    hint.textContent = tried ?? 'The link home at the left end of the bar.';
  };

  const region = el('div', { class: 'oc-home-mark-region' }, [
    el(
      'div',
      { class: 'oc-home-mark-grid' },
      marksInPicker(findHomeMark(current.homeMark), new Set()).map(({ name }) => emptyTile(name)),
    ),
    emptyChoices(findHomeMark(current.homeMark)),
  ]);

  const load = async (): Promise<void> => {
    if (!window.ocOpenHomeMarkPicker) await loadTabScript('home-mark-picker');
    if (!window.ocOpenHomeMarkPicker) throw new Error('The picker of the home mark did not load');
    picker = window.ocOpenHomeMarkPicker({
      topBar: current,
      readForms: async (marks) => {
        const forms = await browser.runtime.sendMessage<
          { type: string; marks: readonly string[] },
          Awaited<ReturnType<HomeMarkPickerHost['readForms']>> | null
        >({ type: LIST_MESSAGE, marks });
        if (!forms) throw new Error('The home marks did not load');
        return forms;
      },
      form: formForHeight(findBarStyle(current.style).height),
      save,
      tryMark: (drawing) => {
        emitPageEvent('oc-try-home-mark', drawing);
      },
      describeTried: describe,
    });
    region.replaceChildren(picker.element);
  };
  let isLoading = false;
  describe();

  return {
    element: el('div', { class: 'oc-settings__row oc-settings__row--data oc-home-mark-setting' }, [
      el('span', {}, [el('span', { class: 'oc-settings__text' }, TOP_BAR_ROWS.homeLogo), hint]),
      region,
    ]),
    fill() {
      if (isLoading) return;
      isLoading = true;
      load().catch((error: unknown) => {
        console.error('[Overclock] the home marks did not load', error);
        region.textContent = 'The logos could not be read. Reload the page and try again.';
      });
    },
    update(next) {
      current = next;
      picker?.update(next);
    },
    close() {
      picker?.close();
    },
  };
}
