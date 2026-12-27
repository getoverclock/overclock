import { isRatedFor } from './contest-name';
import { currentHandle } from './session';

/** What the choice of the next contest needs to know about one contest. Times are in milliseconds. */
export interface NextCandidate {
  readonly id: number;
  readonly name: string;
  readonly startsAt: number | null;
  readonly endsAt: number | null;
  /** The signed-in user is registered. */
  readonly registered: boolean;
}

/** Why a contest is the next one: the user is in it now, registered for it, it is rated for the user, or it is first. */
export type NextReason = 'running' | 'registered' | 'rated' | 'time';

/** A challenge of several days leaves room for other rounds, so it does not hold the first place while it runs. */
const LONGEST_ROUND_MS = 24 * 3600 * 1000;

/**
 * The one choice of the next contest, for home, the Contests page, the `g n` shortcut and the palette: a round the user
 * is registered for that runs now, else the earliest contest the user registered for or that is rated for `rating`, else
 * the next one to start. `rating` is `null` when nobody is signed in or the rating is not known yet; registration and
 * time then decide alone.
 */
export function chooseNextContest<T>(
  contests: readonly T[],
  read: (contest: T) => NextCandidate,
  rating: number | null,
  now = Date.now(),
): { readonly contest: T; readonly reason: NextReason } | null {
  const known = contests
    .map((contest) => ({ contest, facts: read(contest) }))
    .filter(({ facts }) => facts.startsAt !== null)
    .toSorted((a, b) => (a.facts.startsAt ?? 0) - (b.facts.startsAt ?? 0));
  const running = known.find(
    ({ facts: { registered, startsAt, endsAt } }) =>
      registered &&
      startsAt !== null &&
      endsAt !== null &&
      startsAt <= now &&
      now < endsAt &&
      endsAt - startsAt <= LONGEST_ROUND_MS,
  );
  if (running) return { contest: running.contest, reason: 'running' };
  const ahead = known.filter(({ facts }) => (facts.startsAt ?? 0) > now);
  const mine = ahead.find(({ facts }) => facts.registered || (rating !== null && isRatedFor(facts.name, rating)));
  if (mine) return { contest: mine.contest, reason: mine.facts.registered ? 'registered' : 'rated' };
  return ahead[0] ? { contest: ahead[0].contest, reason: 'time' } : null;
}

/** The site's own `localStorage`, because the hero is drawn before extension storage can answer. */
const REGISTERED_KEY = 'oc-registered-contests';

/** The contests the signed-in user was registered for when a contest list last said so. */
export function registeredContests(): ReadonlySet<number> {
  const handle = currentHandle().toLowerCase();
  if (!handle) return new Set();
  try {
    const [owner, ids = ''] = localStorage.getItem(REGISTERED_KEY)?.split(':') ?? [];
    return new Set(owner === handle ? ids.split(',').filter(Boolean).map(Number) : []);
  } catch {
    return new Set();
  }
}

/** Stores what a contest list said about each contest it showed; contests it did not show keep their state. */
export function rememberRegistrations(states: ReadonlyMap<number, boolean>): void {
  const handle = currentHandle().toLowerCase();
  if (!handle || !states.size) return;
  const ids = new Set(registeredContests());
  for (const [id, registered] of states) {
    if (registered) ids.add(id);
    else ids.delete(id);
  }
  // A page with every upcoming contest names all that still matter; 20 keeps room for one that shows a few.
  const kept = [...ids].sort((a, b) => b - a).slice(0, 20);
  try {
    localStorage.setItem(REGISTERED_KEY, `${handle}:${kept.join(',')}`);
  } catch {
    // The site may block storage; the choice then uses rating and time.
  }
}

/** What a contest list says about an upcoming contest, kept for the pages that do not have the list. */
export interface ContestPlan {
  /** "2h 15m". */
  readonly length: string;
  /** When registration opens, in milliseconds; 0 when it is open or the list did not tell. */
  readonly opensAt: number;
  /** The full name; empty when only the box on home told of the contest. */
  readonly name: string;
  /** In milliseconds; 0 when the list did not tell. */
  readonly startsAt: number;
  /** The list had a link to register. */
  readonly isOpen: boolean;
}

/** The site's own `localStorage`, because the box on home is drawn before extension storage can answer. */
const PLANS_KEY = 'oc-contest-plans';

function readPlan(stored: unknown): ContestPlan | null {
  const [length, opensAt, name, startsAt, isOpen] = Array.isArray(stored) ? (stored as unknown[]) : [];
  if (typeof length !== 'string' || typeof opensAt !== 'number') return null;
  return {
    length,
    opensAt,
    name: typeof name === 'string' ? name : '',
    startsAt: typeof startsAt === 'number' ? startsAt : 0,
    isOpen: isOpen === 1,
  };
}

/** The contests that an earlier page listed, by contest id. */
export function contestPlans(): Readonly<Record<string, ContestPlan>> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(PLANS_KEY) ?? '{}');
    if (typeof stored !== 'object' || stored === null) return {};
    return Object.fromEntries(
      Object.entries(stored).flatMap(([id, value]: [string, unknown]) => {
        const plan = readPlan(value);
        return plan ? [[id, plan]] : [];
      }),
    );
  } catch {
    return {};
  }
}

/** Stores what a page said about these contests; what it did not say, and the other contests, stay as they were. */
export function rememberContestPlans(plans: ReadonlyMap<number, Partial<ContestPlan>>): void {
  if (!plans.size) return;
  const known: Record<string, ContestPlan> = { ...contestPlans() };
  for (const [id, plan] of plans)
    known[id] = { length: '', opensAt: 0, name: '', startsAt: 0, isOpen: false, ...known[id], ...plan };
  // Ids grow with time, so the 20 highest are the contests that are still ahead.
  const kept = Object.entries(known)
    .sort(([a], [b]) => Number(b) - Number(a))
    .slice(0, 20)
    .map(([id, { length, opensAt, name, startsAt, isOpen }]) => [
      id,
      [length, opensAt, name, startsAt, isOpen ? 1 : 0],
    ]);
  try {
    localStorage.setItem(PLANS_KEY, JSON.stringify(Object.fromEntries(kept)));
  } catch {
    // The site may block storage; the pages without the list then leave these facts out.
  }
}

/** How many problems of a contest the user solved, of how many. */
export interface SolvedCount {
  readonly solved: number;
  readonly total: number;
}

// "Solved: 1 out of 6"; other interface languages keep the two numbers in this order.
const SOLVED = /^[^\d]*:\s*(\d+)\D+(\d+)\D*$/;

/** The one solved count of a contest: what Codeforces writes in its row for the signed-in user. */
export function readSolvedCount(sentence: string): SolvedCount | null {
  const match = SOLVED.exec(sentence.trim());
  return match ? { solved: Number(match[1]), total: Number(match[2]) } : null;
}

/** "1/6", the one short form of a solved count. */
export function solvedCountText({ solved, total }: SolvedCount): string {
  return `${String(solved)}/${String(total)}`;
}
