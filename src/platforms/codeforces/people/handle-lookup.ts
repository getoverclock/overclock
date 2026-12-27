import { fetchNow } from '../request-pace';

/** One answer of Codeforces' handle autocomplete: the handle with its rank, and no name, rating or picture. */
export interface LiveHandle {
  readonly handle: string;
  /** Such as `user-legendary`; empty when the answer names none. */
  readonly rankClass: string;
  /** Such as `Legendary Grandmaster`. */
  readonly rankTitle: string;
}

/** Reads `/data/handles` lines of the form `handle|handle|<span title="Rank handle" class="rated-user user-x">…</span>`. */
export function parseHandleLookup(text: string): LiveHandle[] {
  const found: LiveHandle[] = [];
  for (const line of text.split('\n')) {
    const handle = line.slice(0, line.indexOf('|')).trim();
    if (!handle || !/^[\w.-]+$/.test(handle)) continue;
    const title = /title="([^"]*)"/.exec(line)?.[1] ?? '';
    found.push({
      handle,
      rankClass: /\buser-[a-z]+\b/.exec(line)?.[0] ?? '',
      rankTitle: title.endsWith(` ${handle}`) ? title.slice(0, -handle.length - 1) : '',
    });
  }
  return found;
}

/** An answer of fewer lines is the whole list, not a cut one: the answer for "tou" ran to about 49 KB. */
const COMPLETE_ANSWER_BELOW = 50;

/**
 * Answers a longer text from the answer for a shorter one it starts with, when that answer was the whole list; null
 * when no such answer is known. Texts are lower case.
 */
export function answerFromShorterText(
  answers: ReadonlyMap<string, readonly LiveHandle[] | null>,
  text: string,
): LiveHandle[] | null {
  for (let length = text.length - 1; length >= 3; length--) {
    const shorter = answers.get(text.slice(0, length));
    if (shorter && shorter.length < COMPLETE_ANSWER_BELOW) {
      return shorter.filter((found) => found.handle.toLowerCase().includes(text));
    }
  }
  return null;
}

/**
 * Asks Codeforces' own handle autocomplete, the endpoint its search box uses, from the page. Rejects for anything but
 * its list, such as a challenge page.
 */
export async function lookupHandles(text: string, signal: AbortSignal): Promise<LiveHandle[]> {
  const response = await fetchNow(`/data/handles?q=${encodeURIComponent(text)}`, { signal });
  const answer = await response.text();
  if (!response.ok || /^\s*</.test(answer)) throw new Error('handle search did not answer');
  return parseHandleLookup(answer);
}
