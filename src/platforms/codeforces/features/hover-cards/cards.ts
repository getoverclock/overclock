import { el } from '@/core/dom/create-element';
import { keepUntranslated } from '@/core/dom/untranslated';
import { formatDate } from '@/core/format/time';
import { lengthWords, timeUntil } from '@/platforms/codeforces/components/contest-card/contest-facts';
import { renderUserHandleText } from '@/platforms/codeforces/components/user-handle/user-handle';
import { rankColor } from '@/platforms/codeforces/ranks';
import { type SolveState, solveState, solveTries, solveWords } from '@/platforms/codeforces/solve-status';
import type { ProblemProgress } from '@/platforms/codeforces/submission-summary';
import { hiddenRatingLabel } from '@/platforms/codeforces/ui/hidden-rating';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';
import { ratingLevelChip } from '@/platforms/codeforces/ui/rating-level';
import { solveChanceClass, solveForecast } from '@/platforms/codeforces/ui/solve-chance';
import { VERDICT_LABELS } from '@/platforms/codeforces/verdicts';
import type { Settings } from '@/settings/settings';

import type { CardPerson, ContestCardData, ProblemCardData } from './card-data';
import {
  type ContestCardModel,
  contestCardModel,
  type ContestResult,
  contestResult,
  formatSpan,
  problemStatus,
  timerSpentMs,
  visibleParts,
} from './card-model';
import type { HoverTarget } from './link-target';

const CALENDAR_ICON = [
  'M8 2v4',
  'M16 2v4',
  'M3 10h18',
  'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
];

type Content = Parameters<typeof el>[2];

/** A card's parts: the head shows at once from the link, the body fills when the data arrives. */
export interface CardParts {
  readonly head: HTMLElement;
  readonly body: HTMLElement;
}

/** Placeholder lines shown while a card's data loads; they paint only when the load is slow. */
export function loadingBody(lines: number): HTMLElement[] {
  return Array.from({ length: lines }, (_, i) =>
    el('span', {
      class: 'oc-skeleton oc-skeleton--text',
      style: { width: `${String(92 - i * 22)}%` },
      'aria-hidden': 'true',
    }),
  );
}

/** What a card does about the part of its data that is not here yet. */
export type Coming =
  /** It is on the way, so its place is kept with grey lines. */
  | 'loading'
  /** Codeforces refuses, so nobody asks right now. */
  | 'resting'
  | null;

const LOADING_LINES = { problem: 2, contest: 2, user: 4 } as const;

export function comingLines(coming: Coming, kind: HoverTarget['kind']): HTMLElement[] {
  if (coming === 'loading') return loadingBody(LOADING_LINES[kind]);
  return coming === 'resting' ? [errorLine('More details when Codeforces answers again.')] : [];
}

/** The one quiet line a card shows when its data could not load. */
export function errorLine(text: string): HTMLElement {
  return el('div', { class: 'oc-hovercard__line' }, text);
}

const fact = (value: Content, label: string, valueColor?: string): HTMLElement =>
  el('div', { class: 'oc-hovercard__fact', style: valueColor ? { '--rank': valueColor } : null }, [
    el('b', {}, value),
    el('span', {}, label),
  ]);

const facts = (items: readonly (HTMLElement | false | null)[]): HTMLElement | null => {
  const shown = items.filter((item): item is HTMLElement => !!item);
  return shown.length ? el('div', { class: 'oc-hovercard__facts' }, shown) : null;
};

const line = (content: Content, className = ''): HTMLElement =>
  el('div', { class: `oc-hovercard__line ${className}`.trim() }, content);

const foot = (content: Content): HTMLElement => el('div', { class: 'oc-hovercard__foot' }, content);

function signed(value: number): string {
  return value > 0 ? `+${String(value)}` : value < 0 ? `−${String(-value)}` : '0';
}

/** One person's line on a card: who, then what they did, then a number that belongs to it. */
const personRow = (who: Content, did: HTMLElement, number: Content, numberColor?: string): HTMLElement =>
  el('div', { class: 'oc-hovercard__person' }, [
    el('span', { class: 'oc-hovercard__who' }, who),
    did,
    el('span', { class: 'oc-hovercard__count oc-num', style: numberColor ? { '--rank': numberColor } : null }, number),
  ]);

const people = (rows: readonly (HTMLElement | false | null)[]): HTMLElement | null => {
  const shown = rows.filter((row): row is HTMLElement => !!row);
  return shown.length ? el('div', { class: 'oc-hovercard__people' }, shown) : null;
};

const handleOf = ({ handle, rankClass }: CardPerson): HTMLElement =>
  renderUserHandleText({ handle, rankClass }, { friendMark: false });

const SOLVE_STATE_CLASS: Readonly<Record<SolveState, string>> = {
  contest: 'oc-verdict--ok',
  later: 'oc-verdict--later',
  tried: 'oc-verdict--warn',
  none: 'oc-verdict--none',
};

const solveRow = (who: Content, progress: ProblemProgress | undefined): HTMLElement =>
  personRow(
    who,
    el('span', { class: `oc-verdict ${SOLVE_STATE_CLASS[solveState(progress)]}` }, solveWords(progress)),
    progress?.solvedAt ? solveTries(progress) : null,
  );

/** `solvedKnown` is false when only the rating changes of the person are stored, so nothing tells what they solved. */
function resultRow(who: Content, { rank, solved, ratingChange }: ContestResult, solvedKnown: boolean): HTMLElement {
  const parts = [rank !== null && `Rank ${rank.toLocaleString()}`, solvedKnown && `${String(solved)} solved`];
  return personRow(
    who,
    el('span', {}, parts.filter(Boolean).join(', ')),
    ratingChange === null ? null : signed(ratingChange),
    ratingChange === null ? undefined : ratingChange >= 0 ? 'var(--site-ok)' : 'var(--site-bad)',
  );
}

/** The head of a card, from what the link itself tells. */
export function cardHead(target: HoverTarget, linkText: string): HTMLElement {
  if (target.kind === 'user') {
    return el('div', { class: 'oc-hovercard__head' }, [
      el(
        'span',
        { class: 'oc-avatar oc-avatar--md', 'data-role': 'avatar', 'aria-hidden': 'true' },
        target.handle.charAt(0),
      ),
      el('div', { class: 'oc-grow' }, [
        keepUntranslated(el('div', { class: 'oc-hovercard__title oc-handle', 'data-role': 'title' }, target.handle)),
        el('div', { class: 'oc-hovercard__sub', 'data-role': 'sub' }, '\u00a0'),
      ]),
    ]);
  }
  const problem = target.kind === 'problem';
  const title = problem
    ? /^[A-Z]\d?$/.test(linkText) || linkText === target.key
      ? '\u00a0'
      : linkText
    : linkText || `Contest ${String(target.contestId)}`;
  return el('div', { class: 'oc-hovercard__head' }, [
    el('div', { class: 'oc-grow' }, [
      problem
        ? keepUntranslated(el('div', { class: 'oc-hovercard__sub oc-mono', 'data-role': 'sub' }, target.key))
        : el('div', { class: 'oc-hovercard__sub', 'data-role': 'sub' }, 'Contest'),
      el('div', { class: 'oc-hovercard__title', 'data-role': 'title' }, title),
    ]),
  ]);
}

export function setRole(head: HTMLElement, role: string, ...content: (Node | string)[]): HTMLElement | null {
  const node = head.querySelector<HTMLElement>(`[data-role="${role}"]`);
  node?.replaceChildren(...content);
  return node;
}

/**
 * Fills a problem card. Hidden ratings and tags stay hidden, and an estimate built from the rating shows only next to
 * its number. On a page of another person the card names whose status each line is. Returns false when the card would
 * say no more than the link does.
 */
export function fillProblemCard(
  parts: CardParts,
  key: string,
  data: ProblemCardData,
  settings: Settings,
  signedIn: boolean,
  inFactRow = false,
  coming: Coming = null,
): boolean {
  const { problem, listed, summary, ability, person } = data;
  const progress = summary?.problems.find((entry) => entry.key === key);
  const theirs = person?.summary?.problems.find((entry) => entry.key === key);
  const known = problem ?? listed ?? progress ?? theirs;
  const status = problemStatus(progress);
  const solved = status.kind === 'solved';
  const show = visibleParts(settings, solved);
  if (known) setRole(parts.head, 'title', known.name);
  const title = parts.head.querySelector<HTMLElement>('[data-role="title"]');
  if (title) title.hidden = !title.textContent.trim() && coming === 'resting';
  parts.head.querySelector('[data-role="rating"]')?.remove();
  const rating = Math.max(problem?.rating ?? 0, listed?.rating ?? 0, progress?.rating ?? 0, theirs?.rating ?? 0);
  if (rating) {
    const chip =
      show.rating === 'shown'
        ? el(
            'span',
            { class: 'oc-badge oc-rating oc-rating--badge', style: { '--rank': rankColor(rating) } },
            String(rating),
          )
        : show.rating === 'color'
          ? ratingLevelChip(rating)
          : hiddenRatingLabel();
    chip.dataset.role = 'rating';
    parts.head.append(chip);
  }

  const rows: (HTMLElement | null)[] = [];
  const tagged = problem ?? [listed, progress, theirs].find((entry) => entry?.tags.length);
  const tags = (tagged?.tags ?? []).filter((tag) => !tag.startsWith('*'));
  if (tags.length && !inFactRow) {
    rows.push(
      show.tags
        ? el(
            'div',
            { class: 'oc-tags oc-tags--wrap' },
            tags.map((tag) => el('span', { class: 'oc-tag' }, tag)),
          )
        : line(`${String(tags.length)} ${tags.length === 1 ? 'tag' : 'tags'} hidden`, 'oc-faint'),
    );
  }

  const forecast =
    rating && show.rating === 'shown' && ability && !solved
      ? solveForecast(ability, rating, show.tags ? tags : [])
      : null;
  rows.push(
    facts([
      !inFactRow && !!problem?.solvedCount && fact(problem.solvedCount.toLocaleString(), 'Solved by'),
      !!forecast &&
        settings.solveChance &&
        el('div', { class: `oc-hovercard__fact${solveChanceClass(forecast.probability, forecast.vague)}` }, [
          el('b', {}, `${String(forecast.percent)}%`),
          el('span', {}, 'Your chance'),
        ]),
      !!forecast?.time && fact(`${String(forecast.time.middle)} min`, 'Usual time'),
      solved && fact(status.tries === 1 ? 'First try' : `${String(status.tries)} tries`, 'Your attempts'),
    ]),
  );

  const extras: HTMLElement[] = [];
  const spent = timerSpentMs(data.timer);
  if (spent >= 60_000)
    extras.push(el('span', { class: 'oc-badge' }, `Timer ${formatSpan(spent / 1000).replace(/ \d+ s$/, '')}`));
  if (data.hasNote) extras.push(el('span', { class: 'oc-badge' }, 'Note'));
  if (!inFactRow) rows.push(...comingLines(coming, 'problem'));
  const statusKnown = signedIn && !!summary;
  if (person && !inFactRow) {
    if (extras.length) rows.push(line(extras));
    rows.push(
      people([!!person.summary && solveRow(handleOf(person), theirs), statusKnown && solveRow('You', progress)]),
    );
  } else if (statusKnown) {
    const statusText =
      status.kind === 'solved'
        ? el('span', { class: 'oc-verdict oc-verdict--ok oc-grow' }, [
            'Solved ',
            el('time', { datetime: new Date(status.at * 1000).toISOString() }, formatDate(status.at)),
          ])
        : status.kind === 'tried'
          ? el(
              'span',
              { class: 'oc-verdict oc-verdict--warn oc-grow' },
              `Tried ${String(status.tries)}×, ${(VERDICT_LABELS[status.lastVerdict] ?? status.lastVerdict).toLowerCase()}`,
            )
          : el('span', { class: 'oc-grow' }, 'Not tried yet');
    // While Codeforces refuses, the stored submissions can be old, so only what they do hold is said.
    const isUnsure = coming === 'resting' && status.kind === 'new';
    if (!inFactRow) {
      if (!isUnsure || extras.length)
        rows.push(foot([isUnsure ? el('span', { class: 'oc-grow' }) : statusText, ...extras]));
    } else if (status.kind !== 'new' || extras.length) rows.unshift(line([statusText, ...extras]));
  } else if (extras.length) {
    rows.push(inFactRow ? line(extras) : foot([el('span', { class: 'oc-grow' }), ...extras]));
  }
  const shown = rows.filter((r): r is HTMLElement => !!r);
  parts.body.replaceChildren(...shown);
  return shown.length > 0;
}

const PHASE_LABELS: Readonly<Record<ContestCardModel['phase'], string>> = {
  upcoming: 'upcoming',
  running: 'running now',
  testing: 'system testing',
  finished: 'finished',
};

/** What a filled contest card holds. */
export interface FilledContestCard {
  /** Refreshes the countdown; `null` when the contest has none. */
  readonly tick: (() => void) | null;
  /** False when the card has nothing to show. */
  readonly shown: boolean;
}

/**
 * Fills a contest card. In a row that already shows the contest's name, start and length (`inFactRow`), the card
 * holds only the user's result. On a page of another person each result has the name of the person it belongs to.
 */
export function fillContestCard(
  parts: CardParts,
  contestId: number,
  data: ContestCardData,
  inFactRow = false,
  coming: Coming = null,
): FilledContestCard {
  const info = data.contests?.[contestId];
  const result = contestResult(contestId, data.myRatingChanges, data.summary?.log ?? null);
  const { person } = data;
  const theirs = person && contestResult(contestId, person.ratingChanges, person.summary?.log ?? null);
  const resultFacts =
    person && !inFactRow
      ? people([
          !!theirs && resultRow(handleOf(person), theirs, !!person.summary),
          !!result && resultRow('You', result, !!data.summary),
        ])
      : result &&
        facts([
          result.rank !== null && fact(result.rank.toLocaleString(), 'Your rank'),
          fact(String(result.solved), 'Solved'),
          result.ratingChange !== null &&
            fact(
              signed(result.ratingChange),
              'Rating',
              result.ratingChange >= 0 ? 'var(--site-ok)' : 'var(--site-bad)',
            ),
        ]);
  if (inFactRow || !info) {
    const rows = [...(resultFacts ? [resultFacts] : []), ...(inFactRow ? [] : comingLines(coming, 'contest'))];
    if (rows.length) parts.body.replaceChildren(...rows);
    return { tick: null, shown: rows.length > 0 };
  }
  const model = contestCardModel(info, Date.now() / 1000);
  setRole(parts.head, 'title', model.name);
  setRole(parts.head, 'sub', `${model.division ?? 'Contest'} · ${PHASE_LABELS[model.phase]}`);
  if (model.phase === 'running') parts.head.append(el('span', { class: 'oc-badge oc-badge--ok' }, 'Live'));
  const start = new Date(model.startSeconds * 1000);
  const rows: (HTMLElement | null)[] = [
    line([
      lineIcon(CALENDAR_ICON, 14),
      el('span', {}, [
        el(
          'time',
          { datetime: start.toISOString() },
          start.toLocaleString(undefined, {
            weekday: 'short',
            day: 'numeric',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          }),
        ),
        ` · Length ${lengthWords(model.durationSeconds / 60)}`,
      ]),
    ]),
    resultFacts,
  ];
  let countdown: HTMLElement | null = null;
  if (model.countdownSeconds !== null) {
    countdown = el('b', { class: 'oc-num' });
    rows.push(foot(el('span', {}, [model.phase === 'upcoming' ? 'Starts in ' : 'Ends in ', countdown])));
  }
  parts.body.replaceChildren(...rows.filter((r): r is HTMLElement => !!r));
  if (!countdown) return { tick: null, shown: true };
  const node = countdown;
  const end = model.phase === 'upcoming' ? model.startSeconds : model.startSeconds + model.durationSeconds;
  const tick = (): void => {
    node.textContent = timeUntil(end * 1000 - Date.now());
  };
  tick();
  return { tick, shown: true };
}
