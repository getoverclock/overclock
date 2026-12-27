/** The keyboard of the My practice view. */
import { shortcutKey } from '@/core/dom/keyboard';
import { byUser } from '@/core/dom/user-gesture';
import { keepTabStop } from '@/platforms/codeforces/components/problem-marks/problem-marks';
import {
  focusedElement,
  followSingleKeySetting,
  G_SHORTCUT_MS,
  isKeyboardOverlayOpen,
  isSingleKeyPress,
  isTypingField,
} from '@/platforms/codeforces/shortcut-keys';

import type { Filter } from './timeline';

export interface KeyActions {
  readonly close: () => void;
  readonly reload: (full: boolean) => void;
  readonly setFilter: (filter: Filter) => void;
  readonly openNote: (key: string) => void;
  /** Adds earlier rows to the log; false when there are none. */
  readonly showMore: () => boolean;
}

const FILTER_KEYS: Readonly<Record<string, Filter>> = { 1: 'all', 2: 'contests', 3: 'problems', 4: 'open' };
/**
 * Keys of the page under the view: the problem page's steps and editor, Zen mode, the statement preview of a problem
 * list. Their listeners sit on the document and would act on a page the user cannot see.
 */
const KEYS_OF_THE_PAGE: ReadonlySet<string> = new Set([']', '[', 's', 'z', 'Z', ' ', 'Enter']);
/** Keys that move in and close any open surface, so they stay while the single-key shortcuts are off. */
const KEYS_OF_A_SURFACE = /^(Escape|Arrow(Down|Up|Left|Right)|Enter| )$/;

const ROW_LINK = '[data-focus="name"]';
const UNSOLVED = `[data-row="problem"]:not([data-state="solved"]) ${ROW_LINK}, .oc-mark[data-state="failed"]`;

function focusRow(target: HTMLElement): void {
  target.focus({ preventScroll: true });
  (target.closest('.oc-practice__row') ?? target).scrollIntoView({ block: 'nearest' });
}

/** Moves between the marks of the row in focus, and between the first mark and the contest's name. */
function stepMark(direction: 1 | -1): boolean {
  const active = document.activeElement;
  const row = active?.closest('.oc-practice__row');
  const marks = [...(row?.querySelectorAll<HTMLElement>('.oc-mark') ?? [])];
  if (!row || !marks.length) return false;
  const at = marks.indexOf(active as HTMLElement);
  if (at < 0) {
    if (direction < 0) return false;
    marks.find((mark) => mark.tabIndex === 0)?.focus();
    return true;
  }
  const target = marks[at + direction] ?? (direction < 0 ? row.querySelector<HTMLElement>(ROW_LINK) : null);
  target?.focus();
  return true;
}

/** Listens while the view is open. The returned function stops it. */
export function listenForKeys(list: HTMLElement, actions: KeyActions): () => void {
  let pressedG = 0;
  // The view is a script of its own, with its own copy of the setting.
  followSingleKeySetting();

  const step = (selector: string, direction: 1 | -1): void => {
    const active = document.activeElement;
    const inList = active !== null && list.contains(active);
    // Inside a row the row's own link stands for the place, so a step from a mark leaves its row.
    const from =
      inList && selector === ROW_LINK
        ? (active.closest('.oc-practice__row')?.querySelector(ROW_LINK) ?? active)
        : active;
    const wanted = direction > 0 ? Node.DOCUMENT_POSITION_FOLLOWING : Node.DOCUMENT_POSITION_PRECEDING;
    const find = (): HTMLElement | undefined => {
      const targets = [...list.querySelectorAll<HTMLElement>(selector)];
      if (!inList || !from) return direction > 0 ? targets[0] : undefined;
      const beyond = targets.filter((target) => from.compareDocumentPosition(target) & wanted);
      return direction > 0 ? beyond[0] : beyond.at(-1);
    };
    let target = find();
    while (!target && direction > 0 && actions.showMore()) target = find();
    if (target) focusRow(target);
  };

  const run = (event: KeyboardEvent): boolean => {
    const key = shortcutKey(event);
    const filter = FILTER_KEYS[key];
    if (filter) actions.setFilter(filter);
    else if (key === 'Escape') actions.close();
    else if (key === 'j' || key === 'ArrowDown') step(ROW_LINK, 1);
    else if (key === 'k' || key === 'ArrowUp') step(ROW_LINK, -1);
    else if (key === 'u' || key === 'U') step(UNSOLVED, event.shiftKey ? -1 : 1);
    else if (key === 'ArrowRight') return stepMark(1);
    else if (key === 'ArrowLeft') return stepMark(-1);
    else if (key === 'r' || key === 'R') actions.reload(event.shiftKey);
    else if (key === 'n') {
      const note = document.activeElement?.closest<HTMLElement>('[data-note]')?.dataset.note;
      if (note) actions.openNote(note);
    } else return false;
    return true;
  };

  const onKeyDown = byUser((event: KeyboardEvent): void => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return;
    if (isTypingField(focusedElement()) || isKeyboardOverlayOpen()) return;
    if (!isSingleKeyPress(event) && !KEYS_OF_A_SURFACE.test(event.key)) return;
    const isAfterG = pressedG > 0 && Date.now() - pressedG < G_SHORTCUT_MS;
    pressedG = shortcutKey(event) === 'g' ? Date.now() : 0;
    if (isAfterG) return;
    if (KEYS_OF_THE_PAGE.has(shortcutKey(event))) {
      // Controls of the site bar handle Enter and Space themselves.
      if (!(event.target instanceof Element && event.target.closest('.oc-bar-wrap'))) event.stopImmediatePropagation();
      return;
    }
    if (!run(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  });

  // On window, ahead of the document listeners of the features under the view.
  window.addEventListener('keydown', onKeyDown, true);
  list.addEventListener('focusin', keepTabStop);
  return () => {
    window.removeEventListener('keydown', onKeyDown, true);
    list.removeEventListener('focusin', keepTabStop);
  };
}
