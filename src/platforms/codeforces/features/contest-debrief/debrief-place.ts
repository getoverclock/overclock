import { debriefHintKey } from '@/platforms/codeforces/skin/adapters/contest-problem-columns';

/** What the debrief of the last visit was made of, so its loading shape takes the same room in every look. */
export interface DebriefShape {
  readonly rows: number;
  /** Lines of text in each paragraph of the foot. */
  readonly lines: readonly number[];
  /** The words of each problem's Result cell. A phone's rows wrap, so their height depends on them. */
  readonly results?: readonly ResultWords[];
}

/** The verdict ("Solved at 0:11"), the wrong tries before it ("+2") and the pace; an empty string for none. */
export type ResultWords = readonly [verdict: string, tries: string, pace: string];

const MAX_ROWS = 60;
const MAX_LINES = 12;

const isCount = (value: unknown, max: number): value is number =>
  Number.isInteger(value) && Number(value) >= 1 && Number(value) <= max;

const isResultWords = (value: unknown): value is ResultWords =>
  Array.isArray(value) && value.length === 3 && value.every((text) => typeof text === 'string' && text.length <= 40);

/** Remembers, in the page's own storage because it answers before the first paint, that this contest has a debrief. */
export function rememberDebrief(contestId: number, handle: string, shape: DebriefShape): void {
  try {
    localStorage.setItem(debriefHintKey(contestId), JSON.stringify({ handle: handle.toLowerCase(), ...shape }));
  } catch {
    // The site may block storage, or have filled it; the debrief then takes its place a moment later.
  }
}

export function forgetDebrief(contestId: number): void {
  localStorage.removeItem(debriefHintKey(contestId));
}

const HINT_PREFIX = debriefHintKey(0).slice(0, -1);

/** Forgets every contest that showed a debrief. */
export function forgetAllDebriefs(): void {
  for (const key of Object.keys(localStorage)) if (key.startsWith(HINT_PREFIX)) localStorage.removeItem(key);
}

/**
 * Will the debrief come? Its shape when the page can tell at its first paint, else null. Only a debrief that this user
 * already saw here is certain: the solved and tried marks of the native table also stand for practice, which has no
 * debrief. While the page counts down to the end of a new run, the debrief waits for that end.
 */
export function expectedDebrief(contestId: number, handle: string, page: Document = document): DebriefShape | null {
  if (!handle || page.querySelector('span.countdown[class*="before-contest-"][class*="-finish"]')) return null;
  let hint: { handle?: unknown; rows?: unknown; lines?: unknown; results?: unknown } | null;
  try {
    hint = JSON.parse(localStorage.getItem(debriefHintKey(contestId)) ?? 'null') as typeof hint;
  } catch {
    return null;
  }
  // Older versions stored a bare 1, which says nothing about whose debrief it was or how tall.
  if (hint?.handle !== handle.toLowerCase() || !isCount(hint.rows, MAX_ROWS) || !Array.isArray(hint.lines)) return null;
  const lines = hint.lines.filter((count) => isCount(count, MAX_LINES));
  if (lines.length === 0 || lines.length !== hint.lines.length) return null;
  const results = Array.isArray(hint.results) && hint.results.every(isResultWords) ? hint.results : undefined;
  return { rows: hint.rows, lines, ...(results && { results }) };
}

/**
 * Tells whether the person has seen what follows the problem table, called when the parser reaches it: a frame callback
 * runs right before the browser draws, and not at all in a tab in the background.
 */
export function watchFirstFrame(): () => boolean {
  let drawn = document.readyState === 'complete';
  requestAnimationFrame(() => {
    drawn = true;
  });
  return () => drawn;
}
