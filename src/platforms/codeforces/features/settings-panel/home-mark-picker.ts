import { el } from '@/core/dom/create-element';
import { byUser } from '@/core/dom/user-gesture';
import {
  type HomeMarkDrawing,
  homeMarkElement,
  type HomeMarkForm,
  type HomeMarkForms,
} from '@/platforms/codeforces/home-marks/drawing';
import { finishDrawing } from '@/platforms/codeforces/home-marks/paint';
import type { TopBarSettings } from '@/themes/bar-styles';
import {
  colorOfMark,
  findHomeMark,
  firstColorOfMark,
  formsOfMark,
  HOME_MARKS,
  type HomeMark,
  type HomeMarkId,
  type MarkColor,
  marksInPicker,
} from '@/themes/home-marks';
import { DEFAULT_HOME_MARK, SAVED_ONLY_HOME_MARKS } from '@/themes/home-marks-of-build';

import { colorFace, COLORS_HINT, isLeftOut, offeredColors } from './home-mark-colors';

/** The pointer rests this long on a mark before the bar shows it, so a move across the grid tries nothing. */
const HOVER_WAIT_MS = 120;

export interface HomeMarkPickerHost {
  readonly topBar: TopBarSettings;
  /** Reads the forms of these marks. The picker asks once for each mark it shows. */
  readonly readForms: (marks: readonly HomeMarkId[]) => Promise<Readonly<Record<string, HomeMarkForms>>>;
  /** The size of the mark in the user's bar style. */
  readonly form: HomeMarkForm;
  readonly save: (patch: Pick<TopBarSettings, 'homeMark' | 'homeMarkColor'>) => void;
  /** Shows a mark on the real bar and saves nothing; null brings the saved one back. */
  readonly tryMark: (drawing: HomeMarkDrawing | null) => void;
  /** Says under the title which mark is tried; null when none is. */
  readonly describeTried: (text: string | null) => void;
}

export interface HomeMarkPicker {
  readonly element: HTMLElement;
  /** Follows a change of the settings or of the theme. */
  readonly update: (topBar: TopBarSettings) => void;
  /** Ends a preview, before the picker leaves the page. */
  readonly close: () => void;
}

/** In a tile no tab label gives a baseline, so the band of the letters stands in the middle of the tile instead. */
function centreInTile(mark: HTMLElement): HTMLElement {
  for (const word of mark.querySelectorAll<HTMLElement | SVGElement>('[data-bt], .oc-home-mark__word')) {
    const { bt, bb } = word.dataset;
    const height = Number.parseFloat(word.style.height);
    const down = bt === undefined ? 0 : height * (0.5 - (Number(bt) + Number(bb)) / 2);
    word.style.translate = `0 ${down.toFixed(2)}px`;
  }
  return mark;
}

/** One row of choices, each a radio that a click or an arrow key keeps at once. */
function choiceRow(label: string, keep: (value: string) => void) {
  const title = el('h4', { class: 'oc-home-mark-choices__label' });
  const row = el('div', { class: 'oc-home-mark-choices', role: 'radiogroup' });
  row.addEventListener(
    'keydown',
    byUser((event) => {
      const picks = [...row.querySelectorAll<HTMLElement>('.oc-home-mark-choice')];
      const at = picks.indexOf(event.target as HTMLElement);
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
      if (at < 0 || step === undefined) return;
      event.preventDefault();
      const pick = picks[at + step];
      if (!pick?.dataset.value) return;
      pick.focus();
      keep(pick.dataset.value);
    }),
  );
  const element = el('div', {}, [title, row]);
  return {
    element,
    draw(
      mark: HomeMark,
      choices: readonly { readonly value: string; readonly face: readonly (HTMLElement | string)[] }[],
      shown: string,
    ): void {
      element.hidden = choices.length === 0;
      title.replaceChildren(`${label} `, el('span', {}, `of ${mark.name}`));
      row.setAttribute('aria-label', `${label} of ${mark.name}`);
      const held = row.contains(document.activeElement);
      const drawn = [...row.children].map((pick) => (pick as HTMLElement).dataset.value);
      if (drawn.join() !== choices.map(({ value }) => value).join())
        row.replaceChildren(
          ...choices.map(({ value, face }) =>
            el(
              'button',
              {
                type: 'button',
                class: 'oc-home-mark-choice',
                role: 'radio',
                'data-value': value,
                onclick: byUser(() => {
                  keep(value);
                }),
              },
              face,
            ),
          ),
        );
      for (const pick of row.querySelectorAll<HTMLElement>('.oc-home-mark-choice')) {
        const isShown = pick.dataset.value === shown;
        pick.setAttribute('aria-checked', String(isShown));
        pick.tabIndex = isShown ? 0 : -1;
        if (isShown && held) pick.focus({ preventScroll: true });
      }
    },
  };
}

/**
 * The marks in one grid, and under it the forms and the colours of the saved one. The arrow keys and the pointer try a
 * mark on the real bar; Enter, Space or a click keeps it, and Escape brings the saved one back. A form and a colour are
 * kept at once.
 */
export function openHomeMarkPicker(host: HomeMarkPickerHost): HomeMarkPicker {
  let { topBar } = host;
  let focused: HomeMarkId | null = null;
  let hovered: HomeMarkId | null = null;
  let hoverWait: number | undefined;
  let hasTold = false;
  const forms: Partial<Record<string, HomeMarkForms>> = {};
  const asked = new Set<HomeMarkId>();
  /** The retired marks a person had since the picker opened: a tile that left at the next pick could not be taken back. */
  const kept = new Set<HomeMarkId>();

  const savedMark = (): HomeMark => findHomeMark(topBar.homeMark);
  const drawingOf = (mark: HomeMark): HomeMarkDrawing | null => {
    const ownForms = forms[mark.id];
    if (!ownForms) return null;
    const color =
      mark.id === savedMark().id
        ? colorOfMark(mark, topBar.homeMarkColor)
        : firstColorOfMark(mark, topBar.homeMarkColor);
    return finishDrawing({ mark: mark.id, color: isLeftOut(color) ? 'plain' : color, form: host.form }, ownForms);
  };
  const tileMark = (mark: HomeMark): Node | null => {
    const ownForms = forms[mark.id];
    const drawing = drawingOf(mark);
    if (!ownForms || !drawing) return null;
    return centreInTile(homeMarkElement(finishDrawing({ ...drawing, form: 'm' }, ownForms)));
  };

  const tiles = new Map(
    HOME_MARKS.map(({ id, name }) => {
      const tile = el(
        'button',
        { type: 'button', class: 'oc-home-mark-tile', role: 'radio', 'aria-label': name, 'data-home-mark': id },
        [el('span', { class: 'oc-home-mark-tile__bar' }), el('span', { class: 'oc-home-mark-tile__name' }, name)],
      );
      return [id, tile] as const;
    }),
  );
  const grid = el('div', { class: 'oc-home-mark-grid', role: 'radiogroup', 'aria-label': 'Home logo' });
  // Every tile says its own name when it takes the focus, so the way the grid works is told once per visit.
  const told = el('p', { class: 'oc-home-mark-told', role: 'status' });

  const shownMarks = (): readonly HomeMark[] => {
    const saved = savedMark();
    if (SAVED_ONLY_HOME_MARKS.some(({ id }) => id === saved.id)) kept.add(saved.id);
    return marksInPicker(saved, kept);
  };
  /** The tiles as they stand: by row, then by column. */
  const placedTiles = (): HTMLElement[] =>
    [...grid.querySelectorAll<HTMLElement>('.oc-home-mark-tile')].sort(
      (a, b) => a.offsetTop - b.offsetTop || a.offsetLeft - b.offsetLeft,
    );
  const idOf = (target: EventTarget | null): HomeMarkId | null => {
    const id =
      target instanceof Element ? target.closest<HTMLElement>('.oc-home-mark-tile')?.dataset.homeMark : undefined;
    return HOME_MARKS.find((mark) => mark.id === id)?.id ?? null;
  };

  const showTried = (): void => {
    const saved = savedMark();
    const id = hovered ?? focused;
    const tried = id === null || id === saved.id ? null : findHomeMark(id);
    host.describeTried(
      tried && `Trying ${tried.name}. ${hovered === null ? 'Enter keeps, Esc cancels.' : 'Click to keep it.'}`,
    );
    // While a mark is tried the first Escape belongs to the grid; the next one closes the panel.
    grid.toggleAttribute('data-oc-own-escape', tried !== null && hovered === null);
    // The bar gets the saved mark from here too: after Enter its own drawing arrives a moment later.
    host.tryMark(id === null ? null : drawingOf(findHomeMark(id)));
    if (tried && !hasTold) {
      hasTold = true;
      told.textContent = `The bar shows the mark you are on. Enter keeps it, Escape goes back to ${saved.name}.`;
    }
  };

  const setTabStop = (tile: HTMLElement | undefined): void => {
    for (const other of tiles.values()) other.tabIndex = other === tile ? 0 : -1;
  };

  const keep = (mark: HomeMark, color: MarkColor): void => {
    host.save({ homeMark: mark.id === DEFAULT_HOME_MARK ? 'default' : mark.id, homeMarkColor: color });
  };
  const formRow = choiceRow('Form', (id) => {
    if (id !== savedMark().id) keep(findHomeMark(id), topBar.homeMarkColor);
  });
  const colorRow = choiceRow('Colour', (value) => {
    const color = colorOfMark(savedMark(), value);
    if (color !== topBar.homeMarkColor) keep(savedMark(), color);
  });
  const hint = el('p', { class: 'oc-home-mark-picker__hint' }, COLORS_HINT);
  const drawChoices = (): void => {
    const mark = savedMark();
    const colors = offeredColors(mark);
    const current = colorOfMark(mark, topBar.homeMarkColor);
    formRow.draw(
      mark,
      formsOfMark(mark).map(({ id, form = '' }) => ({ value: id, face: [form] })),
      mark.id,
    );
    colorRow.draw(
      mark,
      colors.map((color) => ({ value: color, face: colorFace(color) })),
      colors.includes(current) ? current : 'plain',
    );
    hint.hidden = colors.length === 0;
  };

  const drawTiles = (): void => {
    const saved = savedMark();
    const shown = shownMarks();
    const wanted = shown.map(({ id }) => tiles.get(id) ?? '');
    if (wanted.length !== grid.children.length || wanted.some((tile, at) => tile !== grid.children[at]))
      grid.replaceChildren(...wanted);
    for (const mark of shown) {
      const tile = tiles.get(mark.id);
      const picture = tileMark(mark);
      if (picture) tile?.querySelector('.oc-home-mark-tile__bar')?.replaceChildren(picture);
      tile?.setAttribute('aria-checked', String(mark.id === saved.id));
    }
    if (focused === null) setTabStop(tiles.get(saved.id));
  };
  const readShown = async (): Promise<void> => {
    const missing = shownMarks()
      .map(({ id }) => id)
      .filter((id) => !asked.has(id));
    if (missing.length === 0) return;
    for (const id of missing) asked.add(id);
    try {
      Object.assign(forms, await host.readForms(missing));
      drawTiles();
    } catch (error) {
      for (const id of missing) asked.delete(id);
      console.error('[Overclock] the drawings of the home marks did not load', error);
    }
  };
  const draw = (): void => {
    drawTiles();
    drawChoices();
    void readShown();
  };

  const hover = (id: HomeMarkId | null, wait: number): void => {
    window.clearTimeout(hoverWait);
    hoverWait = window.setTimeout(() => {
      if (hovered === id) return;
      hovered = id;
      showTried();
    }, wait);
  };

  /** The tile in the same column of the next row in `step`'s direction, else the last one of that row. */
  const tileInNextRow = (from: HTMLElement, step: 1 | -1): HTMLElement | undefined => {
    const placed = placedTiles();
    const tops = [...new Set(placed.map((tile) => tile.offsetTop))];
    const top = tops[tops.indexOf(from.offsetTop) + step];
    const row = placed.filter((tile) => tile.offsetTop === top);
    return row.find((tile) => tile.offsetLeft === from.offsetLeft) ?? row.at(-1);
  };

  grid.addEventListener('focusin', (event) => {
    focused = idOf(event.target);
    if (focused) setTabStop(tiles.get(focused));
    showTried();
  });
  grid.addEventListener('focusout', (event) => {
    if (grid.contains(event.relatedTarget as Node | null)) return;
    focused = null;
    hasTold = false;
    setTabStop(tiles.get(savedMark().id));
    showTried();
  });
  grid.addEventListener('pointerover', (event) => {
    if (event.pointerType === 'mouse') hover(idOf(event.target), HOVER_WAIT_MS);
  });
  grid.addEventListener('pointerleave', () => {
    hover(null, 0);
  });
  grid.addEventListener(
    'click',
    byUser((event) => {
      const id = idOf(event.target);
      if (id && id !== savedMark().id) keep(findHomeMark(id), firstColorOfMark(findHomeMark(id), topBar.homeMarkColor));
    }),
  );
  grid.addEventListener('keydown', (event) => {
    const from = event.target as HTMLElement;
    if (event.key === 'Escape' && grid.hasAttribute('data-oc-own-escape')) {
      event.preventDefault();
      event.stopPropagation();
      tiles.get(savedMark().id)?.focus();
      return;
    }
    if (!/^(?:Arrow|Home|End)/.test(event.key)) return;
    const order = placedTiles();
    const at = order.indexOf(from);
    const targets = new Map([
      ['ArrowRight', order[at + 1]],
      ['ArrowLeft', order[at - 1]],
      ['ArrowDown', tileInNextRow(from, 1)],
      ['ArrowUp', tileInNextRow(from, -1)],
      ['Home', order[0]],
      ['End', order.at(-1)],
    ]);
    event.preventDefault();
    targets.get(event.key)?.focus();
  });

  const element = el('div', { class: 'oc-home-mark-picker' }, [grid, told, formRow.element, colorRow.element, hint]);
  draw();
  return {
    element,
    update(next) {
      topBar = next;
      draw();
      showTried();
    },
    close() {
      window.clearTimeout(hoverWait);
      focused = null;
      hovered = null;
      showTried();
    },
  };
}

declare global {
  interface Window {
    ocOpenHomeMarkPicker?: typeof openHomeMarkPicker;
  }
}
