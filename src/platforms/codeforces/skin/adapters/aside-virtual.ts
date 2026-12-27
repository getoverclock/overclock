import { el } from '@/core/dom/create-element';
import {
  type ContestInfoById,
  peekContestInfo,
  peekContestProblems,
  peekGymInfo,
  peekProblemset,
  peekUserSummary,
} from '@/platforms/codeforces/api/queries';
import { contestEmblem } from '@/platforms/codeforces/components/contest-card/emblem';
import { titleWords } from '@/platforms/codeforces/components/contest-card/hero';
import { parseContestName } from '@/platforms/codeforces/contest-name';
import { currentHandle } from '@/platforms/codeforces/session';
import {
  isGymContest,
  OUTSIDE_CONTEST_SECONDS,
  type SubmissionLogEntry,
} from '@/platforms/codeforces/submission-summary';
import { PRACTICE_ICON } from '@/platforms/codeforces/ui/bar-parts';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';

import type { SkinAdapter } from './adapter';
import { readCodeforcesTime } from './codeforces-time';
import { contestShortDates } from './contest-dates';

/** Attribute on the table of the box while only its first rows show. */
const SHORT_ATTRIBUTE = 'data-oc-short-list';
/** Attribute on a row of the box once its parts are in place; with the value `later` it waits for "Show 5 more". */
const ROW_ATTRIBUTE = 'data-oc-aside-virtual';
const ROWS_SHOWN = 5;

/** The box has the start to the minute, and a submission tells it to the second. */
const START_SPREAD_SECONDS = 120;
/** How long a run is taken to last when the browser does not know. */
const UNKNOWN_LENGTH_SECONDS = 5 * 3600;

type Undo = () => void;
const drawn = new WeakMap<Element, Undo[]>();
/** Boxes the user opened; they stay open when the look changes. */
const openBoxes = new WeakSet<Element>();

export interface VirtualRun {
  readonly contestId: number;
  /** Unix time of the start. */
  readonly startAt: number;
}

/** What the browser already holds about the user's runs. */
export interface KnownRuns {
  readonly submissions: readonly SubmissionLogEntry[];
  /** Unix time the submissions were read. */
  readonly readAt: number;
  readonly lengthOf: (contestId: number) => number | null;
  /** The number of problems, or `null` when it is not sure. */
  readonly problemsOf: (contestId: number) => number | null;
}

/** "3 of 6 solved" for a run that is over, or `null` when the stored submissions do not tell. */
export function resultWords({ contestId, startAt }: VirtualRun, known: KnownRuns): string | null {
  if (known.readAt < startAt + (known.lengthOf(contestId) ?? UNKNOWN_LENGTH_SECONDS)) return null;
  const isGym = isGymContest(contestId);
  const own = known.submissions.filter(
    ([id, , , createdAt, relativeTime, type]) =>
      id === contestId &&
      (isGym ? type !== 'P' : type === 'V') &&
      relativeTime !== OUTSIDE_CONTEST_SECONDS &&
      Math.abs(createdAt - relativeTime - startAt) <= START_SPREAD_SECONDS,
  );
  if (!own.length) return null;
  const solved = new Set(own.filter(([, , verdict]) => verdict === 'OK').map(([, index]) => index)).size;
  const total = known.problemsOf(contestId);
  return total === null || total < solved ? `${String(solved)} solved` : `${String(solved)} of ${String(total)} solved`;
}

/** The problemset lists a problem that two rounds share under the lower contest id, so such a round has no sure count. */
function sharesProblems(contestId: number, contests: ContestInfoById): boolean {
  const startAt = contests[contestId]?.[1];
  return (
    startAt === undefined ||
    Object.entries(contests).some(([id, info]) => Number(id) < contestId && info[1] === startAt)
  );
}

/** Reads only what is stored: this box never makes a request. */
async function readKnownRuns(contestIds: readonly number[]): Promise<KnownRuns | null> {
  const handle = currentHandle();
  const summary = handle ? await peekUserSummary(handle) : null;
  if (!summary) return null;
  const [contests, lists, problemset, gyms] = await Promise.all([
    peekContestInfo(),
    peekContestProblems(contestIds),
    peekProblemset(),
    peekGymInfo(contestIds),
  ]);
  return {
    submissions: [...summary.value.log, ...summary.value.gymLog],
    readAt: summary.at / 1000,
    lengthOf: (id) => contests?.value[id]?.[0] ?? gyms[id]?.[0] ?? null,
    problemsOf(id) {
      const list = lists.get(id);
      if (list?.isWhole) return list.problems.length;
      if (!contests || sharesProblems(id, contests.value)) return null;
      const count = problemset?.value.filter(({ contestId }) => contestId === id).length ?? 0;
      return count > 0 ? count : null;
    },
  };
}

/**
 * Puts the parts of a row in place: the emblem, the name as the one link into the contest over the date and the result,
 * and Codeforces' cross. Its links are moved or reworded, never copied, so its own handlers stay with them.
 */
function drawRow(row: HTMLElement, isLater: boolean, undo: Undo[]): { run: VirtualRun; result: HTMLElement } | null {
  const [nameCell, dateCell] = row.children;
  const enter = nameCell?.querySelector<HTMLAnchorElement>(':scope > a[href]');
  const date = dateCell?.querySelector<HTMLAnchorElement>('a[data-virtual-start-time]');
  const text = nameCell?.firstChild;
  if (!nameCell || !dateCell || !enter || !(text instanceof Text)) return null;
  // A row with more in it than the name and the link stays as Codeforces draws it.
  if ([...nameCell.children].some((part) => part !== enter && part.localName !== 'br')) return null;
  const name = parseContestName(text.data);

  const cell = [...nameCell.childNodes];
  const words = [...enter.childNodes];
  enter.replaceChildren(...titleWords({ name }));
  enter.title = name.raw;
  enter.setAttribute('aria-label', name.raw);
  nameCell.replaceChildren(contestEmblem(name), enter);
  const shown = dateCell.querySelector<HTMLElement>('.format-time');
  if (shown) contestShortDates.adapt(shown);
  const result = el('span', { class: 'oc-aside-virtual__result' });
  dateCell.append(result);
  row.setAttribute(ROW_ATTRIBUTE, isLater ? 'later' : '');
  row.setAttribute('role', 'listitem');
  // Codeforces' cross is a picture without words.
  const cross = row.querySelector('a.delete-virtual-contest');
  cross?.setAttribute('aria-label', `Delete the virtual contest ${name.raw}`);

  undo.push(() => {
    enter.replaceChildren(...words);
    enter.removeAttribute('title');
    enter.removeAttribute('aria-label');
    nameCell.replaceChildren(...cell);
    if (shown) contestShortDates.revert?.(shown);
    result.remove();
    row.removeAttribute(ROW_ATTRIBUTE);
    row.removeAttribute('role');
    cross?.removeAttribute('aria-label');
  });
  const startAt = readCodeforcesTime(date?.dataset.virtualStartTime ?? '', row.ownerDocument);
  const contestId = Number(date?.dataset.contestId);
  return startAt && contestId ? { run: { contestId, startAt: startAt.getTime() / 1000 }, result } : null;
}

/** Names the box in full and gives it the sign of practice, which tells these runs from rated ones. */
function drawCaption(caption: Element, undo: Undo[]): void {
  const text = caption.firstChild;
  if (text instanceof Text && text.data.includes('virt. contests')) {
    text.data = text.data.replace('virt. contests', 'virtual contests');
    undo.push(() => {
      text.data = text.data.replace('virtual contests', 'virt. contests');
    });
  }
  const sign = el('span', { class: 'oc-aside-virtual__sign', 'aria-hidden': 'true' }, lineIcon(PRACTICE_ICON, 14));
  // The other adapters of a caption read its first child, so the sign goes last and the stylesheet puts it first.
  caption.append(sign);
  undo.push(() => {
    sign.remove();
  });
}

function foldLaterRows(table: HTMLElement, later: readonly HTMLElement[], undo: Undo[]): void {
  const button = el(
    'button',
    {
      class: 'oc-aside-more',
      type: 'button',
      'data-oc-works-alone': 'more-virtual-rows',
      onclick: () => {
        openBoxes.add(table);
        table.removeAttribute(SHORT_ATTRIBUTE);
        button.remove();
        later[0]?.querySelector('a')?.focus();
      },
    },
    [`Show ${String(later.length)} more`, lineIcon(['m6 9 6 6 6-6'], 14)],
  );
  table.setAttribute(SHORT_ATTRIBUTE, '');
  table.after(button);
  undo.push(() => {
    button.remove();
    table.removeAttribute(SHORT_ATTRIBUTE);
  });
}

/** Draws "Recent virt. contests" as rows of one height, with the result of each run when the browser has it. */
export const asideVirtual: SkinAdapter = {
  name: 'aside-virtual',
  selector: '#sidebar > .virtual-contests',
  reason:
    'Codeforces writes the name as plain text with an "Enter" link under it, and only the stored submissions tell how a run went.',
  looks: 'skinned',
  when: 'parsed',
  adapt(box) {
    const table = box.querySelector<HTMLElement>(':scope > table');
    if (!table || drawn.has(box)) return;
    const undo: Undo[] = [];
    drawn.set(box, undo);
    const caption = box.querySelector(':scope > .caption');
    if (caption) drawCaption(caption, undo);
    const rows = [...table.querySelectorAll<HTMLElement>('tr')].filter((row) => row.querySelector('td'));
    const later = openBoxes.has(table) ? [] : rows.slice(ROWS_SHOWN);
    const runs = rows.flatMap((row) => drawRow(row, later.includes(row), undo) ?? []);
    if (later.length) foldLaterRows(table, later, undo);
    table.setAttribute('role', 'list');
    undo.push(() => {
      table.removeAttribute('role');
    });
    if (!runs.length) return;
    void readKnownRuns(runs.map(({ run }) => run.contestId))
      .then((known) => {
        if (known) for (const { run, result } of runs) result.textContent = resultWords(run, known) ?? '';
      })
      .catch(() => undefined);
  },
  revert(box) {
    const undo = drawn.get(box);
    drawn.delete(box);
    for (const step of undo?.toReversed() ?? []) step();
  },
};
