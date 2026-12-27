/** One option of the ratings page's country, city or organization select. */
export interface LocationOption {
  readonly value: string;
  readonly name: string;
  readonly count: number;
}

const TRAILING_COUNT = /,\s*(\d+)\s*$/u;

/**
 * Splits an option text such as `NIT Agartala , 283, 2` into its name and user count. Names can hold commas, so the
 * count is the last `, <integer>`. Returns null for a text without a count or with an empty name.
 */
export function parseLocationOption(value: string, text: string): LocationOption | null {
  const match = TRAILING_COUNT.exec(text);
  if (!match) return null;
  const name = text.slice(0, match.index).replace(/\s+/gu, ' ').replace(/ ,/gu, ',').trim();
  if (!name || !value) return null;
  return { value, name, count: Number(match[1]) };
}

/** Every option of `select` that names a place and a count, in page order. */
export function readLocationOptions(select: OptionSource): LocationOption[] {
  const reader = locationOptionReader(select);
  reader.read(() => true);
  return reader.options;
}

export interface LocationOptionReader {
  /** The options read so far, in page order. */
  readonly options: LocationOption[];
  /** Reads slices of 500 options while `hasTime()` holds; true once every option is read. */
  readonly read: (hasTime: () => boolean) => boolean;
}

/** What the reader needs of a select, so a test can pass a long list without building it in a page. */
interface OptionSource {
  readonly options: ArrayLike<Pick<HTMLOptionElement, 'value' | 'text'>>;
}

/** Reads a select a slice at a time, so the 22,072 organizations never hold the main thread in one long task. */
export function locationOptionReader(select: OptionSource): LocationOptionReader {
  const options: LocationOption[] = [];
  const all = select.options;
  let next = 0;
  return {
    options,
    read: (hasTime) => {
      while (next < all.length && hasTime()) {
        const end = Math.min(all.length, next + 500);
        for (; next < end; next++) {
          const option = all[next];
          const parsed = option ? parseLocationOption(option.value, option.text) : null;
          if (parsed) options.push(parsed);
        }
      }
      return next >= all.length;
    },
  };
}
