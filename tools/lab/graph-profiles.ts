/** The rating histories that no captured profile has, for the rating graph. Each person is a newbie now. */
interface GraphProfile {
  readonly id: string;
  readonly handle: string;
  readonly ratings: readonly number[];
  /** Days between two contests, and the day of the last one. */
  readonly days: number;
  /** Every n-th contest is an unrated participation, as the graph's All mode shows them. */
  readonly unratedEvery?: number;
}

const wave = (count: number, at: (share: number, index: number) => number): number[] =>
  Array.from({ length: count }, (_, i) =>
    Math.round(at(i / (count - 1), i) + 38 * Math.sin(i * 1.9) + 22 * Math.sin(i * 0.7 + 1)),
  );

const GRAPH_PROFILES: readonly GraphProfile[] = [
  { id: 'profile-one-contest', handle: 'oc_lab_one', ratings: [412], days: 7 },
  { id: 'profile-two-contests', handle: 'oc_lab_two', ratings: [398, 561], days: 12 },
  { id: 'profile-three-contests', handle: 'oc_lab_three', ratings: [402, 655, 731], days: 12 },
  { id: 'profile-flat', handle: 'oc_lab_flat', ratings: wave(90, () => 1010), days: 18 },
  {
    id: 'profile-fall',
    handle: 'oc_lab_fall',
    ratings: [...wave(24, (share) => 1480 + 690 * share), 2061, 1952, 1840, 1731, 1622, 1518, 1409, 1301, 1188],
    days: 14,
  },
  {
    id: 'profile-400',
    handle: 'oc_lab_400',
    ratings: wave(400, (share) => 420 + 2050 * Math.sin(Math.PI * Math.min(share * 1.12, 0.885) ** 0.8)),
    days: 9,
  },
  {
    id: 'profile-mixed',
    handle: 'oc_lab_mixed',
    ratings: wave(30, (share) => 900 + 260 * share),
    days: 11,
    unratedEvery: 4,
  },
];

const LAST_CONTEST = Date.parse('2026-12-13T17:05:00Z');
const DAY = 86_400_000;

const RANKS = [
  [2600, 'red', 'international grandmaster'],
  [2400, 'red', 'grandmaster'],
  [2300, 'orange', 'international master'],
  [2100, 'orange', 'master'],
  [1900, 'violet', 'candidate master'],
  [1600, 'blue', 'expert'],
  [1400, 'cyan', 'specialist'],
  [1200, 'green', 'pupil'],
  [0, 'gray', 'newbie'],
] as const;

function graphPage(html: string, { ratings, days, unratedEvery }: GraphProfile): string {
  const rows = /data\.push\((\[[\s\S]*?\])\s*\);/.exec(html)?.[1];
  if (!rows) throw new Error('profile-low.html has no rating graph rows');
  const saved = JSON.parse(rows) as unknown[][];
  let rating = 0;
  const contests = ratings.map((wanted, i) => {
    const unrated = unratedEvery !== undefined && i % unratedEvery === unratedEvery - 1;
    const before = rating;
    if (!unrated) rating = wanted;
    const time = LAST_CONTEST - (ratings.length - 1 - i) * days * DAY;
    return Object.assign([...(saved[i % saved.length] ?? [])], {
      0: time,
      1: rating,
      5: rating - before,
      ...(unrated ? { 6: -1 } : {}),
    });
  });
  const best = Math.max(...contests.map((row) => row[1]));
  const [, color, title] = RANKS.find(([min]) => best >= min) ?? RANKS[8];
  const bestTime = Number(contests.find((row) => row[1] === best)?.[0]);
  const page = unratedEvery
    ? html.replace('value="rated" selected', 'value="rated"').replace('value="all" ', 'value="all" selected')
    : html;
  return page
    .replace(rows, () => JSON.stringify(contests).replaceAll('</', '<\\/'))
    .replace(/(data\.push\(\[\s*\[\s*)\d+,\s*908/, (_, start: string) => `${start}${bestTime}, ${best}`)
    .replace(/max: 2000,/, `max: ${Math.max(2000, best + 200)},`)
    .replace(/>865<\/span>/, `>${rating}</span>`)
    .replace(
      /<span style="font-weight:bold;" class="user-gray">newbie, <\/span> <span style="font-weight:bold;" class="user-gray">908</,
      `<span style="font-weight:bold;" class="user-${color}">${title}, </span> <span style="font-weight:bold;" class="user-${color}">${best}<`,
    );
}

/** The pages of these histories as derived profiles of the low-rated user. */
export const GRAPH_LAB_PROFILES = GRAPH_PROFILES.map((profile) => ({
  id: profile.id,
  handle: profile.handle,
  rated: true,
  edit: (html: string): string => graphPage(html, profile),
}));
