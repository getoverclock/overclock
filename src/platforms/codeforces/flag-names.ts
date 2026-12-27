import { ALL_FLAG, featureFlag, settingFlag, SKIN_FLAG } from '@/core/availability/remote-flags';
import { DEFAULT_SETTINGS } from '@/settings/settings';

/**
 * The names of `CODEFORCES_FEATURES`, written out so the service worker does not load the code of every feature. A
 * test compares the two.
 */
export const FEATURE_NAMES: readonly string[] = [
  'site-header',
  'settings-panel',
  'profile-card',
  'profile-insights',
  'live-verdict',
  'spoiler-guard',
  'problem-page',
  'problem-desk',
  'problem-lists',
  'command-palette',
  'practice-timer',
  'notes-view',
  'practice-view',
  'zen-mode',
  'contest-facts',
  'contest-time-line',
  'contest-sounds',
  'standings-card',
  'ratings-names',
  'friends-page',
  'submit-page',
  'problem-peek',
  'blog-entry-reading-width',
  'seen-posts',
  'home-activity',
  'contest-debrief',
  'debrief-marks',
  'contest-list',
  'copy-feedback',
  'back-to-top-keyboard',
  'favourite-stars',
  'full-screen',
  'hover-cards',
  'user-handles',
  'comment-editor',
  'talk-window',
  'people-cache',
  'usage-notice',
  'rank-up',
  ...(import.meta.env.OC_EDITOR_SUBMIT ? ['editor-submit'] : []),
];

/** Every name a remote flag can switch off in this version (docs/release/flags.md lists them). */
export const FLAG_NAMES: ReadonlySet<string> = new Set([
  ALL_FLAG,
  SKIN_FLAG,
  ...FEATURE_NAMES.map(featureFlag),
  ...Object.entries(DEFAULT_SETTINGS)
    .filter(([, value]) => typeof value === 'boolean')
    .map(([key]) => settingFlag(key)),
]);

/**
 * True for a name this version can switch off. A skin adapter is known by its form: the service worker does not load
 * their list, and a name that no adapter has switches nothing off.
 */
export const isFlagName = (name: string): boolean => FLAG_NAMES.has(name) || /^adapter:[a-z0-9-]+$/.test(name);
