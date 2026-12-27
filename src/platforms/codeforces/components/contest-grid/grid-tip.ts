import { el } from '@/core/dom/create-element';
import { keepUntranslated } from '@/core/dom/untranslated';
import { formatShortDate } from '@/core/format/time';
import { ratingDisplayOf, ratingLevelIndex } from '@/platforms/codeforces/ui/rating-level';

import { gridCellOf, moreCellsOf, type RatingSettings, ratingWords, stateWords } from './grid-cells';
import { type GridCell, isSolved } from './model';

const EDGE = 8;
const GAP = 6;

function wrongTries({ did }: GridCell): string | null {
  const tries = did?.wrongTries ?? 0;
  return tries > 0 ? `${String(tries)} wrong ${tries === 1 ? 'try' : 'tries'}` : null;
}

/** The day of a solve after the contest: "Dec 15", with the year when it is not this one. */
function solveDay({ state, did }: GridCell): string | null {
  if (state !== 'later' || !did?.solvedAt) return null;
  const now = new Date();
  const date = new Date(did.solvedAt * 1000);
  // The shared short form says only the clock for today and adds it to a day of this year.
  if (date.toDateString() === now.toDateString()) return 'today';
  return formatShortDate(date, now).replace(/, \d{2}:\d{2}$/, '');
}

export function cellLines(cell: GridCell, settings: RatingSettings): HTMLElement[] {
  const { number, level } = ratingWords(cell, settings);
  // Only where a number would stand: in the other modes the words would tell which problems are rated.
  const isUnrated = !cell.problem.rating && ratingDisplayOf(settings, isSolved(cell)) === 'shown';
  const facts = [stateWords(cell), solveDay(cell), wrongTries(cell), number, isUnrated && 'not rated yet'].filter(
    Boolean,
  );
  return [
    el('span', null, [keepUntranslated(el('b', null, cell.problem.index)), ` ${cell.problem.name}`]),
    el('span', { class: 'oc-contest-grid-tip__facts' }, [
      facts.join(' · '),
      level && [
        facts.length > 0 && ' · ',
        el('i', { class: 'oc-contest-grid-tip__level', 'data-level': ratingLevelIndex(cell.problem.rating) }),
        level,
      ],
    ]),
  ];
}

const moreLines = (cells: readonly GridCell[]): HTMLElement[] =>
  cells.map((cell) =>
    el('span', null, [
      keepUntranslated(el('b', null, cell.problem.index)),
      ` ${cell.problem.name}`,
      cell.state && el('span', { class: 'oc-contest-grid-tip__facts' }, ` · ${stateWords(cell)}`),
    ]),
  );

/** One tooltip for every cell of the grid, in the top layer, so it moves nothing and no box cuts it. */
export function attachGridTip(root: HTMLElement, settings: () => RatingSettings): void {
  const tip = el('div', { class: 'oc oc-tooltip oc-contest-grid-tip', popover: 'manual', role: 'tooltip' });
  root.append(tip);
  let anchor: Element | null = null;

  const hide = (): void => {
    if (!anchor) return;
    anchor = null;
    delete root.dataset.track;
    if (tip.matches(':popover-open')) tip.hidePopover();
  };
  const show = (target: Element): void => {
    const cell = gridCellOf(target);
    const more = moreCellsOf(target);
    if (!cell && !more) return;
    anchor = target;
    root.dataset.track = target.closest<HTMLElement>('[data-track]')?.dataset.track ?? '';
    tip.replaceChildren(...(cell ? cellLines(cell, settings()) : moreLines(more ?? [])));
    if (!tip.matches(':popover-open')) tip.showPopover();
    const box = target.getBoundingClientRect();
    const left = box.left + box.width / 2 - tip.offsetWidth / 2;
    const above = box.top - tip.offsetHeight - GAP;
    tip.style.left = `${String(Math.max(EDGE, Math.min(left, window.innerWidth - tip.offsetWidth - EDGE)))}px`;
    tip.style.top = `${String(above >= EDGE ? above : box.bottom + GAP)}px`;
  };
  const cellAt = (node: EventTarget | null): Element | null =>
    node instanceof Element ? node.closest('a.oc-contest-grid__cell') : null;

  root.addEventListener('pointerover', (event) => {
    const target = cellAt(event.target);
    if (!target) hide();
    else if (target !== anchor) show(target);
  });
  root.addEventListener('pointerleave', hide);
  root.addEventListener('focusin', (event) => {
    const target = cellAt(event.target);
    if (target?.matches(':focus-visible')) show(target);
    else hide();
  });
  root.addEventListener('focusout', hide);
  root.addEventListener('click', hide);
  window.addEventListener('scroll', hide, { passive: true });
}
