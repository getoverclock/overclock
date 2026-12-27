/** What is known about a bare acronym that several institutions share. */
export interface SharedAcronym {
  /** The people who wrote it and gave a country, by country code, from the list of active users saved on 2026-12-21. */
  readonly people: Readonly<Partial<Record<string, number>>>;
  /** The institutions that have it, by id. `users`: the people on Codeforces who write another name of that one. */
  readonly candidates: Readonly<
    Partial<Record<string, { readonly name: string; readonly country: string | null; readonly users: number }>>
  >;
}

const MIN_PEOPLE = 3;
const MIN_SHARE = 0.9;

/**
 * The one candidate whose row a shared acronym joins, or null when it keeps a row of its own. It joins when
 * (a) at least 3 of its people have a country and 90% of those are from the country of exactly one candidate, or
 * (b) fewer than 3 have a country, none of them contradicts, and nobody on Codeforces writes a name of another candidate.
 * One or two people are never evidence on their own.
 */
export function institutionOfSharedAcronym({ people, candidates }: SharedAcronym): string | null {
  const known = Object.entries(candidates).flatMap(([id, candidate]) => (candidate ? [{ id, ...candidate }] : []));
  const countries = Object.entries(people).map(([country, count]) => ({ country, count: count ?? 0 }));
  const total = countries.reduce((sum, { count }) => sum + count, 0);
  if (total >= MIN_PEOPLE) {
    const main = countries.find(({ count }) => count >= MIN_SHARE * total);
    const there = known.filter(({ country }) => country === main?.country);
    return main && there.length === 1 ? (there[0]?.id ?? null) : null;
  }
  const present = known.filter(({ users }) => users > 0);
  const fits = (present.length > 0 ? present : known).filter(({ country }) =>
    countries.every((seen) => seen.country === country),
  );
  if (present.length > 1 || fits.length !== 1) return null;
  return present.length === 1 || total > 0 ? (fits[0]?.id ?? null) : null;
}
