import { letterBits, NearlyIndex, startsNearly, typedWord } from '@/core/format/typing-errors';

import { normalizeOrganizationName } from '../ratings/organization-names';
import {
  type OrganizationEntry,
  type OrganizationGroupEntry,
  prepareOrganizationSearch,
  searchOrganizations,
} from '../ratings/organizations';
import type { LiveHandle } from './handle-lookup';
import type { Person, PersonSource } from './people-store';

/**
 * Inside one match strength, friends come first, then the user's organization, visited profiles, well-known users, and
 * the people a search showed before.
 */
const TIER_OF_SOURCE: Readonly<Record<PersonSource, number>> = {
  friend: 0,
  organization: 1,
  visited: 2,
  top: 3,
  lookup: 4,
};
const NO_TIER = 5;

/** How well a person matches a query, best first. A smaller number always goes above a larger one, whoever it is. */
export const MATCH = {
  exactHandle: 0,
  /** The start of the handle or of a word of the name. */
  start: 1,
  /** Anywhere in the handle or the name, or the words of the query spread over both. */
  inside: 2,
} as const;

const tierOf = (person: Pick<Person, 'sources'>): number =>
  Math.min(NO_TIER, ...person.sources.map((source) => TIER_OF_SOURCE[source]));

const RANK_CLASS_ORDER = [
  'user-legendary',
  'user-red',
  'user-orange',
  'user-violet',
  'user-blue',
  'user-cyan',
  'user-green',
  'user-gray',
];

/** Letters that Unicode does not split into a base letter and an accent. */
const PLAIN_LETTERS: ReadonlyMap<string, string> = new Map([
  ['ł', 'l'],
  ['ø', 'o'],
  ['đ', 'd'],
  ['ð', 'd'],
  ['ı', 'i'],
  ['ß', 'ss'],
  ['æ', 'ae'],
  ['œ', 'oe'],
  ['þ', 'th'],
]);

/** A shorter word of a full name matches only the start of a handle part or a name, never the inside of a handle. */
const MIN_INSIDE_LENGTH = 3;

interface IndexedPerson {
  readonly person: Person;
  readonly tier: number;
  readonly handle: string;
  /** The parts of the handle between punctuation: `john_smith` is typed as a name too. */
  readonly handleParts: readonly string[];
  readonly name: string;
  readonly nameWords: readonly string[];
  /** The words above prepared for {@link PeopleIndex.searchNearly}, made for its first search. */
  near?: readonly { readonly text: string; readonly bits: number }[];
}

/** A person a search found, with the class of the match from {@link MATCH}. */
export interface PersonMatch {
  readonly person: Person;
  readonly strength: number;
}

interface Hit {
  readonly entry: IndexedPerson;
  readonly strength: number;
}

/** One word of a query, as it is compared with handles and, without punctuation, with names. */
interface QueryWord {
  readonly handle: string;
  readonly name: string;
}

interface Query {
  readonly text: string;
  readonly words: readonly QueryWord[];
  /** True for one word with nothing around it, which is also looked for inside every handle and name. */
  readonly isOneWord: boolean;
}

function compareHits(a: Hit, b: Hit): number {
  return a.strength - b.strength || a.entry.tier - b.entry.tier || b.entry.person.rating - a.entry.person.rating;
}

/** Puts `hit` into `best`, which stays sorted and at most `limit` long. */
function keepBest(best: Hit[], hit: Hit, limit: number): void {
  const last = best.at(-1);
  if (best.length === limit && last && compareHits(hit, last) >= 0) return;
  let at = best.length;
  for (let before = best[at - 1]; before && compareHits(hit, before) < 0; before = best[at - 1]) at--;
  best.splice(at, 0, hit);
  if (best.length > limit) best.pop();
}

/** Lower case without accents, so `jose` finds `José`. */
function foldText(text: string): string {
  const lower = text.toLowerCase();
  if (/^[ -~]*$/.test(lower)) return lower;
  return lower
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .replace(/[łøđðıßæœþ]/gu, (letter) => PLAIN_LETTERS.get(letter) ?? letter);
}

const partsOf = (text: string): string[] => text.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const wordsOf = (text: string): string[] => text.split(/[\s,]+/u).filter(Boolean);

/** The words of a folded name. `Jean-Pierre` gives `jeanpierre`, `jean` and `pierre`. */
function nameWordsOf(name: string): string[] {
  return wordsOf(name).flatMap((word) => {
    const parts = partsOf(word);
    return parts.length > 1 ? [parts.join(''), ...parts] : parts;
  });
}

function parseQuery(query: string): Query {
  const text = foldText(query.trim().replace(/^@/, '').trim());
  const words = wordsOf(text)
    .map((word) => ({ handle: word, name: partsOf(word).join('') }))
    .filter((word) => word.name);
  return { text, words, isOneWord: words[0]?.handle === text };
}

const startsNameWord = (entry: IndexedPerson, word: QueryWord): boolean =>
  entry.nameWords.some((nameWord) => nameWord.startsWith(word.name));

const matchesHandle = (entry: IndexedPerson, { handle }: QueryWord): boolean =>
  entry.handle.startsWith(handle) ||
  entry.handleParts.some((part) => part.startsWith(handle)) ||
  (handle.length >= MIN_INSIDE_LENGTH && entry.handle.includes(handle));

const nearWordsOf = (entry: IndexedPerson): NonNullable<IndexedPerson['near']> =>
  (entry.near ??= [...new Set([entry.handle, ...entry.handleParts, ...entry.nameWords])].map((text) => ({
    text,
    bits: letterBits(text),
  })));

/** How well `entry` matches, from {@link MATCH}; -1 when it does not. */
function strengthOf(entry: IndexedPerson, { text, words, isOneWord }: Query): number {
  if (entry.handle === text) return MATCH.exactHandle;
  if (entry.handle.startsWith(text) || entry.name.startsWith(text)) return MATCH.start;
  if (words.length > 0 && words.every((word) => startsNameWord(entry, word))) return MATCH.start;
  if (entry.handle.includes(text) || entry.name.includes(text)) return MATCH.inside;
  const spread =
    !isOneWord && words.length > 0 && words.every((word) => startsNameWord(entry, word) || matchesHandle(entry, word));
  return spread ? MATCH.inside : -1;
}

/** The class of a match by handle alone, for an answer of Codeforces' handle search, which always holds the text. */
function handleStrength(handle: string, query: string): number {
  const [name, text] = [handle.toLowerCase(), query.replace(/^@/, '').toLowerCase()];
  if (name === text) return MATCH.exactHandle;
  return name.startsWith(text) ? MATCH.start : MATCH.inside;
}

/**
 * The people the palette searches. Handles and names are folded and split once, when the palette first opens.
 * A key press that extends the previous text only looks at the previous matches when every match of the longer text
 * matched the shorter one too; any other text looks at everyone.
 *
 * With `asList` the people are one list to narrow: an empty text finds everyone, one letter is enough, the join year
 * is a word like a name, and inside one match strength only the rating counts.
 */
export class PeopleIndex {
  private readonly entries: IndexedPerson[];
  private lastText = '';
  private lastMatches: readonly IndexedPerson[] = [];
  private canNarrow = false;
  private lastLookedAt = 0;
  private lastStrength = -1;

  constructor(
    people: Iterable<Person>,
    private readonly asList = false,
  ) {
    this.entries = Array.from(people, (person) => this.indexed(person));
  }

  private indexed(person: Person): IndexedPerson {
    const name = foldText(person.name);
    const handle = person.handle.toLowerCase();
    return {
      person,
      tier: this.asList ? 0 : tierOf(person),
      handle,
      handleParts: partsOf(handle),
      name,
      nameWords: [...nameWordsOf(name), ...(this.asList && person.joinYear ? [String(person.joinYear)] : [])],
    };
  }

  /** Adds these people, or takes their new details. The next search looks at everyone again. */
  put(people: readonly Person[]): void {
    const places = new Map(this.entries.map(({ handle }, at) => [handle, at]));
    for (const person of people) {
      const entry = this.indexed(person);
      this.entries[places.get(entry.handle) ?? this.entries.length] = entry;
    }
    this.canNarrow = false;
  }

  get size(): number {
    return this.entries.length;
  }

  /** How many people the last search compared with its text: the work of one key press. */
  get lookedAt(): number {
    return this.lastLookedAt;
  }

  /** How many people the last search matched, past its limit too. */
  get found(): number {
    return this.lastMatches.length;
  }

  /** Whether the last search found somebody whose handle or name starts with its text. */
  get foundByStart(): boolean {
    return this.lastStrength >= 0 && this.lastStrength <= MATCH.start;
  }

  /**
   * People whose handle or name matches `query`, best first: the exact handle, then a handle that starts with the
   * query or a name where every word of the query starts a word, in any order, then the query anywhere in the handle or
   * name, or its words spread over both. Inside each, by tier, then by rating. Friends past `limit` stay in the result,
   * up to `friendLimit` of them, so nobody pushes a friend out.
   */
  match(query: string, limit: number, friendLimit = 0): PersonMatch[] {
    const parsed = parseQuery(query);
    const { text, words, isOneWord } = parsed;
    this.lastStrength = -1;
    if (text.length < 2 && !this.asList) {
      this.lastMatches = [];
      this.canNarrow = false;
      this.lastLookedAt = 0;
      return [];
    }
    const pool = this.canNarrow && text.startsWith(this.lastText) ? this.lastMatches : this.entries;
    this.lastLookedAt = pool.length;
    const matches: IndexedPerson[] = [];
    const best: Hit[] = [];
    const friends: Hit[] = [];
    for (const entry of pool) {
      const strength = strengthOf(entry, parsed);
      if (strength < 0) continue;
      matches.push(entry);
      const hit = { entry, strength };
      keepBest(best, hit, limit);
      if (friendLimit > 0 && entry.tier === TIER_OF_SOURCE.friend) keepBest(friends, hit, friendLimit);
    }
    // Everyone in `best` ranks above everyone who is not, so friends past the limit follow in order.
    best.push(...friends.filter((hit) => !best.includes(hit)));
    this.lastText = text;
    this.lastMatches = matches;
    this.lastStrength = best[0]?.strength ?? -1;
    // In a full name, a last word of 1 or 2 letters gains matches when it grows to 3: it then also matches inside handles.
    this.canNarrow = isOneWord || (words.at(-1)?.handle.length ?? 0) >= MIN_INSIDE_LENGTH;
    return best.map(({ entry, strength }) => ({ person: entry.person, strength }));
  }

  search(query: string, limit: number): Person[] {
    return this.match(query, limit).map(({ person }) => person);
  }

  /** Prepares everybody for {@link searchNearly}, so the first key that needs it does not wait. */
  prepareNearly(): void {
    for (const entry of this.entries) nearWordsOf(entry);
  }

  /**
   * People that match only when a word of `query` may hold a typing error, by tier and then by rating: every word
   * starts the handle, a part of it or a word of the name, give or take its errors. Nobody {@link match} finds.
   */
  searchNearly(query: string, limit: number, onlyFriends = false): Person[] {
    const parsed = parseQuery(query);
    const typed = parsed.words.map(({ handle, name }) =>
      [...new Set([handle, name])].map((word) => typedWord(word, /\D/.test(word))),
    );
    if (!typed.some((forms) => forms.some((word) => word.errors > 0))) return [];
    const best: Hit[] = [];
    for (const entry of this.entries) {
      if (onlyFriends && entry.tier !== TIER_OF_SOURCE.friend) continue;
      const near = nearWordsOf(entry);
      const matches = typed.every((forms) =>
        forms.some((word) => near.some(({ text, bits }) => startsNearly(text, bits, word))),
      );
      if (matches && strengthOf(entry, parsed) < 0) keepBest(best, { entry, strength: 0 }, limit);
    }
    return best.map(({ entry }) => entry.person);
  }
}

/** Organization search over the merged spellings, narrowing from the previous matches the same way as {@link PeopleIndex}. */
export class OrganizationIndex {
  private lastQuery = '';
  private lastMatches: readonly OrganizationEntry[] = [];
  private nearly: NearlyIndex<OrganizationEntry> | null = null;

  constructor(
    readonly entries: readonly OrganizationEntry[],
    /** The families and leagues with their members, most people first. */
    readonly groups: readonly OrganizationGroupEntry[] = [],
  ) {
    prepareOrganizationSearch(entries);
  }

  /** How many organizations the last search matched, past its limit too. */
  get found(): number {
    return this.lastMatches.length;
  }

  get size(): number {
    return this.entries.length;
  }

  /** The organization that has a spelling with this Codeforces id. */
  withId(id: string): OrganizationEntry | undefined {
    return this.entries.find((entry) => entry.variants.some((variant) => variant.value === id));
  }

  search(text: string, limit: number): OrganizationEntry[] {
    const query = normalizeOrganizationName(text);
    if (query.length < 3) {
      this.lastQuery = '';
      this.lastMatches = [];
      return [];
    }
    const pool = this.lastQuery && query.startsWith(this.lastQuery) ? this.lastMatches : this.entries;
    this.lastMatches = searchOrganizations(pool, query);
    this.lastQuery = query;
    return this.lastMatches.slice(0, limit);
  }

  /** Prepares every name for {@link searchNearly}, so the first key that needs it does not wait. */
  prepareNearly(): NearlyIndex<OrganizationEntry> {
    return (this.nearly ??= new NearlyIndex(this.entries, ({ terms }) => terms.join(' ')));
  }

  /** Organizations that match only when a word of `text` may hold a typing error, the largest first. */
  searchNearly(text: string, limit: number): OrganizationEntry[] {
    return this.prepareNearly()
      .search(normalizeOrganizationName(text))
      .sort((a, b) => b.count - a.count)
      .slice(0, limit);
  }
}

/** The live answers to show, by the class of the match, then by rank. */
export function pickLiveHandles(live: readonly LiveHandle[], query: string, limit: number): LiveHandle[] {
  const rankOrder = (rankClass: string): number => {
    const at = RANK_CLASS_ORDER.indexOf(rankClass);
    return at < 0 ? RANK_CLASS_ORDER.length : at;
  };
  return live
    .toSorted(
      (a, b) =>
        handleStrength(a.handle, query) - handleStrength(b.handle, query) ||
        rankOrder(a.rankClass) - rankOrder(b.rankClass) ||
        a.handle.length - b.handle.length,
    )
    .slice(0, limit);
}
