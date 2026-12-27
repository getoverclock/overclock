/** The rows of My practice. Every rating goes through the user's rating mode here, before it reaches the page. */
import { flagsOnPage } from '@/core/availability/page-start';
import { featureFlag } from '@/core/availability/remote-flags';
import { type Children, el, svg } from '@/core/dom/create-element';
import { keepUntranslated } from '@/core/dom/untranslated';
import { byUser } from '@/core/dom/user-gesture';
import { dayKey } from '@/core/format/time';
import { contestEmblem } from '@/platforms/codeforces/components/contest-card/emblem';
import { problemMarks } from '@/platforms/codeforces/components/problem-marks/problem-marks';
import { problemTileParts, type ProblemTileState } from '@/platforms/codeforces/components/problem-tile/problem-tile';
import { parseContestName } from '@/platforms/codeforces/contest-name';
import { FAVOURITE_ICON_PATHS } from '@/platforms/codeforces/favourite-icon';
import type { ContestItem, OpenItem, ProblemItem } from '@/platforms/codeforces/practice/practice-log';
import { drawsProblemTiles, splitProblemId } from '@/platforms/codeforces/problem-id';
import { problemUrl } from '@/platforms/codeforces/problem-url';
import { rankAt } from '@/platforms/codeforces/rating-graph/model';
import { isGymContest } from '@/platforms/codeforces/submission-summary';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';
import { ratingDisplayOf, ratingLevelChip } from '@/platforms/codeforces/ui/rating-level';
import type { Settings } from '@/settings/settings';

import {
  contestTitle,
  dayWords,
  openFacts,
  problemFacts,
  runMeta,
  shortContestName,
  splitKey,
  weekdayLabel,
} from './labels';
import { type RetryContext, retryControl } from './retry';

export const NOTE_ICON = [
  'M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z',
  'M9 8h6',
  'M9 12h6',
  'M9 16h3',
];
const GYM_ICON = ['M6.5 6.5v11', 'M17.5 6.5v11', 'M3 9v6', 'M21 9v6', 'M6.5 12h11'];

export interface RowContext extends RetryContext {
  /** Ids of contest rows that this view drew before all of their facts were in. What comes may not make them higher. */
  readonly drawnLate: Set<string>;
  readonly settings: Pick<Settings, 'ratingDisplay' | 'revealAfterSolve' | 'favouriteIcon' | 'practiceFacts'>;
  readonly nowMs: number;
  readonly openNote: (key: string) => void;
}

type Glyph = ProblemItem['state'];
const GLYPH_WORDS: Readonly<Record<Glyph, string>> = {
  solved: 'Solved',
  open: 'Tried, not solved',
  none: 'No submission yet',
  looked: 'Looked at',
};

/** The tile of each state. A looked at problem has the tile of an untried one, and its eye after the title. */
const GLYPH_TILES: Readonly<Record<Glyph, ProblemTileState>> = {
  solved: 'solved',
  open: 'tried',
  none: 'unsent',
  looked: 'untried',
};

/** Whether a card with these problems draws letter tiles. One ID without a letter keeps the whole card plain. */
export const cardDrawsTiles = (items: readonly { readonly key: string }[]): boolean =>
  drawsProblemTiles() && items.every(({ key }) => splitProblemId(key) !== null);

/** The ID before the title: plain text after the state's glyph, or the letter as a tile that is the state. */
function problemKey(key: string, state: Glyph, inTile: boolean): HTMLElement {
  const parts = inTile ? splitProblemId(key) : null;
  if (!parts) return keepUntranslated(el('span', { class: 'oc-practice__key' }, key));
  const label = state === 'looked' ? key : `${key}, ${GLYPH_WORDS[state].toLowerCase()}`;
  return keepUntranslated(
    el(
      'span',
      { class: 'oc-practice__key oc-practice__key--tile', role: 'img', 'aria-label': label },
      problemTileParts(parts, GLYPH_TILES[state]),
    ),
  );
}

function lookedMark(): HTMLElement {
  const mark = stateGlyph('looked');
  mark.className = 'oc-practice__looked';
  mark.dataset.tip = GLYPH_WORDS.looked;
  return mark;
}

function stateGlyph(state: Glyph): HTMLElement {
  const shapes = {
    solved: [svg('circle', { cx: 12, cy: 12, r: 10 }), svg('path', { d: 'm7.6 12.4 2.9 2.9 5.9-6.3' })],
    open: [svg('circle', { cx: 12, cy: 12, r: 9 }), svg('path', { d: 'M12 3a9 9 0 0 1 0 18z' })],
    none: [svg('circle', { cx: 12, cy: 12, r: 9, 'stroke-dasharray': '3.3 3.3' })],
    looked: [
      svg('path', { d: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z' }),
      svg('circle', { cx: 12, cy: 12, r: 3 }),
    ],
  }[state];
  return el(
    'span',
    { class: 'oc-practice__glyph', 'data-state': state, role: 'img', 'aria-label': GLYPH_WORDS[state] },
    svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, shapes),
  );
}

/** A rating as the user's mode shows it; nothing in the hidden mode, so no width or mark gives it away. */
export function ratingCell(rating: number, solved: boolean, settings: RowContext['settings']): HTMLElement | null {
  const display = rating ? ratingDisplayOf(settings, solved) : 'hidden';
  if (display === 'hidden') return null;
  if (display === 'color') return ratingLevelChip(rating);
  return el(
    'span',
    { class: 'oc-practice__rating', style: { '--oc-practice-rank': `var(${rankAt(rating).color})` } },
    rating,
  );
}

export const contestUrl = (contestId: number): string =>
  `/${isGymContest(contestId) ? 'gym' : 'contest'}/${contestId.toString()}`;

/** The page of a problem inside its contest, which exists while the contest runs, unlike its problemset page. */
export const contestProblemUrl = (key: string): string => {
  const { contestId, index } = splitKey(key);
  return `${contestUrl(contestId)}/problem/${index}`;
};

/** The class that moves the marks under the name once they would leave it less than 200 px, by how many there are. */
const widthClass = (marks: number): string =>
  marks <= 8 ? 's' : marks <= 11 ? 'm' : marks <= 14 ? 'l' : marks <= 17 ? 'xl' : 'xxl';

/** A row whose problems are not all known yet is laid out as for this many. */
const LATE_MARKS = 14;

function emblem(item: ContestItem): HTMLElement {
  const isUpsolve = item.kind === 'upsolve';
  const size = isUpsolve ? ' oc-practice__emblem--small' : '';
  if (isGymContest(item.contestId)) {
    return el(
      'span',
      {
        class: `oc-contest-emblem oc-practice__emblem oc-practice__emblem--gym${size}`,
        'data-neutral': '',
        'data-hollow': isUpsolve || null,
        'aria-hidden': 'true',
      },
      lineIcon(GYM_ICON, isUpsolve ? 14 : 18),
    );
  }
  const parsed = parseContestName(contestTitle(item));
  // On this page the hollow form means work after the contest, so an unrated run keeps the full plate.
  const node = contestEmblem({ emblem: parsed.emblem, flags: { ...parsed.flags, unrated: isUpsolve } });
  node.classList.add('oc-practice__emblem');
  if (isUpsolve) node.classList.add('oc-practice__emblem--small');
  node.removeAttribute('data-tip');
  return node;
}

function contestName(item: ContestItem): HTMLElement {
  return el(
    'a',
    {
      class: 'oc-practice__name oc-practice__cover',
      href: contestUrl(item.contestId),
      'data-focus': 'name',
    },
    contestTitle(item),
  );
}

function marksGroup(item: ContestItem, { settings, today }: RowContext): HTMLElement {
  const group = problemMarks(item.marks, {
    className: 'oc-practice__marks',
    settings,
    today,
    hrefOf: ({ key }) => contestProblemUrl(key),
  });
  for (const [i, node] of [...group.querySelectorAll<HTMLElement>('.oc-mark')].entries()) {
    const mark = item.marks[i];
    if (!mark) continue;
    node.dataset.focus = mark.key;
    if (opensNote(mark)) node.dataset.note = mark.key;
  }
  return group;
}

function metaLine(item: ContestItem, nowMs: number): Children {
  const { live, kind, facts } = runMeta(item, nowMs);
  const kindWord = el('b', {}, kind);
  const [timeLeft = '', ...rest] = facts;
  return live
    ? [
        el('span', { class: 'oc-practice__live' }, 'Running'),
        ` · ${timeLeft} · `,
        kindWord,
        ...rest.map((f) => ` · ${f}`),
      ]
    : [kindWord, ...facts.map((fact) => ` · ${fact}`)];
}

/** Draws the time left of a running row again, without touching the rest of it. */
export function redrawMeta(row: HTMLElement, item: ContestItem, nowMs: number): void {
  row.querySelector('.oc-practice__meta')?.replaceChildren(el('span', {}, metaLine(item, nowMs)));
}

/** What was solved: in the run, then apart from it what was solved before or after. */
function runCount({ marks, listComplete, solvedNow }: ContestItem): HTMLElement {
  const inRun = marks.filter((mark) => mark.state === 'in').length;
  const before = marks.filter((mark) => mark.state === 'later' && mark.solvedBeforeRun).length;
  const later = solvedNow - inRun - before;
  const parts = [
    `${inRun.toString()} in contest`,
    later > 0 && `${later.toString()} later`,
    before > 0 && `${before.toString()} before`,
  ];
  const extra = later + before;
  const words = parts.filter(Boolean).join(', ');
  const total = listComplete ? `, of ${marks.length.toString()} problems` : '';
  const tip = listComplete ? extra > 0 && words : `${words}. Open the contest once to see all its problems here`;
  return el(
    'span',
    {
      class: 'oc-practice__end oc-practice__run-count',
      'aria-label': `Solved: ${words}${total}`,
      'data-tip': tip || null,
      role: 'img',
    },
    [
      el('span', {}, listComplete ? `${inRun.toString()}/${marks.length.toString()}` : inRun),
      extra > 0 && el('span', { class: 'oc-practice__run-extra' }, `+${extra.toString()}`),
    ],
  );
}

function runRow(item: ContestItem, context: RowContext): HTMLElement {
  return el(
    'div',
    {
      class: 'oc-practice__row',
      role: 'listitem',
      'data-row': 'run',
      'data-width': widthClass(item.marks.length),
      'data-contest': item.listComplete ? null : item.contestId,
    },
    [
      emblem(item),
      el('div', { class: 'oc-practice__text' }, [
        contestName(item),
        el('div', { class: 'oc-practice__meta' }, el('span', {}, metaLine(item, context.nowMs))),
      ]),
      marksGroup(item, context),
      runCount(item),
    ],
  );
}

function upsolveRow(item: ContestItem, context: RowContext): HTMLElement {
  const when = item.startAt ? `contest was ${weekdayLabel(dayKey(item.startAt), context.today)}` : '';
  return el(
    'div',
    {
      class: 'oc-practice__row',
      role: 'listitem',
      'data-row': 'upsolve',
      'data-width': widthClass(item.marks.length),
    },
    [
      emblem(item),
      el('div', { class: 'oc-practice__text oc-practice__line' }, [
        contestName(item),
        el('span', { class: 'oc-practice__kind', 'data-tip': 'Work on this contest after it ended' }, 'Upsolve'),
        when &&
          el('span', { class: 'oc-practice__when', 'data-tip': [item.name, when].filter(Boolean).join(', ') }, when),
      ]),
      marksGroup(item, context),
    ],
  );
}

export function contestRow(item: ContestItem, context: RowContext): HTMLElement {
  const isUpsolve = item.kind === 'upsolve';
  if (item.name === null || (!isUpsolve && !item.listComplete)) context.drawnLate.add(item.id);
  const row = isUpsolve ? upsolveRow(item, context) : runRow(item, context);
  if (context.drawnLate.has(item.id)) {
    row.dataset.late = '';
    // More marks may come, and may not move to a line of their own then.
    if (!isUpsolve) row.dataset.width = widthClass(LATE_MARKS);
  }
  return row;
}

/** Whether the item has a note that the view of all notes can open: a remote flag can keep that view off. */
const opensNote = ({ hasNote }: { readonly hasNote: boolean }): boolean =>
  hasNote && !flagsOnPage().has(featureFlag('notes-view'));

function noteButton(key: string, context: RowContext): HTMLElement {
  return el(
    'button',
    {
      type: 'button',
      class: 'oc-practice__note',
      'data-tip': 'Open the note',
      'aria-label': `Open the note on ${key}`,
      'data-focus': 'note',
      onclick: byUser(() => {
        context.openNote(key);
      }),
    },
    lineIcon(NOTE_ICON, 14),
  );
}

function savedMark({ settings }: RowContext): HTMLElement {
  return el(
    'span',
    { class: 'oc-practice__saved', role: 'img', 'aria-label': 'Saved', 'data-tip': 'Saved to your favourites' },
    lineIcon(FAVOURITE_ICON_PATHS[settings.favouriteIcon], 14),
  );
}

interface ProblemRowParts {
  readonly key: string;
  readonly name: string;
  readonly state: Glyph;
  readonly rating: number;
  readonly hasNote: boolean;
  readonly saved: boolean | null;
}

function problemLine(
  item: ProblemRowParts,
  facts: readonly HTMLElement[],
  context: RowContext,
  inTile: boolean,
  isLeftOpen = false,
): HTMLElement {
  const rating = ratingCell(item.rating, item.state === 'solved', context.settings);
  const showsEye = inTile && item.state === 'looked';
  return el(
    'div',
    {
      class: 'oc-practice__row',
      role: 'listitem',
      'data-row': 'problem',
      'data-state': item.state,
      'data-tile': inTile,
      'data-note': opensNote(item) ? item.key : null,
    },
    [
      !inTile && stateGlyph(item.state),
      el('div', { class: 'oc-practice__text oc-practice__line' }, [
        problemKey(item.key, item.state, inTile),
        el(
          'a',
          {
            class: 'oc-practice__title oc-practice__cover',
            href: problemUrl(splitKey(item.key)),
            'data-focus': 'name',
          },
          item.name || 'Open the problem',
        ),
        // Beside the title, not among the facts: the facts then end on one edge in every row.
        (showsEye || opensNote(item) || item.saved === true) &&
          el('span', { class: 'oc-practice__signs' }, [
            showsEye && lookedMark(),
            opensNote(item) && noteButton(item.key, context),
            item.saved === true && savedMark(context),
          ]),
      ]),
      el('div', { class: 'oc-practice__facts' }, [...facts]),
      el('span', { class: 'oc-practice__end' }, [
        isLeftOpen ? rating && el('span', { class: 'oc-practice__end-rating' }, rating) : rating,
        isLeftOpen && retryControl(item.key, context),
      ]),
    ],
  );
}

const factText = (text: string): HTMLElement => el('span', {}, text);

/** The planned day of a problem left open in words, or ''. */
function retryWords(key: string, { retryOf, today }: RetryContext): string {
  const day = retryOf(key);
  return day ? `Retry ${dayWords(day, today)}` : '';
}

export function problemRow(item: ProblemItem, context: RowContext, inTile: boolean): HTMLElement {
  const facts = problemFacts(item, context.settings.practiceFacts).map(factText);
  if (item.timeMs !== null && context.settings.practiceFacts)
    facts.at(-1)?.setAttribute('data-tip', 'Time on this problem, from the practice timer');
  return problemLine(item, facts, context, inTile);
}

/** A problem left open, as a full row of the fourth filter. */
export function openRow(item: OpenItem, context: RowContext, inTile: boolean): HTMLElement {
  const contest = item.contestName
    ? [
        el(
          'span',
          { class: 'oc-practice__fact-contest', 'data-tip': item.contestName },
          shortContestName(item.contestName),
        ),
      ]
    : [];
  const { work, time, date } = openFacts(item, context.today);
  const retry = retryWords(item.key, context);
  const column = (name: string, text: string): HTMLElement => el('span', { class: `oc-practice__fact-${name}` }, text);
  // The time stands before the tries, so the two facts every row has keep their columns.
  const facts = [
    ...(retry ? [column('retry', retry)] : []),
    ...contest,
    ...(context.settings.practiceFacts ? [...(time ? [factText(time)] : []), column('work', work)] : []),
    column('date', date),
  ];
  return problemLine(item, facts, context, inTile, true);
}

/** A problem left open, in two lines beside the log. */
export function openAsideRow(item: OpenItem, context: RowContext, inTile: boolean): HTMLElement {
  const { work, time, date } = openFacts(item, context.today);
  const retry = retryWords(item.key, context);
  // A planned day takes the place of the contest and of the last day: both together do not fit the line.
  const contest = retry || item.contestName === null ? '' : shortContestName(item.contestName);
  const facts = [retry, ...(context.settings.practiceFacts ? [work, time] : []), retry ? '' : date]
    .filter(Boolean)
    .join(' · ');
  return el('div', { class: 'oc-practice__open', role: 'listitem', 'data-tile': inTile }, [
    !inTile && stateGlyph(item.state),
    el('span', { class: 'oc-practice__line' }, [
      problemKey(item.key, item.state, inTile),
      el(
        'a',
        { class: 'oc-practice__title oc-practice__cover', href: problemUrl(splitKey(item.key)), 'data-focus': 'name' },
        item.name || 'Open the problem',
      ),
    ]),
    el('span', { class: 'oc-practice__end' }, [
      retryControl(item.key, context),
      ratingCell(item.rating, false, context.settings),
    ]),
    el('span', { class: 'oc-practice__open-facts' }, [
      contest && el('span', { class: 'oc-practice__open-contest' }, contest),
      el('span', { class: 'oc-practice__open-rest' }, `${contest && ' · '}${facts}`),
    ]),
  ]);
}
