import type { ContentFeature } from '@/core/features/content-feature';

import { backToTopKeyboard } from './back-to-top-keyboard';
import { commandPalette } from './command-palette';
import { commentEditor } from './comment-editor';
import { contestDebrief } from './contest-debrief';
import { debriefMarks } from './contest-debrief/debrief-marks';
import { contestFacts } from './contest-facts';
import { contestList } from './contest-list';
import { contestSounds } from './contest-sounds';
import { contestTimeLine } from './contest-time-line';
import { copyFeedback } from './copy-feedback';
import { editorSubmit } from './editor-submit';
import { favouriteStars } from './favourite-stars';
import { friendsPage } from './friends-page';
import { fullScreen } from './full-screen';
import { homeActivity } from './home-activity';
import { hoverCards } from './hover-cards';
import { liveVerdict } from './live-verdict';
import { notesView } from './notes-view';
import { peopleCache } from './people-cache';
import { practiceTimer } from './practice-timer';
import { practiceView } from './practice-view';
import { problemDesk } from './problem-desk';
import { problemLists } from './problem-lists';
import { problemPage } from './problem-page';
import { problemPeek } from './problem-peek';
import { profileCard } from './profile-card';
import { profileInsights } from './profile-insights';
import { rankUp } from './rank-up';
import { ratingsNames } from './ratings-names';
import { blogEntryReadingWidth } from './reading-width';
import { seenPosts } from './seen-posts';
import { settingsPanel } from './settings-panel';
import { siteHeader } from './site-header';
import { spoilerGuard } from './spoiler-guard';
import { standingsCard } from './standings-card';
import { submitPage } from './submit-page';
import { talkWindow } from './talk-window';
import { usageNotice } from './usage-notice';
import { userHandles } from './user-handles';
import { zenMode } from './zen-mode';

/**
 * Every Codeforces feature, in start order. Features that add boxes to the same spot appear in this order, and
 * their stylesheets load in this order.
 */
export const CODEFORCES_FEATURES: readonly ContentFeature[] = [
  siteHeader,
  settingsPanel,
  profileCard,
  profileInsights,
  liveVerdict,
  spoilerGuard,
  problemPage,
  problemDesk,
  problemLists,
  commandPalette,
  practiceTimer,
  notesView,
  practiceView,
  zenMode,
  contestFacts,
  contestTimeLine,
  contestSounds,
  standingsCard,
  ratingsNames,
  friendsPage,
  submitPage,
  problemPeek,
  blogEntryReadingWidth,
  seenPosts,
  homeActivity,
  contestDebrief,
  debriefMarks,
  contestList,
  copyFeedback,
  backToTopKeyboard,
  favouriteStars,
  fullScreen,
  hoverCards,
  userHandles,
  commentEditor,
  talkWindow,
  peopleCache,
  usageNotice,
  rankUp,
  ...(import.meta.env.OC_EDITOR_SUBMIT ? [editorSubmit] : []),
];
