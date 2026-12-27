import { type GraphContest, type GraphRank, rankAt, readContest } from '@/platforms/codeforces/rating-graph/model';
import { countryCode } from '@/platforms/codeforces/ratings/countries';

import { type LastChange, lastChange } from './last-change';
import type { UserboxFacts } from './read-userbox';

/** A rating with its rank: the rank decides the emblem and the ladder, the title is the text Codeforces shows. */
export interface HeroRating {
  readonly value: number;
  readonly rank: GraphRank;
  readonly title: string;
}

/** One number of the activity block: in total, in the last year and in the last month. */
export interface Counts {
  readonly all: number;
  readonly year: number;
  readonly month: number;
}

/** What the page sends after the user box. `undefined` is not read yet, `null` is a fact this profile does not have. */
export interface LateValues {
  contests?: number;
  change?: LastChange;
  solved?: Counts | null;
  bestStreak?: Counts | null;
  currentStreak?: number | null;
  /** The people in the user's own friend list; only on their own profile. */
  myFriends?: number;
}

/** Everything a profile card shows, read once per page. Every card variant builds from this and never reads the page. */
export interface HeroValues {
  readonly handle: string;
  /** Codeforces' class of the handle, such as `user-legendary`. */
  readonly rankClass: string;
  readonly realName: string;
  readonly badges: UserboxFacts['badges'];
  readonly photo: string | null;
  /** `null` for a user without a rated contest. */
  readonly rating: HeroRating | null;
  readonly peak: HeroRating | null;
  /** The page has a rating graph, so the number of contests and the last change will be read. */
  readonly hasContests: boolean;
  readonly organization: { readonly name: string; readonly href: string } | null;
  readonly place: {
    /** City and country, each a link to its rating page. */
    readonly links: readonly { readonly text: string; readonly href: string }[];
    readonly flag: string | null;
  } | null;
  readonly memberSince: { readonly text: string; readonly exact: string } | null;
  readonly friends: number | null;
  /** The profile of the signed-in user, which links their own friend list. */
  readonly isOwn: boolean;
  readonly contribution: number;
  readonly presence: { readonly online: boolean; readonly text: string; readonly exact: string } | null;
  readonly late: LateValues;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Nov 2020" from Codeforces' exact time text such as "Nov/12/2020 18:31" or "2020-11-12 18:31:00". */
function monthAndYear(exact: string): string | null {
  const named = /([A-Z][a-z]{2})\/\d{1,2}\/(\d{4})/.exec(exact);
  if (named) return `${named[1] ?? ''} ${named[2] ?? ''}`;
  const iso = /(\d{4})-(\d{2})-\d{2}/.exec(exact);
  return iso ? `${MONTHS[Number(iso[2]) - 1] ?? ''} ${iso[1] ?? ''}` : null;
}

function heroRating(text: string | undefined, title: string): HeroRating | null {
  const value = Number(text);
  if (!text || Number.isNaN(value) || value === 0) return null;
  const rank = rankAt(value);
  return { value, rank, title: title ? `${title.charAt(0).toUpperCase()}${title.slice(1)}` : rank.title };
}

/** The real name, the place links and the organization of the user box lines. */
function readIdentity(lines: readonly HTMLElement[]): Pick<HeroValues, 'realName' | 'place' | 'organization'> {
  const links = lines
    .flatMap((line) => [...line.querySelectorAll('a[href*="/ratings/"]')])
    .map((link) => ({ text: link.textContent.trim(), href: link.getAttribute('href') ?? '' }));
  const places = links.filter(({ href }) => href.includes('/ratings/country/'));
  const country = places.find(({ href }) => !href.includes('/city/'));
  const organization = links.find(({ href }) => href.includes('/ratings/organization/'));
  const first = lines[0]?.firstChild;
  const name = first?.nodeType === Node.TEXT_NODE ? ((first.textContent ?? '').split(',')[0]?.trim() ?? '') : '';
  return {
    realName: /^From\b/.test(name) ? '' : name,
    place: places.length ? { links: places, flag: country ? countryCode(country.text) : null } : null,
    organization: organization?.text ? { name: organization.text, href: organization.href } : null,
  };
}

export function readHeroValues(facts: UserboxFacts, hasRatingGraph: boolean): HeroValues {
  const rating = heroRating(facts.rating?.text, facts.rankTitle);
  const { registered, lastVisit } = facts;
  const joined = registered ? monthAndYear(registered.exact) : null;
  return {
    handle: facts.handleLink?.textContent.trim() ?? '',
    rankClass: facts.rankClass,
    ...readIdentity(facts.infoLines),
    badges: facts.badges,
    photo: facts.photo,
    rating,
    peak: rating && (heroRating(facts.maxRating?.text, facts.maxRankTitle) ?? rating),
    hasContests: rating !== null && hasRatingGraph,
    memberSince: joined && registered ? { text: joined, exact: registered.exact } : null,
    friends: facts.followers,
    isOwn: facts.isOwn,
    contribution: facts.contribution ?? 0,
    presence: lastVisit && {
      online: lastVisit.online,
      text: lastVisit.online ? 'Online' : `Seen ${lastVisit.text}`,
      exact: lastVisit.exact,
    },
    late: {},
  };
}

/**
 * The contests in the inline script of Codeforces' rating graph; empty when the script has another shape. The first
 * series holds them; the second is the marker of the peak.
 */
export function readInlineContests(script: string): GraphContest[] {
  try {
    const series = /data\.push\((\[[\s\S]*?\])\s*\);/.exec(script)?.[1] ?? '[]';
    return (JSON.parse(series) as unknown[][]).flatMap((row) => readContest(row) ?? []);
  } catch {
    return [];
  }
}

/** The number of rated contests and the last change; nothing when the page has none to read. */
export function contestValues(contests: readonly GraphContest[], now: Date): Pick<LateValues, 'contests' | 'change'> {
  const rated = contests.filter((contest) => contest.rated);
  const last = rated.at(-1);
  return last ? { contests: rated.length, change: lastChange(last, now) } : {};
}

/** The six numbers of Codeforces' activity footer. */
export function activityCounts(footer: Element | null | undefined): Pick<LateValues, 'solved' | 'bestStreak'> {
  const [solved, bestStreak] = [...(footer?.querySelectorAll('._UserActivityFrame_countersRow') ?? [])].map(
    (row): Counts | null => {
      const [all, year = 0, month = 0] = [...row.querySelectorAll('._UserActivityFrame_counterValue')].map((value) =>
        Number(/\d[\d,]*/.exec(value.textContent)?.[0].replace(/,/g, '') ?? Number.NaN),
      );
      return all === undefined || Number.isNaN(all) ? null : { all, year: year || 0, month: month || 0 };
    },
  );
  return { solved: solved ?? null, bestStreak: bestStreak ?? null };
}
