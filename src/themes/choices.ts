/**
 * What a person can choose from `list`: nothing while fewer than two entries are left, so Customize Overclock and the
 * command palette draw no picker for one choice. An entry with `devOnly` counts in no build, a development build too.
 */
export function choicesOf<T extends object>(list: readonly T[]): readonly T[] {
  const offered = list.filter((entry) => !('devOnly' in entry && entry.devOnly));
  return offered.length > 1 ? offered : [];
}
