/** Where a problem page was opened from; it decides the links around the problem. */
export type ProblemRouteKind = 'problemset' | 'contest' | 'gym' | 'group' | 'edu';

/** A parsed problem page address. */
export interface ProblemRoute {
  readonly contestId: number;
  /** Problem index in upper case, for example `C` or `B1`. */
  readonly index: string;
  /** Path of the contest the problem belongs to, for example `/contest/1932`. */
  readonly basePath: string;
  readonly kind: ProblemRouteKind;
  /** Problem key, for example `1932C`. */
  readonly key: string;
}

/** The part of an address that names one contest, gym or contest of a group, such as `/group/abc/contest/2294`. */
export interface ContestAddress {
  readonly basePath: string;
  readonly contestId: number;
  /** A contest outside the catalog of the rounds: a gym, or a contest of a group, which is a gym with a door. */
  readonly gym: boolean;
  /** What follows, such as `/standings/friends/true`; empty on the contest's own page. */
  readonly page: string;
}

const CONTEST_ADDRESS =
  /^(?<base>(?<group>\/group\/[^/]+)?\/(?<kind>contest|gym)\/(?<contestId>\d+))(?<page>\/.*?[^/])?\/?$/;

/** Reads the contest of an address. The one reader of contest addresses, so no page of a group is forgotten. */
export function parseContestAddress(path: string): ContestAddress | null {
  const groups = CONTEST_ADDRESS.exec(path)?.groups;
  if (!groups) return null;
  const { base = '', group, kind, contestId = '', page = '' } = groups;
  return { basePath: base, contestId: Number(contestId), gym: kind === 'gym' || group !== undefined, page };
}

/** A contest or gym page that lists its problems, such as `/contest/1932`. */
export interface ContestListRoute {
  readonly kind: 'contest' | 'gym';
  readonly contestId: number;
}

const PROBLEM_PATHS: readonly (readonly [ProblemRouteKind, RegExp])[] = [
  ['problemset', /^\/problemset\/problem\/(?<contestId>\d+)\/(?<index>[A-Za-z0-9]+)/],
  ['contest', /^(?<base>\/contest\/(?<contestId>\d+))\/problem\/(?<index>[A-Za-z0-9]+)/],
  ['gym', /^(?<base>\/gym\/(?<contestId>\d+))\/problem\/(?<index>[A-Za-z0-9]+)/],
  ['group', /^(?<base>\/group\/[^/]+\/contest\/(?<contestId>\d+))\/problem\/(?<index>[A-Za-z0-9]+)/],
];

/** Parses a problem page path; `null` for any other page. Problemset problems link to their contest. */
export function parseProblemRoute(path: string): ProblemRoute | null {
  for (const [kind, pattern] of PROBLEM_PATHS) {
    const groups = pattern.exec(path)?.groups;
    if (!groups) continue;
    const { contestId = '', index = '', base = `/contest/${contestId}` } = groups;
    const upperIndex = index.toUpperCase();
    return {
      contestId: Number(contestId),
      index: upperIndex,
      basePath: base,
      kind,
      key: `${Number(contestId)}${upperIndex}`,
    };
  }
  return null;
}

/**
 * Parses the page of a practice problem in an Edu course. Apart from `parseProblemRoute`, because the API knows
 * nothing of these contests: only the submit box works there.
 */
export function parseEduProblemRoute(path: string): ProblemRoute | null {
  const groups = /^(?<base>\/edu\/course\/.+\/contest\/(?<contestId>\d+))\/problem\/(?<index>[A-Za-z0-9]+)/.exec(
    path,
  )?.groups;
  if (!groups) return null;
  const { contestId = '', index = '', base = '' } = groups;
  const upperIndex = index.toUpperCase();
  return {
    contestId: Number(contestId),
    index: upperIndex,
    basePath: base,
    kind: 'edu',
    key: `${contestId}${upperIndex}`,
  };
}

/** True on the problemset list: `/problemset` and its numbered pages. */
export function isProblemsetListPath(path: string): boolean {
  return /^\/problemset\/?(page\/\d+\/?)?$/.test(path);
}

/** True on the page of one Edu course, such as `/edu/course/2`; false on its lessons. */
export function isEduCoursePath(path: string): boolean {
  return /^\/edu\/course\/\d+\/?$/.test(path);
}

/** Parses a contest or gym problem list path such as `/gym/102001`; `null` for any other page. */
export function parseContestListRoute(path: string): ContestListRoute | null {
  const address = parseContestAddress(path);
  if (!address || address.page) return null;
  return { kind: address.gym ? 'gym' : 'contest', contestId: address.contestId };
}

const PAGE_KINDS = [
  ['problem', /\/problem\/\w+/],
  ['standings', /\/standings(\/|$)/],
  ['submission', /\/submission\/\d+/],
  ['submissions', /^\/submissions\/|\/(my|status)(\/|$)/],
  ['submit', /\/submit(\/|$)/],
  ['home', /^\/?$/],
  ['problemset', /^\/problemset(\/|$)/],
  ['contests', /^\/contests(\/|$)/],
  ['contest', /^\/contest\//],
  ['gym', /^\/gyms?(\/|$)/],
  ['group', /^\/groups?(\/|$)/],
  ['profile', /^\/profile\//],
  ['blog', /^\/blog(\/|$)/],
  ['ratings', /^\/ratings(\/|$)/],
  ['edu', /^\/edu(\/|$)/],
] as const;

export type PageKind = (typeof PAGE_KINDS)[number][0] | 'other';

/** One word for the kind of page, for a report. It is always a word of this list, never a part of the address. */
export function pageKind(path: string): PageKind {
  return PAGE_KINDS.find(([, pattern]) => pattern.test(path))?.[0] ?? 'other';
}
