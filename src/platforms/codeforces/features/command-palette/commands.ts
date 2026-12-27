import { PAUSE_HOURS } from '@/core/availability/pause';
import { requestPause } from '@/core/availability/pause-keeper';
import { SOUND_PROFILE_IDS, soundProfile } from '@/core/sound/profiles';
import { previewSound } from '@/core/sound/sound-player';
import type { ProblemsetProblem } from '@/platforms/codeforces/api/queries';
import { emitPageEvent } from '@/platforms/codeforces/page-events';
import { practiceBand } from '@/platforms/codeforces/practice-band';
import { type ProblemLayout, switchProblemLayoutWithNotice } from '@/platforms/codeforces/problem-layout';
import { currentReplay } from '@/platforms/codeforces/promotion/replay';
import type { OwnOrganizationWord } from '@/platforms/codeforces/ratings/own-organization';
import { switchReadingWidthWithNotice } from '@/platforms/codeforces/reading-width';
import { clearCachedData } from '@/platforms/codeforces/stored-data';
import { showMessageToast } from '@/platforms/codeforces/ui/toast-stack';
import { type ProblemIdForm, type RatingDisplay, saveSettings, type Settings } from '@/settings/settings';
import { count } from '@/telemetry/count';
import { appearanceMode, findPaletteTheme, themesOfKind } from '@/themes/themes';

import { choiceSettingRows } from './choice-lists';
import { type FeatureRow, offeredRows } from './offered-rows';
import type { PaletteItem } from './palette-list';
import { collegeCommand } from './people-rows';
import { profileStyleCommands } from './profile-style-commands';
import { revealQuestion } from './reveal-question';
import { type ChangeSettings, settingCommands } from './setting-commands';
import { topBarCommands } from './top-bar-commands';
import { OTHER_NAMES } from './typed-words';
import { usableRatings } from './usable-ratings';

async function clearCache(): Promise<void> {
  await clearCachedData();
  showMessageToast('Cache cleared. Drafts and notes kept.');
}

/** Opens an unsolved problem with a rating in `range`, or any unsolved one without a range. */
function openRandomProblem(
  problems: readonly ProblemsetProblem[] | null,
  solved: ReadonlySet<string>,
  range: readonly [low: number, high: number] | null,
): void {
  if (!problems) return;
  const pool = problems.filter(
    (p) =>
      (!range || (p.rating >= range[0] && p.rating <= range[1])) &&
      !solved.has(p.key) &&
      p.contestId >= 1200 &&
      !p.tags.includes('*special'),
  );
  const p = pool[Math.floor(Math.random() * pool.length)];
  if (p) location.href = `/problemset/problem/${p.contestId}/${p.index}`;
}

export interface CommandContext {
  /** The settings as saved. */
  readonly settings: Settings;
  /** The user's virtual contest hides ratings now, whatever is saved. */
  readonly ratingsHeld?: boolean;
  /** What the remote flags switch off now. */
  readonly switchedOff?: ReadonlySet<string>;
  readonly handle: string;
  /** What to call the user's organization, once its kind is known. */
  readonly ownWord?: OwnOrganizationWord;
  readonly rating: number;
  readonly problems: readonly ProblemsetProblem[] | null;
  readonly solved: ReadonlySet<string>;
  /** Opens the theme list in the palette, with `filter` typed after "theme". */
  readonly openThemes: (filter: string) => void;
}

type Action = Omit<FeatureRow, 'kind'>;

/** The command that sets each rating mode, its line of help and the message once it is set. */
const RATING_DISPLAY_COMMANDS: readonly (readonly [
  display: RatingDisplay,
  title: string,
  sub: string,
  done: string,
])[] = [
  ['shown', 'Problem ratings: Shown', 'The number', 'Ratings shown'],
  ['color', 'Problem ratings: Colour', 'Only the colour of the level', 'Ratings shown as colours'],
  ['hidden', 'Problem ratings: Hidden', 'Spoilers', 'Ratings hidden'],
];

const PROBLEM_LAYOUT_COMMANDS: readonly (readonly [layout: ProblemLayout, name: string, sub: string])[] = [
  ['column', 'Column', 'Statement over code'],
  ['desk', 'Desk', 'Samples over code, beside the statement'],
  ['bench', 'Bench', 'Code over tests, beside the statement'],
];

/** The command that sets each form of a problem's ID, in the shape of the commands above. */
const PROBLEM_ID_COMMANDS: readonly (readonly [form: ProblemIdForm, title: string, sub: string, done: string])[] = [
  ['tile', 'Problem ID: Tile', 'The letter in a tile, the number beside it', 'Problem IDs shown as tiles'],
  ['plain', 'Problem ID: Plain', '2294A, as Codeforces writes it', 'Problem IDs shown plain'],
];

const THEME_NAMES: readonly { readonly id: string; readonly name: string }[] = [
  ...themesOfKind('light'),
  ...themesOfKind('dark'),
  { id: 'classic', name: 'Classic' },
];

/** The actions and settings listed after ">": ratings, theme, top bar, profile, pages of Overclock, sound, cache, then every setting. */
export function commands({
  settings,
  ratingsHeld = false,
  switchedOff,
  handle,
  ownWord = 'organization',
  rating,
  problems,
  solved,
  openThemes,
}: CommandContext): PaletteItem[] {
  const ratingDisplayNow = ratingsHeld ? 'hidden' : settings.ratingDisplay;
  const appearance = appearanceMode(settings);
  const randomRange = usableRatings(ratingDisplayNow, ...practiceBand(rating));
  const change: ChangeSettings = (patch, message) => ({
    asks: revealQuestion(settings, patch, ratingsHeld),
    run: () => {
      count('settings.change');
      if (patch.ratingDisplay === 'shown') count('spoiler.reveal_rating');
      if (patch.hideTags === false) count('spoiler.reveal_tags');
      if (patch.soundPack !== undefined) count('sound.profile_change');
      if (patch.profileCardVariant !== undefined) count('profile.card_style');
      void saveSettings(patch).then(() => {
        showMessageToast(message);
      });
    },
  });
  const openThemeList = (filter: string): Pick<PaletteItem, 'run' | 'stay'> => ({
    stay: true,
    run: () => {
      openThemes(filter);
    },
  });
  const actions: (Action | false)[] = [
    ...RATING_DISPLAY_COMMANDS.filter(([display]) => display !== settings.ratingDisplay).map(
      ([ratingDisplay, title, sub, done]) => ({
        title,
        sub,
        setting: 'ratingDisplay',
        keywords: 'show hide rating colour color spoiler',
        ...change({ ratingDisplay }, ratingsHeld ? 'Saved. Ratings show when your virtual contest ends' : done),
      }),
    ),
    ...PROBLEM_ID_COMMANDS.filter(([form]) => form !== settings.problemId).map(([problemId, title, sub, done]) => ({
      title,
      sub,
      setting: 'problemId',
      keywords: 'id letter index tile number list',
      ...change({ problemId }, done),
    })),
    {
      title: 'Reading width: comfortable',
      sub: settings.readingWidth === 'comfortable' ? 'Current' : 'Fills the column',
      setting: 'readingWidth',
      run: () => {
        switchReadingWidthWithNotice('comfortable');
      },
      keywords: 'wide full column statement layout',
    },
    {
      title: 'Reading width: narrow',
      sub: settings.readingWidth === 'narrow' ? 'Current' : 'Short lines',
      setting: 'readingWidth',
      run: () => {
        switchReadingWidthWithNotice('narrow');
      },
      keywords: 'measure short lines statement layout',
    },
    ...PROBLEM_LAYOUT_COMMANDS.map(([layout, name, sub]) => ({
      title: `Problem layout: ${name}`,
      sub: settings.problemLayout === layout ? 'Current' : sub,
      setting: 'problemLayout',
      run: () => {
        switchProblemLayoutWithNotice(layout);
      },
      keywords: 'split view two columns side by side samples code tests desk bench',
    })),
    {
      title: 'Theme…',
      sub:
        appearance === 'classic'
          ? 'Classic'
          : appearance === 'system'
            ? 'Match system'
            : (findPaletteTheme(settings.theme)?.name ?? ''),
      isTheme: true,
      opens: true,
      keywords: 'color colour mode appearance auto match system classic palette',
      ...openThemeList(''),
    },
    {
      title: 'Dark themes…',
      isTheme: true,
      opens: true,
      aliases: ['dark', 'dark mode', 'dark theme'],
      keywords: 'night black',
      ...openThemeList('dark'),
    },
    {
      title: 'Light themes…',
      isTheme: true,
      opens: true,
      aliases: ['light', 'light mode', 'light theme'],
      keywords: 'day white',
      ...openThemeList('light'),
    },
    ...THEME_NAMES.map(({ id, name }) => ({
      title: `Theme: ${name}`,
      name,
      sub: id === settings.theme ? 'Current' : 'Preview',
      isTheme: true,
      typedOnly: true,
      opens: true,
      ...openThemeList(name.toLowerCase()),
    })),
    ...topBarCommands(settings, change),
    ...profileStyleCommands(settings, change),
    {
      title: 'Customize Overclock',
      feature: 'settings-panel',
      sub: 'Themes, layout, sounds and every other setting of Overclock',
      opensSettings: true,
      run: () => {
        emitPageEvent('oc-open-settings');
      },
      opens: true,
      aliases: ['settings', 'overclock settings', 'options', 'preferences'],
      keywords: 'theme sound backup export import',
    },
    {
      title: 'Notes',
      feature: 'notes-view',
      sub: 'Every note you saved',
      run: () => {
        emitPageEvent('oc-open-notes');
      },
      opens: true,
      aliases: ['my notes', 'all notes'],
      keywords: 'saved search revise review recall markdown',
    },
    currentReplay() !== null && {
      title: 'Relive your promotion',
      feature: 'rank-up',
      sub: 'Watch the moment of your last new rank again',
      run: () => {
        emitPageEvent('oc-relive-promotion');
      },
      opens: true,
      aliases: ['promotion', 'rank up'],
      keywords: 'new rank level celebrate replay rating',
    },
    settings.practicePage && {
      title: 'My practice',
      feature: 'practice-view',
      sub: 'Recent contests and problems, and what you left open',
      keys: ['g', 'r'],
      run: () => {
        emitPageEvent('oc-open-practice');
      },
      opens: true,
      aliases: ['practice'],
      keywords: 'my practice history log recent contests virtual upsolve left open solved saved',
    },
    {
      title: 'Toggle full screen',
      feature: 'full-screen',
      keys: ['f'],
      run: () => {
        emitPageEvent('oc-toggle-full-screen');
      },
      aliases: ['full screen', 'fullscreen'],
      keywords: 'window',
    },
    {
      title: `Pause Overclock for ${PAUSE_HOURS} hours`,
      sub: 'Reloads this page without Overclock',
      run: () => {
        void requestPause('hours');
      },
      isUnsafe: true,
      aliases: ['pause', 'turn off', 'disable'],
      keywords: 'off stop native original codeforces without',
    },
    ...SOUND_PROFILE_IDS.map((pack) => ({
      title: `Sound profile: ${soundProfile(pack).label}`,
      sub: settings.soundPack === pack ? 'Current' : soundProfile(pack).description,
      setting: 'soundPack',
      audition: () => {
        previewSound(pack, 'samples-passed');
      },
      keywords: `pack audio effects ${pack}`,
      ...change({ soundPack: pack, soundEnabled: true }, `Sound profile: ${soundProfile(pack).label}`),
    })),
    {
      title: randomRange ? 'Random unsolved problem near my level' : 'Random unsolved problem',
      sub: rating && ratingDisplayNow === 'shown' ? practiceBand(rating).join(' to ') : '',
      run: () => {
        openRandomProblem(problems, solved, randomRange);
      },
      opens: true,
      keywords: 'practice next lucky',
    },
    !!handle && collegeCommand(ownWord),
    !!handle && {
      title: 'Upsolve queue',
      feature: 'profile-insights',
      sub: 'On my profile',
      href: `/profile/${handle}#oc-sec-upsolve`,
      keywords: 'todo tried unsolved problems',
    },
    {
      title: 'Clear Overclock cache',
      isUnsafe: true,
      sub: 'Keeps drafts and notes',
      run: () => {
        void clearCache();
      },
      keywords: 'reset refresh',
    },
  ];
  const rows = offeredRows(
    actions
      .filter((row) => row !== false)
      .map((row) => ({
        kind: 'Command',
        ...row,
        aliases: [...(row.aliases ?? []), ...(OTHER_NAMES[row.name ?? row.title] ?? [])],
      })),
    switchedOff,
  );
  return [
    ...rows,
    ...settingCommands(settings, new Set(rows.map((row) => row.setting)), change, switchedOff),
    ...choiceSettingRows(ratingsHeld ? { ...settings, ratingDisplay: 'hidden' } : settings, change, switchedOff),
  ];
}
