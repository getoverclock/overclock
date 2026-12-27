import { type Children, el } from '@/core/dom/create-element';
import { byUser } from '@/core/dom/user-gesture';
import { CUSTOMIZE_POPOVER_ID } from '@/platforms/codeforces/profile-contract';

import { lineIcon } from './line-icon';

/** On Customize profile and on both style pickers: one frame, drawn by profile-sheet.css. */
export const PROFILE_SHEET_CLASS = 'oc-profile-sheet';

/** The space kept to the window's edges, and between a sheet and what it belongs to. */
export const SHEET_EDGE_PX = 8;
const GAP_PX = 8;
const CHECK_ICON = ['M20 6 9 17l-5-5'];
const COLUMNS = 2;

/** How far an arrow key moves in options with `columns` of them side by side. */
const arrowStep = (key: string, columns: number): number | undefined =>
  new Map([
    ['ArrowRight', 1],
    ['ArrowDown', columns],
    ['ArrowLeft', -1],
    ['ArrowUp', -columns],
  ]).get(key);

/** The three parts of a profile sheet: the title with the "Done" button, the `body` that scrolls and the foot. */
export function sheetParts(title: string, done: HTMLButtonElement, body: HTMLElement, foot: Children): HTMLElement[] {
  body.classList.add(`${PROFILE_SHEET_CLASS}__body`);
  return [
    el('div', { class: `${PROFILE_SHEET_CLASS}__head` }, [
      el('span', { class: `${PROFILE_SHEET_CLASS}__title` }, title),
      done,
    ]),
    body,
    el('div', { class: `${PROFILE_SHEET_CLASS}__foot` }, foot),
  ];
}

/** The left edge of a sheet that ends at `right`. In a window with little room beside it the sheet is centred. */
export function sheetLeft(width: number, right: number): number {
  const room = document.documentElement.clientWidth;
  if (room - width < width / 2) return Math.round((room - width) / 2);
  return Math.round(Math.max(SHEET_EDGE_PX, Math.min(right, room - SHEET_EDGE_PX) - width));
}

export type SheetSide = 'above' | 'below';

/**
 * The top left corner of a sheet of `size` that keeps clear of `block`: on its `first` side, on the other one, or
 * beside it. In a window with no such room it covers as little of the block as it can.
 */
export function cornerClearOf(
  block: DOMRect,
  size: { readonly width: number; readonly height: number },
  first: SheetSide,
): { left: number; top: number } {
  const room = { width: document.documentElement.clientWidth, height: window.innerHeight };
  const lowest = room.height - size.height - SHEET_EDGE_PX;
  const inWindow = (top: number): number => Math.round(Math.max(SHEET_EDGE_PX, Math.min(top, lowest)));
  const above = block.top - GAP_PX - size.height;
  const below = block.bottom + GAP_PX;
  const fits = { above: above >= SHEET_EDGE_PX && above <= lowest, below: below >= SHEET_EDGE_PX && below <= lowest };
  const left = sheetLeft(size.width, block.right);
  const other = first === 'above' ? 'below' : 'above';
  const side = [first, other].find((name) => fits[name as SheetSide]);
  if (side) return { left, top: Math.round(side === 'above' ? above : below) };
  const after = block.right + GAP_PX;
  if (after + size.width <= room.width - SHEET_EDGE_PX) return { left: Math.round(after), top: inWindow(block.top) };
  const before = block.left - GAP_PX - size.width;
  if (before >= SHEET_EDGE_PX) return { left: Math.round(before), top: inWindow(block.top) };
  return { left, top: block.top > room.height - block.bottom ? SHEET_EDGE_PX : inWindow(lowest) };
}

/** The smallest box around every element that is on the page. */
function boxAround(elements: readonly (Element | null)[]): DOMRect {
  const boxes = elements.flatMap((element) => (element ? [element.getBoundingClientRect()] : []));
  const left = Math.min(...boxes.map((box) => box.left));
  const top = Math.min(...boxes.map((box) => box.top));
  return new DOMRect(
    left,
    top,
    Math.max(...boxes.map((box) => box.right)) - left,
    Math.max(...boxes.map((box) => box.bottom)) - top,
  );
}

export interface StyleGroupOptions<Id extends string> {
  readonly label: string;
  readonly styles: readonly { readonly id: Id; readonly label: string; readonly preview: () => Element }[];
  readonly defaultStyle: Id;
  readonly current: () => Id;
  /** Shows and saves a style. */
  readonly pick: (id: Id) => void;
  /** `swatch`: small options without a visible name; the tooltip shows it. */
  readonly kind?: 'card' | 'swatch';
  /** The options side by side; two when it is left out. */
  readonly columns?: (options: readonly HTMLElement[]) => number;
}

/** One set of options in a sheet, of which one is chosen. */
export interface StyleGroup {
  readonly label: string;
  build(afterPick: () => void): HTMLElement;
  refresh(): void;
  /** The chosen option, once the group is built. */
  chosen(): HTMLElement | undefined;
}

export function styleGroup<Id extends string>(options: StyleGroupOptions<Id>): StyleGroup {
  const { current, kind = 'card', label } = options;
  const choices = new Map<Id, HTMLButtonElement>();
  const check = (): HTMLElement => el('span', { class: `${PROFILE_SHEET_CLASS}__check` }, lineIcon(CHECK_ICON, 10));
  const refresh = (): void => {
    for (const [id, choice] of choices) {
      const on = id === current();
      choice.setAttribute('aria-checked', String(on));
      choice.tabIndex = on ? 0 : -1;
    }
  };
  return {
    label,
    refresh,
    chosen: () => choices.get(current()),
    build(afterPick) {
      for (const { id, label: name, preview } of options.styles) {
        const isDefault = id === options.defaultStyle;
        const choice = el(
          'button',
          {
            type: 'button',
            role: 'radio',
            class: `${PROFILE_SHEET_CLASS}__${kind === 'swatch' ? 'swatch' : 'option'}`,
            'data-value': id,
            'aria-label': kind === 'swatch' ? name : null,
            'data-tip': kind === 'swatch' ? `${name}${isDefault ? ', default' : ''}` : null,
            onclick: byUser(() => {
              options.pick(id);
              refresh();
              afterPick();
            }),
          },
          kind === 'swatch'
            ? [preview(), check()]
            : [
                el('span', { class: `${PROFILE_SHEET_CLASS}__preview` }, preview()),
                el('span', { class: `${PROFILE_SHEET_CLASS}__name` }, [
                  name,
                  isDefault ? el('span', { class: `${PROFILE_SHEET_CLASS}__default` }, 'Default') : null,
                  check(),
                ]),
              ],
        );
        choices.set(id, choice);
      }
      const all = [...choices.values()];
      return el(
        'div',
        {
          class: `${PROFILE_SHEET_CLASS}__${kind === 'swatch' ? 'swatches' : 'options'}`,
          role: 'radiogroup',
          'aria-label': label,
          onkeydown: (event: KeyboardEvent) => {
            const step = arrowStep(event.key, options.columns?.(all) ?? COLUMNS);
            const at = all.findIndex((choice) => choice === document.activeElement);
            if (step === undefined || at < 0) return;
            event.preventDefault();
            all[(at + step + all.length) % all.length]?.focus();
          },
        },
        all,
      );
    },
  };
}

interface SheetOptions {
  readonly id: string;
  readonly title: string;
  /** The shortcut beside what the picker changes. */
  readonly button: HTMLButtonElement;
  /** What the picker changes, which it does not cover while the window has room. */
  readonly subject: () => Element | null;
  readonly side: SheetSide;
  /** A control at the end of the foot. */
  readonly extra?: (close: () => void) => Element;
}

export interface GroupPickerOptions extends SheetOptions {
  readonly groups: readonly StyleGroup[];
  /** Runs once on the new sheet, before it shows. */
  readonly onBuild?: (sheet: HTMLElement) => void;
  /** True leaves the sheet where it is after a pick, also when the subject changes its size. */
  readonly staysOnPick?: boolean;
}

export type StylePickerOptions<Id extends string> = SheetOptions & Omit<StyleGroupOptions<Id>, 'label' | 'kind'>;

export interface StylePicker {
  /** Opens the picker in place of Customize profile, whose `row` gets the focus back. */
  openFrom(row: HTMLElement): void;
  /** Marks the current style after it changed elsewhere. */
  refresh(): void;
}

/** A sheet with a preview of each style. */
export function stylePicker<Id extends string>(options: StylePickerOptions<Id>): StylePicker {
  return groupPicker({ ...options, groups: [styleGroup({ ...options, label: options.title })] });
}

/** A sheet with sets of options. It is built on first use and opens from its button or from Customize profile. */
export function groupPicker(options: GroupPickerOptions): StylePicker {
  const { button, groups, title } = options;
  let sheet: HTMLElement | null = null;
  /** The row in Customize profile that opened the picker; null when the button did. */
  let customizeRow: HTMLElement | null = null;

  const customizeSheet = (): HTMLElement | null => document.querySelector<HTMLElement>(`#${CUSTOMIZE_POPOVER_ID}`);

  const refresh = (): void => {
    for (const group of groups) group.refresh();
  };

  const place = (): void => {
    if (!sheet) return;
    const customize = customizeRow ? customizeSheet() : null;
    if (customize?.style.left) {
      // The picker takes the place of the sheet it came from, so the head and Done stay under the pointer.
      const inWindow = (at: string, size: number, room: number): string =>
        `${String(Math.max(SHEET_EDGE_PX, Math.min(parseFloat(at), room - size - SHEET_EDGE_PX)))}px`;
      const { style } = customize;
      sheet.style.left = inWindow(style.left, sheet.offsetWidth, document.documentElement.clientWidth);
      sheet.style.top = inWindow(style.top, sheet.offsetHeight, window.innerHeight);
      return;
    }
    const block = boxAround([button, options.subject()]);
    const corner = cornerClearOf(block, { width: sheet.offsetWidth, height: sheet.offsetHeight }, options.side);
    sheet.style.left = `${String(corner.left)}px`;
    sheet.style.top = `${String(corner.top)}px`;
  };

  /** Closes the picker and goes back to where it was opened from. */
  const leave = (): void => {
    sheet?.hidePopover();
    const customize = customizeRow ? customizeSheet() : null;
    customize?.showPopover();
    (customize ? customizeRow : button)?.focus({ preventScroll: true });
  };

  const build = (): HTMLElement => {
    const parts = groups.map((group) => {
      const node = group.build(() => {
        if (!options.staysOnPick) place();
      });
      return groups.length === 1
        ? node
        : el('section', { class: `${PROFILE_SHEET_CLASS}__group` }, [
            el('span', { class: `${PROFILE_SHEET_CLASS}__label`, 'aria-hidden': 'true' }, group.label),
            node,
          ]);
    });
    const done = el('button', { type: 'button', class: 'oc-button oc-button--sm', onclick: leave }, 'Done');
    const built = el(
      'div',
      {
        class: `oc oc-popover ${PROFILE_SHEET_CLASS}`,
        id: options.id,
        popover: 'auto',
        role: 'dialog',
        'aria-label': title,
        // The browser's own Escape would close the picker without the way back to Customize profile.
        onkeydown: (event: KeyboardEvent) => {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          event.stopPropagation();
          leave();
        },
      },
      sheetParts(title, done, el('div', null, parts), [
        el('span', null, 'Saved for every profile.'),
        options.extra?.(() => {
          built.hidePopover();
        }),
      ]),
    );
    built.addEventListener('toggle', (event) => {
      button.setAttribute('aria-expanded', String(event.newState === 'open'));
      // A press beside the picker closes it and may leave the focus nowhere. Customize profile does this for its rows.
      if (event.newState !== 'closed' || customizeRow) return;
      const active = document.activeElement;
      if (!active || active === document.body || built.contains(active)) button.focus({ preventScroll: true });
    });
    // A turned phone or a narrower window would leave an open picker outside the window.
    window.addEventListener('resize', () => {
      if (built.matches(':popover-open')) place();
    });
    options.onBuild?.(built);
    document.body.append(built);
    return built;
  };

  const open = (row: HTMLElement | null): void => {
    sheet ??= build();
    customizeRow = row;
    refresh();
    sheet.showPopover();
    place();
    groups[0]?.chosen()?.focus({ preventScroll: true });
  };

  // A press on the button closes an open picker as a press outside it, so the click that follows must not reopen it.
  let openAtPress = false;
  button.addEventListener('pointerdown', () => {
    openAtPress = sheet?.matches(':popover-open') ?? false;
  });
  button.addEventListener('click', () => {
    if (!openAtPress) open(null);
    openAtPress = false;
  });
  return { openFrom: open, refresh };
}
