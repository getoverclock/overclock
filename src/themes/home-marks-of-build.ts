/**
 * The home marks that are not the same in both builds. The store build replaces this module
 * (`tools/build/store-logo.ts`): its set and its default have no mark that looks like the Codeforces logo.
 */

/** The home mark of a person who never picked one. */
export const DEFAULT_HOME_MARK = 'logo-sponsor';

/** The marks at the start of the picker. */
export const FIRST_HOME_MARKS = [
  { id: 'logo-sponsor', name: 'Original', form: 'With sponsor line', colors: 'logo' },
  { id: 'logo', name: 'Original', form: 'Name only', colors: 'logo' },
  { id: 'logo-mono', name: 'Logo, one colour', colors: 'symbol' },
] as const;

/** Where One ink, Soft and Ranks of the logo went: they were colours of it before this mark. */
export const ONE_COLOR_HOME_MARK = 'logo-mono';

/** Marks that a person may have saved but that the picker no longer offers: it shows one only to the person who has it. */
export const SAVED_ONLY_HOME_MARKS = [
  { id: 'wide', name: 'Wide', colors: 'word' },
  { id: 'serif', name: 'Serif', colors: 'word' },
] as const;
