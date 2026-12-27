import { el } from '@/core/dom/create-element';
import { prepareModel } from '@/platforms/codeforces/analytics/skill-model';
import { problemUrl } from '@/platforms/codeforces/problem-url';
import { PROBLEM_RATINGS } from '@/platforms/codeforces/ranks';
import { rankAt } from '@/platforms/codeforces/rating-graph/model';
import { solveTries, solveWords } from '@/platforms/codeforces/solve-status';
import type { ProblemProgress } from '@/platforms/codeforces/submission-summary';
import {
  ratingDisplayOf,
  ratingLevelChip,
  ratingLevelIndex,
  ratingLevelName,
  ratingRangeFor,
} from '@/platforms/codeforces/ui/rating-level';
import { rankVar } from '@/platforms/codeforces/ui/rating-result';
import type { RatingDisplay } from '@/settings/settings';

import { type ProfilePanel, solvedByMe } from './panel-state';
import { countTicks, emptyState } from './panel-widgets';
import { practiceSpread } from './practice-facts';
import { levelBand } from './topics-section';

/** One bar of the rating chart; rating 0 holds unrated problems. */
interface RatingBucket {
  readonly r: number;
  readonly label: string;
  readonly solved: ProblemProgress[];
  readonly tried: ProblemProgress[];
  /** The signed-in user's solves at this rating, when comparing. */
  readonly mine: number | null;
}

/** Fewer tried and not solved problems than this show only in the tooltip, so the chart is not a row of slivers. */
const MIN_TRIED_SHOWN = 3;
/** The chart ends at the last rating that draws a mark, but never shows fewer bars than this (800 to 1600). */
const MIN_BARS = 9;

/** The body of "Solved by rating" for a person without a submission, where the chart would be bare axes. */
export const nothingSolved = ({ viewingSelf, handle }: Pick<ProfilePanel, 'viewingSelf' | 'handle'>): Element =>
  emptyState(
    viewingSelf ? 'The problems you solve stand here by rating.' : `${handle} has not submitted a solution yet.`,
    viewingSelf ? { href: '/problemset?order=BY_SOLVED_DESC', label: 'Problems most people solved' } : null,
  );

/**
 * The body of "Solved by rating": a bar per rating in the rating graph's band color, tried and not solved stacked on it
 * in the muted series, and the problems of the selected bar. `compareOverlay` marks the signed-in user's solves. A
 * problem whose number does not show is never placed on a bar: the bar would tell its rating.
 */
export function ratingSection(
  panel: ProfilePanel,
  solvedInRange: readonly ProblemProgress[],
  attemptedInRange: readonly ProblemProgress[],
  compareOverlay: boolean,
): Element[] {
  const { settings, ui, data } = panel;
  const comparing = compareOverlay && !!data.me;
  const mine = solvedByMe(panel);
  const displayOf = (p: ProblemProgress): RatingDisplay => ratingDisplayOf(settings, mine.has(p.key));
  const triedOnBars = attemptedInRange.filter((p) => displayOf(p) === 'shown');
  const mySolved = comparing ? (data.me?.problems.filter((p) => p.solvedAt) ?? null) : null;
  const inRange: RatingBucket[] = PROBLEM_RATINGS.filter((r) => r >= settings.minRating && r <= settings.maxRating).map(
    (r) => ({
      r,
      label: String(r),
      solved: solvedInRange.filter((p) => p.rating === r),
      tried: triedOnBars.filter((p) => p.rating === r),
      mine: mySolved ? mySolved.filter((p) => p.rating === r).length : null,
    }),
  );
  const lastWithMark = inRange.findLastIndex((b) => b.solved.length || b.tried.length >= MIN_TRIED_SHOWN || b.mine);
  const buckets = inRange.slice(0, Math.max(MIN_BARS, lastWithMark + 1));
  if (settings.showUnrated) {
    buckets.push({
      r: 0,
      label: 'N/A',
      solved: solvedInRange.filter((p) => !p.rating),
      tried: attemptedInRange.filter((p) => !p.rating && displayOf(p) !== 'hidden'),
      mine: mySolved ? mySolved.filter((p) => !p.rating).length : null,
    });
  }
  const top = Math.max(
    1,
    ...buckets.map((b) =>
      Math.max(b.solved.length + (b.tried.length >= MIN_TRIED_SHOWN ? b.tried.length : 0), b.mine ?? 0),
    ),
  );
  const columns = buckets.map((b) => {
    const s = b.solved.length;
    const t = b.tried.length;
    const selected = ui.selectedBucket === b.r;
    const text = `${b.label}: ${s} solved${panel.viewingSelf ? '' : ` by ${panel.handle}`}${t ? `, ${t} tried and not solved` : ''}${b.mine !== null ? `, you ${b.mine}` : ''}`;
    return el(
      'button',
      {
        type: 'button',
        class: 'oc-bars__col',
        'aria-pressed': selected ? 'true' : 'false',
        'aria-label': `${text}. Show its problems`,
        'data-focus-key': `bar-${b.r}`,
        'data-tip': text,
        style: { '--v': s, '--t': t >= MIN_TRIED_SHOWN ? t : null, '--rank': `var(--oc-rank-${rankAt(b.r).id}-band)` },
        'data-oc-works-alone': 'rating-bar',
        onclick: () => {
          ui.selectedBucket = selected ? null : b.r;
          panel.render();
        },
      },
      [
        t >= MIN_TRIED_SHOWN ? el('i', { class: 'oc-bars__tried' }) : null,
        s ? el('i', { class: 'oc-bars__bar' }) : null,
        b.mine ? el('i', { class: 'oc-bars__me', style: { '--me': b.mine } }) : null,
        el('span', { class: 'oc-bars__x' }, b.label),
      ],
    );
  });
  const model = panel.viewingSelf ? prepareModel({ handle: panel.handle, viewingSelf: true, D: data }) : null;
  const spread = model && practiceSpread(model);
  const [low, high] = levelBand(panel);
  const lines = [0, ...countTicks(top)].map((v) =>
    el('span', { class: 'oc-bars__line' + (v ? '' : ' oc-bars__line--base'), style: { '--at': v } }, el('b', {}, v)),
  );
  const parts: Element[] = [
    el('div', { class: 'oc-bars', style: { '--max': Math.ceil(top * 1.1), '--bars': buckets.length } }, [
      ...lines,
      el('div', { class: 'oc-bars__plot' }, columns),
    ]),
    el('div', { class: 'oc-legend' }, [
      triedOnBars.length
        ? el('span', {}, [el('i', { class: 'oc-legend__key oc-legend__key--tried' }), 'Tried, not solved'])
        : null,
      comparing
        ? el('span', {}, [el('i', { class: 'oc-legend__key oc-legend__key--me' }), `${panel.signedInHandle} (you)`])
        : null,
      el('span', { class: 'oc-legend__hint' }, 'Select a bar to list its problems'),
      spread
        ? el('span', { class: 'oc-legend__fact' }, [
            spread,
            el('a', { class: 'oc-link', href: `/problemset?tags=${low}-${high}`, target: '_blank' }, 'Near my level'),
          ])
        : null,
    ]),
  ];
  if (ui.selectedBucket !== null) {
    const bucket = buckets.find((b) => b.r === ui.selectedBucket);
    if (bucket) {
      parts.push(bucketDetail(panel, bucket, displayOf));
      const level = levelDetail(panel, bucket.r, [...attemptedInRange, ...solvedInRange], displayOf);
      if (level) parts.push(level);
    }
  }
  return parts;
}

/** The problems of one rating as one list: not solved first, most recent attempt first, then solved, most recent first. */
export function bucketProblemsUnsolvedFirst(problems: readonly ProblemProgress[]): ProblemProgress[] {
  return problems.toSorted(
    (x, y) =>
      Number(!!x.solvedAt) - Number(!!y.solvedAt) || (x.solvedAt ? y.solvedAt - x.solvedAt : y.lastAt - x.lastAt),
  );
}

/** In the color mode: the problems of the selected bar's level whose number does not show, as one group. */
function levelDetail(
  panel: ProfilePanel,
  rating: number,
  problems: readonly ProblemProgress[],
  displayOf: (problem: ProblemProgress) => RatingDisplay,
): HTMLElement | null {
  const list = problems.filter(
    (p) => p.rating && displayOf(p) === 'color' && ratingLevelIndex(p.rating) === ratingLevelIndex(rating),
  );
  if (!rating || !list.length) return null;
  const open = list.filter((p) => !p.solvedAt).length;
  return el('div', { class: 'oc-drawer', 'data-oc-level-group': '' }, [
    el('div', { class: 'oc-drawer-head' }, [
      ratingLevelChip(rating),
      el('strong', {}, ratingLevelName(rating)),
      el('span', {}, open ? `${open} to upsolve` : `${list.length} solved`),
    ]),
    el(
      'div',
      { class: 'oc-pills' },
      bucketProblemsUnsolvedFirst(list).map((p) => problemPill(panel, p)),
    ),
  ]);
}

function bucketDetail(
  panel: ProfilePanel,
  bucket: RatingBucket,
  displayOf: (problem: ProblemProgress) => RatingDisplay,
): HTMLElement {
  const { ratingDisplay } = panel.settings;
  const solved = bucket.solved;
  const tried = bucket.tried;
  const listed = [...tried, ...solved].filter((p) => !p.rating || displayOf(p) === 'shown');
  const [low, high] = ratingRangeFor({ ratingDisplay }, bucket.r, bucket.r);
  return el('div', { class: 'oc-drawer' }, [
    el('div', { class: 'oc-drawer-head' }, [
      el('strong', { style: { '--rank': rankVar(bucket.r) } }, bucket.r ? `Rating ${bucket.r}` : 'Unrated'),
      el('span', {}, `${solved.length} solved${tried.length ? `, ${tried.length} to upsolve` : ''}`),
      bucket.r
        ? el(
            'a',
            { class: 'oc-link', href: `/problemset?tags=${low}-${high}`, target: '_blank' },
            low === high ? `All ${low} problems` : `All problems rated ${low} to ${high}`,
          )
        : null,
    ]),
    el(
      'div',
      { class: 'oc-pills' },
      bucketProblemsUnsolvedFirst(listed).map((p) => problemPill(panel, p)),
    ),
    ratingDisplay === 'hidden'
      ? el('p', { class: 'oc-drawer-note' }, 'Problems whose rating is hidden are not listed here.')
      : null,
  ]);
}

function problemPill({ viewingSelf, handle, settings }: ProfilePanel, problem: ProblemProgress): HTMLElement {
  const status = solveWords(problem, viewingSelf ? 'you' : handle);
  const tries = problem.solvedAt ? `, ${solveTries(problem)}` : '';
  const name = `${problem.key} ${problem.name}: ${status}${tries}`;
  return el(
    'a',
    {
      class: `oc-pill oc-pill-${problem.solvedAt ? 'solved' : 'tried'}`,
      href: problemUrl(problem),
      target: '_blank',
      'aria-label': name,
      // The hover card of the link says the same.
      title: settings.hoverCards ? null : name,
    },
    [el('span', { class: 'oc-pill-key' }, problem.key), problem.name],
  );
}
