import { findHomeMark, type HomeMarkId, type MarkColor, readHomeMark } from './home-marks';

/** An option of the top bar that a style may refuse. */
export type BarOption = 'labels' | 'sticky' | 'accent' | 'light';

/** The groups of the picker, in its order. */
export const BAR_STYLE_GROUPS = [
  { id: 'everyday', label: 'Everyday' },
  { id: 'compact', label: 'Space saving' },
  { id: 'character', label: 'Character' },
] as const;

/** One top bar style as the picker, the settings and the tests see it. Its look is `skin/bars/<id>.css`. */
export interface BarStyle {
  /** Lowercase kebab-case, also the `data-oc-bar` value on `<html>` and the name of the style's stylesheet. */
  readonly id: string;
  readonly label: string;
  readonly group: (typeof BAR_STYLE_GROUPS)[number]['id'];
  /** Who the style is for, in at most 6 words. */
  readonly bestFor: string;
  /** Height of the bar in px, without the room above a floating one. The style gate compares it with the real bar. */
  readonly height: number;
  /** The options this style does not take, each with the reason the picker shows beside the disabled option. */
  readonly refuses?: Readonly<Partial<Record<BarOption, string>>>;
}

/** Every top bar style, in the picker's order. A style in this list has a file `skin/bars/<id>.css` and nothing else. */
export const BAR_STYLES = [
  {
    id: 'dock',
    label: 'Dock',
    group: 'everyday',
    bestFor: 'A floating bar for every page',
    height: 48,
    refuses: { accent: 'Dock marks the current tab with light, not with a colour.' },
  },
] as const satisfies readonly BarStyle[];

export type BarStyleId = (typeof BAR_STYLES)[number]['id'];

export const DEFAULT_BAR_STYLE: BarStyleId = 'dock';

/**
 * The lights on the current tab, in the picker's order; the first one is the default. The look of each is a block of
 * `skin/kit/topbar-lights.css`. A style whose own mark is part of its look refuses the option `light`.
 */
export const TAB_LIGHTS = [
  { id: 'spot', label: 'Spot', hint: 'A lamp in the upper edge and its cone.' },
  { id: 'dawn', label: 'Dawn', hint: 'A sun on the lower edge of the bar.' },
  { id: 'halo', label: 'Halo', hint: 'A soft light behind the name.' },
  { id: 'limb', label: 'Limb', hint: 'The rim of a sun that is coming up.' },
  { id: 'ember', label: 'Ember', hint: 'A short ember under the name.' },
] as const;

export type TabLight = (typeof TAB_LIGHTS)[number]['id'];

/** What the user chose for the top bar of palette themes. */
export interface TopBarSettings {
  style: BarStyleId;
  /** What a tab shows; `auto` leaves it to the style. */
  labels: 'auto' | 'text' | 'icons' | 'both';
  /**
   * When the bar stays at the top of the window while the page scrolls. `tall` leaves a short page its height: the bar
   * scrolls away there (`skin/kit/topbar-modes.css` has the limit).
   */
  sticky: 'tall' | 'always' | 'never';
  /** The colour of the current tab's mark. */
  accent: 'theme' | 'neutral';
  /** The light on the current tab. */
  light: TabLight;
  /** The user's own rating beside the picture. The rating display of the site can still turn it into a colour. */
  rating: boolean;
  /** The mark at the left end, the link home. `default` is the default of the build, so it follows a change of it. */
  homeMark: HomeMarkId | 'default';
  /** The colours of the home mark: a preset of theme roles. */
  homeMarkColor: MarkColor;
}

export const DEFAULT_TOP_BAR: Readonly<TopBarSettings> = Object.freeze({
  style: DEFAULT_BAR_STYLE,
  labels: 'auto',
  sticky: 'tall',
  accent: 'theme',
  light: TAB_LIGHTS[0].id,
  rating: true,
  homeMark: 'default',
  homeMarkColor: 'plain',
});

const BAR_LABELS: readonly TopBarSettings['labels'][] = ['auto', 'text', 'icons', 'both'];

/** The style with this id as its registry row, or the default style's row for an unknown id. */
export function findBarStyle(id: unknown): BarStyle & { readonly id: BarStyleId } {
  return BAR_STYLES.find((style) => style.id === id) ?? BAR_STYLES[0];
}

export function normalizeBarStyle(id: unknown): BarStyleId {
  return findBarStyle(id).id;
}

/** Until 2026-12-25 the choice was a switch. Its `true` was the default, so it never says that a person asked for it. */
function stickyChoice(value: unknown): TopBarSettings['sticky'] {
  if (value === false) return 'never';
  return value === 'always' || value === 'never' ? value : DEFAULT_TOP_BAR.sticky;
}

/** A stored top bar choice with every missing or unknown value replaced by its default. */
export function normalizeTopBar(stored: unknown): TopBarSettings {
  const value = (typeof stored === 'object' && stored !== null ? stored : {}) as Partial<Record<string, unknown>>;
  return {
    style: normalizeBarStyle(value.style),
    labels: BAR_LABELS.find((labels) => labels === value.labels) ?? DEFAULT_TOP_BAR.labels,
    sticky: stickyChoice(value.sticky),
    accent: value.accent === 'neutral' ? 'neutral' : 'theme',
    light: TAB_LIGHTS.find(({ id }) => id === value.light)?.id ?? DEFAULT_TOP_BAR.light,
    rating: typeof value.rating === 'boolean' ? value.rating : DEFAULT_TOP_BAR.rating,
    ...readHomeMark(value.homeMark, value.homeMarkColor),
  };
}

export function isDefaultTopBar(topBar: TopBarSettings): boolean {
  return (Object.keys(DEFAULT_TOP_BAR) as (keyof TopBarSettings)[]).every(
    (key) => topBar[key] === DEFAULT_TOP_BAR[key],
  );
}

/**
 * The attributes of `<html>` that draw a choice, `null` for each one that must be absent. An option the style refuses
 * writes nothing, so its saved value waits until the user picks a style that takes it. The light is written also at its
 * default, because a style that takes a light has no mark of its own, and the home mark because the bar draws what stands
 * here (`features/site-header/home-mark-slot.ts`).
 */
export function barAttributes(topBar: TopBarSettings): Readonly<Record<string, string | null>> {
  const { refuses = {} } = findBarStyle(topBar.style);
  return {
    'data-oc-bar': topBar.style,
    'data-oc-bar-labels': refuses.labels || topBar.labels === 'auto' ? null : topBar.labels,
    'data-oc-bar-sticky': refuses.sticky ? 'always' : { tall: null, always: 'always', never: 'off' }[topBar.sticky],
    'data-oc-bar-accent': refuses.accent || topBar.accent === 'theme' ? null : topBar.accent,
    'data-oc-bar-light': refuses.light ? null : topBar.light,
    'data-oc-bar-mark': findHomeMark(topBar.homeMark).id,
    'data-oc-bar-mark-color': topBar.homeMarkColor === 'plain' ? null : topBar.homeMarkColor,
  };
}

/** The stylesheet of a style, or null for the default style, whose rules are part of the kit. */
export function barStyleFile(id: string): string | null {
  return id === DEFAULT_BAR_STYLE ? null : `skin/bar-${id}.css`;
}

/** The custom property a style's stylesheet sets on `<html>`, so the page can tell that the sheet is loaded. */
export function barLoadedProperty(id: string): string {
  return `--oc-bar-loaded-${id}`;
}
