import { el } from '@/core/dom/create-element';
import { shortcutLabel } from '@/core/dom/keyboard';
import { isExtensionGone } from '@/core/features/extension-context';
import { COLUMN_ATTRIBUTE } from '@/platforms/codeforces/table-columns';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';
import { getSettings } from '@/settings/settings';

import { BAND_CLASS, INACTIVE_CLASS, listPeople } from './rank-bands';

const SEARCH_ICON = ['M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z', 'm20 20-4-4'];
const CLOSE_ICON = ['M6 6l12 12', 'M18 6 6 18'];
const EMPTY_CLASS = 'oc-list-empty';
/** Sent on the table's frame when the names or the organizations of the page are in their cells. */
export const NAMES_ARRIVED_EVENT = 'oc-ratings-names-arrived';

export const PAGE_SEARCH_FIELD = '.oc-list-search__field';

const folded = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * Shows the rows of the page that hold `query` and the title of each rank that has one of them. Returns how many people
 * are left. The "You" mark after the own handle is not part of a row's text.
 */
export function filterList(frame: Element, query: string): number {
  const table = frame.querySelector('table');
  if (!table) return 0;
  const wanted = folded(query.trim());
  let shown = 0;
  for (const { row, link, place } of listPeople(table)) {
    const texts = [...row.cells].map((cell) => {
      const column = cell.getAttribute(COLUMN_ATTRIBUTE);
      if (column === 'place') return String(place ?? '');
      // The cell shows the short name of an organization, and its tip the full one.
      if (column === 'organization') return `${cell.textContent} ${cell.title}`;
      return (column === 'who' && link ? link.textContent : cell.textContent).trim();
    });
    row.hidden = wanted !== '' && !folded(texts.join(' ')).includes(wanted);
    if (!row.hidden) shown++;
  }
  for (const band of table.querySelectorAll<HTMLElement>(`.${BAND_CLASS}`)) {
    let next = band.nextElementSibling;
    while (next instanceof HTMLTableRowElement && next.hidden) next = next.nextElementSibling;
    band.hidden = !(next instanceof HTMLTableRowElement);
  }
  // The people without a place are the end of the list, so every title after this one is theirs.
  const inactive = table.querySelector<HTMLElement>(`.${INACTIVE_CLASS}`);
  if (inactive) inactive.hidden = !table.querySelector(`.${INACTIVE_CLASS} ~ .${BAND_CLASS}:not([hidden])`);
  return shown;
}

const searches = new WeakMap<Element, () => void>();

/** Shows every row again, so a link to one of them finds it. */
export function clearPageSearch(frame: Element): void {
  searches.get(frame)?.();
}

/** The open field "Find on this page", which filters the rows of the page in view. */
export function pageSearch(frame: HTMLElement, signal: AbortSignal): HTMLElement {
  const field = el('input', {
    type: 'text',
    class: 'oc-list-search__field',
    placeholder: 'Find on this page',
    'aria-label': 'Find on this page',
    autocomplete: 'off',
    spellcheck: 'false',
  });
  const clearButton = el(
    'button',
    { type: 'button', class: 'oc-list-search__clear', 'aria-label': 'Clear the search', title: 'Clear the search' },
    lineIcon(CLOSE_ICON, 14),
  );
  clearButton.hidden = true;
  const empty = el('p', { class: EMPTY_CLASS, role: 'status' });

  const update = (): void => {
    const query = field.value.trim();
    clearButton.hidden = field.value === '';
    if (filterList(frame, query) > 0 || query === '') {
      empty.remove();
      return;
    }
    empty.textContent = `No one on this page matches "${query}".`;
    frame.append(empty);
    if (isExtensionGone()) return;
    void getSettings().then(({ palette }) => {
      if (palette && empty.isConnected && field.value.trim() === query)
        empty.textContent = `No one on this page matches "${query}". Press ${shortcutLabel('Mod-k')} to search everyone.`;
    });
  };
  const clear = (): void => {
    if (field.value === '') return;
    field.value = '';
    update();
  };
  field.addEventListener('input', update);
  field.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || field.value === '') return;
    event.preventDefault();
    event.stopPropagation();
    clear();
  });
  clearButton.addEventListener('click', () => {
    clear();
    field.focus();
  });
  frame.addEventListener(
    NAMES_ARRIVED_EVENT,
    () => {
      if (field.value.trim()) update();
    },
    { signal },
  );
  searches.set(frame, clear);
  signal.addEventListener('abort', () => {
    clear();
    searches.delete(frame);
  });
  return el('label', { class: 'oc-list-search', 'data-oc-works-alone': 'find-on-page' }, [
    lineIcon(SEARCH_ICON, 16),
    field,
    clearButton,
  ]);
}
