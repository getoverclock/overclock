import { parseContestAddress } from '@/platforms/codeforces/page-routes';
import { readParty } from '@/platforms/codeforces/party';
import { columnCell, headCells } from '@/platforms/codeforces/table-columns';

/** One participant row of a standings table: a person or a team. */
export interface StandingsRow {
  /** The person, or the first member of the team. */
  readonly handle: string;
  readonly members: readonly string[];
  /** The name of the team; empty for a person alone. */
  readonly team: string;
  /** Codeforces' rank color class of the handle link. */
  readonly cls: string;
  /** Place in this table (among friends on the friends view), or 0 when the row has none. */
  readonly rank: number;
  /** Place in the whole contest: the number in brackets on the friends view, else {@link rank}. */
  readonly overallRank: number;
  /** Virtual or out of competition: Codeforces sets a small `#` or `*` beside the name. */
  readonly unofficial: boolean;
  /** Problems with an accepted cell or a score above 0. A part of the score does not count. */
  readonly solved: number;
  /** The score in the `=` column for contests scored in points; `null` for contests scored by solved count. */
  readonly points: number | null;
  /** Indexes of the solved problems. */
  readonly problems: readonly string[];
}

/** A contest or gym standings page, parsed. */
export interface StandingsRoute {
  /** The contest path, for example `/contest/1932`. */
  readonly basePath: string;
  readonly contestId: number;
  readonly gym: boolean;
}

/** Parses a standings path such as `/contest/1932/standings/friends/true`; `null` for any other page. */
export function parseStandingsRoute(path: string): StandingsRoute | null {
  const address = parseContestAddress(path);
  if (!address || !/^\/standings(?:\/|$)/.test(address.page)) return null;
  return { basePath: address.basePath, contestId: address.contestId, gym: address.gym };
}

/** "#6 among friends, 3 of 5 behind you", counting ranked friends only; empty when the user has no rank. */
export function friendsPlaceText(friends: readonly StandingsRow[], mine: StandingsRow): string {
  if (!mine.rank) return '';
  const ranked = friends.filter((row) => row.rank);
  if (!ranked.length) return `#${mine.rank} among friends`;
  const ahead = ranked.filter((row) => row.rank < mine.rank).length;
  return `#${mine.rank} among friends, ${ranked.length - ahead} of ${ranked.length} behind you`;
}

/** Prefers an official ranked row, then any ranked row, so a practice entry never hides a contest entry. */
function rowPreference(row: StandingsRow): number {
  if (row.rank && !row.unofficial) return 2;
  return row.rank ? 1 : 0;
}

/**
 * Splits the rows into the user's own row and the friends who took part, one row per handle.
 * Practice-only rows (no rank) are left out of the friends, because they did not compete.
 */
export function friendsInContest(
  rows: readonly StandingsRow[],
  handle: string,
): { mine: StandingsRow | undefined; friends: StandingsRow[] } {
  const bestByHandle = new Map<string, StandingsRow>();
  for (const row of rows) {
    for (const member of row.members) {
      const key = member.toLowerCase();
      const best = bestByHandle.get(key);
      if (!best || rowPreference(row) > rowPreference(best)) bestByHandle.set(key, row);
    }
  }
  const mine = bestByHandle.get(handle.toLowerCase());
  const friends = [...new Set(bestByHandle.values())].filter((row) => row !== mine && row.rank > 0);
  return { mine, friends: friends.sort((a, b) => a.rank - b.rank) };
}

/** Codeforces' class of a cell with a part of the score, as in a contest scored by tests. */
const PARTIAL_SCORE = '.cell-partial';

function isSolvedCell(cell: Element | undefined): boolean {
  const text = cell?.textContent.trim() ?? '';
  return (text.startsWith('+') || Number.parseFloat(text) > 0) && !cell?.querySelector(PARTIAL_SCORE);
}

/** Reads the participant rows of the standings table in `doc`. */
export function parseStandingsRows(doc: Document): StandingsRow[] {
  const table = doc.querySelector('table.standings');
  if (!table) return [];
  const problemColumns = headCells(table).flatMap((th, i): [number, string][] =>
    th.querySelector('a[href*="/problem/"]') ? [[i, th.querySelector('a')?.textContent.trim() ?? '']] : [],
  );
  return [...table.querySelectorAll('tr[participantid]')].flatMap((tr): StandingsRow[] => {
    const contestant = tr.querySelector('.contestant-cell');
    const party = contestant && readParty(contestant);
    const user = party?.members[0];
    if (!party || !user) return [];
    const cells = tr.children;
    const cellText = (column: number): string => cells[column]?.textContent.trim() ?? '';
    const [rank = 0, overallRank = rank] = ((columnCell(tr, 'rank')?.textContent ?? '').match(/\d+/g) ?? []).map(
      Number,
    );
    const solvedColumns = problemColumns.filter(([column]) => isSolvedCell(cells[column]));
    const scoredInPoints = problemColumns.some(([column]) => /^\d/.test(cellText(column)));
    return [
      {
        handle: user.textContent.trim(),
        members: party.handles,
        team: party.team,
        cls: user.className,
        rank,
        overallRank,
        unofficial: [...contestant.querySelectorAll('sup, small')].some((mark) => /[#*]/.test(mark.textContent)),
        solved: solvedColumns.length,
        points: scoredInPoints ? Number.parseFloat(columnCell(tr, 'total')?.textContent.trim() ?? '') || 0 : null,
        problems: solvedColumns.map(([, index]) => index),
      },
    ];
  });
}
