import { type EditorState, Prec, StateEffect, StateField, Transaction } from '@codemirror/state';
import { type Command, EditorView, keymap, showTooltip, type Tooltip } from '@codemirror/view';

import { el } from '@/core/dom/create-element';
import { shortcutLabel } from '@/core/dom/keyboard';

import { isInsideCode } from './code-place';
import { FORMAT_SHORTCUTS, FORMAT_TOOLS, type MarkdownFormat } from './format-shortcuts';
import { askForVideo } from './link-popover';
import { ICONS, strokeIcon } from './stroke-icon';

interface InsertItem {
  readonly label: string;
  /** Other words that find it. */
  readonly words: string;
  readonly icon: readonly string[];
  readonly key: string;
  readonly run: Command;
}

interface OpenMenu {
  readonly from: number;
  readonly items: readonly InsertItem[];
  readonly active: number;
  readonly tooltip: Tooltip;
}

const chooseItem = StateEffect.define<number>();
const closeMenu = StateEffect.define();
const MENU_ID = 'oc-insert-menu';

const OFFERED: readonly (readonly [MarkdownFormat, string])[] = [
  ['heading', 'title section'],
  ['bulletList', 'bullet points unordered'],
  ['numberedList', 'steps ordered 1'],
  ['taskList', 'task todo checkbox'],
  ['table', 'grid rows columns cells'],
  ['codeBlock', 'snippet program'],
  ['link', 'url address website'],
  ['quote', 'citation'],
];

/** The menu that `/` opens at the start of a line: what a note can hold, by name. */
export function insertMenu(commands: Readonly<Record<MarkdownFormat, Command>>) {
  const items: InsertItem[] = OFFERED.map(([format, words]) => ({
    label: FORMAT_TOOLS[format].label,
    words,
    icon: FORMAT_TOOLS[format].icon,
    // The link key needs selected words, and this menu opens where there are none.
    key: format === 'link' ? '' : shortcutLabel(FORMAT_SHORTCUTS[format]),
    run: commands[format],
  }));
  items.splice(7, 0, { label: 'Video', words: 'youtube', icon: ICONS.video, key: '', run: askForVideo });

  const pick = (view: EditorView, item: InsertItem): void => {
    const menu = view.state.field(menuState);
    if (!menu) return;
    view.dispatch({
      changes: { from: menu.from, to: view.state.selection.main.head },
      effects: closeMenu.of(null),
      userEvent: 'input.menu',
    });
    view.focus();
    item.run(view);
  };

  const createMenu = (view: EditorView) => {
    const dom = el('div', {
      class: 'cm-md-menu oc-menu',
      id: MENU_ID,
      role: 'listbox',
      'aria-label': 'Add to the note',
    });
    let drawn: readonly InsertItem[] = [];
    const draw = (): void => {
      const menu = view.state.field(menuState);
      if (!menu) return;
      if (menu.items !== drawn) {
        drawn = menu.items;
        dom.replaceChildren(
          ...drawn.map((item, i) =>
            el(
              'div',
              {
                class: 'oc-menu__item',
                role: 'option',
                id: `${MENU_ID}-${i.toString()}`,
                onmousedown: (event) => {
                  event.preventDefault();
                  if (event.button === 0) pick(view, item);
                },
                onmousemove: () => {
                  if (view.state.field(menuState)?.active !== i) view.dispatch({ effects: chooseItem.of(i) });
                },
              },
              [
                strokeIcon(item.icon),
                el('span', {}, item.label),
                item.key ? el('span', { class: 'oc-menu__hint' }, item.key) : null,
              ],
            ),
          ),
        );
      }
      [...dom.children].forEach((row, i) => {
        row.classList.toggle('is-active', i === menu.active);
        row.setAttribute('aria-selected', String(i === menu.active));
      });
      dom.children[menu.active]?.scrollIntoView({ block: 'nearest' });
    };
    return { dom, mount: draw, update: draw };
  };

  const matching = (state: EditorState, from: number): readonly InsertItem[] => {
    const query = state.sliceDoc(from + 1, state.selection.main.head).toLowerCase();
    // An item whose own name starts with the letters comes before one that only another word finds.
    const byName = (item: InsertItem): number => (item.label.toLowerCase().startsWith(query) ? 0 : 1);
    return items
      .toSorted((a, b) => byName(a) - byName(b))
      .filter((item) =>
        `${item.label} ${item.words}`
          .toLowerCase()
          .split(' ')
          .some((word) => word.startsWith(query)),
      );
  };

  const menuState = StateField.define<OpenMenu | null>({
    create: () => null,
    update(menu, transaction) {
      const { state } = transaction;
      const { main } = state.selection;
      if (!menu) {
        if (!transaction.docChanged || transaction.annotation(Transaction.userEvent) !== 'input.type') return null;
        const line = state.doc.lineAt(main.head);
        // Only a slash typed right now as the first thing on its line; one inside a sentence or code is text.
        if (!main.empty || !/^\s*\/$/.test(line.text) || main.head !== line.to || isInsideCode(state, main.head))
          return null;
        const from = main.head - 1;
        return { from, items, active: 0, tooltip: { pos: from, create: createMenu } };
      }
      for (const effect of transaction.effects) {
        if (effect.is(closeMenu)) return null;
        if (effect.is(chooseItem)) return { ...menu, active: effect.value };
      }
      if (!transaction.docChanged && !transaction.selection) return menu;
      const from = transaction.changes.mapPos(menu.from, -1);
      const typed = state.sliceDoc(from, main.head);
      if (!main.empty || main.head <= from || !/^\/\w*$/.test(typed)) return null;
      const found = matching(state, from);
      return found.length ? { ...menu, from, items: found, active: 0 } : null;
    },
    provide: (field) => [
      showTooltip.from(field, (menu) => menu?.tooltip ?? null),
      EditorView.contentAttributes.from(field, (menu): Record<string, string> =>
        menu ? { 'aria-controls': MENU_ID, 'aria-activedescendant': `${MENU_ID}-${menu.active.toString()}` } : {},
      ),
    ],
  });

  const whenOpen =
    (run: (view: EditorView, menu: OpenMenu) => void): Command =>
    (view) => {
      const menu = view.state.field(menuState);
      if (!menu) return false;
      run(view, menu);
      return true;
    };
  const step = (by: number): Command =>
    whenOpen((view, { active, items: shown }) => {
      view.dispatch({ effects: chooseItem.of((active + by + shown.length) % shown.length) });
    });
  const pickActive = whenOpen((view, { active, items: shown }) => {
    const item = shown[active];
    if (item) pick(view, item);
  });
  return [
    menuState,
    Prec.highest(
      keymap.of([
        { key: 'ArrowDown', run: step(1) },
        { key: 'ArrowUp', run: step(-1) },
        { key: 'Enter', run: pickActive },
        { key: 'Tab', run: pickActive },
        {
          key: 'Escape',
          run: whenOpen((view) => {
            view.dispatch({ effects: closeMenu.of(null) });
          }),
        },
      ]),
    ),
    EditorView.domEventHandlers({
      blur(_event, view) {
        // After the click on a row, which keeps the focus in the text.
        if (view.state.field(menuState)) view.dispatch({ effects: closeMenu.of(null) });
      },
    }),
  ];
}
