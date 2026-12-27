import { DEFAULT_HOME_MARK, FIRST_HOME_MARKS, ONE_COLOR_HOME_MARK, SAVED_ONLY_HOME_MARKS } from './home-marks-of-build';

/** The colours of the home marks. Each is a short list of theme roles, so it follows the theme. */
export const MARK_COLORS = [
  { id: 'plain', name: 'Plain' },
  { id: 'accent', name: 'Accent' },
  { id: 'signal', name: 'Signal' },
  { id: 'rank', name: 'Ranks' },
  { id: 'warm', name: 'Sunset' },
] as const;

export type MarkColor = (typeof MARK_COLORS)[number]['id'];

/** The colours a mark takes, in the picker's order. A mark that is new to a person starts with the first one. */
const COLORS_OF_KIND = {
  logo: ['plain', 'warm'],
  symbol: ['plain', 'signal', 'rank', 'warm'],
  code: ['signal', 'plain', 'rank', 'warm'],
  word: ['plain', 'accent', 'rank', 'warm'],
  material: ['accent', 'plain', 'rank', 'warm'],
  plaque: ['accent', 'plain', 'warm'],
} as const satisfies Readonly<Record<string, readonly MarkColor[]>>;

/** One home mark. Marks with the same name are forms of one mark: they share a tile, and the picker offers the forms. */
interface HomeMarkRow {
  readonly id: string;
  readonly name: string;
  readonly form?: string;
  readonly colors: keyof typeof COLORS_OF_KIND;
}

/**
 * Every home mark of this build, in the picker's order. The drawing of a mark is
 * `src/platforms/codeforces/home-marks/drawings/<id>.json`; a mark leaves the package with its line here and that file.
 * A mark never has the name of its typeface: some of the licences reserve it.
 */
export const HOME_MARKS = [
  ...FIRST_HOME_MARKS,
  { id: 'ringside', name: 'Ringside', colors: 'word' },
  { id: 'tile', name: 'Tile', colors: 'symbol' },
  { id: 'stripes', name: 'Stripes', colors: 'symbol' },
  { id: 'prompt', name: 'Prompt', colors: 'symbol' },
  { id: 'pennant', name: 'Pennant', colors: 'symbol' },
  { id: 'code-element', name: 'Code', form: '<codeforces/>', colors: 'code' },
  { id: 'code-braces', name: 'Code', form: '{ codeforces }', colors: 'code' },
  { id: 'code-comment', name: 'Code', form: '// codeforces', colors: 'code' },
  { id: 'code-include', name: 'Code', form: '#include <cf>', colors: 'code' },
  { id: 'fold', name: 'Fold', colors: 'material' },
  { id: 'neon', name: 'Neon', colors: 'material' },
  { id: 'plaque', name: 'Plaque', colors: 'plaque' },
  ...SAVED_ONLY_HOME_MARKS,
] as const satisfies readonly HomeMarkRow[];

export type HomeMarkId = (typeof HOME_MARKS)[number]['id'];
export type HomeMark = HomeMarkRow & { readonly id: HomeMarkId };

/** The mark that took the place of one that left with D291 or D310. */
const SUCCESSORS: Readonly<Partial<Record<string, string>>> = {
  plate: 'plaque',
  garrison: 'fold',
  stencil: 'fold',
  poster: 'fold',
  cable: 'neon',
  brush: 'neon',
  crate: 'serif',
  bagel: 'wide',
  pixel: 'prompt',
  mono: 'prompt',
  crystal: 'plaque',
};

/** The mark with this id; for `default` and an id that this build does not offer, the default of the build. */
export function findHomeMark(id: unknown): HomeMark {
  const offered = (wanted: unknown): HomeMark | undefined => HOME_MARKS.find((mark) => mark.id === wanted);
  return offered(id) ?? offered(DEFAULT_HOME_MARK) ?? HOME_MARKS[0];
}

/** Whether this build offers the mark `id`. */
export function isHomeMark(id: unknown): id is HomeMarkId {
  return HOME_MARKS.some((mark) => mark.id === id);
}

export function colorsOfMark(mark: HomeMark): readonly MarkColor[] {
  return COLORS_OF_KIND[mark.colors];
}

/** The colour `color` if `mark` takes it, else the nearest one it takes. */
export function colorOfMark(mark: HomeMark, color: unknown): MarkColor {
  const colors = colorsOfMark(mark);
  const isColored = color === 'accent' || color === 'signal' || color === 'duo' || color === 'rank';
  return (
    colors.find((offered) => offered === color) ??
    colors.find((offered) => isColored && (offered === 'accent' || offered === 'signal')) ??
    'plain'
  );
}

/** The colour in which a person who has the colour `current` sees and picks `mark`. */
export function firstColorOfMark(mark: HomeMark, current: MarkColor): MarkColor {
  return current === 'plain' ? (colorsOfMark(mark)[0] ?? 'plain') : colorOfMark(mark, current);
}

/**
 * A stored mark and its colour as this version knows them. One ink, Soft and Ranks of the logo are now a mark of their
 * own. Who never chose a mark keeps `default`.
 */
export function readHomeMark(
  storedMark: unknown,
  storedColor: unknown,
): { readonly homeMark: HomeMarkId | 'default'; readonly homeMarkColor: MarkColor } {
  const wanted = (typeof storedMark === 'string' ? SUCCESSORS[storedMark] : undefined) ?? storedMark;
  const isOneInk = storedColor === 'ink' || storedColor === 'soft' || storedColor === 'rank';
  const id = isOneInk && findHomeMark(wanted).colors === 'logo' ? ONE_COLOR_HOME_MARK : wanted;
  return {
    homeMark: isHomeMark(id) ? id : 'default',
    homeMarkColor: colorOfMark(findHomeMark(id), storedColor),
  };
}

/** The other forms of `mark` and itself, in the picker's order; empty for a mark with one form. */
export function formsOfMark(mark: HomeMark): readonly HomeMark[] {
  return mark.form === undefined ? [] : HOME_MARKS.filter(({ name }) => name === mark.name);
}

/** The marks that the picker shows: one form of each name, `saved` first in its own, and `kept` of the retired ones. */
export function marksInPicker(saved: HomeMark, kept: ReadonlySet<HomeMarkId>): readonly HomeMark[] {
  const isShown = (mark: HomeMark): boolean =>
    kept.has(mark.id) || mark.id === saved.id || !SAVED_ONLY_HOME_MARKS.some(({ id }) => id === mark.id);
  const shown = HOME_MARKS.filter(isShown);
  return shown.filter((mark) =>
    mark.name === saved.name ? mark.id === saved.id : shown.find(({ name }) => name === mark.name) === mark,
  );
}
