import { featureFlag } from '@/core/availability/remote-flags';
import { settingRows, SPOILERS_GROUP, VERDICT_GROUP } from '@/platforms/codeforces/settings-ui/settings-sections';
import type { Settings } from '@/settings/settings';

import { openSetting } from './open-setting';
import type { PaletteItem } from './palette-list';
import { OTHER_SETTING_NAMES } from './typed-words';

/** Words people type for a setting that its label and its help do not hold. */
const OTHER_WORDS: Readonly<Record<string, string>> = {
  practiceTimer: 'clock stopwatch',
  solveChance: 'probability percent',
  hideTags: 'topics spoiler',
  revealAfterSolve: 'spoiler',
  hoverCards: 'preview tooltip popup',
  userCards: 'preview tooltip popup handle',
  asideBlocks: 'aside boxes layout',
  homeSeenLine: 'last visit new posts unread',
  notes: 'markdown',
  inlineSubmit: 'editor',
  editorColors: 'syntax highlight highlighting colors code box submit',
  contestTimeLine: 'progress bar clock remaining',
  soundEnabled: 'audio mute unmute volume',
  verdictNotifications: 'notify alert desktop',
  verdictInTabTitle: 'favicon icon dot',
  toolbarBadge: 'extension icon',
  usageCounts: 'telemetry privacy analytics tracking',
  contestsLayout: 'contest list all matrix solved',
  friendsView: 'people following list grid',
  friendsGroup: 'people following organization institute university college company rank country',
  friendsSort: 'people following order rating name last seen',
  friendsPictures: 'photos avatars people',
  placePictures: 'picture photos country city landmark ratings',
  organizationCard: 'card university college school company alumni history ratings',
  problemLayout: 'split view two columns side by side desk bench column',
  problemId: 'id letter index tile number',
  problemRowColours: 'color solved tried fill background accepted rejected highlight',
  commentEditor: 'reply write post toolbar formula drafts blog',
  tableColumns: 'hide show move reorder order hidden column rating solved',
  nativeRatingGraph: 'original chart profile zoom drag pan history style',
  practiceStrip: 'streak calendar heatmap squares',
  practiceLeftOpen: 'upsolve unsolved aside sidebar',
  practiceFacts: 'attempts minutes duration',
  ...(import.meta.env.OC_EDITOR_SUBMIT && { editorSubmit: 'vscode visual studio code cph companion ide port' }),
};

/**
 * The names that rows and groups had in earlier versions, as they are typed: small letters and no punctuation. They
 * stay names of the commands, so what a person learned or read somewhere still finds the row.
 */
const FORMER_NAMES: Readonly<Record<string, readonly string[]>> = {
  ratingDisplay: ['problem rating'],
  solveChance: ['show solve chance'],
  revealAfterSolve: ['reveal after i solve it'],
  favouriteIcon: ['favourite icon'],
  zenMode: ['zen mode'],
  samplesBeforeSubmit: ['check samples before submit'],
  practicePage: ['my practice'],
  profilePanel: ['practice insights on profiles'],
  palette: ['command palette'],
  peopleSearch: ['people search in the background'],
  hoverCards: ['hover cards on links'],
  userCards: ['user cards on hover'],
  friendMarks: ['friend marks'],
  standingsCard: ['standings summary card'],
  contestTimeLine: ['contest time line'],
  hideRatingsInVirtual: ['hide ratings during my virtual contests'],
  showMyRankInContest: ['show my rank during a contest'],
  contestRatings: ['ratings on contest problem lists'],
  contestSolveCounts: ['solve counts on contest problem lists'],
  liveVerdict: ['live verdict pill'],
  cleanMode: ['clean mode'],
  homeSeenLine: ['last visit line on home'],
  friendsPictures: ['friend pictures'],
  placePictures: ['place pictures'],
  contestsLayout: ['contests page'],
  friendsView: ['friends page'],
  tableColumns: ['table columns'],
  asideBlocks: ['focused sidebar'],
  vividColors: ['vivid colors on wide gamut displays'],
  verdictNotifications: ['system notification'],
  verdictInTabTitle: ['verdict in the tab title'],
  toolbarBadge: ['toolbar badge'],
  verdictAnimation: ['verdict animation'],
  rankUpMoment: ['rank up moment'],
  soundEnabled: ['sound effects'],
  ...(import.meta.env.OC_EDITOR_SUBMIT && { editorSubmit: ['submit from vs code cph ng'] }),
};
const FORMER_GROUPS: Readonly<Record<string, string>> = {
  [SPOILERS_GROUP]: 'practice without spoilers',
  [VERDICT_GROUP]: 'verdict signals',
};

/** Makes the action that saves a change of the settings and says so, with the question to ask first, if any. */
export type ChangeSettings = (patch: Partial<Settings>, message: string) => Pick<PaletteItem, 'run' | 'asks'>;

/**
 * One command per row of Customize Overclock, made from the panel's own list, so a new setting gets its command with
 * no extra code. A switch turns over; every other row opens the panel there. `covered` names the settings that another
 * command changes already, `switchedOff` what a remote flag keeps off: its command opens the row, which says why.
 */
export function settingCommands(
  settings: Settings,
  covered: ReadonlySet<string | undefined>,
  change: ChangeSettings,
  switchedOff: ReadonlySet<string> = new Set(),
): PaletteItem[] {
  return settingRows(settings, switchedOff)
    .filter(
      ({ key, turnedOver }) =>
        !covered.has(key) && (turnedOver !== undefined || !switchedOff.has(featureFlag('settings-panel'))),
    )
    .map(({ key, label, hint, section, state, turnedOver }): PaletteItem => {
      const next = state === 'on' ? 'off' : 'on';
      const action = turnedOver
        ? { sub: `Turn ${next}`, ...change(turnedOver, `${label}: ${next}`) }
        : {
            sub: 'Open',
            run: () => {
              openSetting(label);
            },
          };
      return {
        kind: 'Setting',
        name: label,
        title: state ? `${label}: ${state}` : label,
        setting: key,
        aliases: [...(FORMER_NAMES[key] ?? []), ...(OTHER_SETTING_NAMES[key] ?? [])],
        ...(turnedOver && (state === 'on' || state === 'off') ? { isOn: state === 'on', turnedOver } : {}),
        keywords: `${OTHER_WORDS[key] ?? ''} ${section} ${FORMER_GROUPS[section] ?? ''}`,
        help: hint,
        ...action,
      };
    });
}
