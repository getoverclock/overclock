/**
 * An error whose message holds text from outside Overclock: an answer of the site, a path or a file name. An error
 * report carries such an error without its message, because the text can name a person.
 */
export class OutsideTextError extends Error {
  override readonly name: string = 'OutsideTextError';
}

type ErrorListener = (source: string, error: unknown) => void;

let listener: ErrorListener | null = null;

/** Hands every error that `logError` writes to `onError`, with the name of the feature that failed. */
export function onLoggedError(onError: ErrorListener | null): void {
  listener = onError;
}

/** Writes a failure of `source`, a feature name, to the console. */
export function logError(source: string, error: unknown): void {
  console.error(`[Overclock] ${source} failed`, error);
  listener?.(source, error);
}
