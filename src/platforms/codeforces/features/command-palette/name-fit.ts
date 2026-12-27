/**
 * How well a name fits the typed text, best first. Every kind of row uses this one scale, so the best match of a search
 * goes first, whatever its kind.
 */
export const NAME_FIT = {
  /** The name is the text. */
  exact: 0,
  /** The name starts with the text. */
  start: 1,
  /** The text starts at a word of the name. */
  wordStart: 2,
  /** Every typed word starts a word of the name, in any order. */
  words: 3,
  /** A typed word stands inside a word: "melon" in "Watermelon". */
  inside: 4,
} as const;

const isLetterOrDigit = (character: string | undefined): boolean =>
  character !== undefined && /[\p{L}\p{N}]/u.test(character);

/** A typed text in the form its comparisons need, made once for the thousands of names they run over. */
export interface NameQuery {
  readonly text: string;
  readonly words: readonly string[];
}

/** The lower-case `text` and its words. "div. 1" is one word, and a word with no letter or digit is left out. */
export function nameQuery(text: string): NameQuery {
  const words = (text.match(/div\. \d|\S+/g) ?? []).filter((word) => /[\p{L}\p{N}]/u.test(word));
  return { text: words.join(' '), words };
}

function startsWordOf(name: string, text: string): boolean {
  for (let at = name.indexOf(text); at >= 0; at = name.indexOf(text, at + 1)) {
    if (at === 0 || !isLetterOrDigit(name[at - 1]) || !isLetterOrDigit(text[0])) return true;
  }
  return false;
}

/** The fit of a lower-case `name`, from {@link NAME_FIT}; null when a word is missing. A number never fits inside a word. */
export function nameFit(name: string, { text, words }: NameQuery): number | null {
  if (words.length === 0) return null;
  // Most names end here, so the cheap test comes first.
  for (const word of words) if (!name.includes(word)) return null;
  if (name === text) return NAME_FIT.exact;
  if (name.startsWith(text)) return NAME_FIT.start;
  if (startsWordOf(name, text)) return NAME_FIT.wordStart;
  let fit: number = NAME_FIT.words;
  for (const word of words) {
    if (startsWordOf(name, word)) continue;
    if (/^\d/.test(word)) return null;
    fit = NAME_FIT.inside;
  }
  return fit;
}

/** A row or what makes one, with its fit from {@link NAME_FIT}. */
export interface Fitted<T> {
  readonly value: T;
  readonly fit: number;
}
