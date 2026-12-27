import { flagsOnPage } from '@/core/availability/page-start';
import { settingFlag } from '@/core/availability/remote-flags';
import { el } from '@/core/dom/create-element';
import { isContestRunningOnPage } from '@/platforms/codeforces/contest-clock';
import { applyColumnChoice } from '@/platforms/codeforces/table-column-choice';
import { COLUMN_ATTRIBUTE, columnCell } from '@/platforms/codeforces/table-columns';
import type { RatingDisplay } from '@/settings/settings';

import type { SkinAdapter } from './adapter';

export const PROBLEM_COLUMN_ATTRIBUTE = 'data-oc-problem-col';
export const PROBLEM_COLUMNS_EVENT = 'oc-problem-columns';
export const PROBLEM_COLUMNS_TABLE_ATTRIBUTE = 'data-oc-problem-columns';
const NO_ROW_TOOLS_ATTRIBUTE = 'data-oc-no-row-tools';
const UNUSUAL_ATTRIBUTE = 'data-oc-limit-unusual';
/** On Codeforces' own limits line of a problem whose limits stand in the column, so the line can go. */
const LIMITS_READ_ATTRIBUTE = 'data-oc-limits-read';
const UNRATED_HINT_PREFIX = 'oc-contest-unrated:';
const DEBRIEF_HINT_PREFIX = 'oc-contest-debrief:';
export const NO_ROW_STATUS_ATTRIBUTE = 'data-oc-no-row-status';
/** On the list of a contest that runs, where no count of the solves during the round comes later. */
const ROUND_RUNS_ATTRIBUTE = 'data-oc-round-runs';
/** The spoiler settings, copied to page storage whenever they load, so a list's columns are known before first paint. */
export const PROBLEM_LIST_SETTINGS_KEY = 'oc-problem-list-settings';
/** Set while the user has a stored solve ability, so the chance column is drawn only where it can hold a value. */
export const HAS_ABILITY_KEY = 'oc-has-ability';

export interface ProblemListSettings {
  readonly ratingDisplay: RatingDisplay;
  readonly revealAfterSolve: boolean;
  readonly solveChance: boolean;
}
/** "2 s, 256 MB" or "2 с, 256 МБ": the units are words of the interface language, the shape is not. */
const LIMITS = /(\d+(?:\.\d+)?\s*\p{L}{1,7}\.?)\s*,\s*(\d+\s*\p{L}{1,10})/u;
const FILE_NAME = /\S\.\w{1,5}(?:\s*\/|\s*$)/;
const STANDARD_IO = /standard|стандарт/i;

/** Whether the line over a problem's limits says more than standard input and output: a file, or words we do not know. */
export const isUnusualIo = (io: string): boolean => io !== '' && (FILE_NAME.test(io) || !STANDARD_IO.test(io));

/** The key under which a page remembers that a contest showed no ratings, so its next visit reserves no rating column. */
export function unratedContestHintKey(contestId: number): string {
  return UNRATED_HINT_PREFIX + String(contestId);
}

/** The key under which a page remembers that a contest showed the user's debrief, so its next visit reserves it. */
export function debriefHintKey(contestId: number): string {
  return DEBRIEF_HINT_PREFIX + String(contestId);
}

/**
 * For each value, whether it differs from the value most problems of the contest have. With no majority (every value
 * different) nothing is unusual.
 */
export function unusualLimitFlags(values: readonly (string | null)[]): boolean[] {
  const counts = new Map<string, number>();
  for (const value of values) if (value !== null) counts.set(value, (counts.get(value) ?? 0) + 1);
  let common: string | null = null;
  let best = 1;
  for (const [value, count] of counts) {
    if (count > best) {
      common = value;
      best = count;
    }
  }
  return values.map((value) => common !== null && value !== null && value !== common);
}

/** The time and memory limit of a problem cell's limits line ("2 s, 256 MB"), with the spaces normalised. */
export function problemLimits(text: string): { time: string; memory: string } | null {
  const match = LIMITS.exec(text.replace(/\u00a0/g, ' '));
  if (!match?.[1] || !match[2]) return null;
  return { time: match[1].replace(/\s+/, ' '), memory: match[2].replace(/\s+/, ' ') };
}

/**
 * The columns a contest dashboard gets, in order after the name column, drawn only where some row can hold a value:
 * rating where ratings or the debrief's estimates can come and are not all hidden, chance where it is switched on and
 * a rating shows next to it, the debrief's result where the last visit showed one, and the limits.
 */
export function reservedProblemColumns(path: string, storage: Pick<Storage, 'getItem'>, anySolved: boolean): string[] {
  const contest = /^\/contest\/(\d+)\/?$/.exec(path);
  const id = contest?.[1] === undefined ? null : Number(contest[1]);
  let settings: Partial<ProblemListSettings>;
  try {
    settings = JSON.parse(storage.getItem(PROBLEM_LIST_SETTINGS_KEY) ?? '{}') as Partial<ProblemListSettings>;
  } catch {
    settings = {};
  }
  const debrief = id !== null && storage.getItem(debriefHintKey(id)) !== null;
  const ratingsExist = id !== null && (debrief || storage.getItem(unratedContestHintKey(id)) === null);
  const someRatingShows = settings.ratingDisplay !== 'hidden' || (settings.revealAfterSolve !== false && anySolved);
  const rating = ratingsExist && someRatingShows;
  const chance =
    rating &&
    settings.solveChance === true &&
    !flagsOnPage().has(settingFlag('solveChance')) &&
    storage.getItem(HAS_ABILITY_KEY) !== null &&
    ((settings.ratingDisplay ?? 'shown') === 'shown' || debrief);
  return [...(rating ? ['rating'] : []), ...(chance ? ['chance'] : []), ...(debrief ? ['result'] : []), 'limits'];
}

/** Adds or drops the rating column of an open list after the user changed how ratings show. */
export function syncRatingColumn(table: HTMLTableElement): void {
  const drawn = table.getAttribute(PROBLEM_COLUMNS_TABLE_ATTRIBUTE)?.split(' ');
  if (!drawn) return;
  const anySolved = table.querySelector('tr.accepted-problem') !== null;
  const wanted = reservedProblemColumns(location.pathname, localStorage, anySolved).includes('rating');
  if (drawn.includes('rating') === wanted) return;
  if (wanted) {
    const nameHead = columnCell(table.rows[0], 'name');
    nameHead?.after(ownHead('rating', nameHead));
    for (const row of table.rows)
      if (row.querySelector('td.id')) columnCell(row, 'name')?.after(ownCell('td', 'rating'));
  } else {
    for (const cell of table.querySelectorAll(`[${PROBLEM_COLUMN_ATTRIBUTE}='rating']`)) cell.remove();
  }
  const others = drawn.filter((column) => column !== 'rating');
  table.setAttribute(PROBLEM_COLUMNS_TABLE_ATTRIBUTE, (wanted ? ['rating', ...others] : others).join(' '));
  applyColumnChoice(table);
}

const FRAME_ATTRIBUTE = 'data-oc-problem-columns-frame';
const isContestDashboard = (url: URL): boolean =>
  /^\/(?:contest|gym|group\/[^/]+\/contest)\/\d+\/?$/.test(url.pathname);

/**
 * Codeforces' tool row over a contest's problems goes as soon as the table opens. The columns come only once the page
 * is parsed, and the table moved 36 px up then.
 */
export const contestProblemColumnsFrame: SkinAdapter = {
  name: 'contest-problem-columns-frame',
  selector: '.datatable table.problems',
  reason: 'A stylesheet does not know the page, and the problemset keeps this row.',
  looks: 'skinned',
  matches: isContestDashboard,
  adapt(table) {
    table.closest('.datatable')?.setAttribute(FRAME_ATTRIBUTE, '');
  },
  revert(table) {
    table.closest('.datatable')?.removeAttribute(FRAME_ATTRIBUTE);
  },
};

const headWidths = new WeakMap<HTMLElement, string>();

const HEADS: Readonly<Record<string, string>> = {
  rating: 'Rating',
  chance: 'Chance',
  result: 'Result',
  limits: 'Limits',
};

function ownCell(tag: 'td' | 'th', column: string, text = ''): HTMLElement {
  return el(tag, { class: 'oc-pcol', [PROBLEM_COLUMN_ATTRIBUTE]: column, [COLUMN_ATTRIBUTE]: column }, text);
}

/** Codeforces makes the heads draggable once, when the page is ready; a head added after that takes it from its neighbour. */
function ownHead(column: string, neighbour: Element): HTMLElement {
  const head = ownCell('th', column, HEADS[column]);
  const draggable = neighbour.getAttribute('draggable');
  if (draggable !== null) head.setAttribute('draggable', draggable);
  return head;
}

/**
 * A contest's problem list gets real columns after the name: rating, solve chance, time and memory limit, each with a
 * head, so values line up down the table. The cells are Overclock's own; Codeforces' limits line stays in the name
 * cell, hidden by the kit, and the rating feature fills the rating and chance cells when its data arrives.
 */
export const contestProblemColumns: SkinAdapter = {
  name: 'contest-problem-columns',
  selector: 'table.problems',
  reason:
    'A stylesheet cannot add table columns, and the limits sit as one text node inside the name cell, so only a script can split them into a time and a memory cell; the inline head widths would keep spare width from the name column.',
  looks: 'skinned',
  when: 'parsed',
  matches: isContestDashboard,
  adapt(table) {
    if (table.hasAttribute(PROBLEM_COLUMNS_TABLE_ATTRIBUTE) || !(table instanceof HTMLTableElement)) return;
    const anySolved = table.querySelector('tr.accepted-problem') !== null;
    const columns = reservedProblemColumns(location.pathname, localStorage, anySolved);
    const rows = [...table.rows];
    const head = rows[0];
    const nameHead = columnCell(head, 'name');
    if (!head || !nameHead || head.cells.length < 3) {
      table.closest('.datatable')?.removeAttribute(FRAME_ATTRIBUTE);
      return;
    }
    nameHead.after(...columns.map((column) => ownHead(column, nameHead)));
    for (const cell of head.cells) {
      if (!cell.style.width) continue;
      headWidths.set(cell, cell.style.width);
      cell.style.removeProperty('width');
    }
    const body = rows.slice(1).filter((row) => row.querySelector('td.id'));
    const limits = body.map((row) =>
      problemLimits(columnCell(row, 'name')?.querySelector('div.notice')?.textContent ?? ''),
    );
    const unusualTime = unusualLimitFlags(limits.map((limit) => limit?.time ?? null));
    const unusualMemory = unusualLimitFlags(limits.map((limit) => limit?.memory ?? null));
    body.forEach((row, i) => {
      const cells = columns.map((column) => {
        const limit = limits[i];
        if (column !== 'limits') return ownCell('td', column);
        const cell = ownCell('td', column);
        if (!limit) return cell;
        const time = el('span', { 'data-oc-limit': 'time' }, limit.time);
        const memory = el('span', { 'data-oc-limit': 'memory' }, limit.memory);
        if (unusualTime[i]) time.setAttribute(UNUSUAL_ATTRIBUTE, '');
        if (unusualMemory[i]) memory.setAttribute(UNUSUAL_ATTRIBUTE, '');
        cell.append(time, memory);
        return cell;
      });
      const nameCell = columnCell(row, 'name');
      nameCell?.after(...cells);
      const notice = nameCell?.querySelector('div.notice');
      const io = notice?.querySelector(':scope > div')?.textContent.replace(/\s+/g, ' ').trim() ?? '';
      if (notice && isUnusualIo(io)) {
        notice.before(el('span', { class: 'oc-pcol-io' }, io.replace(/\s*\/\s*/g, ', ')));
      }
      notice?.toggleAttribute(LIMITS_READ_ATTRIBUTE, limits[i] !== null);
    });
    if (!table.querySelector('tr.accepted-problem, tr.rejected-problem')) {
      table.setAttribute(NO_ROW_STATUS_ATTRIBUTE, '');
    }
    if (![...table.querySelectorAll('td.act')].some((cell) => cell.childElementCount > 0)) {
      table.setAttribute(NO_ROW_TOOLS_ATTRIBUTE, '');
    }
    table.toggleAttribute(ROUND_RUNS_ATTRIBUTE, isContestRunningOnPage());
    table.setAttribute(PROBLEM_COLUMNS_TABLE_ATTRIBUTE, columns.join(' '));
    table.dispatchEvent(new Event(PROBLEM_COLUMNS_EVENT));
    applyColumnChoice(table);
  },
  revert(table) {
    if (!table.hasAttribute(PROBLEM_COLUMNS_TABLE_ATTRIBUTE)) return;
    table.removeAttribute(PROBLEM_COLUMNS_TABLE_ATTRIBUTE);
    table.removeAttribute(NO_ROW_TOOLS_ATTRIBUTE);
    table.removeAttribute(NO_ROW_STATUS_ATTRIBUTE);
    table.removeAttribute(ROUND_RUNS_ATTRIBUTE);
    for (const cell of table.querySelectorAll<HTMLElement>('th')) {
      const width = headWidths.get(cell);
      if (width !== undefined) cell.style.width = width;
      headWidths.delete(cell);
    }
    table.dispatchEvent(new Event(PROBLEM_COLUMNS_EVENT));
    for (const node of table.querySelectorAll(`[${PROBLEM_COLUMN_ATTRIBUTE}], .oc-pcol-io`)) node.remove();
    for (const node of table.parentElement?.querySelectorAll(
      ':scope > .oc-debrief-caption, :scope > .oc-debrief-foot',
    ) ?? []) {
      node.remove();
    }
    for (const line of table.querySelectorAll(`[${LIMITS_READ_ATTRIBUTE}]`))
      line.removeAttribute(LIMITS_READ_ATTRIBUTE);
    table.removeAttribute('data-oc-debrief');
    table.removeAttribute('data-oc-no-debrief');
  },
};

/**
 * Marks the blocks under the problem list, so the kit sets them on the table's edges: the "Complete problemset" line
 * and the questions section, whose "Ask a question" link joins the section's head row. They are parsed after the
 * table, which has its columns by then.
 */
export const contestProblemPageParts: SkinAdapter = {
  name: 'contest-problem-page-parts',
  selector: '.datatable[data-oc-problem-columns-frame] ~ div',
  reason: 'Codeforces gives these blocks no class or id, and only their content tells them apart.',
  looks: 'skinned',
  when: 'parsed',
  matches: isContestDashboard,
  adapt(part) {
    if (part.querySelector(':scope > a[href$="/problems"]')) part.setAttribute('data-oc-problems-footer', '');
    else if (part.querySelector(':scope > div.action-link + .datatable'))
      part.setAttribute('data-oc-questions-section', '');
  },
  revert(part) {
    part.removeAttribute('data-oc-problems-footer');
    part.removeAttribute('data-oc-questions-section');
  },
};
