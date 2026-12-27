import {
  ACTIVITY_COLORS,
  ACTIVITY_LOOKS,
  type ActivityColorId,
  type ActivityLookId,
  CARD_VARIANTS,
  type CardVariantId,
  DEFAULT_SETTINGS,
  getSettings,
  onSettingsChanged,
  type Settings,
} from '@/settings/settings';

import { isProfileSectionOn, PROFILE_SECTIONS } from './profile-sections';

export {
  ACTIVITY_COLORS,
  ACTIVITY_LOOKS,
  type ActivityColorId,
  type ActivityLookId,
  CARD_VARIANTS,
  type CardVariantId,
} from '@/settings/settings';

/** How the activity of a profile is drawn. */
export interface ActivityStyle {
  readonly look: ActivityLookId;
  readonly colour: ActivityColorId;
}

/** How the rating graph is drawn: a view of Overclock's graph, or Codeforces' own. */
const GRAPHS = ['all', 'recent', 'native'] as const;

/** The saved choices that shape a profile page before its first paint. */
export interface ProfileLayout {
  card: CardVariantId;
  graph: (typeof GRAPHS)[number];
  /** Movable section ids in the user's order; empty when the page keeps the default order. */
  order: string[];
  /** Switched-off blocks that Codeforces sends with the page, so they must be hidden from the first paint. */
  off: string[];
  activity: ActivityStyle;
}

export const CARD_VARIANT_LABELS: Record<CardVariantId, string> = {
  standard: 'Standard',
  compact: 'Compact',
  player: 'Player',
  quiet: 'Quiet',
};

export const ACTIVITY_LOOK_LABELS: Record<ActivityLookId, string> = {
  boxes: 'Boxes',
  crosses: 'Crossed days',
  knitted: 'Knitted',
  moons: 'Moons',
  bits: 'Four bits',
  meadow: 'Meadow',
  segments: 'Segment tree',
  abacus: 'Abacus',
};

export const ACTIVITY_COLOR_LABELS: Record<ActivityColorId, string> = {
  green: 'Green',
  teal: 'Teal',
  blue: 'Blue',
  violet: 'Violet',
  pink: 'Pink',
  red: 'Red',
  orange: 'Orange',
  yellow: 'Yellow',
  grey: 'Grey',
  theme: 'Theme',
  rank: 'Rank',
};

/** The site's own `localStorage` keeps `card|graph|order|off|activity look|activity colour`, so the first paint already has the saved layout. */
const COPY_KEY = 'oc-profile-layout';

const FIRST_PAINT_BLOCKS = ['poster', 'rating', 'activity'] as const;

/** The card is pinned first, and the upsolve queue moves with the contests section beside it. */
const MOVABLE_SECTIONS: readonly string[] = PROFILE_SECTIONS.map(({ id }) => id).filter(
  (id) => id !== 'poster' && id !== 'upsolve',
);

const ORDER_STEP = 10;

const known = <Id extends string>(ids: readonly Id[], value: string | null | undefined): Id | null =>
  ids.find((id) => id === value) ?? null;

/** Every movable section: the ones in `order` first, then the rest in their default order. */
const fullOrder = (order: readonly string[]): string[] => [
  ...order,
  ...MOVABLE_SECTIONS.filter((id) => !order.includes(id)),
];

/** `ids` without unknown sections and repeats; empty when they give the default order. */
function checkedOrder(ids: readonly string[]): string[] {
  const order = [...new Set(ids)].filter((id) => MOVABLE_SECTIONS.includes(id));
  return fullOrder(order).every((id, index) => id === MOVABLE_SECTIONS[index]) ? [] : order;
}

const list = (field: string | null | undefined): string[] => (field ? field.split(',') : []);

const defaultLayout = (): ProfileLayout => ({
  card: DEFAULT_SETTINGS.profileCardVariant,
  graph: 'all',
  order: [],
  off: [],
  activity: { look: DEFAULT_SETTINGS.activityLook, colour: DEFAULT_SETTINGS.activityColour },
});

const layoutOf = (settings: Settings): ProfileLayout => ({
  card: settings.profileCardVariant,
  graph: settings.nativeRatingGraph ? 'native' : settings.ratingGraphView,
  order: checkedOrder(settings.profileSectionOrder),
  off: FIRST_PAINT_BLOCKS.filter((id) => !isProfileSectionOn(settings, id)),
  activity: { look: settings.activityLook, colour: settings.activityColour },
});

const copyOf = ({ card, graph, order, off, activity }: ProfileLayout): string =>
  [card, graph, order.join(','), off.join(','), activity.look, activity.colour].join('|');

/** Development builds only: a pin such as `#oc-pc` or `#oc-activity` keeps a value for the tab, like `#oc-reading`. */
function readDevPin(name: 'oc-pc' | 'oc-graph' | 'oc-po' | 'oc-activity' | 'oc-activity-colour'): string | null {
  if (!import.meta.env.DEV) return null;
  try {
    const pinned = new URLSearchParams(location.hash.slice(1)).get(name);
    if (pinned) sessionStorage.setItem(`oc-dev-${name}`, pinned);
    return sessionStorage.getItem(`oc-dev-${name}`);
  } catch {
    return null;
  }
}

function withDevPins(layout: ProfileLayout): ProfileLayout {
  const order = readDevPin('oc-po');
  return {
    card: known(CARD_VARIANTS, readDevPin('oc-pc')) ?? layout.card,
    graph: known(GRAPHS, readDevPin('oc-graph')) ?? layout.graph,
    order: order ? checkedOrder(list(order)) : layout.order,
    off: layout.off,
    activity: {
      look: known(ACTIVITY_LOOKS, readDevPin('oc-activity')) ?? layout.activity.look,
      colour: known(ACTIVITY_COLORS, readDevPin('oc-activity-colour')) ?? layout.activity.colour,
    },
  };
}

/** The layout to draw before extension storage answers. The page can write the copy, so every id is checked. */
export function readProfileLayoutCopy(): ProfileLayout {
  let copy: string | null = null;
  try {
    copy = localStorage.getItem(COPY_KEY);
  } catch {
    // The site may block storage; the layout then applies a moment later from extension storage.
  }
  const [card, graph, order, off, look, colour] = (copy ?? '').split('|');
  const fallback = defaultLayout();
  return withDevPins({
    card: known(CARD_VARIANTS, card) ?? fallback.card,
    graph: known(GRAPHS, graph) ?? fallback.graph,
    order: checkedOrder(list(order)),
    off: FIRST_PAINT_BLOCKS.filter((id) => list(off).includes(id)),
    activity: {
      look: known(ACTIVITY_LOOKS, look) ?? fallback.activity.look,
      colour: known(ACTIVITY_COLORS, colour) ?? fallback.activity.colour,
    },
  });
}

/** The card to show for loaded settings, with the development pin applied. */
export const cardVariantOf = (settings: Settings): CardVariantId => withDevPins(layoutOf(settings)).card;

/** The rating graph for loaded settings, with the development pin applied. */
export const graphOf = (settings: Settings): ProfileLayout['graph'] => withDevPins(layoutOf(settings)).graph;

/** The look and the colour of the activity for loaded settings, with the development pins applied. */
export const activityStyleOf = (settings: Settings): ActivityStyle => withDevPins(layoutOf(settings)).activity;

/** Saves the copy for the next first paint; no copy means every value is the default. */
export function rememberProfileLayout(settings: Settings): void {
  const copy = copyOf(layoutOf(settings));
  try {
    if (copy === copyOf(defaultLayout())) localStorage.removeItem(COPY_KEY);
    else localStorage.setItem(COPY_KEY, copy);
  } catch {
    // As above.
  }
}

/**
 * Writes the layout on `<html>`: `oc-pc-on` while the card is on, and `data-oc-graph`, `data-oc-off` and
 * `data-oc-po` with one `--oc-po-<id>` per section only for values that differ from the default. Classic gets nothing.
 */
export function applyProfileLayout({ graph, order, off }: Omit<ProfileLayout, 'activity'>): void {
  const root = document.documentElement;
  const drawn = root.hasAttribute('data-oc-ds');
  if (drawn) root.classList.toggle('oc-pc-on', !off.includes('poster'));

  if (drawn && graph !== 'all') root.dataset.ocGraph = graph;
  else delete root.dataset.ocGraph;

  const hidden = off.filter((id) => id !== 'poster').join(' ');
  if (drawn && hidden) root.dataset.ocOff = hidden;
  else delete root.dataset.ocOff;

  if (drawn && order.length) {
    root.setAttribute('data-oc-po', '');
    for (const [index, id] of fullOrder(order).entries()) {
      root.style.setProperty(`--oc-po-${id}`, String((index + 1) * ORDER_STEP));
    }
  } else if (root.hasAttribute('data-oc-po')) {
    root.removeAttribute('data-oc-po');
    for (const id of MOVABLE_SECTIONS) root.style.removeProperty(`--oc-po-${id}`);
  }
}

/** Applies the saved layout before the first paint and follows changes from every tab. */
export function startProfileLayoutController(): void {
  applyProfileLayout(readProfileLayoutCopy());
  const follow = (settings: Settings): void => {
    rememberProfileLayout(settings);
    applyProfileLayout(withDevPins(layoutOf(settings)));
  };
  void getSettings()
    .then(follow)
    .catch(() => undefined);
  onSettingsChanged(follow);
}
