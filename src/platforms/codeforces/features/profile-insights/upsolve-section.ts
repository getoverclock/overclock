import { el } from '@/core/dom/create-element';
import { formatDate } from '@/core/format/time';
import { prepareModel } from '@/platforms/codeforces/analytics/skill-model';
import { problemUrl } from '@/platforms/codeforces/problem-url';
import type { ProblemProgress } from '@/platforms/codeforces/submission-summary';
import { ratingDisplayOf, ratingLevelIndex } from '@/platforms/codeforces/ui/rating-level';
import { VERDICT_LABELS } from '@/platforms/codeforces/verdicts';
import type { Settings } from '@/settings/settings';

import { type ProfilePanel, solvedByMe } from './panel-state';
import { emptyState, moreButton, ratingBadge } from './panel-widgets';
import { daysToUpsolve } from './practice-facts';

const ROWS_SHOWN = 5;
/** A longer time to upsolve says nothing about what to open first. */
const MAX_DAYS = 30;

/**
 * The queue's order: easiest first while numbers show, by level in the color mode and by the last try while ratings are
 * hidden, because an order by rating tells the ratings.
 */
export function upsolveOrder(
  problems: readonly ProblemProgress[],
  ratingDisplay: Settings['ratingDisplay'],
): ProblemProgress[] {
  const rank = (p: ProblemProgress): number => {
    if (ratingDisplay === 'hidden') return 0;
    if (!p.rating) return Infinity;
    return ratingDisplay === 'shown' ? p.rating : ratingLevelIndex(p.rating);
  };
  return problems.toSorted((a, b) => {
    const [x, y] = [rank(a), rank(b)];
    return x === y ? b.lastAt - a.lastAt : x - y;
  });
}

/** "Upsolve queue": problems tried and never accepted. */
export function upsolveSection(panel: ProfilePanel, attemptedInRange: readonly ProblemProgress[]): (Element | null)[] {
  if (!attemptedInRange.length) {
    return [
      emptyState(
        panel.data.sum?.problems.length
          ? 'Nothing to upsolve in this range. Every problem tried here is accepted.'
          : panel.viewingSelf
            ? 'A problem you try and do not solve waits here.'
            : 'Nothing tried yet.',
      ),
    ];
  }
  const list = upsolveOrder(attemptedInRange, panel.settings.ratingDisplay);
  const rows = panel.ui.expanded.upsolve ? list : list.slice(0, ROWS_SHOWN);
  // On another profile the queue lists that person's problems, which the signed-in user may have solved.
  const mine = solvedByMe(panel);
  const model = panel.viewingSelf ? prepareModel({ handle: panel.handle, viewingSelf: true, D: panel.data }) : null;
  const upsolveDays = model && daysToUpsolve(model);
  return [
    el(
      'div',
      { class: 'oc-panel oc-rows' },
      rows.map((p) =>
        el('a', { class: 'oc-row oc-upsolve-row', href: problemUrl(p), target: '_blank' }, [
          el('span', { class: 'oc-upsolve-row__main' }, [
            ratingBadge(p.rating, ratingDisplayOf(panel.settings, mine.has(p.key))),
            el('span', { class: 'oc-row-key' }, p.key),
            el('span', { class: 'oc-row-name' }, p.name),
          ]),
          el(
            'span',
            { class: 'oc-row-meta' },
            `${VERDICT_LABELS[p.lastVerdict] ?? p.lastVerdict}, ${p.tries} ${p.tries === 1 ? 'try' : 'tries'}, ${formatDate(p.lastAt)}`,
          ),
        ]),
      ),
    ),
    list.length > ROWS_SHOWN
      ? el('div', { class: 'oc-upsolve-foot' }, [
          moreButton(panel, 'upsolve', list.length - ROWS_SHOWN),
          upsolveDays === null || upsolveDays > MAX_DAYS
            ? null
            : el(
                'span',
                { title: 'Problems of your rated contests that you solved after the contest' },
                `You finish most upsolves within ${upsolveDays} ${upsolveDays === 1 ? 'day' : 'days'}`,
              ),
        ])
      : null,
  ];
}
