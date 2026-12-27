import type { GroupSection } from '@/platforms/codeforces/ratings/organizations';
import { PRACTICE_ICON } from '@/platforms/codeforces/ui/bar-parts';

import type { PaletteItem } from './palette-list';
import { GEAR_ICON, kindInfo, type SearchKind } from './search-kinds';

type Icon = readonly string[];

const EYE: Icon = [
  'M2.5 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z',
  'M12 14.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z',
];
const EYE_OFF: Icon = [
  'M4 4l16 16',
  'M9.500 5.900A9.500 9.500 0 0 1 12 5.500c6 0 9.500 6.500 9.500 6.500a16 16 0 0 1-3 3.700',
  'M6 7.500A15 15 0 0 0 2.500 12S6 18.500 12 18.500a9.300 9.300 0 0 0 4-.9',
];
const TAG: Icon = ['M4 4h7.500l8.500 8.500-7.500 7.500L4 11.500z', 'M8 8h.01'];
const CLOCK: Icon = ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 7.500V12l3 2'];
const TIMER: Icon = ['M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16z', 'M12 9v4l2 2', 'M9.500 2.500h5'];
const COLUMNS: Icon = ['M4 5h16v14H4z', 'M12 5v14'];
const ROWS: Icon = ['M4 5h16v4H4z', 'M4 11h16v4H4z', 'M4 17.500h16'];
const GRID: Icon = [
  'M4 4h6.500v6.500H4z',
  'M13.500 4H20v6.500h-6.500z',
  'M4 13.500h6.500V20H4z',
  'M13.500 13.500H20V20h-6.500z',
];
const CHART: Icon = ['M4 4v16h16', 'm7.500 14 3.500-4 3 2.500L19 7'];
const BARS: Icon = ['M5 20v-6', 'M12 20V5', 'M19 20v-9'];
const SOUND: Icon = [
  'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z',
  'M15.500 9a4 4 0 0 1 0 6',
  'M18 6.500a8 8 0 0 1 0 11',
];
const BELL: Icon = ['M6 9a6 6 0 0 1 12 0c0 6 2.500 8 2.500 8h-17S6 15 6 9', 'M10 20.500a2.200 2.200 0 0 0 4 0'];
const STAR: Icon = [
  'm12 3.500 2.600 5.400 5.900.8-4.300 4.100 1 5.900L12 16.900l-5.200 2.800 1-5.900-4.300-4.100 5.900-.8z',
];
const PALETTE: Icon = [
  'M12 3a9 9 0 1 0 0 18c1.500 0 2-1 2-2 0-1.500-1-1.500-1-2.700 0-1 .8-1.800 2-1.800h2a4 4 0 0 0 4-4C21 6 17 3 12 3z',
  'M7.500 11.500h.01',
  'M10 7.500h.01',
  'M14.500 7.500h.01',
];
const MOON: Icon = ['M20 14.500A8.500 8.500 0 0 1 9.500 4a8.500 8.500 0 1 0 10.500 10.500z'];
const SUN: Icon = [
  'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  'M12 2.500v2',
  'M12 19.500v2',
  'M2.500 12h2',
  'M19.500 12h2',
  'm5.300 5.300 1.400 1.400',
  'm17.300 17.300 1.400 1.400',
  'm5.300 18.700 1.400-1.400',
  'm17.300 6.700 1.400-1.400',
];
const FOCUS: Icon = ['M4 9V4h5', 'M15 4h5v5', 'M20 15v5h-5', 'M9 20H4v-5', 'M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z'];
const SCREEN: Icon = ['M4 9V4h5', 'M15 4h5v5', 'M20 15v5h-5', 'M9 20H4v-5'];
const CODE: Icon = ['m8 7-5 5 5 5', 'm16 7 5 5-5 5'];
const SEND: Icon = ['M20.500 3.500 10 14', 'M20.500 3.500 14 20.500 10 14l-6.500-4z'];
const PLAY: Icon = ['M7 4.500v15l12-7.500z'];
const KEYBOARD: Icon = ['M3 6.500h18v11H3z', 'M7 10h.01', 'M11 10h.01', 'M15 10h.01', 'M8 14h8'];
const USERS: Icon = [
  'M9 11.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7z',
  'M2.500 19.500a6.500 6.500 0 0 1 13 0',
  'M16 5a3.500 3.500 0 0 1 0 6.500',
  'M18 14.500a6.500 6.500 0 0 1 3.500 5',
];
const USER: Icon = kindInfo('people').icon;
const TROPHY: Icon = kindInfo('contests').icon;
const PIN: Icon = kindInfo('places').icon;
const ORGANIZATION: Icon = kindInfo('organizations').icon;
const SCHOOL: Icon = [
  'M12 4 2.500 9 12 14l9.500-5z',
  'M6.500 11.500V16c1.500 1.700 3.300 2.500 5.500 2.500s4-.8 5.500-2.500v-4.500',
  'M21.500 9v6',
];
/** A second cap behind the first. */
const SCHOOLS: Icon = [
  'M12 8 2.500 12.500 12 17l9.500-4.500z',
  'M6.500 14.500V18c1.500 1.500 3.300 2.200 5.500 2.200s4-.7 5.500-2.200v-3.500',
  'm4.500 7 7.500-3.500L19.500 7',
];
const COMPANIES: Icon = [
  'M8.500 20.500v-17h7v17',
  'M8.500 9.500h-5v11',
  'M15.500 12.500h5v8',
  'M2 20.500h20',
  'M12 7.500h.01',
  'M12 11.500h.01',
  'M12 15.500h.01',
];
const GROUP_ICONS: Readonly<Record<GroupSection, Icon>> = {
  universities: SCHOOLS,
  schools: SCHOOLS,
  companies: COMPANIES,
};
const NOTE: Icon = kindInfo('notes').icon;
const IMAGE: Icon = ['M4 5h16v14H4z', 'm4 16 4.500-4.500 4 4L16 12l4 4', 'M15 9h.01'];
const LINK: Icon = [
  'M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.700-5.700L12 7',
  'M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.700 5.700L12 17',
];
const CHECK_LIST: Icon = [
  'm4 6.500 1.500 1.500L8 5.500',
  'm4 13.500 1.500 1.500L8 12.500',
  'M11.500 7H20',
  'M11.500 14H20',
  'M11.500 19.500H16',
];
const HOURGLASS: Icon = ['M6 3.500h12', 'M6 20.500h12', 'M7.500 3.500c0 5 9 6 9 17', 'M16.500 3.500c0 5-9 6-9 17'];
const FLAME: Icon = [
  'M12 21a6.500 6.500 0 0 0 6.500-6.500c0-4.500-4-5.500-4-10.500-4 1.500-5 5-4.500 7.500-1.500-.5-2-2-2-3C6.500 10 5.500 12 5.500 14.500A6.500 6.500 0 0 0 12 21z',
];
const WIDTH: Icon = ['M4 4v16', 'M20 4v16', 'M7 12h10', 'm9 10-2 2 2 2', 'm15 10 2 2-2 2'];
const SIDEBAR: Icon = ['M4 5h16v14H4z', 'M14.500 5v14'];
const BAR: Icon = ['M4 5h16v14H4z', 'M4 9.500h16'];
const DICE: Icon = ['M5 5h14v14H5z', 'M9 9h.01', 'M15 15h.01', 'M12 12h.01'];
const PAUSE: Icon = ['M8 5v14', 'M16 5v14'];
const BROOM: Icon = ['M5 7h14', 'M9 7V4.500h6V7', 'M7 7l1 13h8l1-13', 'M10.500 10.500v6', 'M13.500 10.500v6'];
const HOME: Icon = ['m3.500 11 8.500-7 8.500 7', 'M6 9.500V20h12V9.500'];
const HELP: Icon = [
  'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  'M9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.7.300-1 .8-1 1.700',
  'M12 16.500h.01',
];
const CALENDAR: Icon = ['M4 6h16v14H4z', 'M4 10.500h16', 'M8.500 3.500V7', 'M15.500 3.500V7'];
const CHAT: Icon = ['M4 5h16v11h-8l-4.500 4V16H4z'];
const BOOK: Icon = [
  'M12 6.500C10 5 7 4.500 4 5v13.500c3-.5 6 0 8 1.500 2-1.500 5-2 8-1.500V5c-3-.5-6 0-8 1.500z',
  'M12 6.500V20',
];
const LOCK: Icon = ['M5.500 11h13v9h-13z', 'M8.500 11V8a3.500 3.500 0 0 1 7 0v3'];
const COPY: Icon = ['M8.500 8.500H20V20H8.500z', 'M15.500 8.500V4H4v11.500h4.500'];
const NEXT: Icon = ['M5 12h14', 'm13 6 6 6-6 6'];
const PREVIOUS: Icon = ['M19 12H5', 'm11 6-6 6 6 6'];
const BUG: Icon = ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'm9 9 6 6', 'm15 9-6 6'];
const BOX_TAKEN_AWAY: Icon = [
  'M4 8.500V5h3.500',
  'M10.500 5h3',
  'M16.500 5H20v3.500',
  'M20 11v2',
  'M20 15.500V19h-3.500',
  'M13.500 19h-3',
  'M7.500 19H4v-3.500',
  'M4 13v-2',
];
const SHIELD_WITH_ARROW_UP: Icon = [
  'M12 3l7.500 2.500V11c0 5-3.200 8.300-7.500 10-4.300-1.700-7.500-5-7.500-10V5.500z',
  'm8.500 13 3.500-3.500 3.500 3.500',
];
const TICK_IN_RING: Icon = ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'm8 12.500 2.800 2.800L16 9.500'];
const SEARCH: Icon = ['M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z', 'm20 20-4-4'];

const SETTING_ICONS: Readonly<Record<string, Icon>> = {
  ratingDisplay: BARS,
  solveChance: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'm8.500 15.500 7-7', 'M9 9h.01', 'M15 15h.01'],
  hideTags: TAG,
  revealAfterSolve: EYE,
  readingWidth: WIDTH,
  problemLayout: COLUMNS,
  favouriteIcon: STAR,
  zenMode: FOCUS,
  inlineSubmit: SEND,
  editorColors: CODE,
  commentEditor: CHAT,
  ...(import.meta.env.OC_EDITOR_SUBMIT && { editorSubmit: CODE }),
  quickLinks: LINK,
  practiceTimer: TIMER,
  notes: NOTE,
  samplesBeforeSubmit: PLAY,
  solutionsBox: CHECK_LIST,
  practicePage: PRACTICE_ICON,
  practiceStrip: CALENDAR,
  practiceLeftOpen: HOURGLASS,
  practiceFacts: CLOCK,
  profilePanel: BARS,
  nativeRatingGraph: CHART,
  palette: SEARCH,
  singleKeyShortcuts: KEYBOARD,
  peopleSearch: USERS,
  hoverCards: IMAGE,
  userCards: USER,
  friendMarks: STAR,
  standingsCard: TROPHY,
  contestTimeLine: HOURGLASS,
  hideRatingsInVirtual: EYE_OFF,
  showMyRankInContest: BARS,
  debrief: CHECK_LIST,
  contestRatings: BARS,
  contestSolveCounts: USERS,
  problemRowColours: ROWS,
  liveVerdict: FLAME,
  cleanMode: BOX_TAKEN_AWAY,
  homeSeenLine: HOME,
  writerPhotos: IMAGE,
  friendsPictures: IMAGE,
  placePictures: PIN,
  organizationCard: ORGANIZATION,
  vividColors: PALETTE,
  contestsLayout: GRID,
  friendsView: USERS,
  friendsGroup: USERS,
  friendsSort: ROWS,
  problemId: TAG,
  tableColumns: COLUMNS,
  asideBlocks: SIDEBAR,
  verdictNotifications: BELL,
  verdictInTabTitle: BAR,
  toolbarBadge: BELL,
  verdictAnimation: TICK_IN_RING,
  rankUpMoment: SHIELD_WITH_ARROW_UP,
  soundEnabled: SOUND,
  soundVolume: SOUND,
  soundPack: SOUND,
  usageCounts: CHART,
  topBar: BAR,
  profileCardVariant: USER,
  activityLook: CALENDAR,
  activityColour: PALETTE,
};

const TITLE_ICONS: Readonly<Record<string, Icon>> = {
  'Theme\u2026': PALETTE,
  'Dark themes\u2026': MOON,
  'Light themes\u2026': SUN,
  'Customize Overclock': GEAR_ICON,
  'Open Customize Overclock': GEAR_ICON,
  'Customize tabs': BAR,
  Notes: NOTE,
  'My practice': PRACTICE_ICON,
  'Toggle full screen': SCREEN,
  'Upsolve queue': HOURGLASS,
  'People from my organization': USERS,
  'Clear Overclock cache': BROOM,
  'My profile': USER,
  'My submissions': CHECK_LIST,
  Problemset: CODE,
  Contests: TROPHY,
  Friends: USERS,
  Gym: ['M4 9.500v5', 'M7 7v10', 'M17 7v10', 'M20 9.500v5', 'M7 12h10'],
  Rating: BARS,
  Submit: SEND,
  Status: CLOCK,
  Standings: BARS,
  'Friends standings': USERS,
  'Custom test': PLAY,
  Groups: USERS,
  Top: FLAME,
  API: CODE,
  Favourites: STAR,
  Talks: CHAT,
  'My blog': BOOK,
  'Write a blog entry': NOTE,
  'My comments': CHAT,
  'My contests': TROPHY,
  Home: HOME,
  Catalog: BOOK,
  Edu: SCHOOL,
  Calendar: CALENDAR,
  Help: HELP,
  'Codeforces account settings': LOCK,
  'Write and submit': SEND,
  'Run samples': PLAY,
  'Next problem': NEXT,
  'Previous problem': PREVIOUS,
  Editorial: BOOK,
  'Last failed test': BUG,
  'All accepted solutions': CHECK_LIST,
  'Start a virtual contest': PLAY,
  'Save this problem': STAR,
  'Remove from favourites': STAR,
};

const ICONS_BY_START: readonly (readonly [start: string, icon: Icon])[] = [
  ['Theme: ', PALETTE],
  ['Random ', DICE],
  ['Pause ', PAUSE],
  ['Copy ', COPY],
  ['Topic: ', TAG],
];

const KIND_ICONS: Readonly<Record<string, Icon>> = {
  Problem: CODE,
  Recent: CLOCK,
  Contest: TROPHY,
  Virtual: TROPHY,
  'Next contest': TROPHY,
  'Running now': TROPHY,
  Organization: ORGANIZATION,
  Country: PIN,
  City: PIN,
  Note: NOTE,
  Setting: GEAR_ICON,
  Search: SEARCH,
  Filter: TAG,
  Topic: TAG,
  Profile: USER,
  'People search': USERS,
};

/** The kind that gives a row its colour outside a search, where the rows are grouped by what they are for. */
const COLOUR_OF_KIND: Readonly<Record<string, SearchKind>> = {
  Problem: 'problems',
  Recent: 'problems',
  'This problem': 'problems',
  Contest: 'contests',
  Virtual: 'contests',
  'Next contest': 'contests',
  'Running now': 'contests',
  Organization: 'organizations',
  Profile: 'people',
  Setting: 'settings',
  Command: 'settings',
  'Go to': 'pages',
};

export const colourOf = (item: PaletteItem): SearchKind | null =>
  item.of ?? (item.isChoice ? 'settings' : COLOUR_OF_KIND[item.kind]) ?? null;

const NEUTRAL: Icon = NEXT;

/** Every setting whose row has an icon of its own; `row-icons.test.ts` compares it with the rows. */
export const hasSettingIcon = (key: string): boolean => settingIcon(key) !== undefined;

const settingIcon = (key: string): Icon | undefined => SETTING_ICONS[key.replace(/^soundGroups\..*/, 'soundEnabled')];

/** The icon of a row that has no picture, letter or flag. */
export function iconOfRow(item: PaletteItem): Icon {
  if (item.members) return GROUP_ICONS[item.members.section];
  const title = item.name && TITLE_ICONS[item.name] ? item.name : item.title;
  return (
    TITLE_ICONS[title] ??
    (item.setting ? settingIcon(item.setting) : undefined) ??
    ICONS_BY_START.find(([start]) => item.title.startsWith(start))?.[1] ??
    KIND_ICONS[item.kind] ??
    NEUTRAL
  );
}
