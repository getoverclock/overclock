/** How many typing errors a word of this length may hold: a short word with one is another word. */
export const allowedErrors = (length: number): number => (length < 4 ? 0 : length < 8 ? 1 : 2);

/** The characters of a word as bits. Characters may share a bit, which only makes the filter below pass more. */
export function letterBits(word: string): number {
  let bits = 0;
  for (let at = 0; at < word.length; at++) bits |= 1 << (word.charCodeAt(at) & 31);
  return bits;
}

/** The number of set bits, by adding neighbours in pairs, fours and bytes: it runs for every known word. */
function countBits(bits: number): number {
  const pairs = bits - ((bits >>> 1) & 0x55555555);
  const fours = (pairs & 0x33333333) + ((pairs >>> 2) & 0x33333333);
  return Math.imul((fours + (fours >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
}

/** One typed word, prepared for many comparisons. */
export interface TypedWord {
  readonly text: string;
  readonly bits: number;
  readonly errors: number;
}

export function typedWord(text: string, mayHoldErrors = true): TypedWord {
  return { text, bits: letterBits(text), errors: mayHoldErrors ? allowedErrors(text.length) : 0 };
}

const LONGEST_TYPED = 40;
/** The rows of the edit distance table, kept because a search compares thousands of words. */
let [before, above, row] = [0, 1, 2].map(() => new Uint8Array(LONGEST_TYPED + 4)) as [
  Uint8Array,
  Uint8Array,
  Uint8Array,
];

/**
 * True when `word` starts with the typed word, give or take its allowed errors. An error is one missing, extra, wrong
 * or swapped letter (two neighbours in the wrong order). `wordBits` is {@link letterBits} of `word`.
 */
export function startsNearly(word: string, wordBits: number, { text, bits, errors }: TypedWord): boolean {
  if (word.startsWith(text)) return true;
  const typed = text.length;
  if (errors === 0 || typed > LONGEST_TYPED || word.length < typed - errors) return false;
  // Every typed letter that the word does not hold costs one error, so most words end here.
  if (countBits(bits & ~wordBits) > errors) return false;
  // Rows are letters of the word, columns are typed letters. The last column is the whole typed text.
  const length = Math.min(word.length, typed + errors);
  for (let column = 0; column <= typed; column++) above[column] = column;
  for (let at = 1; at <= length; at++) {
    row[0] = at;
    let best = at;
    const letter = word.charCodeAt(at - 1);
    for (let column = 1; column <= typed; column++) {
      const same = letter === text.charCodeAt(column - 1);
      let cost = Math.min(
        (above[column] ?? 0) + 1,
        (row[column - 1] ?? 0) + 1,
        (above[column - 1] ?? 0) + (same ? 0 : 1),
      );
      if (
        at > 1 &&
        column > 1 &&
        letter === text.charCodeAt(column - 2) &&
        word.charCodeAt(at - 2) === text.charCodeAt(column - 1)
      )
        cost = Math.min(cost, (before[column - 2] ?? 0) + 1);
      row[column] = cost;
      if (cost < best) best = cost;
    }
    if ((row[typed] ?? 0) <= errors) return true;
    if (best > errors) return false;
    [before, above, row] = [above, row, before];
  }
  return false;
}

const wordsOf = (text: string): string[] =>
  text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/** The words of a search text. A number is never corrected: round 171 is not a typing error for round 172. */
export const typedWords = (text: string): TypedWord[] => wordsOf(text).map((word) => typedWord(word, !/\d/.test(word)));

/**
 * Finds texts whose words the typed words start, typing errors allowed. Titles share most of their words, so it
 * compares each different word once and not every title.
 */
export class NearlyIndex<T> {
  private readonly items: readonly T[];
  private readonly words: { readonly word: string; readonly bits: number; readonly at: number[] }[] = [];

  constructor(items: readonly T[], textOf: (item: T) => string) {
    this.items = items;
    const known = new Map<string, number[]>();
    for (const [at, item] of items.entries()) {
      for (const word of wordsOf(textOf(item))) {
        const places = known.get(word);
        if (!places) known.set(word, [at]);
        else if (places.at(-1) !== at) places.push(at);
      }
    }
    for (const [word, at] of known) this.words.push({ word, bits: letterBits(word), at });
  }

  /** The items that hold every typed word, in their own order; none when no typed word is long enough for an error. */
  search(text: string): T[] {
    const typed = typedWords(text);
    if (!typed.some((word) => word.errors > 0)) return [];
    let found: Set<number> | null = null;
    for (const part of typed) {
      const places = new Set<number>();
      for (const { word, bits, at } of this.words) {
        if (!startsNearly(word, bits, part)) continue;
        for (const place of at) if (!found || found.has(place)) places.add(place);
      }
      if (places.size === 0) return [];
      found = places;
    }
    return this.items.filter((_, at) => found?.has(at));
  }
}
