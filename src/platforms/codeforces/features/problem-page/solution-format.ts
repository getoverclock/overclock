/** One solution in the sidebar list. Top rated solutions are cached, so the field names are a stored format. */
export interface SolutionItem {
  readonly id: string | number;
  readonly handle: string;
  /** Codeforces' rank color class of the author link. */
  readonly userClass?: string;
  readonly verdict: string;
  /** Accepted by the pretests alone. */
  readonly onPretests?: boolean;
  readonly lang?: string;
  readonly ms?: number;
  readonly kb?: number;
  /** Submission time as Unix seconds, from the API. */
  readonly at?: number;
  /** Submission date as text, from a status page. */
  readonly when?: string;
  readonly passed?: number;
  readonly type?: string;
  readonly tier?: number;
  /** Short rank, for example "GM". */
  readonly title?: string;
  readonly place?: number;
  /** Solve time in the contest, for example "01:23". */
  readonly inContest?: string;
}

/** Codeforces rank titles from the highest down, with the short form shown on rank pills. */
const RANK_TITLES: readonly (readonly [title: string, short: string])[] = [
  ['Legendary Grandmaster', 'LGM'],
  ['International Grandmaster', 'IGM'],
  ['Grandmaster', 'GM'],
  ['International Master', 'IM'],
  ['Master', 'M'],
  ['Candidate Master', 'CM'],
  ['Expert', 'Expert'],
  ['Specialist', 'Spec'],
  ['Pupil', 'Pupil'],
  ['Newbie', 'Newbie'],
];

/** The short rank for a user link title such as "Grandmaster tourist", for example "GM"; empty when unknown. */
export function shortRankTitle(userTitle: string): string {
  return RANK_TITLES.find(([title]) => userTitle.startsWith(title))?.[1] ?? '';
}

/** A number that grows with the rank in a user link title: 10 for Legendary Grandmaster, 1 for Newbie, 0 unknown. */
export function rankTier(userTitle: string): number {
  const index = RANK_TITLES.findIndex(([title]) => userTitle.startsWith(title));
  return index < 0 ? 0 : RANK_TITLES.length - index;
}

/** A compiler name short enough for one line, for example "G++20" for "GNU G++20 13.2 (64 bit, winlibs)". */
export function shortLanguageName(compilerName: string): string {
  return compilerName
    .replace(/\s*\(.*\)$/, '')
    .replace('GNU ', '')
    .replace(/ \d+bit/, '')
    .slice(0, 14);
}

/** Turns a status page date such as "Mar/05/2025 17:35" into "Mar 5, 2025"; other text is returned unchanged. */
export function formatStatusDate(text: string | undefined): string | undefined {
  const match = /^(\w{3})\/(\d{2})\/(\d{4})/.exec(text ?? '');
  return match ? `${match[1] ?? ''} ${Number(match[2])}, ${match[3] ?? ''}` : text;
}
