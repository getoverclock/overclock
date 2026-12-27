import type { Settings } from '@/settings/settings';

/**
 * Every counter Overclock may send, `<area>.<action>`. A counter counts a use of an Overclock control, never a page
 * visit. The server holds the same list and drops other names. Never reuse a name for another meaning.
 */
export const COUNTERS = [
  'tab.contests',
  'tab.problemset',
  'tab.gym',
  'tab.rating',
  'tab.calendar',
  'tab.other',
  'tab.more_open',
  'tab.arrange',
  'palette.open',
  'palette.pick',
  'palette.filter_query',
  'note.create',
  'note.edit',
  'note.toolbar',
  'timer.start',
  'timer.stop',
  'practice.open',
  'practice.filter',
  'practice.skip',
  'practice.retry',
  'zen.enter',
  'theme.change',
  'theme.user_create',
  'sound.profile_change',
  'submit.inline',
  'submit.anyway',
  'submit.page',
  'submit.lang_change',
  'samples.run',
  'samples.keep_test',
  'verdict.failed_test_open',
  'peek.open',
  'card.open',
  'friend.add',
  'spoiler.reveal_rating',
  'spoiler.reveal_tags',
  'list.filter',
  'list.hide_solved',
  'ratings.filter_place',
  'ratings.filter_org',
  'profile.customize',
  'profile.card_style',
  'profile.compare',
  'debrief.open',
  'standings_card.open',
  'settings.open',
  'settings.change',
  'backup.export',
  'backup.import',
  'cache.clear',
  'fullscreen.enter',
  'copy.use',
  'key.top',
] as const;

export type CounterName = (typeof COUNTERS)[number];

const NAMES: ReadonlySet<string> = new Set(COUNTERS);

export const isCounterName = (name: string): name is CounterName => NAMES.has(name);

/** The settings a ping names in `s` while they are on. */
export const FLAGS = {
  'on.hide_rating': 'ratingDisplay',
  'on.hide_tags': 'hideTags',
  'on.zen': 'zenMode',
  'on.sound': 'soundEnabled',
  'on.notifications': 'verdictNotifications',
  'on.clean_mode': 'cleanMode',
  'on.inline_submit': 'inlineSubmit',
  'on.pre_submit_check': 'samplesBeforeSubmit',
  'on.palette': 'palette',
  'on.notes': 'notes',
  'on.timer': 'practiceTimer',
  'on.hover_cards': 'hoverCards',
} as const satisfies Record<string, keyof Settings>;
