import { el } from '@/core/dom/create-element';
import { shortcutKeys } from '@/core/dom/keyboard';
import { byUser } from '@/core/dom/user-gesture';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';

import type { PaletteItem } from './palette-list';
import { GEAR_ICON, KINDS, parseScope, scopedQuery, type SearchKind } from './search-kinds';
import { kindCounts } from './search-results';

const ALL_ICON = ['M4 4h6.5v6.5H4z', 'M13.5 4H20v6.5h-6.5z', 'M4 13.5h6.5V20H4z', 'M13.5 13.5H20V20h-6.5z'];

/** The text of a search without its "organizations:"; empty for commands and lists, which are no search. */
function plainText(query: string): string {
  const scope = parseScope(query);
  if (scope) return scope.text;
  return /^>|^\?$|:/.test(query) ? '' : query;
}

export interface KindBar {
  readonly node: HTMLElement;
  /** Marks the kind that `query` searches, and counts what it found of each. */
  readonly update: (query: string, items: readonly PaletteItem[]) => void;
}

/** The row under the field: search everything, or one kind of thing only. The mouse way to type "organizations: ". */
export function createKindBar(type: (text: string) => void): KindBar {
  let typed = '';
  const button = (id: SearchKind | 'all', label: string, icon: readonly string[], text: () => string) => {
    const number = el('span', { class: 'oc-palette__kind-count' });
    const node = el(
      'button',
      {
        class: 'oc-palette__kind',
        type: 'button',
        tabindex: '-1',
        'data-kind': id === 'all' ? null : id,
        'aria-label': label,
        title: id === 'all' ? 'Search everything' : `Search only ${label.toLowerCase()}`,
        onclick: byUser(() => {
          type(text());
        }),
      },
      [
        el('span', { class: 'oc-palette__kind-top' }, [lineIcon(icon, 16), number]),
        el('span', { class: 'oc-palette__kind-label' }, label),
      ],
    );
    return { id, node, number };
  };
  const buttons = [
    button('all', 'All', ALL_ICON, () => plainText(typed)),
    ...KINDS.map(({ id, label, icon }) => button(id, label, icon, () => scopedQuery(id, plainText(typed)))),
  ];
  return {
    node: el(
      'div',
      { class: 'oc-palette__kinds', role: 'group', 'aria-label': 'What to search' },
      buttons.map(({ node }) => node),
    ),
    update: (query, items) => {
      typed = query;
      const isSettingList = items.some(({ isChoice, themeId }) => isChoice === true || themeId !== undefined);
      const current = parseScope(query)?.kind ?? (isSettingList ? 'settings' : 'all');
      const counts = kindCounts(items);
      for (const { id, node, number } of buttons) {
        const isCurrent = id === current;
        node.classList.toggle('is-current', isCurrent);
        node.setAttribute('aria-pressed', String(isCurrent));
        const found = id === 'all' ? undefined : counts?.get(id);
        const text = found === undefined ? '' : found > 999 ? '999+' : String(found);
        if (number.textContent !== text) number.textContent = text;
        node.classList.toggle('is-nothing', found === 0);
      }
    },
  };
}

/** The way to every setting of Overclock, always at the same place. Its words tell it from the settings of the site. */
export const gearButton = (open: () => void): HTMLElement =>
  el(
    'button',
    {
      class: 'oc-palette__gear',
      type: 'button',
      tabindex: '-1',
      title: 'Customize Overclock: themes, layout, sounds and every other setting',
      'aria-label': 'Customize Overclock',
      onclick: byUser(open),
    },
    [lineIcon(GEAR_ICON, 18), el('span', {}, 'Customize Overclock')],
  );

/** Searches to press, above the rows of an empty field: they teach what one field can find. */
export const tryRow = (texts: readonly string[], type: (text: string) => void): HTMLElement =>
  el('div', { class: 'oc-palette__try', role: 'presentation' }, [
    el('span', {}, 'Try'),
    ...texts.map((text) =>
      el(
        'button',
        {
          type: 'button',
          tabindex: '-1',
          onclick: byUser(() => {
            type(text);
          }),
        },
        text,
      ),
    ),
  ]);

/** What Enter does with a row, in one or two words. */
function enterAction(item: PaletteItem | undefined): string {
  if (!item || item.info) return 'open';
  if (item.isOn !== undefined && item.of) return item.isOn ? 'turn off' : 'turn on';
  if (item.isChoice || item.themeId) return 'keep';
  if (item.stay && item.opens) return item.choices || item.isTheme ? 'choose' : 'show';
  return item.run && !item.opens && !item.href ? 'do it' : 'open';
}

/** The keys that work now, the most useful first: what does not fit in a narrow window is left out. */
export function footHints(item: PaletteItem | undefined, canGoBack: boolean): HTMLElement[] {
  const hint = (keys: readonly string[], label: string): HTMLElement =>
    el('span', {}, [...keys.map((key) => el('kbd', { class: 'oc-kbd' }, key)), label]);
  if (item?.preview)
    return [hint(['\u2191', '\u2193'], 'preview'), hint(shortcutKeys('Enter'), 'keep'), hint(['Esc'], 'restore')];
  return [
    hint(shortcutKeys('Enter'), enterAction(item)),
    ...(canGoBack ? [hint(['Esc'], 'back')] : []),
    ...(item?.of && !canGoBack ? [hint(['\u2192'], 'only this kind')] : []),
    hint(['>'], 'commands'),
    hint(['?'], 'shortcuts'),
    ...(item?.of ? [] : [hint(['t'], 'today'), hint(['u'], 'upsolve')]),
    hint(shortcutKeys('Mod-Enter'), 'new tab'),
  ];
}
