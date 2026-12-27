import { markdownToPlainText } from '@/core/format/markdown-text';
import type { ContestInfoById, ProblemsetProblem } from '@/platforms/codeforces/api/queries';
import { type NoteReviews, reviewedAt, type SavedNote, wasForgotten } from '@/platforms/codeforces/notes/saved-notes';
import { problemUrl } from '@/platforms/codeforces/problem-url';
import type { ProblemProgress } from '@/platforms/codeforces/submission-summary';
import { ratingDisplayOf, ratingLevelIndex } from '@/platforms/codeforces/ui/rating-level';
import type { RatingDisplay, Settings } from '@/settings/settings';

/** What Overclock knows about the problems of the notes; a part that is not known (yet) is `null`. */
export interface ProblemFacts {
  readonly problems: readonly ProblemsetProblem[] | null;
  readonly contests: ContestInfoById | null;
  /** The signed-in user's progress. */
  readonly progress: readonly ProblemProgress[] | null;
}

export type SolveState = 'solved' | 'tried' | 'untried';

/** One note with what the view shows about its problem. */
export interface NoteEntry {
  readonly key: string;
  readonly contestId: number;
  readonly index: string;
  readonly name: string;
  readonly href: string;
  readonly contest: string;
  /** The problem's rating, or 0 when it has none or the user hides ratings. */
  readonly rating: number;
  /** How the rating shows. */
  readonly ratingDisplay: RatingDisplay;
  /** The problem has a rating that the user's settings hide. */
  readonly ratingHidden: boolean;
  /** The problem's tags; empty while the user hides tags. */
  readonly tags: readonly string[];
  /** `null` when the user's submissions are not known. */
  readonly state: SolveState | null;
  readonly note: SavedNote;
  /** When the note was last reviewed, in milliseconds, or 0. */
  readonly reviewedAt: number;
  /** The user could not recall the note at its last review. */
  readonly forgotten: boolean;
}

export type NoteSort = 'edited' | 'rating' | 'id';
export type NoteFilter = 'all' | 'solved' | 'unsolved';

/** The notes joined with their problems. Ratings and tags follow the user's hide settings, as on the problem page. */
export function noteEntries(
  notes: readonly SavedNote[],
  reviews: NoteReviews,
  facts: ProblemFacts,
  settings: Pick<Settings, 'ratingDisplay' | 'hideTags' | 'revealAfterSolve'>,
): NoteEntry[] {
  const wanted = new Set(notes.map((note) => note.key));
  const problems = new Map(facts.problems?.filter((p) => wanted.has(p.key)).map((p) => [p.key, p]));
  const progress = new Map(facts.progress?.filter((p) => wanted.has(p.key)).map((p) => [p.key, p]));
  return notes.map((note) => {
    const [, contest = '', index = note.key] = /^(\d+)(.+)$/.exec(note.key) ?? [];
    const contestId = Number(contest);
    const problem = problems.get(note.key);
    const mine = progress.get(note.key);
    const solved = !!mine?.solvedAt;
    const revealed = solved && settings.revealAfterSolve;
    const rating = (problem?.rating ?? 0) || (mine?.rating ?? 0);
    const ratingDisplay = ratingDisplayOf(settings, solved);
    const ratingHidden = ratingDisplay === 'hidden';
    return {
      key: note.key,
      contestId,
      index,
      name: problem?.name ?? mine?.name ?? titleWithoutIndex(note),
      href: note.path ?? problemUrl({ contestId, index: encodeURIComponent(index), problemsetName: undefined }),
      contest: facts.contests?.[contestId]?.[2] ?? '',
      rating: ratingHidden ? 0 : rating,
      ratingDisplay,
      ratingHidden: ratingHidden && rating > 0,
      tags: settings.hideTags && !revealed ? [] : (problem?.tags ?? mine?.tags ?? []),
      state: facts.progress ? (solved ? 'solved' : mine ? 'tried' : 'untried') : null,
      note,
      reviewedAt: reviewedAt(reviews[note.key]),
      forgotten: wasForgotten(reviews[note.key]),
    };
  });
}

/** The stored title `C. LR-remainders` without its index. A note saved before its page had a title has the key. */
function titleWithoutIndex({ key, name }: SavedNote): string {
  return name === key ? '' : name.replace(/^[A-Z]\d*\.\s+/, '');
}

const byProblemId = (a: NoteEntry, b: NoteEntry): number =>
  a.contestId - b.contestId || a.index.localeCompare(b.index, undefined, { numeric: true });

const NOTE_ORDERS: Readonly<Record<NoteSort, (a: NoteEntry, b: NoteEntry) => number>> = {
  edited: (a, b) => b.note.t - a.note.t || byProblemId(a, b),
  rating: (a, b) => b.rating - a.rating || byProblemId(a, b),
  id: byProblemId,
};
const byLevel = (a: NoteEntry, b: NoteEntry): number =>
  ratingLevelIndex(b.rating) - ratingLevelIndex(a.rating) || byProblemId(a, b);

/**
 * The notes whose problem or text has every word of `query` and whose problem passes `filter`, in order. The search
 * covers what the row shows and no more, so a match never tells a tag the user hides.
 */
export function findNotes(
  entries: readonly NoteEntry[],
  { query, sort, filter }: { readonly query: string; readonly sort: NoteSort; readonly filter: NoteFilter },
): NoteEntry[] {
  // An exact order would tell the numbers of the ratings that show as a color, also beside those that show in full.
  const levelsOnly = sort === 'rating' && entries.some(({ ratingDisplay }) => ratingDisplay === 'color');
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return entries
    .filter((entry) => {
      if (filter !== 'all' && (entry.state === 'solved') !== (filter === 'solved')) return false;
      if (!words.length) return true;
      const text = [entry.key, entry.name, entry.contest, ...entry.tags, markdownToPlainText(entry.note.text)]
        .join(' ')
        .toLowerCase();
      return words.every((word) => text.includes(word));
    })
    .sort(levelsOnly ? byLevel : NOTE_ORDERS[sort]);
}

/** The notes in the order Revise mode asks them: forgotten ones, then never reviewed ones, then the longest ago. */
export function reviseOrder(entries: readonly NoteEntry[]): NoteEntry[] {
  return [...entries].sort(
    (a, b) =>
      Number(b.forgotten) - Number(a.forgotten) ||
      a.reviewedAt - b.reviewedAt ||
      a.note.t - b.note.t ||
      byProblemId(a, b),
  );
}
