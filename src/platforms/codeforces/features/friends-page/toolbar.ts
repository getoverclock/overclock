import { el } from '@/core/dom/create-element';
import { shortcutKey } from '@/core/dom/keyboard';
import { byUser } from '@/core/dom/user-gesture';
import { followSingleKeySetting, isKeyboardOverlayOpen, isSingleKeyPress } from '@/platforms/codeforces/shortcut-keys';
import { attachBarMenu } from '@/platforms/codeforces/ui/bar-menu';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';
import type { Settings } from '@/settings/settings';

import { choiceMark, type MarkName } from './marks';
import type { Grouping, Sorting } from './model';

/** What the person chose for this page, as it is saved. */
export type Choices = Pick<
  Settings,
  'friendsView' | 'friendsGroup' | 'friendsSort' | 'friendsSortReversed' | 'friendsPictures'
>;

export const GROUPINGS: readonly (readonly [Grouping, string])[] = [
  ['none', 'None'],
  ['institute', 'Organization'],
  ['rank', 'Rank'],
  ['country', 'Country'],
];
export const SORTINGS: readonly (readonly [Sorting, string])[] = [
  ['site', 'Codeforces order'],
  ['rating', 'Rating'],
  ['handle', 'Handle'],
  ['name', 'Name'],
  ['seen', 'Last seen'],
];
const VIEWS: readonly (readonly [Choices['friendsView'], string])[] = [
  ['grid', 'Grid'],
  ['list', 'List'],
];

const SEARCH_ICON = ['M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z', 'm16.5 16.5 4.5 4.5'];
const CHEVRON = ['m6 9 6 6 6-6'];
const TICK = ['m5 12.5 4.5 4.5L19 7.5'];
const UP = ['M12 19V5', 'm6 11 6-6 6 6'];
/** A list this short is read at a glance. */
const MIN_FRIENDS_FOR_FIND = 8;

export interface ToolbarState {
  readonly total: number;
  /** The friends that match Find; equal to `total` without a search. */
  readonly matching: number;
  /** What failed, in words, next to a Retry button. */
  readonly trouble: string | null;
  /** New data would change the order or the groups. */
  readonly isOrderOld: boolean;
}

export interface ToolbarActions {
  readonly choose: (change: Partial<Choices>) => void;
  readonly find: (query: string) => void;
  readonly retry: () => void;
  readonly updateOrder: () => void;
}

export interface Toolbar {
  readonly element: HTMLElement;
  readonly paintChoices: (choices: Choices) => void;
  readonly paintState: (state: ToolbarState) => void;
}

interface ChoiceMenu {
  readonly parts: readonly HTMLElement[];
  readonly paint: (value: string, isReversed?: boolean) => void;
}

/** A button that names the current choice and shows its mark, with a menu of every choice. */
function choiceMenu<T extends Grouping | Sorting>(
  name: string,
  options: readonly (readonly [T, string])[],
  onChoose: (value: T) => void,
): ChoiceMenu {
  const button = el('button', { class: 'oc-friends-choice', type: 'button' });
  let current = '';
  const menu = attachMenu(button, (close) =>
    options.map(([value, label]) =>
      el(
        'button',
        {
          class: 'oc-barmenu__item',
          type: 'button',
          role: 'menuitem',
          'aria-current': value === current ? 'true' : null,
          onclick: byUser(() => {
            close();
            onChoose(value);
          }),
        },
        [
          choiceMark(value),
          el('span', { class: 'oc-friends-menu__label' }, label),
          value === current && el('span', { class: 'oc-friends-menu__tick' }, lineIcon(TICK, 14)),
        ],
      ),
    ),
  );
  menu.setAttribute('aria-label', `${name} by`);
  return {
    parts: [button, menu],
    paint(value, isReversed = false) {
      current = value;
      const [mark, label] = options.find(([option]) => option === value) ?? [];
      if (!mark || !label) return;
      button.setAttribute('aria-label', `${name} by ${label}${isReversed ? ', reversed' : ''}`);
      button.replaceChildren(
        choiceMark(mark satisfies MarkName),
        el('span', { class: 'oc-friends-choice__name' }, name),
        el('span', { class: 'oc-friends-choice__value' }, label),
        ...(isReversed ? [el('span', { class: 'oc-friends-choice__way', title: 'Reversed' }, lineIcon(UP, 12))] : []),
        chevron(),
      );
    },
  };
}

function chevron(): SVGSVGElement {
  const icon = lineIcon(CHEVRON, 12);
  icon.classList.add('oc-friends-choice__chevron');
  return icon;
}

function attachMenu(button: HTMLButtonElement, rows: (close: () => void) => readonly Node[]): HTMLElement {
  // The menu is put after its button, which needs a parent for that.
  el('div', null, button);
  const menu = attachBarMenu(button, rows, 'end');
  menu.classList.add('oc-friends-menu');
  menu.addEventListener('toggle', (event) => {
    if (event.newState === 'open') menu.querySelector<HTMLElement>('[aria-current]')?.focus({ preventScroll: true });
  });
  return menu;
}

function findField(onFind: (query: string) => void, signal: AbortSignal): HTMLElement {
  const input = el('input', {
    class: 'oc-friends-find__input',
    type: 'text',
    placeholder: 'Find a friend',
    'aria-label': 'Find a friend by handle, name, organization or country',
    autocomplete: 'off',
    spellcheck: 'false',
    enterkeyhint: 'search',
    oninput: () => {
      onFind(input.value);
    },
    onkeydown: (event) => {
      if (event.key !== 'Escape' || input.value === '') return;
      event.preventDefault();
      input.value = '';
      onFind('');
    },
  });
  const field = el('label', { class: 'oc-friends-find' }, [
    lineIcon(SEARCH_ICON, 16),
    input,
    el('kbd', { class: 'oc-kbd', 'aria-hidden': 'true' }, '/'),
  ]);
  followSingleKeySetting();
  // On the window, so the key reaches this field before the command palette, which takes "/" on every other page.
  window.addEventListener(
    'keydown',
    byUser((event) => {
      if (shortcutKey(event) !== '/' || !isSingleKeyPress(event) || field.hidden || isKeyboardOverlayOpen()) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      input.focus();
      input.select();
    }),
    { capture: true, signal },
  );
  return field;
}

export function friendsToolbar(actions: ToolbarActions, signal: AbortSignal): Toolbar {
  const find = findField(actions.find, signal);
  const count = el('span', { role: 'status' });
  const extra = el('span', { class: 'oc-friends-bar__extra' });
  const group = choiceMenu('Group', GROUPINGS, (friendsGroup) => {
    actions.choose({ friendsGroup });
  });
  let chosen: Choices | null = null;
  const sort = choiceMenu('Sort', SORTINGS, (friendsSort) => {
    const isAgain = chosen?.friendsSort === friendsSort;
    actions.choose({ friendsSort, friendsSortReversed: isAgain && !chosen?.friendsSortReversed });
  });
  const views = VIEWS.map(([view, label]) => {
    const button = el(
      'button',
      {
        type: 'button',
        title: label,
        'aria-label': label,
        onclick: byUser(() => {
          actions.choose({ friendsView: view });
        }),
      },
      choiceMark(view),
    );
    return { view, button };
  });
  const smallButton = (label: string, onPress: () => void): HTMLElement =>
    el('button', { class: 'oc-button oc-button--xs', type: 'button', onclick: byUser(onPress) }, label);
  return {
    element: el('div', { class: 'oc oc-friends-bar', role: 'group', 'aria-label': 'Friends list' }, [
      find,
      el('span', { class: 'oc-friends-count' }, [count, extra]),
      el('div', { class: 'oc-friends-bar__choices' }, [
        ...group.parts,
        ...sort.parts,
        el(
          'div',
          { class: 'oc-segmented oc-segmented--sm oc-friends-views', role: 'group', 'aria-label': 'View' },
          views.map(({ button }) => button),
        ),
      ]),
    ]),
    paintChoices(choices) {
      chosen = choices;
      group.paint(choices.friendsGroup);
      sort.paint(choices.friendsSort, choices.friendsSortReversed);
      for (const { view, button } of views) button.setAttribute('aria-pressed', String(view === choices.friendsView));
    },
    paintState({ total, matching, trouble, isOrderOld }) {
      find.hidden = total < MIN_FRIENDS_FOR_FIND;
      const text =
        matching < total
          ? `${String(matching)} of ${String(total)}`
          : total === 1
            ? '1 friend'
            : `${String(total)} friends`;
      if (count.textContent !== text) count.textContent = text;
      extra.replaceChildren(
        ...(trouble ? [el('span', null, trouble), smallButton('Retry', actions.retry)] : []),
        ...(isOrderOld ? [smallButton('Update order', actions.updateOrder)] : []),
      );
    },
  };
}
