import { el } from '@/core/dom/create-element';
import { practiceBand } from '@/platforms/codeforces/practice-band';
import { problemUrl } from '@/platforms/codeforces/problem-url';
import type { ProblemProgress } from '@/platforms/codeforces/submission-summary';
import { ratingLevelWord, ratingRangeFor } from '@/platforms/codeforces/ui/rating-level';
import { rankVar } from '@/platforms/codeforces/ui/rating-result';
import type { RatingDisplay } from '@/settings/settings';

import { findProgress, type ProfilePanel, signedInRating } from './panel-state';
import { emptyState, moreButton, skeletonRows } from './panel-widgets';

const PILLS_SHOWN = 24;

/** Fewer common gaps than this are chance, not something to take from the other person. */
const MIN_PROBLEMS = 6;

/** The problems near the signed-in user's level that only the viewed user solved; none without a rating. */
export function solvedOnlyByThem(panel: ProfilePanel): ProblemProgress[] {
  const { data, settings } = panel;
  const myRating = signedInRating(panel);
  if (!myRating) return [];
  const findMine = findProgress(panel, data.me);
  const [low, high] = ratingRangeFor(settings, ...practiceBand(myRating));
  return (data.sum?.problems ?? []).filter(
    (p) => p.solvedAt && p.rating >= low && p.rating <= high && !findMine(p)?.solvedAt,
  );
}

/** The note of the compare section's title row. */
export function compareSubtitle(panel: ProfilePanel): string | null {
  const count = solvedOnlyByThem(panel).length;
  if (!panel.data.me || count < MIN_PROBLEMS) return null;
  const [low, high] = ratingRangeFor(panel.settings, ...practiceBand(signedInRating(panel)));
  // The order comes from the problem list.
  return `${count} problems near your level, ${low} to ${high}${panel.data.ps ? ', most solved first' : ''}`;
}

/** What stands before a problem's name in its pill: the rating as a number, as the word of its level, or the problem's id. */
export function pillKey({ key, rating }: Pick<ProblemProgress, 'key' | 'rating'>, display: RatingDisplay): string {
  if (display === 'hidden') return key;
  if (!rating) return '?';
  return display === 'color' ? ratingLevelWord(rating) : String(rating);
}

/** "Solved by <handle>, not by you": problems near the signed-in user's level that only the viewed user solved. */
export function compareSection(panel: ProfilePanel): (Element | null)[] {
  const { data, settings, ui } = panel;
  if (!data.sum || !data.me) return [skeletonRows(2)];
  if (!signedInRating(panel))
    return [emptyState('Overclock has no rating for you, so it cannot tell which problems are near your level.')];
  const solvedCount = new Map((data.ps ?? []).map((p) => [p.key, p.solvedCount]));
  const list = solvedOnlyByThem(panel).sort((a, b) => (solvedCount.get(b.key) ?? 0) - (solvedCount.get(a.key) ?? 0));
  if (list.length < MIN_PROBLEMS) {
    return [emptyState(`${panel.handle} solved fewer than ${MIN_PROBLEMS} problems near your level that you did not.`)];
  }
  const rows = ui.expanded.compare ? list : list.slice(0, PILLS_SHOWN);
  return [
    el(
      'div',
      { class: 'oc-pills' },
      rows.map((p) =>
        el(
          'a',
          { class: 'oc-pill', href: problemUrl(p), target: '_blank', title: settings.hoverCards ? null : p.name },
          [
            el('span', {
              class: 'oc-pill-dot',
              style: { '--rank': settings.ratingDisplay === 'hidden' ? 'var(--site-line-strong)' : rankVar(p.rating) },
            }),
            el('span', { class: 'oc-pill-key' }, pillKey(p, settings.ratingDisplay)),
            p.name,
          ],
        ),
      ),
    ),
    list.length > PILLS_SHOWN ? moreButton(panel, 'compare', list.length - PILLS_SHOWN) : null,
  ];
}
