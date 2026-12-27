import { el } from '@/core/dom/create-element';
import { keepUntranslated } from '@/core/dom/untranslated';
import type { MarkState } from '@/platforms/codeforces/practice/practice-log';

export const MARK_WORDS: Readonly<Record<MarkState, string>> = {
  in: 'Solved in contest',
  later: 'Solved later',
  failed: 'Tried, not solved',
  untried: 'Not tried',
};

export interface ProblemMarkOptions {
  readonly index: string;
  readonly state: MarkState;
  readonly href: string;
  /** The whole fact in words, for the tooltip and the screen reader: the mark itself shows only the index. */
  readonly label: string;
}

/** One problem of a contest as a small square: solid, ring, cut corner or plain, so no state rests on hue alone. */
export function problemMark({ index, state, href, label }: ProblemMarkOptions): HTMLAnchorElement {
  return keepUntranslated(
    el('a', { class: 'oc-mark', 'data-state': state, href, 'aria-label': label, 'data-tip': label }, index),
  );
}

const noteItem = (): HTMLElement =>
  el('span', { class: 'oc-mark-legend__item', 'data-note': '' }, [el('i', { class: 'oc-mark-legend__note' }), 'Note']);

/** The four states with their words, drawn as small marks without a letter. {@link showNoteInLegend} adds the dot. */
export function markLegend(className: string): HTMLElement {
  return el(
    'div',
    { class: `oc-mark-legend ${className}` },
    (Object.keys(MARK_WORDS) as MarkState[]).map((state) =>
      el('span', { class: 'oc-mark-legend__item' }, [
        el('i', { class: 'oc-mark oc-mark--key', 'data-state': state }),
        MARK_WORDS[state],
      ]),
    ),
  );
}

/** Explains the dot of a mark with a note, only while such a mark is drawn. */
export function showNoteInLegend(legend: HTMLElement, hasNotes: boolean): void {
  const item = legend.querySelector('.oc-mark-legend__item[data-note]');
  if (hasNotes && !item) legend.append(noteItem());
  else if (!hasNotes) item?.remove();
}
