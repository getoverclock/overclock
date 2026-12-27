import { browser } from 'wxt/browser';

import { readAvailability } from '@/core/availability/availability';
import { flagsAddress } from '@/core/availability/flags-address';
import { FLAGS_KEY, settingFlag, SKIN_FLAG } from '@/core/availability/remote-flags';
import { logError } from '@/core/features/error-log';
import { isExtensionGone } from '@/core/features/extension-context';
import type { SoundGroup } from '@/core/sound/moments';
import { DEFAULT_SOUND_PROFILE, hasSoundProfile } from '@/core/sound/profiles';
import { DEFAULT_TOP_BAR, normalizeTopBar, type TopBarSettings } from '@/themes/bar-styles';
import {
  DEFAULT_DARK_THEME,
  DEFAULT_LIGHT_THEME,
  normalizeAutoChoice,
  normalizeThemeId,
  themeIdOfToday,
} from '@/themes/themes';

/** The site's main menu tabs as the user arranged them, each tab named by its link path such as `/gyms`. */
export interface NavTabsLayout {
  /** Tabs in the user's order. Tabs missing here keep their Codeforces order after these. */
  readonly order: readonly string[];
  /**
   * Tabs kept out of the row: in the More menu of the Overclock bar, hidden in Classic's menu. Both lists empty
   * means the user arranged nothing, and the Overclock bar uses its own default.
   */
  readonly hidden: readonly string[];
}

/** Every user setting, saved in `chrome.storage.sync` so it follows the user across browsers. */
/** What Zen mode keeps on screen; each one is a switch in the Zen bar's settings. */
export interface ZenItems {
  problemLetters: boolean;
  timer: boolean;
  /** The timer stays on screen, small and dim, while the bar is hidden. */
  timerWhileReading: boolean;
  submitStrip: boolean;
  ratingAndTags: boolean;
  /** The bar fades out while the user reads and returns at the top edge. */
  hideBarWhileReading: boolean;
}

/** How every page shows the rating of a problem. */
export type RatingDisplay = 'shown' | 'color' | 'hidden';

const RATING_DISPLAYS: readonly RatingDisplay[] = ['shown', 'color', 'hidden'];
/** How lists draw the ID of a problem: its letter in a tile with the contest number after it, or `2294A` as text. */
export const PROBLEM_ID_FORMS = ['tile', 'plain'] as const;
export type ProblemIdForm = (typeof PROBLEM_ID_FORMS)[number];
const CONTESTS_LAYOUTS: readonly Settings['contestsLayout'][] = ['lineup', 'board', 'grid', 'table'];
const FRIENDS_GROUPS: readonly Settings['friendsGroup'][] = ['none', 'institute', 'rank', 'country'];
const FRIENDS_SORTS: readonly Settings['friendsSort'][] = ['site', 'rating', 'handle', 'name', 'seen'];
const PROBLEM_LAYOUTS: readonly Settings['problemLayout'][] = ['column', 'desk', 'bench'];

/** The layouts of the profile card in palette themes. */
export const CARD_VARIANTS = ['standard', 'compact', 'player', 'quiet'] as const;
export type CardVariantId = (typeof CARD_VARIANTS)[number];

/** The views of the rating graph in palette themes: the whole career, or the last contests in even steps. */
const GRAPH_VIEWS: readonly Settings['ratingGraphView'][] = ['all', 'recent'];

/** The columns of one kind of table as the person arranged them, each named by its role. Both lists empty: as sent. */
export interface TableColumnsChoice {
  readonly order: readonly string[];
  readonly hidden: readonly string[];
}

/** How the activity on profiles is drawn. */
export const ACTIVITY_LOOKS = ['boxes', 'crosses', 'knitted', 'moons', 'bits', 'meadow', 'segments', 'abacus'] as const;
export type ActivityLookId = (typeof ACTIVITY_LOOKS)[number];

/** The color of the activity on profiles.`theme` is the accent, `rank` the rank color of the person on the page. */
export const ACTIVITY_COLORS = [
  'green',
  'teal',
  'blue',
  'violet',
  'pink',
  'red',
  'orange',
  'yellow',
  'grey',
  'theme',
  'rank',
] as const;
export type ActivityColorId = (typeof ACTIVITY_COLORS)[number];

export interface Settings {
  /** Lowest problem rating shown in the profile charts. */
  minRating: number;
  /** Highest problem rating shown in the profile charts. */
  maxRating: number;
  showUnrated: boolean;
  /**
   * Profile sections the user switched on or off in Customize profile, by section id. A section that is missing here
   * follows its default in `profile-sections.ts`.
   */
  profileSections: Record<string, boolean>;
  /** Section ids of a profile in the user's order; empty keeps the default order. */
  profileSectionOrder: string[];
  /** The layout of the profile card. Not `profileCard`: old profiles still hold a switch under that name. */
  profileCardVariant: CardVariantId;
  ratingGraphView: 'all' | 'recent';
  /** Codeforces' own rating graph, with its zoom and drag, in palette themes too. */
  nativeRatingGraph: boolean;
  activityLook: ActivityLookId;
  activityColour: ActivityColorId;
  /** A problem's rating as its number, as only the color of its rank, or not at all. */
  ratingDisplay: RatingDisplay;
  /** Shows the user's estimated chance to solve each problem; off by default, since a low number discourages trying. */
  solveChance: boolean;
  hideTags: boolean;
  revealAfterSolve: boolean;
  /** Hides ratings while the user's own virtual contest runs, whatever `ratingDisplay` says. */
  hideRatingsInVirtual: boolean;
  inlineSubmit: boolean;
  /** Syntax colors in the editor card of the problem, submit and custom test pages. */
  editorColors: boolean;
  quickLinks: boolean;
  contestRatings: boolean;
  contestSolveCounts: boolean;
  /** Fills the rows of solved (green) and tried (red) problems in every list of problems, in a palette look. */
  problemRowColours: boolean;
  /** Overclock's face on Codeforces' form for a new comment or a reply, in a palette look, and the texts it keeps. */
  commentEditor: boolean;
  profilePanel: boolean;
  lastLanguage: string;
  /** A palette theme id from `src/themes/library/` or a `user-` theme, or `classic`, or `auto` (match the system). */
  theme: string;
  /** The palette theme `auto` uses while the system is light. */
  lightTheme: string;
  /** The palette theme `auto` uses while the system is dark. */
  darkTheme: string;
  /** Palette themes use Display P3 colors (ranks, verdicts, accent) on screens that support them. */
  vividColors: boolean;
  /** The design system that shapes palette themes: an id from `src/themes/design-systems.ts`. */
  designSystem: string;
  /** The top bar of palette themes: its style and options, from `src/themes/bar-styles.ts`. */
  topBar: TopBarSettings;
  cleanMode: boolean;
  practiceTimer: boolean;
  notes: boolean;
  /** The My practice view at `#oc-practice`. */
  practicePage: boolean;
  /** Parts of My practice: the strip of the last 4 weeks. */
  practiceStrip: boolean;
  /** Parts of My practice: the column with what was left open, notes and saved problems. */
  practiceLeftOpen: boolean;
  /** Parts of My practice: tries and time on the rows of problems. */
  practiceFacts: boolean;
  /** The note card shows its formatting toolbar; people who write Markdown by hand can fold it away. */
  noteToolbar: boolean;
  /** Problem pages show only the statement, a bar that hides while the user reads, and a slim submit strip. */
  zenMode: boolean;
  zenItems: ZenItems;
  samplesBeforeSubmit: boolean;
  standingsCard: boolean;
  solutionsBox: boolean;
  palette: boolean;
  /** Shortcuts without Ctrl or Cmd, such as Z, F, J and "g s". Off leaves those keys to the page and to Vimium. */
  singleKeyShortcuts: boolean;
  /**
   * Reads friends, the user's organization and well-known users in the background for the palette's people search. Off
   * until the user asks: one organization page is 3 MB, and the pages are read with the session.
   */
  peopleSearch: boolean;
  debrief: boolean;
  /** Problemset toolbar: hide problems the user already solved. */
  psHideSolved: boolean;
  liveVerdict: boolean;
  navTabs: NavTabsLayout;
  /** The order and the hidden columns of tables, for each kind of table. */
  tableColumns: Readonly<
    Record<
      'problemset' | 'contest' | 'status' | 'standings' | 'ratings' | 'contests' | 'gyms' | 'userContests',
      TableColumnsChoice
    >
  >;

  /** Sound effects. Off until the user turns them on. */
  soundEnabled: boolean;
  /** 0 to 1. */
  soundVolume: number;
  /** A sound profile id. The field keeps its old name, so saved pack ids stay valid. */
  soundPack: string;
  /** Sound groups switched on, by group. */
  soundGroups: Record<SoundGroup, boolean>;

  /** A system notification when a verdict arrives while no Codeforces tab is in front. Needs the browser's permission. */
  verdictNotifications: boolean;
  /** The judging state and the verdict in the tab title and as a dot on the tab icon. */
  verdictInTabTitle: boolean;
  /** The judging state and the verdict on the toolbar icon badge. */
  toolbarBadge: boolean;
  /** A short glow in the verdict colour where a verdict lands: the submit box, the pill and the own status row. */
  verdictAnimation: boolean;
  /** The rank up moment: once over the whole window after a contest that brought a new rank. Not by itself in Classic. */
  rankUpMoment: boolean;

  /** Cards with more facts when the pointer rests on a problem, contest or handle link. */
  hoverCards: boolean;
  /** A card with the user's facts and an add friend button when the pointer rests on a handle. */
  userCards: boolean;
  /** A gold star after the handle of every friend of the signed-in user. */
  friendMarks: boolean;
  /** 'focused': each aside box shows only on the pages it belongs to. 'all': every box Codeforces sends but "Find user". */
  asideBlocks: 'focused' | 'all';
  /** The mark of a favourite: Overclock's Save button and, in palette themes, Codeforces' own stars. */
  favouriteIcon: 'star' | 'bookmark';
  /** The contest list in palette themes: rows with a next contest card, a board, a grid of problems, or the table. */
  contestsLayout: 'lineup' | 'board' | 'grid' | 'table';
  /** The ID of a problem in the problem lists and My practice of palette themes; Classic always shows it plain. */
  problemId: ProblemIdForm;
  /** Photos and real names of the contest writers in Lineup and Board; off keeps the letters and asks for nothing. */
  writerPhotos: boolean;
  /** The Friends page in palette themes: cells with a picture, or rows with every fact. */
  friendsView: 'grid' | 'list';
  /** What the Friends page is grouped by. */
  friendsGroup: 'none' | 'institute' | 'rank' | 'country';
  /** The order of the friends inside each group; 'site' is Codeforces' own. */
  friendsSort: 'site' | 'rating' | 'handle' | 'name' | 'seen';
  friendsSortReversed: boolean;
  /** Photos on the Friends page; off keeps the letters and loads no picture. */
  friendsPictures: boolean;
  /** The photo of a known place in the head of a country or city page of Ratings; off keeps the flag alone. */
  placePictures: boolean;
  /** The card at the top of the Ratings page of an organization; off keeps its logo, name, place and count. */
  organizationCard: boolean;
  /** Home marks the first post that was there on the last visit in this browser with a "Here on your last visit" line. */
  homeSeenLine: boolean;
  /** Reading pages in palette themes: 'comfortable' fills the column like Codeforces, 'narrow' keeps a short line. */
  readingWidth: 'comfortable' | 'narrow';
  /** The problem page in palette themes: 'column' is one column, 'desk' puts samples over code beside the statement, 'bench' code over tests. */
  problemLayout: 'column' | 'desk' | 'bench';
  /** The split the key D goes to from Column: the one used last. */
  problemLastSplit: 'desk' | 'bench';
  /** The statement's share of the width in a split, from 0.3 to 0.7; `null` is half. */
  problemDeskRatio: number | null;
  /** The tests panel's share of the height in Bench, from 0.15 to 0.6; `null` is a quarter. */
  problemBenchRatio: number | null;
  /** The most the samples of Desk take of the height, from 0.04 to 0.85; `null` is 0.4. Short samples take less. */
  problemSamplesRatio: number | null;
  /** Width in px the user dragged the problem peek panel to; `null` keeps the default width. */
  problemPeekWidth: number | null;
  /** Width in px the user dragged the failed test panel to; `null` keeps the default width. */
  failedTestWidth: number | null;

  /** A thin line at the top of every page of a running contest: the share of its time gone. */
  contestTimeLine: boolean;
  /** Overclock shows the user's own rank while a contest runs for them. Off, because watching it adds pressure. */
  showMyRankInContest: boolean;

  /**
   * The anonymous usage counts: 'unset' until the person answers the first-run notice or uses the switch. It syncs, so
   * "off" follows the person to every browser.
   */
  usageCounts: 'unset' | 'on' | 'off';
}

export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze({
  minRating: 800,
  maxRating: 3500,
  showUnrated: false,
  profileSections: {},
  profileSectionOrder: [],
  profileCardVariant: 'standard',
  ratingGraphView: 'all',
  nativeRatingGraph: false,
  activityLook: 'boxes',
  activityColour: 'green',
  ratingDisplay: 'shown',
  solveChance: false,
  hideTags: false,
  revealAfterSolve: true,
  hideRatingsInVirtual: false,
  inlineSubmit: true,
  editorColors: true,
  quickLinks: true,
  contestRatings: true,
  contestSolveCounts: true,
  problemRowColours: true,
  commentEditor: true,
  profilePanel: true,
  lastLanguage: '',
  theme: 'classic',
  lightTheme: DEFAULT_LIGHT_THEME,
  darkTheme: DEFAULT_DARK_THEME,
  vividColors: true,
  designSystem: 'overclock',
  topBar: DEFAULT_TOP_BAR,
  cleanMode: true,
  practiceTimer: true,
  notes: true,
  practicePage: true,
  practiceStrip: true,
  practiceLeftOpen: true,
  practiceFacts: true,
  noteToolbar: true,
  zenMode: false,
  zenItems: {
    problemLetters: true,
    timer: true,
    timerWhileReading: false,
    submitStrip: true,
    ratingAndTags: false,
    hideBarWhileReading: true,
  },
  samplesBeforeSubmit: false,
  standingsCard: true,
  solutionsBox: true,
  palette: true,
  singleKeyShortcuts: true,
  peopleSearch: false,
  debrief: true,
  psHideSolved: false,
  liveVerdict: true,
  navTabs: { order: [], hidden: [] },
  tableColumns: {
    problemset: { order: [], hidden: [] },
    contest: { order: [], hidden: [] },
    status: { order: [], hidden: [] },
    standings: { order: [], hidden: [] },
    ratings: { order: [], hidden: [] },
    contests: { order: [], hidden: [] },
    gyms: { order: [], hidden: [] },
    userContests: { order: [], hidden: [] },
  },

  soundEnabled: false,
  soundVolume: 0.7,
  soundPack: DEFAULT_SOUND_PROFILE,
  soundGroups: {
    verdicts: true,
    contest: true,
    actions: true,
    navigation: true,
    hover: false,
    voice: true,
    ambience: false,
  },

  verdictNotifications: true,
  verdictInTabTitle: true,
  toolbarBadge: true,
  verdictAnimation: true,
  rankUpMoment: true,

  hoverCards: true,
  userCards: true,
  friendMarks: true,
  asideBlocks: 'focused',
  favouriteIcon: 'star',
  contestsLayout: 'lineup',
  problemId: 'tile',
  writerPhotos: true,
  friendsView: 'grid',
  friendsGroup: 'none',
  friendsSort: 'site',
  friendsSortReversed: false,
  friendsPictures: true,
  placePictures: true,
  organizationCard: true,
  homeSeenLine: true,
  readingWidth: 'comfortable',
  problemLayout: 'column',
  problemLastSplit: 'desk',
  problemDeskRatio: null,
  problemBenchRatio: null,
  problemSamplesRatio: null,
  problemPeekWidth: null,
  failedTestWidth: null,

  contestTimeLine: true,
  showMyRankInContest: false,

  usageCounts: 'unset',
});

const SETTINGS_KEY = 'settings';

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** `stored` when it has the type of `fallback`, key by key for objects; otherwise `fallback`. Unknown keys drop. */
function withTypeOf(fallback: unknown, stored: unknown): unknown {
  // Null defaults are the dragged panel widths: a number, or null for the default width.
  if (fallback === null) return typeof stored === 'number' ? stored : null;
  // Array defaults are lists of ids or tab paths.
  if (Array.isArray(fallback)) {
    return Array.isArray(stored) && stored.every((item) => typeof item === 'string') ? stored : fallback;
  }
  if (isPlainObject(fallback)) {
    if (!isPlainObject(stored)) return fallback;
    // Empty object defaults are open maps of switches by id: profile sections.
    if (Object.keys(fallback).length === 0) {
      return Object.fromEntries(Object.entries(stored).filter(([, on]) => typeof on === 'boolean'));
    }
    return Object.fromEntries(Object.entries(fallback).map(([key, inner]) => [key, withTypeOf(inner, stored[key])]));
  }
  return typeof stored === typeof fallback ? stored : fallback;
}

/**
 * `checked` plus every key of `stored` that `fallback` does not know, at the top level and inside fixed-shape objects,
 * so a browser on an older version keeps, in sync, the settings a newer version added.
 */
function withKeysThisVersionDoesNotKnow(fallback: unknown, checked: unknown, stored: unknown): unknown {
  // Empty object defaults are open maps: their checked copy already holds every valid key.
  if (
    !isPlainObject(fallback) ||
    Object.keys(fallback).length === 0 ||
    !isPlainObject(checked) ||
    !isPlainObject(stored)
  ) {
    return checked;
  }
  const knownEntries = Object.entries(checked).map(([key, value]) => [
    key,
    withKeysThisVersionDoesNotKnow(fallback[key], value, stored[key]),
  ]);
  return { ...stored, ...Object.fromEntries(knownEntries) };
}

/**
 * `stored` with the fields an older version saved under another name: the `hideRating` switch became `ratingDisplay`,
 * and the four styles of `ratingGraphStyle` became one graph with a view, and a switch for Codeforces' own graph.
 * The switch `topBar.sticky` became a choice under the same name; its `true` was the default, not a wish.
 * A value under the new name wins, because a browser on an older version still writes the old one to sync.
 */
export function withRenamedSettings(stored: Record<string, unknown>): Record<string, unknown> {
  const { hideRating, ratingGraphStyle, ...rest } = stored;
  const { topBar } = stored;
  return {
    ...(typeof hideRating === 'boolean' && { ratingDisplay: hideRating ? 'hidden' : 'shown' }),
    ...(typeof ratingGraphStyle === 'string' && {
      ratingGraphView: ratingGraphStyle === 'form' ? 'recent' : 'all',
      nativeRatingGraph: ratingGraphStyle === 'original',
    }),
    ...rest,
    ...(isPlainObject(topBar) &&
      typeof topBar.sticky === 'boolean' && { topBar: { ...topBar, sticky: topBar.sticky ? 'tall' : 'never' } }),
  };
}

/** A saved share held between `min` and `max`; `null` stays the default. */
const withinShare = (share: number | null, min: number, max: number): number | null =>
  share === null || !Number.isFinite(share) ? null : Math.min(max, Math.max(min, share));

/** The strings of a stored list, each once; anything but a list reads as empty. */
const uniqueStrings = (stored: unknown): string[] =>
  Array.isArray(stored) ? [...new Set(stored.filter((item) => typeof item === 'string'))] : [];

/**
 * Keeps each stored field whose type matches its default and fills the rest from {@link DEFAULT_SETTINGS}, so a
 * hand-edited backup or a broken sync value never reaches a reader. Maps theme values saved by older versions, such
 * as `modern`, to today's ids.
 */
function withDefaults(stored: unknown): Settings {
  const current = isPlainObject(stored) ? withRenamedSettings(stored) : stored;
  const settings = withTypeOf(DEFAULT_SETTINGS, current) as Settings;
  return {
    ...settings,
    ratingDisplay: RATING_DISPLAYS.includes(settings.ratingDisplay)
      ? settings.ratingDisplay
      : DEFAULT_SETTINGS.ratingDisplay,
    profileSectionOrder: uniqueStrings(isPlainObject(current) ? current.profileSectionOrder : null),
    profileCardVariant: CARD_VARIANTS.includes(settings.profileCardVariant)
      ? settings.profileCardVariant
      : DEFAULT_SETTINGS.profileCardVariant,
    ratingGraphView: GRAPH_VIEWS.includes(settings.ratingGraphView)
      ? settings.ratingGraphView
      : DEFAULT_SETTINGS.ratingGraphView,
    activityLook: ACTIVITY_LOOKS.includes(settings.activityLook)
      ? settings.activityLook
      : DEFAULT_SETTINGS.activityLook,
    activityColour: ACTIVITY_COLORS.includes(settings.activityColour)
      ? settings.activityColour
      : DEFAULT_SETTINGS.activityColour,
    theme: normalizeThemeId(settings.theme),
    lightTheme: normalizeAutoChoice(settings.lightTheme, 'light'),
    darkTheme: normalizeAutoChoice(settings.darkTheme, 'dark'),
    topBar: normalizeTopBar(settings.topBar),
    asideBlocks: settings.asideBlocks === 'all' ? 'all' : 'focused',
    favouriteIcon: settings.favouriteIcon === 'bookmark' ? 'bookmark' : 'star',
    contestsLayout: CONTESTS_LAYOUTS.includes(settings.contestsLayout) ? settings.contestsLayout : 'lineup',
    friendsView: settings.friendsView === 'list' ? 'list' : 'grid',
    friendsGroup: FRIENDS_GROUPS.includes(settings.friendsGroup) ? settings.friendsGroup : 'none',
    friendsSort: FRIENDS_SORTS.includes(settings.friendsSort) ? settings.friendsSort : 'site',
    problemId: PROBLEM_ID_FORMS.includes(settings.problemId) ? settings.problemId : DEFAULT_SETTINGS.problemId,
    readingWidth: settings.readingWidth === 'narrow' ? 'narrow' : 'comfortable',
    problemLayout: PROBLEM_LAYOUTS.includes(settings.problemLayout) ? settings.problemLayout : 'column',
    problemLastSplit: settings.problemLastSplit === 'bench' ? 'bench' : 'desk',
    problemDeskRatio: withinShare(settings.problemDeskRatio, 0.3, 0.7),
    problemBenchRatio: withinShare(settings.problemBenchRatio, 0.15, 0.6),
    problemSamplesRatio: withinShare(settings.problemSamplesRatio, 0.04, 0.85),
    usageCounts: settings.usageCounts === 'on' || settings.usageCounts === 'off' ? settings.usageCounts : 'unset',
    soundPack: hasSoundProfile(settings.soundPack) ? settings.soundPack : DEFAULT_SETTINGS.soundPack,
    soundVolume: Math.min(1, Math.max(0, settings.soundVolume)),
  };
}

/** The settings as this page last read or wrote them, or `null` before the first read; the change event keeps it current. */
let known: Settings | null = null;
/** Patches whose save has not finished, oldest first. */
let waitingPatches: Partial<Settings>[] = [];
/** What this page wrote and has seen no change event for yet. */
let unseenWrites: unknown[] = [];
/** The last read or save in the queue, or `null` while none runs. */
let lastTurn: Promise<void> | null = null;
let isReadQueued = false;
/** Listeners were told a patch that is not saved yet, so they must hear when it fails. */
let isToldAhead = false;
const savedListeners = new Set<(settings: Settings) => void>();

/** Equality of two JSON values. The browser may return the keys of an object in another order than they were saved. */
function isSameJson(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((item, i) => isSameJson(item, b[i]));
  if (!isPlainObject(a) || !isPlainObject(b)) return a === b;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => key in b && isSameJson(a[key], b[key]));
}

/** Runs the reads and saves of this page one after another, so a save never reads what an earlier one still changes. */
function inTurn<T>(step: () => Promise<T>): Promise<T> {
  const result = lastTurn ? lastTurn.then(step) : step();
  const finish = (): void => {
    if (lastTurn === turn) lastTurn = null;
  };
  const turn: Promise<void> = result.then(finish, finish);
  lastTurn = turn;
  return result;
}

/** `read` as the checked form of `given`, or `own` where `given` is missing or was no valid value, key by key. */
function validOrOwn(fallback: unknown, given: unknown, read: unknown, own: unknown): unknown {
  if (given === undefined) return own;
  // Empty object defaults are open maps, which the check has cleaned already.
  if (isPlainObject(fallback) && Object.keys(fallback).length > 0 && isPlainObject(read) && isPlainObject(own)) {
    if (!isPlainObject(given)) return own;
    return Object.fromEntries(
      Object.entries(own).map(([key, inner]) => [key, validOrOwn(fallback[key], given[key], read[key], inner)]),
    );
  }
  // The check puts the default where a value is wrong, so a default that nobody wrote means a wrong value.
  return isSameJson(read, fallback) && !isSameJson(given, fallback) ? own : read;
}

/**
 * The settings of a backup file that would change `saved`, ready for {@link saveSettings}. A value that is missing, has
 * the wrong type or is not known to this version changes nothing.
 */
export function settingsThatDiffer(file: Readonly<Record<string, unknown>>, saved: Settings): Partial<Settings> {
  const given = withThemesOfToday(file);
  const read = withDefaults(given);
  const changes = (Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]).flatMap((key): [string, unknown][] => {
    const value = validOrOwn(DEFAULT_SETTINGS[key], given[key], read[key], saved[key]);
    return isSameJson(value, saved[key]) ? [] : [[key, value]];
  });
  return Object.fromEntries(changes);
}

function withThemesOfToday(file: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const given: Record<string, unknown> = { ...file };
  for (const key of ['theme', 'lightTheme', 'darkTheme']) {
    const id = file[key];
    if (typeof id === 'string') given[key] = themeIdOfToday(id);
  }
  return given;
}

/** How many settings of a backup file this version can read, and how many it knows but has the wrong value for. */
export function countFileSettings(file: Readonly<Record<string, unknown>>): { readable: number; unreadable: number } {
  const given = withThemesOfToday(file);
  const read = withDefaults(given);
  const known = (Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]).filter((key) => given[key] !== undefined);
  const unreadable = known.filter((key) => {
    const fallback: unknown = DEFAULT_SETTINGS[key];
    // An older version wrote such a group with fewer parts, which is no fault.
    if (isPlainObject(fallback)) return !isPlainObject(given[key]);
    return isSameJson(read[key], fallback) && !isSameJson(given[key], fallback);
  }).length;
  return { readable: known.length - unreadable, unreadable };
}

async function readStored(): Promise<unknown> {
  return (await browser.storage.sync.get<{ settings?: unknown }>(SETTINGS_KEY))[SETTINGS_KEY];
}

/** Whether a setting was ever saved, in this browser or in another one that Chrome sync copies to it. */
export const hasSavedSettings = async (): Promise<boolean> => (await readStored()) !== undefined;

/** The newest settings of this page: the known ones with every patch that still waits laid over them. */
const newestSettings = (): Settings =>
  structuredClone(known && !waitingPatches.length ? known : withDefaults(Object.assign({}, known, ...waitingPatches)));

function tellSavedListeners(): void {
  isToldAhead = waitingPatches.length > 0;
  const settings = newestSettings();
  for (const listener of [...savedListeners]) {
    try {
      listener(structuredClone(settings));
    } catch (error) {
      logError('settings-listener', error);
    }
  }
}

function readAgainAndTell(): void {
  if (isReadQueued) return;
  isReadQueued = true;
  inTurn(async () => {
    isReadQueued = false;
    known = withDefaults(await readStored());
    tellSavedListeners();
  }).catch((error: unknown) => {
    logError('settings-read', error);
  });
}

const followStoredSettings = (changes: Record<string, { newValue?: unknown }>, area: string): void => {
  const change = changes[SETTINGS_KEY];
  if (area !== 'sync' || !change) return;
  const next = withDefaults(change.newValue);
  const own = unseenWrites.findIndex((written) => isSameJson(written, change.newValue));
  if (own !== -1) unseenWrites.splice(own, 1);
  if (own === -1 && !unseenWrites.length && !lastTurn) known = next;
  // Beside a save of this page, the event may be older than what the page shows. Only a new read tells.
  else if (!known || !isSameJson(next, newestSettings())) {
    readAgainAndTell();
    return;
  }
  tellSavedListeners();
};

function followStorage(): void {
  // An open page from before an update goes on with the settings that it knows.
  if (isExtensionGone()) return;
  if (browser.storage.onChanged.hasListener(followStoredSettings)) return;
  // Also after a test browser was reset, where nothing from before may stay.
  known = null;
  waitingPatches = [];
  unseenWrites = [];
  lastTurn = null;
  isReadQueued = false;
  isToldAhead = false;
  savedListeners.clear();
  browser.storage.onChanged.addListener(followStoredSettings);
}

/** What a page works with, made from the saved settings; the same settings unless a page sets another view. */
let settingsView = (saved: Settings): Settings => saved;
const viewListeners = new Set<(settings: Settings) => void>();

/** Sets how this page sees the settings, for a rule that overrides one for a while. What is saved stays as it is. */
export function setSettingsView(view: (saved: Settings) => Settings): void {
  settingsView = view;
}

/** Tells every {@link onSettingsChanged} listener of this page that the view gives other settings now. */
export function redrawForSettingsView(): void {
  void getSettings().then((settings) => {
    for (const listener of viewListeners) listener(structuredClone(settings));
  });
}

/** What the remote flags switch off, read once and kept current. Empty until it was read. */
let switchedOff: ReadonlySet<string> = new Set();
let readSwitchedOff: Promise<void> | null = null;
const keepSwitchedOffCurrent = (changes: Record<string, unknown>, area: string): void => {
  if (area === 'local' && FLAGS_KEY in changes) readSwitchedOff = loadSwitchedOff();
};

async function loadSwitchedOff(): Promise<void> {
  switchedOff = (await readAvailability()).off;
}

/** What the remote flags switch off, without a wait: right once {@link getSettings} has answered on this page. */
export const switchedOffParts = (): ReadonlySet<string> => switchedOff;

/** Waits until {@link switchedOff} is known. A build without a flags address has none and reads nothing. */
async function knowSwitchedOff(): Promise<void> {
  if (!flagsAddress() || isExtensionGone()) return;
  if (!readSwitchedOff || !browser.storage.onChanged.hasListener(keepSwitchedOffCurrent)) {
    browser.storage.onChanged.addListener(keepSwitchedOffCurrent);
    readSwitchedOff = loadSwitchedOff();
  }
  await readSwitchedOff;
}

/**
 * The saved settings with what a remote flag switches off: a switch reads as off, and the look as Classic. Only
 * readers of {@link getSettings} see it, so nothing saves it.
 */
function withoutSwitchedOff(saved: Settings): Settings {
  if (switchedOff.size === 0) return saved;
  const off = Object.entries(saved)
    .filter(([key, value]) => typeof value === 'boolean' && switchedOff.has(settingFlag(key)))
    .map(([key]) => [key, false]);
  return {
    ...saved,
    ...(Object.fromEntries(off) as Partial<Settings>),
    ...(switchedOff.has(SKIN_FLAG) ? { theme: 'classic' } : {}),
  };
}

/**
 * The settings this page works with: the saved ones without what a remote flag switched off, through the page's view,
 * see {@link setSettingsView}.
 */
export function getSettings(): Promise<Settings> {
  const read = (): Promise<Settings> => readSettings((saved) => settingsView(withoutSwitchedOff(saved)));
  if (!flagsAddress()) return read();
  // Both start now, so the flags cost no second wait. The answer is read last: a change saved during the wait must
  // not be undone by a caller that gets the older settings after its change listener got the new ones.
  return Promise.all([getSavedSettings(), knowSwitchedOff()]).then(read);
}

/** Reads the settings as saved, for a control or a backup, filling every missing field from {@link DEFAULT_SETTINGS}. */
export function getSavedSettings(): Promise<Settings> {
  return readSettings((saved) => saved);
}

async function readSettings(view: (saved: Settings) => Settings): Promise<Settings> {
  followStorage();
  if (!known) {
    await inTurn(async () => {
      known ??= withDefaults(await readStored());
    });
  }
  return view(newestSettings());
}

/**
 * Merges `patch` into the saved settings, saves the checked result and returns it, with the later patches of this page
 * that still wait. Keys of `patch` this version does not know drop. Every other stored key stays as it was, because a
 * browser on a newer version may have saved a value that this version does not know.
 * Saves of one page run one after another. {@link getSettings} and the listeners see `patch` from this call on.
 */
export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  followStorage();
  const waiting = structuredClone(patch);
  waitingPatches.push(waiting);
  const stopWaiting = (): void => {
    waitingPatches = waitingPatches.filter((other) => other !== waiting);
  };
  try {
    await inTurn(async () => {
      const saved = await readStored();
      const stored = isPlainObject(saved) ? withRenamedSettings(saved) : {};
      known ??= withDefaults(stored);
      const next = withDefaults({ ...stored, ...waiting });
      const checked = withKeysThisVersionDoesNotKnow(DEFAULT_SETTINGS, next, stored) as Record<string, unknown>;
      // A look a newer version added reads as the default here. Only what the person chose now may replace it.
      const untouched = Object.entries(stored).filter(
        ([key, value]) => !(key in waiting) && typeof value === typeof checked[key] && value !== null,
      );
      const written = { ...checked, ...Object.fromEntries(untouched) };
      // The browser sends no change event for a write that changes nothing.
      if (!isSameJson(written, saved)) unseenWrites.push(written);
      try {
        await browser.storage.sync.set({ [SETTINGS_KEY]: written });
      } catch (error) {
        unseenWrites = unseenWrites.filter((other) => other !== written);
        throw error;
      }
      known = next;
      stopWaiting();
    });
  } catch (error) {
    stopWaiting();
    if (isToldAhead && known) tellSavedListeners();
    throw error;
  }
  return newestSettings();
}

/**
 * Calls `listener` with the settings this page works with whenever they change, in any tab. Returns a function that
 * stops it.
 */
export function onSettingsChanged(listener: (settings: Settings) => void): () => void {
  void knowSwitchedOff();
  const stop = onSavedSettingsChanged((saved) => {
    listener(settingsView(withoutSwitchedOff(saved)));
  });
  viewListeners.add(listener);
  return () => {
    stop();
    viewListeners.delete(listener);
  };
}

/**
 * Like {@link onSettingsChanged}, with the settings as saved. A listener never gets a state older than what this page
 * saved or still saves, so a control may show a choice at once and follow the changes too.
 */
export function onSavedSettingsChanged(listener: (settings: Settings) => void): () => void {
  followStorage();
  const tell = (settings: Settings): void => {
    listener(settings);
  };
  savedListeners.add(tell);
  return () => {
    savedListeners.delete(tell);
  };
}
