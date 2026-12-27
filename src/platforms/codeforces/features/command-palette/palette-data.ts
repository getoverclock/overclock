import type { StoredAbility } from '@/platforms/codeforces/analytics/skill-model';
import type { ContestInfoById, ProblemsetProblem } from '@/platforms/codeforces/api/queries';
import type { LiveSubmission } from '@/platforms/codeforces/live-submissions';
import type { LiveHandle } from '@/platforms/codeforces/people/handle-lookup';
import type { RecentVisit } from '@/platforms/codeforces/recent-visits';
import type { ProblemProgress } from '@/platforms/codeforces/submission-summary';
import type { Settings } from '@/settings/settings';
import type { ThemeChoice } from '@/themes/themes';

import type { UpcomingContest } from './next-contest';
import type { PaletteItem } from './palette-list';
import type { PeopleSearch } from './people-rows';
import type { AskedQuestion } from './reveal-question';
import type { PlanProblem, TodayPlan, TodayPlanEntry } from './today-plan';

/** A private note found by the palette. */
export interface PaletteNote {
  readonly key: string;
  readonly text: string;
  readonly t: number;
  /** The problem's title as its page wrote it; empty when unknown. */
  readonly name: string;
  /** The page of a group problem, whose address does not follow from its key. */
  readonly path?: string;
}

/** A list that may come from Codeforces, so it can take seconds or fail. */
export type LateList = 'problems' | 'contests' | 'upcoming';

/** Everything the palette reads. The dialog opens before it is there, so each part says whether it was read. */
export interface PaletteData {
  settings: Settings;
  problems: readonly ProblemsetProblem[] | null;
  contests: ContestInfoById | null;
  upcoming: readonly UpcomingContest[] | null;
  /** The lists Codeforces did not send at the last try. The next open asks again. */
  failed?: ReadonlySet<LateList>;
  /** Lists that came while the person looks at the rows of a text, and what shows them. */
  arrived?: { readonly lists: ReadonlyMap<LateList, () => void>; readonly show: () => void };
  /** The next contest was not known when the palette opened, so its row keeps the place it has. */
  upcomingIsLate?: boolean;
  /** The user's submissions: still being read, read, or in no cache because no page loaded them lately. */
  submissions: 'reading' | 'ready' | 'none';
  solved: Set<string>;
  tried: Set<string>;
  /** The profile's Upsolve queue. */
  upsolve: ProblemProgress[];
  /** Contests the user submitted to. */
  touched: Set<number | undefined>;
  rating: number;
  /** The notes, the recent pages, the ability and today's plan were read. */
  savedRead: boolean;
  /** The rating the next contest is chosen by; `null` while it is not known or nobody is signed in. */
  ownRating: number | null;
  ability: StoredAbility | null;
  lastFail: LiveSubmission | null;
  todayEntries: readonly TodayPlanEntry[] | null;
  recent: RecentVisit[];
  notes: PaletteNote[];
  /** Rated problems by contest, built on first use. */
  problemsByContest: Map<number, ProblemsetProblem[]> | null;
  /** The people cache, read on the first open of the page. */
  people: PeopleSearch | null;
}

/** What Codeforces' handle search says: the handles, null while the answer is on its way, or that it did not answer. */
export type LiveAnswer = readonly LiveHandle[] | null | 'failed';

export interface ResultContext {
  readonly data: PaletteData;
  readonly handle: string;
  /** The question a reveal command asked; it replaces the results until it is answered or the text changes. */
  readonly question: AskedQuestion | null;
  /** The query whose filter results are expanded to 200 rows. */
  readonly showAll: string;
  readonly showAllResults: (query: string) => void;
  readonly pageActions: () => readonly PaletteItem[];
  readonly todayPlan: () => TodayPlan | null;
  readonly commands: () => readonly PaletteItem[];
  /** Saves the settings of a row picked from the theme list; `message` says what changed. */
  readonly chooseTheme: (next: ThemeChoice, message: string) => void;
  /** Turns on the background reads that let the palette find friends and organization members by name. */
  readonly turnOnPeopleSearch: () => void;
  readonly liveHandles: (text: string) => LiveAnswer;
}

/** The problemset page of a problem. */
export const problemsetHref = (p: { readonly contestId: number | undefined; readonly index: string }): string =>
  `/problemset/problem/${String(p.contestId)}/${p.index}`;

/** A problem row with the user's solved or tried mark. */
export function problemItem(data: PaletteData, p: PlanProblem, kind = 'Problem'): PaletteItem {
  const solved = data.solved.has(p.key);
  return {
    kind,
    title: p.name,
    sub: p.key,
    rating: p.rating,
    href: problemsetHref(p),
    solved,
    tried: !solved && data.tried.has(p.key),
  };
}
