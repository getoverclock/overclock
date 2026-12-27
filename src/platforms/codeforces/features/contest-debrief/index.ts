import { whenDocumentReady, whenElementParsed } from '@/core/dom/document-ready';
import type { ContentFeature } from '@/core/features/content-feature';
import {
  getContestInfo,
  getProblemset,
  getRatingHistory,
  getUserSummary,
  peekContestInfo,
  peekProblemset,
  peekRatingHistory,
  peekUserSummary,
} from '@/platforms/codeforces/api/queries';
import { currentHandle } from '@/platforms/codeforces/session';
import { PROBLEM_COLUMNS_TABLE_ATTRIBUTE } from '@/platforms/codeforces/skin/adapters/contest-problem-columns';
import { getSettings, onSettingsChanged, type Settings } from '@/settings/settings';

import {
  debriefFootOf,
  debriefResultWords,
  fillProblemCells,
  foldOverFooter,
  markNoDebrief,
  measureDebrief,
  mountDebrief,
  reserveDebriefCaption,
  reserveDebriefFoot,
  reserveDebriefResults,
  showDebrief,
  showDebriefInTable,
  showDebriefMessage,
  showDebriefMessageInTable,
  withSolvedElsewhere,
} from './debrief-card';
import { type DebriefFacts, type DebriefSources, readDebrief } from './debrief-data';
import { type DebriefShape, expectedDebrief, forgetDebrief, rememberDebrief, watchFirstFrame } from './debrief-place';

const CONTEST_PATH = /^\/contest\/(\d+)\/?$/;

const orNull = <T>(answer: Promise<T>): Promise<T | null> => answer.catch(() => null);

/** A place on the page that holds the debrief. */
interface DebriefSlot {
  show(facts: DebriefFacts, settings: Settings): void;
  say(reason: string): void;
  remove(): void;
  /** The element with the debrief's sentences, or null once the user hid the debrief or changed the look. */
  foot(): Element | null;
}

function cardSlot(
  place: 'under-table' | 'column-end',
  shape: DebriefShape | null,
  columnsTable: HTMLTableElement | null,
): DebriefSlot | null {
  const card = mountDebrief(place, shape);
  let isNew = true;
  return (
    card && {
      show(facts, settings) {
        if (isNew && place === 'column-end') foldOverFooter(card);
        isNew = false;
        showDebrief(card, { ...facts, settings });
        // The table keeps the rating and chance columns it was painted with, so they get their values here too.
        if (columnsTable?.hasAttribute(PROBLEM_COLUMNS_TABLE_ATTRIBUTE)) {
          fillProblemCells(columnsTable, { ...facts, settings });
        }
      },
      say: (reason) => {
        showDebriefMessage(card, reason);
      },
      remove: () => {
        card.remove();
      },
      foot: () => (card.isConnected ? card.querySelector('.oc-debrief__foot') : null),
    }
  );
}

function tableSlot(table: HTMLTableElement, contestId: number, shape: DebriefShape | null): DebriefSlot {
  if (shape) reserveDebriefFoot(table, shape);
  return {
    show(facts, settings) {
      showDebriefInTable(table, { ...facts, settings });
    },
    say: (reason) => {
      showDebriefMessageInTable(table, reason);
    },
    remove: () => {
      for (const part of table.parentElement?.querySelectorAll('.oc-debrief-caption, .oc-debrief-foot') ?? []) {
        part.remove();
      }
      markNoDebrief(table, contestId);
    },
    foot: () => (table.hasAttribute(PROBLEM_COLUMNS_TABLE_ATTRIBUTE) ? debriefFootOf(table) : null),
  };
}

const isSwitchedOn = (settings: Settings | undefined): boolean => settings?.debrief === true;

/**
 * The data takes seconds on a first visit, because API calls are spaced. The debrief takes its place among the
 * Codeforces blocks only while that moves nothing a person sees: at the first paint when this user saw it here before,
 * or when stored data fills it before the page is drawn. Otherwise it closes the content column.
 */
async function startDebrief(contestId: number): Promise<void> {
  let settings: Settings | undefined;
  const settingsRead = getSettings().then((read) => (settings = read));
  await whenElementParsed('table.problems');
  const handle = currentHandle();
  // Room is held only while the saved switch is known to be on: held room that no debrief fills would collapse.
  const shape =
    document.readyState !== 'complete' && isSwitchedOn(settings) ? expectedDebrief(contestId, handle) : null;
  // Before the skin draws the table's columns, which reserve a result column for a remembered debrief.
  if (!shape) forgetDebrief(contestId);
  const skinned = document.documentElement.hasAttribute('data-oc-ds');
  // The skin turns the table into columns only once the page is parsed, often after the first paint.
  const parsedTable = document.querySelector<HTMLTableElement>('table.problems');
  if (shape && parsedTable && skinned) reserveDebriefCaption(parsedTable, contestId);
  // The rows of a long table can be drawn while the rest still loads; what goes under it waits for its last row.
  await whenElementParsed('#pageContent .datatable + *');
  const isDrawn = watchFirstFrame();
  let slot =
    shape && parsedTable
      ? skinned
        ? tableSlot(parsedTable, contestId, shape)
        : cardSlot('under-table', shape, null)
      : null;

  await whenDocumentReady();
  const table = document.querySelector<HTMLTableElement>('table.problems');
  const columnsTable = table?.hasAttribute(PROBLEM_COLUMNS_TABLE_ATTRIBUTE) ? table : null;
  if (shape && slot && columnsTable) reserveDebriefResults(columnsTable, shape);
  const settingsAtStart = await settingsRead;
  if (!table || !handle || !settingsAtStart.debrief) {
    slot?.remove();
    markNoDebrief(columnsTable, contestId);
    return;
  }

  // Each stored copy is read together with the request for the same data, so both share one read of the storage.
  const requested: DebriefSources = {
    problemset: orNull(getProblemset()),
    summary: orNull(getUserSummary(handle)),
    contests: orNull(getContestInfo()),
    ratings: () => orNull(getRatingHistory(handle)),
  };
  const stored = await readDebrief(contestId, handle, {
    problemset: orNull(peekProblemset()),
    summary: orNull(peekUserSummary(handle)),
    contests: orNull(peekContestInfo()),
    ratings: () => orNull(peekRatingHistory(handle)),
  });

  const drawn: { last: { facts: DebriefFacts; settings: Settings } | null } = { last: null };
  const show = (into: DebriefSlot, answered: DebriefFacts, now: Settings): void => {
    const facts = withSolvedElsewhere(table, answered);
    into.show(facts, now);
    drawn.last = { facts, settings: now };
    const foot = into.foot();
    if (!foot) return;
    const results = debriefResultWords({ ...facts, settings: now });
    rememberDebrief(contestId, handle, { ...measureDebrief(foot, facts.rows.length), results });
  };
  if (stored.facts) {
    if (isDrawn()) slot ??= cardSlot('column-end', null, columnsTable);
    else if (columnsTable) slot ??= tableSlot(columnsTable, contestId, null);
    else slot ??= cardSlot('under-table', null, null);
    if (slot) show(slot, stored.facts, settingsAtStart);
  }

  const answer = await readDebrief(contestId, handle, requested);
  const settingsNow = await getSettings();
  // Turned off while the answers were on their way.
  if (!settingsNow.debrief) {
    if (slot && !drawn.last) slot.say('Contest debriefs are off.');
    return;
  }
  if (!answer.facts) {
    if (slot) {
      if (!drawn.last) slot.say(answer.reason);
      forgetDebrief(contestId);
      return;
    }
    if (answer.tookPart && !columnsTable) cardSlot('column-end', null, null)?.say(answer.reason);
    markNoDebrief(columnsTable, contestId);
    return;
  }
  slot ??= cardSlot('column-end', null, columnsTable);
  if (!slot) return;
  if (!drawn.last || !stored.facts || stored.version !== answer.version) show(slot, answer.facts, settingsNow);

  const filled = slot;
  onSettingsChanged((next) => {
    const { last } = drawn;
    if (!last || !next.debrief || !filled.foot()) return;
    const { ratingDisplay, revealAfterSolve } = last.settings;
    if (next.ratingDisplay !== ratingDisplay || next.revealAfterSolve !== revealAfterSolve)
      show(filled, last.facts, next);
  });
}

/** On a finished contest the user took part in: each problem against what the models expected, and what to upsolve. */
export const contestDebrief: ContentFeature = {
  name: 'contest-debrief',
  topFrameOnly: true,
  matches: (url) => CONTEST_PATH.test(url.pathname),
  start: (url) => startDebrief(Number(CONTEST_PATH.exec(url.pathname)?.[1])),
};
