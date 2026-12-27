import { featureFlag, settingFlag } from '@/core/availability/remote-flags';

/**
 * The feature that alone reads a setting. While a remote flag keeps that feature off the setting changes nothing, so
 * its row and its commands are off too. A setting that several features read is not here.
 */
export const FEATURE_OF_SETTING: Readonly<Record<string, string>> = {
  activityColour: 'profile-card',
  activityLook: 'profile-card',
  commentEditor: 'comment-editor',
  contestRatings: 'problem-lists',
  contestSolveCounts: 'problem-lists',
  contestTimeLine: 'contest-time-line',
  debrief: 'contest-debrief',
  editorColors: 'problem-page',
  friendMarks: 'user-handles',
  friendsGroup: 'friends-page',
  friendsPictures: 'friends-page',
  friendsSort: 'friends-page',
  friendsView: 'friends-page',
  homeSeenLine: 'seen-posts',
  hoverCards: 'hover-cards',
  liveVerdict: 'live-verdict',
  palette: 'command-palette',
  peopleSearch: 'people-cache',
  practiceFacts: 'practice-view',
  practiceLeftOpen: 'practice-view',
  practicePage: 'practice-view',
  practiceStrip: 'practice-view',
  practiceTimer: 'practice-timer',
  rankUpMoment: 'rank-up',
  samplesBeforeSubmit: 'problem-page',
  problemLayout: 'problem-desk',
  profileCardVariant: 'profile-card',
  profilePanel: 'profile-insights',
  solutionsBox: 'problem-page',
  standingsCard: 'standings-card',
  topBar: 'site-header',
  userCards: 'hover-cards',
  verdictInTabTitle: 'live-verdict',
  writerPhotos: 'contest-list',
  zenMode: 'zen-mode',
};

/** Whether the remote flags `switchedOff` keep the setting `key` off, by its own name or with its feature. */
export function isSettingOff(switchedOff: ReadonlySet<string> | undefined, key: string): boolean {
  if (!switchedOff?.size) return false;
  const feature = FEATURE_OF_SETTING[key];
  return switchedOff.has(settingFlag(key)) || (feature !== undefined && switchedOff.has(featureFlag(feature)));
}
