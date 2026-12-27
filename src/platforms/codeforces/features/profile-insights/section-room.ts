import { readActivityDays } from '@/platforms/codeforces/activity-days';
import { contestType } from '@/platforms/codeforces/analytics/skill-model';
import type { ProfileSectionId } from '@/platforms/codeforces/profile-sections';

/** Section heights in a panel of 1100 px and more, from 900 px, from 460 px and narrower. */
type SectionRoom = readonly [wide: number, laptop: number, tablet: number, phone: number];

/**
 * Height of a section with its title row and the most it shows before a click. The section has it while it loads and
 * keeps it after, so nothing below it moves. The still profile check in docs/testing.md guards
 * the sections that are on by default.
 */
const ROOM: Readonly<Partial<Record<ProfileSectionId, SectionRoom>>> = {
  contests: [319, 319, 319, 337],
  upsolve: [355, 355, 355, 355],
  solved: [407, 407, 453, 493],
  topics: [459, 459, 459, 459],
  compare: [217, 241, 289, 675],
  practice: [317, 317, 349, 655],
};
/** On another person's profile the title row has one range and the Show mine switch more. */
const SOLVED_ROOM_ON_OTHERS: SectionRoom = [403, 453, 493, 493];
/** A longer handle in the range "Around <handle>" takes the switches to a third row on a laptop. */
const HANDLE_ON_TWO_ROWS = 10;
const SOLVED_ROOM_WITH_LONG_HANDLE: SectionRoom = [403, 493, 493, 493];

const PAIRED_TRACKER_LAPTOP_ROOM = 337;

const TRACKER_ROWS = 5;
const TRACKER_ROW = 40;
const TRACKER_MORE_BUTTON = 36;
/** The tracker's table with its head and five rows, and the sentence that stands there without a contest. */
const TRACKER_TABLE = 234;
const TRACKER_EMPTY = 20;

/** The names of the rated contests in the data of Codeforces' graph, oldest first; `null` when it cannot be read. */
export function contestNamesOnPage(): string[] | null {
  if (!document.querySelector('#usersRatingGraphPlaceholder')) return [];
  const code = document.querySelector(':has(> #usersRatingGraphPlaceholder) + script')?.textContent ?? '';
  const rows = /data\.push\((\[\s*\[[\s\S]*?\])\s*\);/.exec(code)?.[1];
  if (!rows) return null;
  try {
    // The filter for unrated contests adds rows with a place of -1.
    return (JSON.parse(rows) as unknown[][]).filter((row) => !(Number(row[6]) < 0)).map((row) => String(row[3]));
  } catch {
    return null;
  }
}

/**
 * True for a person without a rated contest and without one active day in the data of Codeforces' calendar: nothing was
 * ever submitted, so the sections can be low from the first frame, before the submissions are read.
 */
export function isWithoutSubmissionsOnPage(contests: readonly string[] | null): boolean {
  const script = document.querySelector('._UserActivityFrame_frame ~ script');
  return contests?.length === 0 && !!script && !readActivityDays(script.textContent).size;
}

/** The title row with one sentence, and with a button under it where the person can start. */
const ONE_SENTENCE = 77;
const SENTENCE_AND_BUTTON = 105;

/** How much lower than a full tracker one with `contests` rated contests is. */
function trackerLacks(contests: number): number {
  if (contests > TRACKER_ROWS) return 0;
  if (!contests) return TRACKER_TABLE + TRACKER_MORE_BUTTON - TRACKER_EMPTY;
  return TRACKER_MORE_BUTTON + (TRACKER_ROWS - contests) * TRACKER_ROW;
}

const STRENGTHS_TITLE = 53;
const STRENGTHS_GAP = 40;
const MODEL_HEAD = 32;
const TEXT_LINE = 20;
const SOLVE_RATE = 228;
/** The most lines that the sentences under the two models take, in a panel of each width. */
const SOLVE_RATE_LINES: SectionRoom = [2, 3, 2, 5];
const ROUND_TYPES_LINES: SectionRoom = [3, 4, 2, 5];

/** The two models say in one line that they need more contests, or draw what the types of the contests give. */
function strengthsRoom(names: readonly string[] | null): SectionRoom {
  const byType = (of: readonly string[]): number =>
    Object.values(Object.groupBy(of, contestType)).filter((contests) => (contests?.length ?? 0) >= 5).length;
  const hasSolveRate = !names || byType(names) > 0;
  const types = names ? byType(names.slice(6)) : 5;
  const hasRoundTypes = !names || (names.length >= 21 && types >= 2);
  const chart = types * Math.min(34, 170 / types) + 30;
  const solveRate = (lines: number): number => MODEL_HEAD + (hasSolveRate ? SOLVE_RATE + 12 + lines * TEXT_LINE : 20);
  const roundTypes = (lines: number): number => MODEL_HEAD + (hasRoundTypes ? chart + 12 + lines * TEXT_LINE : 20);
  const room = (width: 0 | 1 | 2 | 3): number => {
    const [first, second] = [solveRate(SOLVE_RATE_LINES[width]), roundTypes(ROUND_TYPES_LINES[width])];
    return Math.ceil(STRENGTHS_TITLE + (width < 2 ? Math.max(first, second) : first + STRENGTHS_GAP + second));
  };
  return [room(0), room(1), room(2), room(3)];
}

/** The custom properties that profile-insights.css picks one of, by the width of the panel. */
export function roomStyle(
  id: ProfileSectionId,
  {
    handle,
    viewingSelf,
    contests,
    isPaired,
    isEmpty,
  }: {
    handle: string;
    viewingSelf: boolean;
    contests: readonly string[] | null;
    isPaired: boolean;
    isEmpty: boolean;
  },
): Record<string, string> {
  let room = ROOM[id];
  if (id === 'strengths') room = strengthsRoom(contests);
  if (id === 'solved' && !viewingSelf) {
    room = handle.length > HANDLE_ON_TWO_ROWS ? SOLVED_ROOM_WITH_LONG_HANDLE : SOLVED_ROOM_ON_OTHERS;
  }
  if (!room) return {};
  if (isEmpty) {
    const low = viewingSelf && id !== 'upsolve' ? SENTENCE_AND_BUTTON : ONE_SENTENCE;
    const [wide, laptop, tablet, phone] = id === 'strengths' ? room : [low, low, low, low];
    return { '--h': `${wide}px`, '--h-laptop': `${laptop}px`, '--h-tablet': `${tablet}px`, '--h-phone': `${phone}px` };
  }
  const lacks = id === 'contests' && contests ? trackerLacks(contests.length) : 0;
  // Beside the upsolve queue the tracker has half the width, where its title row wraps on a laptop.
  const laptop = isPaired && id === 'contests' ? PAIRED_TRACKER_LAPTOP_ROOM : room[1];
  const [wide, , tablet, phone] = room;
  return {
    '--h': `${wide - lacks}px`,
    '--h-laptop': `${laptop - lacks}px`,
    '--h-tablet': `${tablet - lacks}px`,
    '--h-phone': `${phone - lacks}px`,
  };
}
