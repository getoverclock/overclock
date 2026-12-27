/** What the Continue line of My practice names: a running round, else a problem planned for today, else the next one. */
import { dayKey } from '@/core/format/time';

import type { PracticeChoice, PracticeChoices } from './practice-choices';
import {
  type ContestItem,
  nextCandidates,
  type NextItem,
  nextItemOf,
  type PracticeLog,
  runsOfLog,
} from './practice-log';

const DAY_MS = 86_400_000;
/** A plan the user let pass is named for a few more days and then drops, so it never becomes a reproach. */
const PLAN_SHOWN_DAYS = 6;

export type ContinueLine =
  | { readonly type: 'running'; readonly run: ContestItem }
  | { readonly type: 'problem'; readonly item: NextItem; readonly plannedFor: string | null };

/** The user's run that goes on now, whatever phase a stored log gives it. */
export function runningRun(log: PracticeLog, nowMs: number): ContestItem | null {
  return (
    runsOfLog(log)
      .filter(({ startAt, durationSeconds }) => durationSeconds !== null && (startAt + durationSeconds) * 1000 > nowMs)
      .toSorted((a, b) => b.startAt - a.startAt)[0] ?? null
  );
}

function dueProblem(log: PracticeLog, choices: PracticeChoices, today: string): ContinueLine | null {
  const due = Object.entries(choices)
    .flatMap(([key, { retryOn }]) => (retryOn ? [{ key, retryOn }] : []))
    .filter(({ retryOn }) => retryOn <= today && Date.parse(today) - Date.parse(retryOn) <= PLAN_SHOWN_DAYS * DAY_MS)
    .toSorted((a, b) => (a.retryOn < b.retryOn ? 1 : -1));
  for (const { key, retryOn } of due) {
    const open = log.open.find((candidate) => candidate.key === key);
    const item = open && nextItemOf(open, null);
    // A stored log holds its newest problems only, so it cannot say that this one is no longer open.
    if (!item && log.complete) continue;
    if (item?.lastAt && dayKey(item.lastAt) >= retryOn) continue;
    const unknown = { key, name: '', contestName: null, tried: true, tries: 0, timeMs: null, lastAt: 0 };
    return { type: 'problem', item: item ?? unknown, plannedFor: retryOn };
  }
  return null;
}

/** True while the user does not want to hear of a problem: skipped and not touched since, or planned for later. */
function isHeldBack(choice: PracticeChoice | undefined, lastAt: number, today: string): boolean {
  if (!choice) return false;
  return choice.retryOn ? choice.retryOn > today : lastAt * 1000 <= choice.at;
}

export function continueLine(log: PracticeLog, choices: PracticeChoices, nowMs: number): ContinueLine | null {
  const run = runningRun(log, nowMs);
  if (run) return { type: 'running', run };
  const today = dayKey(nowMs / 1000);
  const planned = dueProblem(log, choices, today);
  if (planned) return planned;
  // The problem a stored log names was chosen from all of the log, of which only the newest part is here.
  const candidates = [...(!log.complete && log.next ? [log.next] : []), ...nextCandidates(log, nowMs)];
  const item = candidates.find(({ key, lastAt }) => !isHeldBack(choices[key], lastAt, today));
  return item ? { type: 'problem', item, plannedFor: null } : null;
}
