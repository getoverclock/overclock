import { featureFlag } from '@/core/availability/remote-flags';
import { el } from '@/core/dom/create-element';
import { shortcutLabel } from '@/core/dom/keyboard';
import { byUser, onUserToggle } from '@/core/dom/user-gesture';
import type { SoundGroup } from '@/core/sound/moments';
import { SOUND_PROFILE_IDS, soundProfile } from '@/core/sound/profiles';
import { CLIP_ROLES, type SoundRole } from '@/core/sound/roles';
import { playSound, previewRole, previewSound, setSoundPreferences } from '@/core/sound/sound-player';
import { pictureRows } from '@/platforms/codeforces/pictures/pack-control';
import { areSingleKeysOn } from '@/platforms/codeforces/shortcut-keys';
import {
  DEFAULT_SETTINGS,
  type ProblemIdForm,
  type RatingDisplay,
  saveSettings,
  type Settings,
} from '@/settings/settings';
import { soundPreferencesFrom } from '@/settings/sound-settings';
import { count } from '@/telemetry/count';

import { type BackupHost, dataSection, storageSection } from './data-section';
import { EDITOR_SUBMIT_ROW, editorSubmitRows } from './editor-submit-rows';
import { isSettingOff } from './setting-features';
import { usageSection } from './usage-section';

type ToggleSetting = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings];
type Toggle = readonly [key: ToggleSetting, label: string, hint: string];
type RowText = readonly [label: string, hint: string];
type Options<T extends string> = readonly (readonly [value: T, text: string])[];

const ICON_PATHS = {
  check: 'M3.5 8.5l3 3 6-7',
  chevron: 'M4.5 6.5L8 10l3.5-3.5',
  plus: 'M8 3v10M3 8h10',
  play: 'M5 3.5l8 4.5-8 4.5v-9z',
} as const;

export const icon = (name: keyof typeof ICON_PATHS, extra = ''): string =>
  `<svg class="oc-icon ${extra}" viewBox="0 0 16 16" aria-hidden="true"><path d="${ICON_PATHS[name]}"/></svg>`;

export const SPOILERS_GROUP = 'Spoilers';
export const VERDICT_GROUP = 'Verdict alerts';

const RATING_ROW: RowText = [
  'Problem ratings',
  'Colour shows the level, not the number, your chance or the usual time. Hidden shows nothing.',
];
const RATING_DISPLAYS: Options<RatingDisplay> = [
  ['shown', 'Shown'],
  ['color', 'Colour'],
  ['hidden', 'Hidden'],
];
const SEARCH_KEY = shortcutLabel('Mod-k');

/** What each looser mode shows, for the question before it. */
const REVEAL_WORDS: Readonly<Record<RatingDisplay, string>> = {
  shown: 'Show every rating?',
  color: 'Show the colour of every rating?',
  hidden: '',
};

const NEEDS_NUMBERS = 'Needs ratings Shown: the chance would give the number away.';

const PRACTICE: readonly Toggle[] = [
  ['solveChance', 'My chance to solve', 'Your estimated chance beside each problem.'],
  ['hideTags', 'Hide problem tags', 'Topic tags stay hidden until you reveal them.'],
];

export const MORE_PRACTICE: Toggle = [
  'revealAfterSolve',
  'Show spoilers after solving',
  'Rating and tags show again on problems you solved.',
];

const READING_WIDTH_ROW: RowText = [
  'Reading width',
  'Narrow keeps the lines of statements and posts short. Not in Classic.',
];
const READING_WIDTHS: Options<Settings['readingWidth']> = [
  ['comfortable', 'Comfortable'],
  ['narrow', 'Narrow'],
];

const PROBLEM_LAYOUT_ROW: RowText = [
  'Problem layout',
  'Desk and Bench put the code beside the statement, under the samples or over the tests. Not in Classic.',
];
const PROBLEM_LAYOUTS: Options<Settings['problemLayout']> = [
  ['column', 'Column'],
  ['desk', 'Desk'],
  ['bench', 'Bench'],
];

const FAVOURITE_ICON_ROW: RowText = [
  'Save button icon',
  "On the Save button and on what you saved. Classic keeps Codeforces' own stars.",
];
const FAVOURITE_ICONS: Options<Settings['favouriteIcon']> = [
  ['star', 'Star'],
  ['bookmark', 'Bookmark'],
];

const CONTESTS_LAYOUT_ROW: RowText = [
  'Contests page layout',
  'Lineup is rows, Board is cards, Grid is every problem with your results. Not in Classic.',
];
const CONTESTS_LAYOUTS: Options<Settings['contestsLayout']> = [
  ['lineup', 'Lineup'],
  ['board', 'Board'],
  ['grid', 'Grid'],
  ['table', 'Table'],
];

const FRIENDS_VIEW_ROW: RowText = [
  'Friends page layout',
  'List adds the organization, the country and the last visit. Not in Classic.',
];
const FRIENDS_VIEWS: Options<Settings['friendsView']> = [
  ['grid', 'Grid'],
  ['list', 'List'],
];
const FRIENDS_GROUP_ROW: RowText = ['Friends page: group by', 'Each group stands in its own box. Not in Classic.'];
const FRIENDS_GROUPS: Options<Settings['friendsGroup']> = [
  ['none', 'None'],
  ['institute', 'Organization'],
  ['rank', 'Rank'],
  ['country', 'Country'],
];
const FRIENDS_SORT_ROW: RowText = ['Friends page: sort by', "Default is Codeforces' own order. Not in Classic."];
const FRIENDS_SORTS: Options<Settings['friendsSort']> = [
  ['site', 'Default'],
  ['rating', 'Rating'],
  ['handle', 'Handle'],
  ['name', 'Name'],
  ['seen', 'Seen'],
];

const TABLE_COLUMNS_ROW: RowText = [
  'Reset table columns',
  'Undoes what you chose with the Columns button above the tables. Not in Classic.',
];
const hasChosenColumns = ({ tableColumns }: Settings): boolean =>
  Object.values(tableColumns).some(({ order, hidden }) => order.length > 0 || hidden.length > 0);

const PROBLEM_ID_ROW: RowText = [
  'Problem ID style',
  'Tile puts the letter in a box. Plain is 2294A, as on Codeforces. Not in Classic.',
];
const PROBLEM_ID_FORMS: Options<ProblemIdForm> = [
  ['tile', 'Tile'],
  ['plain', 'Plain'],
];

const ASIDE_ROW: RowText = [
  'Shorter sidebar',
  'Each box shows only where it helps. Off shows all boxes except Find user. Not in Classic.',
];

const MORE_GROUPS: readonly (readonly [title: string, toggles: readonly Toggle[]])[] = [
  [
    'Problem page',
    [
      ['zenMode', 'Zen mode on problem pages', 'Only the statement and a slim submit strip. Z turns it on and off.'],
      ['inlineSubmit', 'Submit box under the statement', 'Paste code, pick a language, submit, and watch the verdict.'],
      [
        'editorColors',
        'Code colours in the editor',
        'Keywords, strings, numbers and comments, by the language you pick.',
      ],
      ['quickLinks', 'Status, rating and tags bar', 'It also has quick links. Save, Note and Zen stay when it is off.'],
      ['practiceTimer', 'Practice timer', 'Counts your time on a problem. Pauses when you leave, stops on Accepted.'],
      ['notes', 'Private notes', 'One note per problem, saved in this browser.'],
      [
        'samplesBeforeSubmit',
        'Run samples before submit',
        'With your kept tests, when the code changed. After a fail you can still submit.',
      ],
      ['solutionsBox', 'Solutions in the sidebar', 'Accepted code of top rated people, of friends and of you.'],
    ],
  ],
  [
    'Other pages',
    [
      [
        'practicePage',
        'My practice page',
        'Recent contests, problems and what you left open. Press g, then r to open it.',
      ],
      ['practiceStrip', 'My practice: last 4 weeks', 'One small square per day, filled on the days you practiced.'],
      [
        'practiceLeftOpen',
        'My practice: left open',
        'A column with problems you left open, your notes and your saved problems.',
      ],
      ['practiceFacts', 'My practice: tries and time', 'How often you tried each problem, and for how long.'],
      ['profilePanel', 'Extra charts on profiles', 'Solved by rating, contest strengths, upsolving and practice.'],
      [
        'nativeRatingGraph',
        "Use Codeforces' own graph",
        'The rating graph on profiles as Codeforces draws it. Click it, then zoom and drag. Classic always has it.',
      ],
      [
        'palette',
        `Search with ${SEARCH_KEY}`,
        'Finds problems, contests, people, pages and settings, and runs commands.',
      ],
      [
        'singleKeyShortcuts',
        'Single-key shortcuts',
        `Such as Z for Zen and F for full screen. Turn it off if you use Vimium; ${SEARCH_KEY} stays.`,
      ],
      [
        'peopleSearch',
        'Find people of my organization',
        `${SEARCH_KEY} then finds them by name. Once a week Overclock reads your profile and up to 30 rating pages of your organization, never during a contest. Turning it off deletes these people. Friends are found without it.`,
      ],
      [
        'rankUpMoment',
        'Celebrate a new rank',
        'Once, over the whole window, after a contest raised your rank. In Classic it opens only from the search.',
      ],
      ['hoverCards', 'Previews on links', 'Rest the pointer on a problem or contest link to see more.'],
      [
        'userCards',
        'Previews on handles',
        'Rest the pointer on a handle for rating, last seen and an add friend button.',
      ],
      ['friendMarks', 'Star beside friends', 'A gold star after the handle of each friend, on every page.'],
      ['standingsCard', 'My result above the standings', 'Your rank, your rating change and your friends.'],
      [
        'contestTimeLine',
        'Contest progress line',
        'A thin line at the top of the page: how much of the running contest is gone.',
      ],
      [
        'hideRatingsInVirtual',
        'Hide ratings in virtual contests',
        'While yours runs, on problems you have not solved. Your choice is back when it ends.',
      ],
      [
        'showMyRankInContest',
        'My rank during a contest',
        'From the standings you opened last. We suggest off: watching it adds pressure and solves no problem.',
      ],
      ['debrief', 'Contest debrief', 'After a contest: your result on each problem against what was expected.'],
      ['contestRatings', 'Ratings on contest pages', 'Beside each problem in the list of a contest.'],
      [
        'contestSolveCounts',
        'Solve counts on contest pages',
        'How many solved each problem during the contest, and what share of contestants.',
      ],
      [
        'problemRowColours',
        'Green and red problem rows',
        'In lists of problems: green is solved, red is tried and not solved. Not in Classic.',
      ],
      [
        'commentEditor',
        'New comment editor',
        'Tools, preview and kept texts when you write a comment. Not in Classic.',
      ],
      [
        'liveVerdict',
        'Verdict on every page',
        'After you submit, a small pill follows you across pages until the verdict.',
      ],
      [
        'cleanMode',
        'Hide replaced Codeforces boxes',
        'Submit, tags and last submissions, which Overclock replaces. Not in Classic.',
      ],
      [
        'homeSeenLine',
        'Mark new posts on home',
        'A line above the first post that was there on your last visit. Not in Classic.',
      ],
      [
        'writerPhotos',
        'Writer photos',
        'On the Contests page, asked from Codeforces about once a week. Off shows initials. Not in Classic.',
      ],
      [
        'friendsPictures',
        'Friend photos',
        'On the Friends page, loaded from Codeforces. Off shows the first letter. Not in Classic.',
      ],
      [
        'placePictures',
        'Photos of places',
        'On the Ratings page of a country or city, from Overclock itself. Off shows the flag. Not in Classic.',
      ],
      [
        'organizationCard',
        'Facts about organizations',
        'On its Ratings page: what it is known for, and who studied there. Not in Classic.',
      ],
    ],
  ],
  [
    'Display',
    [
      [
        'vividColors',
        'Richer colours',
        'For ranks, verdicts and the accent, on screens that can show Display P3. Not in Classic.',
      ],
    ],
  ],
];

/** The help of a switch while the single-key shortcuts are off, where the usual help names such a key. */
const HELP_WITHOUT_KEYS: Partial<Record<ToggleSetting, string>> = {
  zenMode: 'Only the statement and a slim submit strip.',
  practicePage: `Recent contests, problems and what you left open. Find it with ${SEARCH_KEY}.`,
};

const toggleHelp = ([key, , hint]: Toggle, settings: Settings): string =>
  areSingleKeysOn(settings) ? hint : (HELP_WITHOUT_KEYS[key] ?? hint);

const SWITCHED_OFF_HINT = 'Switched off for now while a problem is fixed';

const NOTIFICATION_ROW: RowText = [
  'Desktop notification',
  'When a verdict arrives and no Codeforces tab is in front. A click opens the submission.',
];

const VERDICT_SIGNALS: readonly Toggle[] = [
  ['verdictInTabTitle', 'Verdict in the browser tab', 'The tab title shows the running test, then the verdict.'],
  [
    'toolbarBadge',
    'Verdict on the Overclock icon',
    'In the browser toolbar: a mark while judging, then the short verdict.',
  ],
  [
    'verdictAnimation',
    'Glow when a verdict arrives',
    'On the submit box, the small pill and your status row, in the verdict colour.',
  ],
];

const SOUND_ROW: RowText = [
  'Sounds',
  'Short, quiet sounds for verdicts, contests, actions and moving around Codeforces.',
];

const SOUND_GROUPS: readonly (readonly [group: SoundGroup, label: string, hint: string])[] = [
  ['verdicts', 'Verdicts and sample runs', 'Submit sent, accepted, rejected, samples passed or failed.'],
  ['contest', 'Contest', '10 seconds before the start, the start, 5 and 1 minutes left, and the end.'],
  ['actions', 'Actions', 'Copy, switches, notes, the practice timer, friends, theme changes, export and import.'],
  ['navigation', 'Navigation', 'Tabs, pages, menus, filters, the statement preview and the search.'],
  ['hover', 'Hover over buttons', 'A very quiet tick when the mouse moves onto a main button.'],
  ['voice', 'Voice', 'A short mumble for verdict messages, in profiles that have a voice.'],
  ['ambience', 'Background hum', 'A faint, steady hum while the tab is open, in profiles that have one.'],
];

/** The preview buttons, one per kind of sound, in plain words. */
const ROLE_LABELS: Readonly<Record<Exclude<SoundRole, 'ambience'>, string>> = {
  tick: 'Tick',
  tap: 'Tap',
  'toggle-on': 'Switch on',
  'toggle-off': 'Switch off',
  open: 'Open',
  close: 'Close',
  'page-turn': 'Page turn',
  confirm: 'Confirm',
  send: 'Send',
  progress: 'Test passed',
  alert: 'Alert',
  error: 'Error',
  'success-small': 'Samples passed',
  'failure-small': 'Samples failed',
  'success-big': 'Accepted',
  'failure-big': 'Rejected',
  start: 'Contest start',
  end: 'Contest end',
  speak: 'Voice',
};

/** One row of the settings as data, for the command palette. */
export interface SettingRow {
  /** The setting, or `soundGroups.<group>` for one sound group. */
  readonly key: string;
  readonly label: string;
  readonly hint: string;
  readonly section: string;
  /** What the control shows now; absent where the row alone can tell, such as one that needs a permission. */
  readonly state?: string;
  /** For a switch: what to save to turn it over. Absent where the change must happen in the row itself. */
  readonly turnedOver?: Partial<Settings> | undefined;
  /** For a row of choices: every value with its name, for the list of the command palette. */
  readonly options?: Options<string>;
}

/** Every setting the sections below draw for `settings`, in their order; `setting-commands.test.ts` compares the two. */
export function settingRows(settings: Settings, switchedOff: ReadonlySet<string> = new Set()): readonly SettingRow[] {
  const row = (section: string, key: string, [label, hint]: RowText, state?: string): SettingRow => ({
    key,
    label,
    hint,
    section,
    ...(state === undefined ? {} : { state }),
  });
  const optionRow = <T extends string>(
    section: string,
    key: keyof Settings,
    text: RowText,
    options: Options<T>,
    value: T,
  ): SettingRow =>
    isSettingOff(switchedOff, key)
      ? row(section, key, [text[0], SWITCHED_OFF_HINT], 'off')
      : { ...row(section, key, text, options.find(([option]) => option === value)?.[1].toLowerCase()), options };
  const switchOf = (
    section: string,
    key: string,
    text: RowText,
    on: boolean,
    turnedOver: Partial<Settings>,
  ): SettingRow =>
    isSettingOff(switchedOff, key)
      ? row(section, key, [text[0], SWITCHED_OFF_HINT], 'off')
      : { ...row(section, key, text, on ? 'on' : 'off'), turnedOver };
  const toggle =
    (section: string) =>
    (item: Toggle): SettingRow => {
      const [key, label] = item;
      return switchOf(section, key, [label, toggleHelp(item, settings)], settings[key], { [key]: !settings[key] });
    };
  const {
    ratingDisplay,
    readingWidth,
    problemLayout,
    favouriteIcon,
    contestsLayout,
    problemId,
    asideBlocks,
    soundEnabled,
    soundGroups,
  } = settings;
  const focused = asideBlocks === 'focused';
  return [
    optionRow(SPOILERS_GROUP, 'ratingDisplay', RATING_ROW, RATING_DISPLAYS, ratingDisplay),
    ...[...PRACTICE, MORE_PRACTICE]
      .map(toggle(SPOILERS_GROUP))
      .map((item) =>
        item.key === 'solveChance' && ratingDisplay !== 'shown'
          ? { ...item, hint: NEEDS_NUMBERS, turnedOver: undefined }
          : item,
      ),
    ...MORE_GROUPS.flatMap(([title, toggles]) => [
      ...(title === 'Problem page'
        ? [
            optionRow(title, 'readingWidth', READING_WIDTH_ROW, READING_WIDTHS, readingWidth),
            optionRow(title, 'problemLayout', PROBLEM_LAYOUT_ROW, PROBLEM_LAYOUTS, problemLayout),
            optionRow(title, 'favouriteIcon', FAVOURITE_ICON_ROW, FAVOURITE_ICONS, favouriteIcon),
          ]
        : []),
      ...toggles.map(toggle(title)),
      ...(import.meta.env.OC_EDITOR_SUBMIT && title === 'Problem page' && !switchedOff.has(featureFlag('editor-submit'))
        ? [row(title, EDITOR_SUBMIT_ROW.key, [EDITOR_SUBMIT_ROW.label, EDITOR_SUBMIT_ROW.hint])]
        : []),
      ...(title === 'Other pages'
        ? [
            optionRow(title, 'contestsLayout', CONTESTS_LAYOUT_ROW, CONTESTS_LAYOUTS, contestsLayout),
            optionRow(title, 'friendsView', FRIENDS_VIEW_ROW, FRIENDS_VIEWS, settings.friendsView),
            optionRow(title, 'friendsGroup', FRIENDS_GROUP_ROW, FRIENDS_GROUPS, settings.friendsGroup),
            optionRow(title, 'friendsSort', FRIENDS_SORT_ROW, FRIENDS_SORTS, settings.friendsSort),
            optionRow(title, 'problemId', PROBLEM_ID_ROW, PROBLEM_ID_FORMS, problemId),
            row(title, 'tableColumns', TABLE_COLUMNS_ROW, hasChosenColumns(settings) ? 'changed' : 'normal'),
            switchOf(title, 'asideBlocks', ASIDE_ROW, focused, { asideBlocks: focused ? 'all' : 'focused' }),
          ]
        : []),
    ]),
    isSettingOff(switchedOff, 'verdictNotifications')
      ? row(VERDICT_GROUP, 'verdictNotifications', [NOTIFICATION_ROW[0], SWITCHED_OFF_HINT], 'off')
      : row(VERDICT_GROUP, 'verdictNotifications', NOTIFICATION_ROW),
    ...VERDICT_SIGNALS.map(toggle(VERDICT_GROUP)),
    switchOf('Sound', 'soundEnabled', SOUND_ROW, soundEnabled, { soundEnabled: !soundEnabled }),
    ...(soundEnabled && !isSettingOff(switchedOff, 'soundEnabled')
      ? [
          row('Sound', 'soundVolume', ['Volume', ''], `${String(Math.round(settings.soundVolume * 100))}%`),
          ...SOUND_GROUPS.map(([group, label, hint]) =>
            switchOf('Sound', `soundGroups.${group}`, [label, hint], soundGroups[group], {
              soundGroups: { ...soundGroups, [group]: !soundGroups[group] },
            }),
          ),
        ]
      : []),
    row('Usage counts', 'usageCounts', ['Send anonymous usage counts', '']),
  ];
}

/** A row with a title and a line of help, which holds no control of its own. */
function headingRow(title: string, hint: string): HTMLElement {
  const row = document.createElement('div');
  row.className = 'oc-settings__row oc-settings__row--data';
  row.innerHTML = '<span><span class="oc-settings__text"></span><small></small></span>';
  const [text, small] = [row.querySelector('.oc-settings__text'), row.querySelector('small')];
  if (text) text.textContent = title;
  if (small) small.textContent = hint;
  return row;
}

/** A titled group of settings holding `children`. */
export function settingsSection(title: string, ...children: HTMLElement[]): HTMLElement {
  const node = document.createElement('section');
  node.className = 'oc-settings__section';
  const label = document.createElement('h2');
  label.className = 'oc-settings__label';
  label.textContent = title;
  node.append(label, ...children);
  return node;
}

/** A row with a label, a line of help and a switch. */
export function switchRow(
  label: string,
  hint: string,
  checked: boolean,
  onChange: (on: boolean) => void,
  disabled = false,
): HTMLElement {
  const row = document.createElement('label');
  row.className = 'oc-settings__row';
  row.innerHTML = `<span><span class="oc-settings__text"></span>${hint ? '<small></small>' : ''}</span><span class="oc-switch"><input type="checkbox" role="switch"></span>`;
  const text = row.querySelector('.oc-settings__text');
  if (text) text.textContent = label;
  const small = row.querySelector('small');
  if (small) small.textContent = hint;
  const input = row.querySelector('input');
  if (input) {
    input.checked = checked;
    input.disabled = disabled;
    onUserToggle(input, onChange);
  }
  return row;
}

/** The row of a setting that a remote flag switched off. The saved choice stays and comes back with the feature. */
export function switchedOffRow(label: string): HTMLElement {
  return switchRow(label, SWITCHED_OFF_HINT, false, () => undefined, true);
}

/** A row with one choice out of a few, as a segmented control. */
function segmentedRow<T extends string>(
  label: string,
  hint: string,
  options: Options<T>,
  current: () => T,
  onChoose: (value: T) => Promise<void>,
): HTMLElement {
  const row = document.createElement('div');
  row.className = 'oc-settings__row';
  row.innerHTML = `<span><span class="oc-settings__text"></span>${hint ? '<small></small>' : ''}</span><div class="oc-segmented oc-segmented--sm" role="group"></div>`;
  const text = row.querySelector('.oc-settings__text');
  if (text) text.textContent = label;
  const small = row.querySelector('small');
  if (small) small.textContent = hint;
  const group = row.querySelector('.oc-segmented');
  group?.setAttribute('aria-label', label);
  const buttons = options.map(([value, name]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = name;
    button.dataset.value = value;
    button.addEventListener(
      'click',
      byUser(() => {
        void onChoose(value).then(paint);
        playSound('toggle-on');
      }),
    );
    return button;
  });
  const paint = (): void => {
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.value === current()));
  };
  group?.append(...buttons);
  row.addEventListener('oc-repaint', paint);
  paint();
  return row;
}

/** The question under the rating control before it shows more than now. "Keep" has the focus, so Enter changes nothing. */
function revealQuestion(): {
  readonly row: HTMLElement;
  readonly ask: (text: string, onShow: () => void) => void;
  readonly close: () => void;
} {
  const label = el('span', { class: 'oc-settings__text' });
  let show = (): void => undefined;
  const close = (): void => {
    row.hidden = true;
  };
  const keep = el(
    'button',
    { type: 'button', class: 'oc-button oc-button--sm', onclick: byUser(close) },
    'Keep as it is',
  );
  const reveal = el(
    'button',
    {
      type: 'button',
      class: 'oc-button oc-button--ghost oc-button--sm',
      onclick: byUser(() => {
        close();
        show();
      }),
    },
    'Show',
  );
  const row = el(
    'div',
    { class: 'oc-settings__row oc-settings__row--data oc-settings__question', role: 'group', hidden: true },
    [label, el('span', { class: 'oc-settings__answers' }, [reveal, keep])],
  );
  return {
    row,
    close,
    ask: (text, onShow) => {
      label.textContent = text;
      row.setAttribute('aria-label', text);
      show = onShow;
      row.hidden = false;
      keep.focus();
    },
  };
}

/** How a host reaches the browser's notifications permission. */
export interface NotificationAccess {
  readonly isGranted: () => Promise<boolean>;
  /** Asks the browser for the permission; null where the host cannot ask, as in a Codeforces tab. */
  readonly request: (() => Promise<boolean>) | null;
  /** Opens the tab page of Overclock at this row, where the browser can be asked; only for a host that cannot ask. */
  readonly openRequestPage?: () => void;
}

/** What differs between the hosts that draw the settings: the toolbar popup and the panel on Codeforces. */
export interface SettingsHost {
  readonly notifications: NotificationAccess;
  readonly backup: BackupHost;
  /** What the remote flags switch off now. */
  readonly switchedOff?: ReadonlySet<string>;
  /** Runs after every save with the newest settings, which may hold more changes than the `patch` of this save. */
  readonly onSaved: (settings: Settings, patch: Partial<Settings>) => void;
}

/**
 * Every setting except the theme, drawn from one list for both the toolbar popup and the panel on Codeforces, so a
 * new setting shows in both. Each control saves through `saveSettings`.
 */
export class SettingsSections {
  private readonly keyHelp = new Map<Toggle, Element>();

  constructor(
    public settings: Settings,
    private readonly host: SettingsHost,
  ) {}

  private async save(patch: Partial<Settings>): Promise<void> {
    count('settings.change');
    this.settings = await saveSettings(patch);
    for (const [toggle, help] of this.keyHelp) help.textContent = toggleHelp(toggle, this.settings);
    this.host.onSaved(this.settings, patch);
  }

  toggleRow(toggle: Toggle, showHint: boolean): HTMLElement {
    const [key, label] = toggle;
    if (isSettingOff(this.host.switchedOff, key)) return switchedOffRow(label);
    const row = switchRow(label, showHint ? toggleHelp(toggle, this.settings) : '', this.settings[key], (on) => {
      void this.save({ [key]: on });
      playSound(on ? 'toggle-on' : 'toggle-off');
    });
    const help = row.querySelector('small');
    if (help && HELP_WITHOUT_KEYS[key]) this.keyHelp.set(toggle, help);
    return row;
  }

  /** The first rows of the Practice group: how ratings show, then its switches. */
  practiceRows(showHint: boolean): HTMLElement[] {
    const [label, hint] = RATING_ROW;
    const toggles = PRACTICE.map((toggle) => ({ toggle, row: this.toggleRow(toggle, showHint) }));
    const paintToggles = (): void => {
      const numbers = this.settings.ratingDisplay === 'shown';
      for (const { toggle, row } of toggles) {
        if (toggle[0] !== 'solveChance' || isSettingOff(this.host.switchedOff, 'solveChance')) continue;
        const input = row.querySelector('input');
        if (input) input.disabled = !numbers;
        const small = row.querySelector('small');
        if (small) small.textContent = numbers ? toggle[2] : NEEDS_NUMBERS;
        row.title = numbers || small ? '' : NEEDS_NUMBERS;
      }
    };
    paintToggles();
    const apply = async (ratingDisplay: RatingDisplay): Promise<void> => {
      await this.save({ ratingDisplay });
      paintToggles();
    };
    const question = revealQuestion();
    const strictness = (mode: RatingDisplay): number => RATING_DISPLAYS.findIndex(([value]) => value === mode);
    const rating = segmentedRow(
      label,
      showHint ? hint : '',
      RATING_DISPLAYS,
      () => this.settings.ratingDisplay,
      async (ratingDisplay) => {
        // Hiding is instant; showing more takes a second press, so a moment of temptation is not enough.
        if (strictness(ratingDisplay) >= strictness(this.settings.ratingDisplay)) {
          question.close();
          await apply(ratingDisplay);
          return;
        }
        question.ask(REVEAL_WORDS[ratingDisplay], () => {
          void apply(ratingDisplay).then(() => {
            rating.dispatchEvent(new Event('oc-repaint'));
            rating.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
          });
        });
      },
    );
    return [rating, question.row, ...toggles.map(({ row }) => row)];
  }

  /** The groups after Appearance and Practice: problem page, other pages, display, verdicts, sound, data, storage, usage counts. */
  async moreSections(): Promise<HTMLElement[]> {
    const fromEditor = import.meta.env.OC_EDITOR_SUBMIT
      ? await editorSubmitRows(this.host.switchedOff?.has(featureFlag('editor-submit')) ?? false)
      : [];
    return [
      ...MORE_GROUPS.map(([title, toggles]) =>
        settingsSection(
          title,
          ...(title === 'Problem page'
            ? [this.readingWidthRow(), this.problemLayoutRow(), this.favouriteIconRow()]
            : []),
          ...toggles.map((toggle) => this.toggleRow(toggle, true)),
          ...(title === 'Problem page' ? fromEditor : []),
          ...(title === 'Other pages'
            ? [
                this.contestsLayoutRow(),
                ...this.friendsPageRows(),
                this.problemIdRow(),
                this.tableColumnsRow(),
                this.asideRow(),
              ]
            : []),
        ),
      ),
      await this.verdictSignalsSection(),
      this.soundSection(),
      ...(import.meta.env.OC_PICTURES_APART ? [settingsSection('Pictures', ...pictureRows())] : []),
      dataSection(this.host.backup),
      await storageSection(),
      usageSection(this.settings, (patch) => this.save(patch)),
    ];
  }

  /** The aside switch: on shows each aside box only on the pages it belongs to. */
  private asideRow(): HTMLElement {
    return switchRow(...ASIDE_ROW, this.settings.asideBlocks === 'focused', (on) => {
      void this.save({ asideBlocks: on ? 'focused' : 'all' });
      playSound(on ? 'toggle-on' : 'toggle-off');
    });
  }

  /** Reading width of statements, posts and comments in palette themes. */
  private readingWidthRow(): HTMLElement {
    return segmentedRow(
      ...READING_WIDTH_ROW,
      READING_WIDTHS,
      () => this.settings.readingWidth,
      (readingWidth) => this.save({ readingWidth }),
    );
  }

  /** The layout of the problem page; the same choice is in that page's head. */
  private problemLayoutRow(): HTMLElement {
    if (isSettingOff(this.host.switchedOff, 'problemLayout')) return switchedOffRow(PROBLEM_LAYOUT_ROW[0]);
    return segmentedRow(
      ...PROBLEM_LAYOUT_ROW,
      PROBLEM_LAYOUTS,
      () => this.settings.problemLayout,
      (problemLayout) =>
        this.save({ problemLayout, ...(problemLayout !== 'column' && { problemLastSplit: problemLayout }) }),
    );
  }

  /** The layout of the contest list; the same choice is in that page's head row. */
  private contestsLayoutRow(): HTMLElement {
    return segmentedRow(
      ...CONTESTS_LAYOUT_ROW,
      CONTESTS_LAYOUTS,
      () => this.settings.contestsLayout,
      (contestsLayout) => this.save({ contestsLayout }),
    );
  }

  /** View, grouping and order of the Friends page; the same choices are in that page's toolbar. */
  private friendsPageRows(): HTMLElement[] {
    if (isSettingOff(this.host.switchedOff, 'friendsView'))
      return [FRIENDS_VIEW_ROW, FRIENDS_GROUP_ROW, FRIENDS_SORT_ROW].map(([label]) => switchedOffRow(label));
    return [
      segmentedRow(
        ...FRIENDS_VIEW_ROW,
        FRIENDS_VIEWS,
        () => this.settings.friendsView,
        (friendsView) => this.save({ friendsView }),
      ),
      segmentedRow(
        ...FRIENDS_GROUP_ROW,
        FRIENDS_GROUPS,
        () => this.settings.friendsGroup,
        (friendsGroup) => this.save({ friendsGroup }),
      ),
      segmentedRow(
        ...FRIENDS_SORT_ROW,
        FRIENDS_SORTS,
        () => this.settings.friendsSort,
        (friendsSort) => this.save({ friendsSort, friendsSortReversed: false }),
      ),
    ];
  }

  /** Says where the columns of a table are chosen, and brings the columns of all tables back. */
  private tableColumnsRow(): HTMLElement {
    const [label, hint] = TABLE_COLUMNS_ROW;
    const reset = el(
      'button',
      {
        type: 'button',
        class: 'oc-button oc-button--sm',
        disabled: hasChosenColumns(this.settings) ? null : true,
        onclick: byUser(() => {
          reset.disabled = true;
          void this.save({ tableColumns: DEFAULT_SETTINGS.tableColumns });
        }),
      },
      'Reset',
    );
    return el('div', { class: 'oc-settings__row', 'data-setting': 'tableColumns' }, [
      el('span', {}, [el('span', { class: 'oc-settings__text' }, label), el('small', {}, hint)]),
      reset,
    ]);
  }

  /** The ID of a problem in lists: a letter tile or plain text. */
  private problemIdRow(): HTMLElement {
    return segmentedRow(
      ...PROBLEM_ID_ROW,
      PROBLEM_ID_FORMS,
      () => this.settings.problemId,
      (problemId) => this.save({ problemId }),
    );
  }

  /** The mark of saved problems, contests and posts. */
  private favouriteIconRow(): HTMLElement {
    return segmentedRow(
      ...FAVOURITE_ICON_ROW,
      FAVOURITE_ICONS,
      () => this.settings.favouriteIcon,
      (favouriteIcon) => this.save({ favouriteIcon }),
    );
  }

  /** The Verdict alerts section: desktop notification, browser tab, Overclock icon and glow. */
  private async verdictSignalsSection(): Promise<HTMLElement> {
    const { isGranted, request, openRequestPage } = this.host.notifications;
    const granted = await isGranted();
    const [label, hint] = NOTIFICATION_ROW;
    const notificationRow = isSettingOff(this.host.switchedOff, 'verdictNotifications')
      ? switchedOffRow(label)
      : openRequestPage && !granted
        ? el('div', { class: 'oc-settings__row oc-settings__row--data' }, [
            el('span', {}, [
              el('span', { class: 'oc-settings__text' }, label),
              el('small', {}, 'Chrome must allow it first. The button opens a tab where you turn it on.'),
            ]),
            el(
              'button',
              { type: 'button', class: 'oc-button oc-button--sm', onclick: byUser(openRequestPage) },
              'Allow in Chrome',
            ),
          ])
        : switchRow(label, hint, this.settings.verdictNotifications && granted, async (on) => {
            const allowed = on && (request ? await request() : granted);
            await this.save({ verdictNotifications: allowed });
            playSound(on ? 'toggle-on' : 'toggle-off');
            if (on && !allowed) node.replaceWith(await this.verdictSignalsSection());
          });
    notificationRow.dataset.setting = 'verdictNotifications';
    const node = settingsSection(
      VERDICT_GROUP,
      notificationRow,
      ...VERDICT_SIGNALS.map((toggle) => this.toggleRow(toggle, true)),
    );
    return node;
  }

  /**
   * The Sound section: on and off, the sound profile with a sample per profile, a button per kind of sound of the
   * chosen profile, the volume and the sound groups.
   */
  private soundSection(): HTMLElement {
    setSoundPreferences(soundPreferencesFrom(this.settings));
    const save = async (patch: Partial<Settings>): Promise<void> => {
      await this.save(patch);
      setSoundPreferences(soundPreferencesFrom(this.settings));
    };
    if (isSettingOff(this.host.switchedOff, 'soundEnabled')) {
      return settingsSection('Sound', switchedOffRow(SOUND_ROW[0]));
    }
    const node = settingsSection(
      'Sound',
      switchRow(...SOUND_ROW, this.settings.soundEnabled, async (on) => {
        await save({ soundEnabled: on });
        playSound(on ? 'toggle-on' : 'toggle-off');
        node.replaceWith(this.soundSection());
      }),
    );
    if (!this.settings.soundEnabled) return node;
    const packs = document.createElement('div');
    packs.className = 'oc-packs';
    packs.setAttribute('role', 'radiogroup');
    packs.setAttribute('aria-label', 'Sound profile');
    for (const pack of SOUND_PROFILE_IDS) {
      const item = document.createElement('div');
      item.className = 'oc-pack';
      item.innerHTML = `<button class="oc-pack__pick" type="button" role="radio"><span><b></b><small></small></span>${icon('check', 'oc-pack__check')}</button><button class="oc-button oc-button--ghost oc-button--icon oc-button--xs" type="button" aria-label="Play a sample">${icon('play', 'oc-icon--sm')}</button>`;
      const [pick, sample] = item.querySelectorAll('button');
      const name = item.querySelector('b');
      const description = item.querySelector('small');
      if (!pick || !sample || !name || !description) continue;
      pick.setAttribute('aria-checked', String(this.settings.soundPack === pack));
      name.textContent = soundProfile(pack).label;
      description.textContent = soundProfile(pack).description;
      const choosePack = async (): Promise<void> => {
        count('sound.profile_change');
        await save({ soundPack: pack });
        previewSound(pack, 'samples-passed');
        for (const other of packs.querySelectorAll('.oc-pack__pick'))
          other.setAttribute('aria-checked', String(other === pick));
        fillPreview();
      };
      pick.addEventListener(
        'click',
        byUser(() => void choosePack()),
      );
      sample.addEventListener('click', () => {
        previewSound(pack, 'verdict-accepted', true);
      });
      packs.append(item);
    }
    const preview = headingRow('Preview', '');
    const roles = document.createElement('div');
    roles.className = 'oc-sound-roles';
    roles.setAttribute('role', 'group');
    roles.setAttribute('aria-label', 'Preview every kind of sound');
    const fillPreview = (): void => {
      const profile = soundProfile(this.settings.soundPack);
      const hint = preview.querySelector('small');
      if (hint) hint.textContent = `Each kind of sound in ${profile.label}.`;
      const shown: readonly Exclude<SoundRole, 'ambience'>[] = profile.voice ? [...CLIP_ROLES, 'speak'] : CLIP_ROLES;
      roles.replaceChildren(
        ...shown.map((role) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'oc-button oc-button--ghost oc-button--xs';
          button.dataset.role = role;
          button.innerHTML = icon('play', 'oc-icon--sm');
          button.append(ROLE_LABELS[role]);
          button.addEventListener('click', () => {
            previewRole(profile.id, role, true);
          });
          return button;
        }),
      );
    };
    fillPreview();
    const volume = document.createElement('label');
    volume.className = 'oc-settings__row';
    volume.innerHTML = '<span>Volume</span><input class="oc-volume" type="range" min="0" max="100" step="5">';
    const slider = volume.querySelector('input');
    if (slider) {
      slider.value = String(Math.round(this.settings.soundVolume * 100));
      const saveVolume = async (): Promise<void> => {
        await save({ soundVolume: Number(slider.value) / 100 });
        previewSound(this.settings.soundPack, 'item-chosen');
      };
      slider.addEventListener(
        'change',
        byUser(() => void saveVolume()),
      );
    }
    node.append(
      headingRow('Sound profile', "Every moment on Codeforces plays this profile's sound for it."),
      packs,
      preview,
      roles,
      volume,
      ...SOUND_GROUPS.map(([group, label, hint]) =>
        switchRow(label, hint, this.settings.soundGroups[group], async (on) => {
          await save({ soundGroups: { ...this.settings.soundGroups, [group]: on } });
          playSound(on ? 'toggle-on' : 'toggle-off');
        }),
      ),
    );
    return node;
  }
}
