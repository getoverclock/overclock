/** The handle color tokens of the ranks. */
export type GraphRankColor =
  | '--rank-gray'
  | '--rank-green'
  | '--rank-cyan'
  | '--rank-blue'
  | '--rank-violet'
  | '--rank-orange'
  | '--rank-red'
  | '--oc-rank-legendary';

/** A Codeforces rank as the rating graph draws it: its band token, its handle color role and its threshold. */
export interface GraphRank {
  /** Token name of the band: `--oc-rank-<id>-band` and `--oc-rank-<id>-band-text`. */
  readonly id: string;
  readonly title: string;
  readonly min: number;
  /** The handle color token of the rank, for the rail and the points. */
  readonly color: GraphRankColor;
}

const NEWBIE: GraphRank = { id: 'newbie', title: 'Newbie', min: 0, color: '--rank-gray' };

/** The one table of rank thresholds and titles; `ranks.ts` builds from it, and this file imports nothing for the page-world script. */
export const GRAPH_RANKS: readonly GraphRank[] = [
  NEWBIE,
  { id: 'pupil', title: 'Pupil', min: 1200, color: '--rank-green' },
  { id: 'specialist', title: 'Specialist', min: 1400, color: '--rank-cyan' },
  { id: 'expert', title: 'Expert', min: 1600, color: '--rank-blue' },
  { id: 'candidate-master', title: 'Candidate Master', min: 1900, color: '--rank-violet' },
  { id: 'master', title: 'Master', min: 2100, color: '--rank-orange' },
  { id: 'international-master', title: 'International Master', min: 2300, color: '--rank-orange' },
  { id: 'grandmaster', title: 'Grandmaster', min: 2400, color: '--rank-red' },
  { id: 'international-grandmaster', title: 'International Grandmaster', min: 2600, color: '--rank-red' },
  { id: 'legendary-grandmaster', title: 'Legendary Grandmaster', min: 3000, color: '--oc-rank-legendary' },
];

/** The rank a rating falls in. */
export function rankAt(rating: number): GraphRank {
  return GRAPH_RANKS.findLast((rank) => rating >= rank.min) ?? NEWBIE;
}

/** The profile card's nodes that the page-world graph script changes: the graph's title line, the switch of its view, the hero's contest count and last change. */
export const GRAPH_TITLE_LINE_CLASS = 'oc-plot-head-sub';
export const GRAPH_VIEW_SWITCH_CLASS = 'oc-plot-head-view';
export const HERO_CONTEST_COUNT_ATTRIBUTE = 'data-oc-hero-contests';
export const HERO_LAST_CHANGE_ATTRIBUTE = 'data-oc-hero-last-change';

/** One contest of the graph, read from a row of Codeforces' graph data. */
export interface GraphContest {
  readonly time: number;
  readonly rating: number;
  readonly change: number;
  /** Place in the contest; below 0 for an unrated participation. */
  readonly place: number;
  readonly name: string;
  /** The standings page that holds the participant's place. */
  readonly url: string;
  readonly rated: boolean;
}

const STANDINGS_ROWS_PER_PAGE = 200;

/**
 * A contest from a row of the inline `data.push(...)` graph data: time, new rating, contest id, contest name, an empty
 * field, change, place, standings link, titles, change id, contest name again, formatted time, time link.
 */
export function readContest(row: readonly unknown[]): GraphContest | null {
  const time = Number(row[0]);
  const rating = Number(row[1]);
  if (!Number.isFinite(time) || !Number.isFinite(rating)) return null;
  const place = Number(row[6]);
  const name = typeof row[11] === 'string' && row[11] ? row[11] : typeof row[3] === 'string' ? row[3] : '';
  const nativeLink = typeof row[7] === 'string' ? row[7] : '';
  // Codeforces answers 403 for its own `/standings/participant/<id>` link, so the graph opens the page of the place.
  const participantLink = /^(\/contest\/\d+\/standings)\/participant\/(\d+)/.exec(nativeLink);
  const standings = participantLink?.[1] ?? '';
  const pageOfPlace = `${standings}/page/${Math.ceil(place / STANDINGS_ROWS_PER_PAGE)}#p${participantLink?.[2] ?? ''}`;
  return {
    time,
    rating,
    change: Number(row[5]) || 0,
    place: Number.isFinite(place) ? place : -1,
    name,
    url: participantLink ? (place > 0 ? pageOfPlace : standings) : nativeLink,
    rated: !(place < 0),
  };
}

/** The rating range the graph shows: 100 under the lowest rating, and above the highest 200 of the next rank. */
export function ratingRange(ratings: readonly number[]): { min: number; max: number } {
  const low = Math.min(...ratings);
  const high = Math.max(...ratings);
  const min = Math.max(0, Math.floor((low - 100) / 100) * 100);
  const next = GRAPH_RANKS.find((rank) => rank.min > high)?.min ?? high;
  const max = Math.max(Math.ceil((high + 200) / 100) * 100, next + 200);
  return { min, max };
}

/** The rank bands inside a rating range, from the bottom, each clipped to the range. */
export function rankBands(min: number, max: number): { rank: GraphRank; from: number; to: number }[] {
  return GRAPH_RANKS.flatMap((rank, i) => {
    const top = GRAPH_RANKS[i + 1]?.min ?? Infinity;
    const from = Math.max(rank.min, min);
    const to = Math.min(top, max);
    return to > from ? [{ rank, from, to }] : [];
  });
}

/** The rank thresholds strictly inside a rating range: the graph's y axis ticks. */
export function thresholdTicks(min: number, max: number): number[] {
  return GRAPH_RANKS.map((rank) => rank.min).filter((value) => value > min && value < max);
}

/** Points between two rating labels: a range under 800 points, as of a flat history, has one every 100. */
const tickStep = (min: number, max: number): number => (max - min < 800 ? 100 : 200);

/**
 * Quiet ticks inside every band taller than 80 px: multiples of {@link tickStep}, doubled until they sit at least 24 px apart, never on a threshold.
 */
export function minorTicks(min: number, max: number, pixelsPerPoint: number): number[] {
  let step = tickStep(min, max);
  while (step * pixelsPerPoint < 24) step *= 2;
  return rankBands(min, max).flatMap(({ from, to }) => {
    if ((to - from) * pixelsPerPoint <= 80) return [];
    const ticks: number[] = [];
    for (let value = Math.floor(from / step) * step + step; value < to; value += step) ticks.push(value);
    return ticks;
  });
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Jun 2022", in the time zone of the browser, like the date on the hover card. */
export function monthYear(contest: GraphContest | undefined): string {
  const date = new Date(contest?.time ?? 0);
  return `${MONTH_NAMES[date.getMonth()] ?? ''} ${String(date.getFullYear())}`;
}

export interface TimeTick {
  readonly time: number;
  readonly label: string;
}

/**
 * Month starts between two times, at the shortest step of months that keeps labels `gap` pixels apart over `width`. Labels read "Mar 2024", or only the year when the step is a year or more.
 */
export function timeTicks(start: number, end: number, width: number, gap = 84): TimeTick[] {
  const span = Math.max(end - start, 1);
  const monthWidth = (width * 30.44 * 86_400_000) / span;
  const step = [1, 2, 3, 4, 6, 12, 24, 36, 60, 120].find((months) => months * monthWidth >= gap) ?? 120;
  // One millisecond earlier, so that a month start at `start` itself counts.
  const first = new Date(start - 1);
  let year = first.getUTCFullYear();
  let month = first.getUTCMonth() + 1;
  if (step >= 12) {
    year += month > 1 ? 1 : 0;
    month = 0;
    year = Math.ceil(year / (step / 12)) * (step / 12);
  } else {
    month = Math.ceil(month / step) * step;
  }
  const ticks: TimeTick[] = [];
  for (let at = Date.UTC(year, month, 1); at <= end; at = Date.UTC(year, (month += step), 1)) {
    if (at < start) continue;
    const date = new Date(at);
    const label =
      step >= 12 ? String(date.getUTCFullYear()) : `${MONTH_NAMES[date.getUTCMonth()] ?? ''} ${date.getUTCFullYear()}`;
    ticks.push({ time: at, label });
  }
  return ticks;
}

/** The time axis of a graph: the times at its two ends and its labels. */
export interface TimeAxis {
  readonly from: number;
  readonly to: number;
  readonly ticks: readonly TimeTick[];
}

const SHORT_HISTORY = 14 * 30.44 * 86_400_000;

const monthStart = (time: number, offset: number): number => {
  const date = new Date(time);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + offset, 1);
};

/**
 * The time axis of a history over `width` pixels, with two labels or more. A history under 14 months is labelled by
 * month; when it holds fewer than two month starts, the axis begins at an earlier one. Longer histories take the
 * labels that fit.
 */
export function timeAxis(first: number, last: number, width: number): TimeAxis {
  if (last - first >= SHORT_HISTORY) {
    const ticks = timeTicks(first, last, width);
    if (ticks.length >= 2) return { from: first, to: last, ticks };
  }
  const starts = [first, monthStart(first, 0), monthStart(first, -1)];
  const to = first === last ? monthStart(last, 1) - 1 : last;
  for (const from of starts) {
    for (const gap of [84, 60]) {
      const ticks = timeTicks(from, to, width, gap);
      if (ticks.length >= 2) return { from, to, ticks };
    }
  }
  const from = monthStart(first, -1);
  return { from, to, ticks: timeTicks(from, to, width, 0) };
}

/** The index of the highest rating among the rated contests, or -1 without one. */
export function bestContest(contests: readonly GraphContest[]): number {
  return contests.reduce(
    (best, contest, i) => (contest.rated && contest.rating > (contests[best]?.rating ?? -Infinity) ? i : best),
    -1,
  );
}

/** The indexes of the contests that first reached a rank on the way up. The rank of the first contest is no milestone. */
export function milestones(contests: readonly GraphContest[]): number[] {
  let highest = Infinity;
  return contests.flatMap((contest, i) => {
    if (!contest.rated) return [];
    const { min } = rankAt(contest.rating);
    const reached = min > highest;
    highest = highest === Infinity ? min : Math.max(highest, min);
    return reached ? [i] : [];
  });
}

/** The two views of the drawn graph: the whole career over time, or the last contests in even steps. */
export type GraphView = 'all' | 'recent';

/** How many rated contests the view of the last contests shows. */
export const FORM_CONTESTS = 40;
/** With fewer rated contests the two views would show the same. */
const FORM_LEAST = 5;

/** What the switch calls the view of the last contests, or `null` for a history too short to have it. */
export function recentViewName(contests: readonly GraphContest[]): string | null {
  const rated = contests.filter((contest) => contest.rated).length;
  if (rated < FORM_LEAST) return null;
  return rated > FORM_CONTESTS ? `Last ${String(FORM_CONTESTS)}` : 'By contest';
}

export interface FormContest {
  readonly contest: GraphContest;
  /** The contest's number among the rated ones, from 1; 0 for an unrated participation. */
  readonly number: number;
  /** Its place across the plot, in widths of one rated contest. */
  readonly slot: number;
}

/**
 * The last {@link FORM_CONTESTS} rated contests, one slot each. Unrated participations among them take no slot: they
 * stand between their neighbours. Without any rated contest each participation has a slot.
 */
export function formWindow(contests: readonly GraphContest[]): { shown: FormContest[]; slots: number } {
  const rated = contests.flatMap((contest, i) => (contest.rated ? [i] : []));
  if (!rated.length) {
    const recent = contests.slice(-FORM_CONTESTS);
    return { shown: recent.map((contest, i) => ({ contest, number: 0, slot: i + 0.5 })), slots: recent.length };
  }
  const shownRated = rated.slice(-FORM_CONTESTS);
  const slots = shownRated.length;
  const hidden = rated.length - slots;
  const begin = hidden ? (shownRated[0] ?? 0) : 0;
  const shown: FormContest[] = [];
  let before = -1;
  let at = begin;
  for (const [place, index] of [...shownRated, contests.length].entries()) {
    const left = before + 0.5;
    const right = Math.min(place + 0.5, slots);
    const between = contests.slice(at, index);
    for (const [i, contest] of between.entries()) {
      const from = Math.max(left, 0);
      shown.push({ contest, number: 0, slot: from + ((right - from) * (i + 1)) / (between.length + 1) });
    }
    const contest = contests[index];
    if (contest) shown.push({ contest, number: hidden + place + 1, slot: place + 0.5 });
    before = place;
    at = index + 1;
  }
  return { shown, slots };
}
