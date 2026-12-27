import { type Child, el } from '@/core/dom/create-element';
import { keepUntranslated } from '@/core/dom/untranslated';
import { byUser } from '@/core/dom/user-gesture';
import { formatDate, timeAgo } from '@/core/format/time';
import type { Ability, StoredSpeedFit } from '@/platforms/codeforces/analytics/skill-model';
import type { ProblemsetProblem } from '@/platforms/codeforces/api/queries';
import type { ParticipantTypeCode } from '@/platforms/codeforces/submission-summary';
import { hiddenRatingMark } from '@/platforms/codeforces/ui/hidden-rating';
import { ratingDisplayOf, ratingLevelChip } from '@/platforms/codeforces/ui/rating-level';
import { showToast } from '@/platforms/codeforces/ui/toast-stack';
import { type RatingDisplay, saveSettings, type Settings } from '@/settings/settings';
import { count } from '@/telemetry/count';

import { type DebriefShape, forgetAllDebriefs, forgetDebrief, type ResultWords } from './debrief-place';

/** One submission of the user in this contest. */
interface ContestSubmission {
  readonly idx: string;
  readonly verdict: string;
  readonly t: number;
  /** Seconds since the start of the user's run. */
  readonly rel: number;
  readonly pt: ParticipantTypeCode;
}

/** One run of the user in this contest: the official round, a virtual run or out of competition. */
export interface ContestRun {
  readonly pt: ParticipantTypeCode;
  readonly start: number;
  readonly subs: ContestSubmission[];
}

/** The ability before the contest, with the speed model to predict solve times. */
export interface AbilityBefore extends Ability {
  readonly speed: StoredSpeedFit | null | undefined;
}

/** One problem of the contest and how the user did on it. */
export interface DebriefRow {
  readonly problem: ProblemsetProblem;
  /** Estimated rating while Codeforces has not rated the problem. */
  readonly estimate: number | undefined;
  readonly accepted: ContestSubmission | undefined;
  readonly tried: boolean;
  /** Wrong tries before the accept, or all wrong tries. Compilation errors and skipped runs do not count. */
  readonly fails: number;
  readonly chance: number | null;
  readonly upsolvedAt: number | null;
  /** Codeforces shows it as solved, but by no submission of this run or after it: earlier, or in a twin contest. */
  readonly solvedElsewhere?: boolean;
  /** Minutes since the previous accept. */
  took: number;
  /** Usual minutes for this rating, from the speed model. */
  expect: number | null;
}

/** The user's rating before and after a rated round. */
export interface RatingMove {
  readonly from: number;
  readonly to: number;
}

export interface DebriefOptions {
  readonly settings: Settings;
  readonly contestId: number;
  readonly run: ContestRun;
  readonly rows: readonly DebriefRow[];
  readonly before: AbilityBefore | null;
  readonly duration: number;
  readonly ratingMove: RatingMove | null;
}

const PARTICIPATION_LABELS: Partial<Record<ParticipantTypeCode, string>> = {
  C: 'Rated round',
  V: 'Virtual contest',
  O: 'Out of competition',
};
const SECONDS_PER_DAY = 86_400;

const RANK_TOKENS_BY_MIN_RATING: readonly (readonly [number, string])[] = [
  [3000, 'legendary'],
  [2400, 'red'],
  [2100, 'orange'],
  [1900, 'violet'],
  [1600, 'blue'],
  [1400, 'cyan'],
  [1200, 'green'],
  [0, 'gray'],
];

function formatContestTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
}

function wrongTries(count: number): string {
  return `${count} wrong ${count === 1 ? 'try' : 'tries'}`;
}

/** Turns the feature off everywhere, as its switch in the settings does; `remove` takes this debrief off the page. */
function turnOffButton(remove: () => void): HTMLElement {
  return el(
    'button',
    {
      type: 'button',
      class: 'oc-button oc-button--ghost oc-button--sm',
      title: 'Show no debrief on any contest. The switch Contest debrief in the settings turns them on again.',
      onclick: byUser(() => {
        void saveSettings({ debrief: false });
        forgetAllDebriefs();
        remove();
        showToast({
          title: 'Contest debriefs are off',
          text: 'The switch Contest debrief in the Overclock settings turns them on again.',
        });
      }),
    },
    'Turn off debriefs',
  );
}

function debriefHead(card: HTMLElement, sub: string, subTitle: string | null, tools: Child[]): HTMLElement {
  return el('div', { class: 'oc-debrief__head' }, [
    el('h2', { class: 'oc-debrief__title' }, 'Contest debrief'),
    sub ? el('span', { class: 'oc-debrief__sub', title: subTitle }, sub) : null,
    el('div', { class: 'oc-debrief__tools' }, [
      ...tools,
      card.hasAttribute(FOLDED_ATTRIBUTE) ? unfoldButton(card) : null,
      turnOffButton(() => {
        card.remove();
      }),
    ]),
  ]);
}

/** Marks a card at the column end that shows its head row alone. */
const FOLDED_ATTRIBUTE = 'data-oc-folded';

function unfoldButton(card: HTMLElement): HTMLElement {
  const button = el(
    'button',
    {
      type: 'button',
      class: 'oc-button oc-button--sm',
      'data-oc-works-alone': 'show-debrief',
      onclick: byUser(() => {
        card.removeAttribute(FOLDED_ATTRIBUTE);
        button.remove();
      }),
    },
    'Show the debrief',
  );
  return button;
}

/**
 * Folds a card at the column end to its head row when the footer is on screen, because the whole card would push the
 * footer away under the pointer. Call it before the card is filled.
 */
export function foldOverFooter(card: HTMLElement): void {
  const footer = document.querySelector('#footer')?.getBoundingClientRect();
  if (footer && footer.height > 0 && footer.top < innerHeight && footer.bottom > 0) {
    card.setAttribute(FOLDED_ATTRIBUTE, '');
  }
}

function columnHeads(): HTMLElement {
  return el(
    'div',
    { class: 'oc-debrief__row oc-debrief__colheads', role: 'row' },
    (
      [
        ['Problem', ''],
        ['Rating', ' oc-debrief__num'],
        ['Chance', ' oc-debrief__num'],
        ['Result', ''],
        ['Solve time', ''],
      ] as const
    ).map(([text, cls]) => el('span', { role: 'columnheader', class: `oc-debrief__cell${cls}` }, text)),
  );
}

/** Marks a card or foot whose loading shape already took its room, so its content keeps at least that height. */
const RESERVED_ATTRIBUTE = 'data-oc-reserved';

/** Runs `draw`, which replaces what `node` holds, and keeps the room of a loading shape so nothing below moves. */
function drawInReservedRoom(node: HTMLElement, draw: () => void): void {
  if (node.hasAttribute(RESERVED_ATTRIBUTE) && node.getAttribute('aria-busy') === 'true') {
    node.style.minHeight = `${node.getBoundingClientRect().height}px`;
  }
  draw();
  node.removeAttribute('aria-busy');
}

function skeletonFoot({ lines }: DebriefShape, className: string): HTMLElement {
  return el(
    'div',
    { class: className, 'aria-hidden': 'true' },
    lines.map((count) =>
      el(
        'p',
        { class: 'oc-debrief__summary oc-debrief__skel--lines', style: { '--oc-debrief-lines': count } },
        el('span', { class: 'oc-skeleton oc-skeleton--text' }),
      ),
    ),
  );
}

function skeletonRow(): HTMLElement {
  return el(
    'div',
    { class: 'oc-debrief__row', 'aria-hidden': 'true' },
    ['oc-debrief__skel--name', 'oc-debrief__skel--num', 'oc-debrief__skel--num', '', ''].map((size) =>
      el('span', { class: 'oc-debrief__cell' }, el('span', { class: `oc-skeleton oc-skeleton--text ${size}` })),
    ),
  );
}

/**
 * Adds an empty debrief card. Under the problem table it needs the shape it will have, or a page that is not drawn yet,
 * because Codeforces blocks follow it there; at the end of the content column no block follows it.
 */
export function mountDebrief(
  place: 'under-table' | 'column-end',
  shape: DebriefShape | null = null,
): HTMLElement | null {
  const table = document.querySelector('table.problems');
  const anchor = table?.closest('.datatable') ?? table;
  if (!anchor) return null;
  const card = el('section', { class: 'oc oc-debrief', 'aria-label': 'Contest debrief', 'aria-busy': 'true' });
  if (shape) {
    card.setAttribute(RESERVED_ATTRIBUTE, '');
    card.append(
      debriefHead(card, '', null, []),
      el('div', { class: 'oc-debrief__table', role: 'table' }, [
        columnHeads(),
        ...Array.from({ length: shape.rows }, skeletonRow),
      ]),
      skeletonFoot(shape, 'oc-debrief__foot'),
    );
  }
  if (place === 'under-table') anchor.after(card);
  else {
    card.classList.add('oc-debrief--end');
    (anchor.closest('#pageContent') ?? anchor.parentElement ?? document.body).append(card);
  }
  return card;
}

/** Replaces the card's content with one sentence: why there is no debrief to show. */
export function showDebriefMessage(card: HTMLElement, text: string): void {
  drawInReservedRoom(card, () => {
    card.replaceChildren(debriefHead(card, '', null, []), el('p', { class: 'oc-debrief__message' }, text));
  });
}

const NOT_TRIED = 'Not tried';
const UPSOLVE = 'Upsolve';

/** What the card and the table show: the head line, the rating move, the foot sentences and each row's parts. */
function debriefModel({ settings, contestId, run, rows, before, duration, ratingMove }: DebriefOptions) {
  const solved = rows.filter((r) => r.accepted).length;
  const displayOf = (r: DebriefRow): RatingDisplay =>
    ratingDisplayOf(settings, !!r.accepted || !!r.upsolvedAt || !!r.solvedElsewhere);
  const showRating = (r: DebriefRow): boolean => displayOf(r) !== 'hidden';
  const showChance = (r: DebriefRow): boolean => settings.solveChance && displayOf(r) === 'shown';
  const slow = rows
    .filter((r) => r.accepted && displayOf(r) === 'shown' && r.expect && r.took - r.expect >= 8)
    .sort((a, b) => b.took - (b.expect ?? 0) - (a.took - (a.expect ?? 0)))[0];
  const missed = rows
    .filter((r) => !r.accepted && !r.solvedElsewhere && r.chance !== null && r.chance >= 0.45)
    .sort((a, b) => (b.chance ?? 0) - (a.chance ?? 0))[0];
  const windowEnd = run.start + duration + 4 * SECONDS_PER_DAY;
  // While numbers do not show, a problem without the button would read as "too hard for you".
  const isUpsolveTarget = (r: DebriefRow): boolean =>
    !r.accepted &&
    !r.upsolvedAt &&
    !r.solvedElsewhere &&
    (displayOf(r) !== 'shown' || (r.chance !== null && r.chance >= 0.2));
  const hasTargets = rows.some(isUpsolveTarget);

  const summary: string[] = [];
  if (rows.some((r) => displayOf(r) !== 'shown')) {
    summary.push(`You solved ${solved} of ${rows.length}.`);
  } else if (before && rows.some((r) => r.chance === null)) {
    summary.push('Some problems have no rating yet, so there is no expected count to compare with.');
  } else if (before) {
    const expected = rows.reduce((t, r) => t + (r.chance ?? 0), 0);
    const d = solved - expected;
    summary.push(
      Math.abs(d) < 0.5
        ? `You solved ${solved}, as expected from your solve ability then (${Math.round(before.m)}).`
        : `You solved ${solved}, ${Math.abs(d).toFixed(1)} ${d > 0 ? 'more' : 'fewer'} than the ${expected.toFixed(1)} expected from your solve ability then (${Math.round(before.m)}).`,
    );
  } else summary.push('Open your profile once to compare with your models.');
  if (missed && showChance(missed)) {
    const pct = Math.round(100 * (missed.chance ?? 0));
    summary.push(
      `${missed.problem.index} was ${/^(8|11|18)/.test(String(pct)) ? 'an' : 'a'} ${pct}% problem for you and stayed unsolved.`,
    );
  } else if (slow) {
    summary.push(`${slow.problem.index} took ${slow.took - (slow.expect ?? 0)} min longer than your usual.`);
  }
  const notes: string[] = [];
  if (hasTargets) {
    notes.push(
      Date.now() / 1000 < windowEnd
        ? `Upsolve by ${new Date(windowEnd * 1000).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}: after about 4 days most misses stay unsolved.`
        : 'Most misses stay unsolved after about 4 days, so upsolve the open ones soon.',
    );
  }
  if (rows.some((r) => r.estimate && !r.problem.rating && showRating(r))) {
    notes.push('Ratings marked ≈ are estimates until Codeforces rates these problems.');
  }

  const resultCell = (r: DebriefRow): Child[] => {
    if (r.accepted) {
      return [
        el(
          'span',
          { class: 'oc-debrief__verdict oc-debrief__verdict--ok' },
          `Solved at ${formatContestTime(r.accepted.rel)}`,
        ),
        r.fails
          ? el(
              'span',
              {
                class: 'oc-debrief__tries',
                title: `${wrongTries(r.fails)} before the accepted solution`,
                'aria-label': `${wrongTries(r.fails)} before the accepted solution`,
              },
              `+${r.fails}`,
            )
          : null,
      ];
    }
    if (r.upsolvedAt) {
      return [
        el(
          'span',
          { class: 'oc-debrief__verdict oc-debrief__verdict--up' },
          `Upsolved ${timeAgo(r.upsolvedAt * 1000)}`,
        ),
      ];
    }
    if (r.solvedElsewhere) {
      return [
        el(
          'span',
          {
            class: 'oc-debrief__verdict oc-debrief__verdict--up',
            title: 'You solved this problem before this run or in another contest that has it',
          },
          'Solved outside this run',
        ),
        r.fails ? el('span', { class: 'oc-debrief__tries' }, `${wrongTries(r.fails)} in it`) : null,
      ];
    }
    if (r.tried) return [el('span', { class: 'oc-debrief__verdict oc-debrief__verdict--warn' }, wrongTries(r.fails))];
    return [el('span', {}, NOT_TRIED)];
  };
  const paceCell = (r: DebriefRow): Child => {
    if (isUpsolveTarget(r)) {
      return el(
        'a',
        {
          class: 'oc-button oc-button--sm oc-debrief__upsolve',
          href: `/contest/${contestId}/problem/${r.problem.index}`,
        },
        UPSOLVE,
      );
    }
    if (!r.accepted || r.expect === null || displayOf(r) !== 'shown') return null;
    const d = r.took - r.expect;
    return el(
      'span',
      {
        class: 'oc-debrief-pace__words',
        title: `${r.took} min since the previous accept; your usual for this rating is ${r.expect} min`,
      },
      Math.abs(d) < 5 ? `${r.took} min, on pace` : `${r.took} min, ${Math.abs(d)} ${d > 0 ? 'slower' : 'faster'}`,
    );
  };
  const ratingText = (r: DebriefRow): HTMLElement => {
    const shown = r.problem.rating || r.estimate;
    const estimated = !r.problem.rating && !!r.estimate;
    if (shown && !showRating(r))
      return el('span', { class: 'oc-debrief__rating oc-debrief__rating--hidden' }, hiddenRatingMark());
    const levelOnly = displayOf(r) === 'color';
    return el(
      'span',
      {
        class: levelOnly ? 'oc-debrief__rating oc-debrief__rating--level' : 'oc-debrief__rating',
        title: levelOnly
          ? null
          : estimated
            ? 'Estimated rating, from how many people solved it and its place in the round'
            : 'Problem rating',
        'data-rank':
          shown && !levelOnly ? (RANK_TOKENS_BY_MIN_RATING.find(([min]) => shown >= min)?.[1] ?? 'gray') : null,
      },
      levelOnly
        ? shown
          ? [estimated ? '≈' : null, ratingLevelChip(shown, { estimated })]
          : ''
        : r.problem.rating || (r.estimate ? `≈${r.estimate}` : ''),
    );
  };
  const chanceText = (r: DebriefRow): string => (r.chance === null ? '' : `${Math.round(100 * r.chance)}%`);

  const change = ratingMove ? ratingMove.to - ratingMove.from : null;
  const tools: Child[] =
    ratingMove && change !== null
      ? [
          el(
            'span',
            {
              class: `oc-badge${change > 0 ? ' oc-badge--ok' : change < 0 ? ' oc-badge--bad' : ''}`,
              title: 'Rating change in this round',
            },
            change > 0 ? `+${change}` : String(change),
          ),
          el('span', { class: 'oc-debrief__move' }, `${ratingMove.from} to ${ratingMove.to}`),
        ]
      : [];
  return {
    sub: `${PARTICIPATION_LABELS[run.pt] ?? 'Participation'} · ${solved} of ${rows.length} solved`,
    subTitle: formatDate(run.start),
    tools,
    summary,
    notes,
    showChance,
    resultCell,
    paceCell,
    ratingText,
    chanceText,
  };
}

const CONTEST_CHANCE_TITLE = 'Your chance to solve it in the contest, from your solve ability before the contest';

function debriefFoot(summary: readonly string[], notes: readonly string[], className: string): HTMLElement {
  return el('div', { class: className }, [
    el('p', { class: 'oc-debrief__summary' }, summary.join(' ')),
    ...notes.map((note) => el('p', { class: 'oc-debrief__note' }, note)),
  ]);
}

/** Fills the card: each problem against what the models expected, and what to upsolve. */
export function showDebrief(card: HTMLElement, options: DebriefOptions): void {
  const { contestId, rows } = options;
  const model = debriefModel(options);
  const { showChance, resultCell, paceCell, ratingText, chanceText } = model;
  const problemRow = (r: DebriefRow): HTMLElement => {
    const ratingCell = el('span', { role: 'cell', class: 'oc-debrief__cell oc-debrief__num' });
    const chanceCell = el('span', {
      role: 'cell',
      class: 'oc-debrief__cell oc-debrief__num oc-debrief__meta',
      title: CONTEST_CHANCE_TITLE,
    });
    ratingCell.append(ratingText(r));
    if (showChance(r)) chanceCell.append(chanceText(r));
    return el('div', { class: 'oc-debrief__row', role: 'row' }, [
      el('span', { role: 'cell', class: 'oc-debrief__cell oc-debrief__problem' }, [
        keepUntranslated(el('span', { class: 'oc-debrief__index' }, r.problem.index)),
        el(
          'a',
          {
            class: 'oc-debrief__name',
            href: `/contest/${contestId}/problem/${r.problem.index}`,
            onclick: () => {
              count('debrief.open');
            },
          },
          r.problem.name,
        ),
      ]),
      ratingCell,
      chanceCell,
      el('span', { role: 'cell', class: 'oc-debrief__cell oc-debrief__result' }, resultCell(r)),
      el('span', { role: 'cell', class: 'oc-debrief__cell oc-debrief__meta' }, paceCell(r)),
    ]);
  };

  drawInReservedRoom(card, () => {
    card.replaceChildren(
      debriefHead(card, model.sub, model.subTitle, model.tools),
      el('div', { class: 'oc-debrief__table', role: 'table' }, [columnHeads(), ...rows.map(problemRow)]),
      debriefFoot(model.summary, model.notes, 'oc-debrief__foot'),
    );
  });
}

/** The shape of a filled debrief, card or table foot, for the loading shape of the next visit. */
export function measureDebrief(foot: Element, rows: number): DebriefShape {
  const folded = foot.closest(`[${FOLDED_ATTRIBUTE}]`);
  folded?.removeAttribute(FOLDED_ATTRIBUTE);
  const lines = [...foot.querySelectorAll<HTMLElement>('p')].map((paragraph) => {
    const lineHeight = parseFloat(getComputedStyle(paragraph).lineHeight);
    return Math.max(1, Math.round(paragraph.getBoundingClientRect().height / lineHeight) || 1);
  });
  folded?.setAttribute(FOLDED_ATTRIBUTE, '');
  return { rows, lines };
}

/** The caption row over the problem table, with the button that hides the debrief for good. */
function tableCaption(
  table: HTMLTableElement,
  contestId: number,
  { sub, subTitle, tools }: { sub: string; subTitle: string | null; tools: Child[] },
): HTMLElement {
  return el('div', { class: 'oc oc-debrief-caption' }, [
    el('h2', { class: 'oc-debrief__title' }, 'Contest debrief'),
    sub ? el('span', { class: 'oc-debrief__sub', title: subTitle }, sub) : null,
    el('div', { class: 'oc-debrief__tools' }, [
      ...tools,
      turnOffButton(() => {
        removeDebriefFromTable(table);
        markNoDebrief(table, contestId);
      }),
    ]),
  ]);
}

function removeDebriefFromTable(table: HTMLTableElement): void {
  for (const part of tableParts(table)) part.remove();
  for (const node of table.querySelectorAll('.oc-dchance')) node.remove();
  table.removeAttribute('data-oc-debrief');
}

const tableParts = (table: HTMLTableElement): NodeListOf<HTMLElement> =>
  (table.parentElement ?? table).querySelectorAll(':scope > .oc-debrief-caption, :scope > .oc-debrief-foot');

export const debriefFootOf = (table: HTMLTableElement): HTMLElement | null =>
  table.parentElement?.querySelector<HTMLElement>(':scope > .oc-debrief-foot') ?? null;

/**
 * Puts the caption row over the problem table before the debrief has its data. The skin adapter that builds the table's
 * columns adds the Result column itself while the debrief is remembered.
 */
export function reserveDebriefCaption(table: HTMLTableElement, contestId: number): void {
  table.before(tableCaption(table, contestId, { sub: '', subTitle: null, tools: [] }));
}

/** Gives the problem table a foot as tall as the debrief's sentences will be. */
export function reserveDebriefFoot(table: HTMLTableElement, shape: DebriefShape): void {
  const foot = skeletonFoot(shape, 'oc oc-debrief-foot');
  foot.setAttribute('aria-busy', 'true');
  foot.setAttribute(RESERVED_ATTRIBUTE, '');
  table.after(foot);
}

/** The words of each Result cell, for the loading shape of the next visit. */
export function debriefResultWords(options: DebriefOptions): ResultWords[] {
  const model = debriefModel(options);
  const words = (content: Child[]): string => el('div', {}, content).textContent;
  return options.rows.map((r) => {
    const [verdict, tries] = model.resultCell(r);
    return [words([verdict]), words([tries]), words([model.paceCell(r)])];
  });
}

/** Holds the room of each Result cell with the unseen words it had, because a phone's rows wrap by them. */
export function reserveDebriefResults(table: HTMLTableElement, { results = [] }: DebriefShape): void {
  table.querySelectorAll(`td[${COLUMN}='result']`).forEach((cell, i) => {
    const [verdict, tries, pace] = results[i] ?? ['', '', ''];
    if (!verdict) return;
    const className = verdict === NOT_TRIED ? '' : 'oc-debrief__verdict oc-debrief__verdict--ok';
    cell.replaceChildren(
      el('div', { class: 'oc-debrief__result oc-debrief__held', 'aria-hidden': 'true' }, [
        el('span', { class: className }, verdict),
        tries ? el('span', { class: 'oc-debrief__tries' }, tries) : null,
      ]),
      el(
        'div',
        { class: 'oc-debrief-pace oc-debrief__held', 'aria-hidden': 'true' },
        pace
          ? el(
              'span',
              { class: pace === UPSOLVE ? 'oc-button oc-button--sm oc-debrief__upsolve' : 'oc-debrief-pace__words' },
              pace,
            )
          : null,
      ),
    );
  });
}

/** Writes why there is no debrief into the foot that was reserved for it, so nothing moves. */
export function showDebriefMessageInTable(table: HTMLTableElement, text: string): void {
  const foot = debriefFootOf(table);
  if (!foot) return;
  drawInReservedRoom(foot, () => {
    foot.removeAttribute('aria-hidden');
    foot.replaceChildren(el('p', { class: 'oc-debrief__summary' }, text));
  });
}

/**
 * Puts the debrief into the contest's own problem table: the head becomes the table's caption row, each problem's
 * result a cell of the Result column, the chance at contest time the Chance column, and the sentences the table's foot.
 */
export function showDebriefInTable(table: HTMLTableElement, options: DebriefOptions): void {
  const model = debriefModel(options);
  if (!table.parentElement) return;
  ensureResultColumn(table);
  fillProblemCells(table, options);
  table.removeAttribute('data-oc-no-debrief');
  const content = debriefFoot(model.summary, model.notes, 'oc oc-debrief-foot');
  const foot = debriefFootOf(table);
  if (foot) {
    drawInReservedRoom(foot, () => {
      foot.removeAttribute('aria-hidden');
      foot.replaceChildren(...content.childNodes);
    });
  } else table.after(content);
  table.parentElement.querySelector(':scope > .oc-debrief-caption')?.remove();
  table.before(tableCaption(table, options.contestId, model));
}

/** The rows with what Codeforces says today: a green row without an accept in or after the run was solved elsewhere. */
export function withSolvedElsewhere<T extends { readonly rows: readonly DebriefRow[] }>(table: Element, facts: T): T {
  const solvedToday = new Set(
    [...table.querySelectorAll('tr.accepted-problem td.id a')].map((link) => link.textContent.trim()),
  );
  const rows = facts.rows.map((r) =>
    !r.accepted && !r.upsolvedAt && solvedToday.has(r.problem.index) ? { ...r, solvedElsewhere: true } : r,
  );
  return { ...facts, rows };
}

/**
 * Fills the cells the problem table has for the debrief: the result where that column is drawn, the chance at contest
 * time, and the estimated rating of a problem without a rating.
 */
export function fillProblemCells(table: HTMLTableElement, options: DebriefOptions): void {
  const { rows } = options;
  const model = debriefModel(options);
  const chanceHead = table.rows[0]?.querySelector(`th[${COLUMN}='chance']`);
  chanceHead?.setAttribute('title', CONTEST_CHANCE_TITLE);
  for (const row of table.rows) {
    const index = row.querySelector('td.id a')?.textContent.trim();
    const r = rows.find((candidate) => candidate.problem.index === index);
    if (!r) continue;
    const resultCell = row.querySelector(`td[${COLUMN}='result']`);
    resultCell?.replaceChildren(
      el('div', { class: 'oc-debrief__result' }, model.resultCell(r)),
      el('div', { class: 'oc-debrief-pace' }, model.paceCell(r)),
    );
    const chanceCell = row.querySelector(`td[${COLUMN}='chance']`);
    chanceCell?.querySelector('.oc-dchance')?.remove();
    if (chanceCell && model.showChance(r)) {
      chanceCell.append(el('span', { class: 'oc-dchance', title: CONTEST_CHANCE_TITLE }, model.chanceText(r)));
    }
    const ratingCell = row.querySelector(`td[${COLUMN}='rating']`);
    ratingCell?.querySelector(':scope > .oc-debrief__rating')?.remove();
    if (ratingCell && !ratingCell.querySelector('.oc-crating') && r.estimate && !r.problem.rating) {
      ratingCell.replaceChildren(model.ratingText(r));
    }
  }
  table.setAttribute('data-oc-debrief', '');
}

const COLUMN = 'data-oc-problem-col';

/** Adds the Result column after Chance when the page did not reserve it (the first debrief of a contest). */
function ensureResultColumn(table: HTMLTableElement): void {
  if (table.querySelector(`[${COLUMN}='result']`)) return;
  for (const row of table.rows) {
    const head = row.querySelector('th') !== null;
    const before = row.querySelector(`[${COLUMN}='limits']`);
    if (!before || (!head && !row.querySelector('td.id'))) continue;
    before.before(
      el(
        head ? 'th' : 'td',
        { class: 'oc-pcol', [COLUMN]: 'result', 'data-oc-col': 'result', draggable: before.getAttribute('draggable') },
        head ? 'Result' : '',
      ),
    );
  }
  const columns = (table.getAttribute('data-oc-problem-columns') ?? '').split(' ').filter(Boolean);
  table.setAttribute(
    'data-oc-problem-columns',
    [...columns.filter((c) => c !== 'limits'), 'result', 'limits'].join(' '),
  );
}

/** Tells a table that reserved the Result column from the last visit that no debrief shows this time. */
export function markNoDebrief(table: Element | null, contestId: number): void {
  forgetDebrief(contestId);
  table?.setAttribute('data-oc-no-debrief', '');
}
