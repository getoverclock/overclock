import { ratingsPlaceAside } from '@/platforms/codeforces/skin/adapters/ratings/place-aside';
import { ratingsRankBands, ratingsRankTitles } from '@/platforms/codeforces/skin/adapters/ratings/rank-bands';
import {
  ratingsFilterBar,
  ratingsFilterBarWithTable,
  ratingsFriendsBar,
} from '@/platforms/codeforces/skin/adapters/ratings/ratings-filter-bar';
import { ratingsNameColumn } from '@/platforms/codeforces/skin/adapters/ratings/ratings-name-column';
import { ratingsPage, ratingsPager } from '@/platforms/codeforces/skin/adapters/ratings/ratings-page';
import { ratingsAllRank, ratingsFlags } from '@/platforms/codeforces/skin/adapters/ratings/ratings-table-parts';

import { aceEditorTheme } from './ace-editor-theme';
import { activityYears } from './activity-years';
import type { SkinAdapter } from './adapter';
import { asideActions, asideActionsMore } from './aside-actions';
import {
  asideBlocks,
  asideBrokenImage,
  asideFindUser,
  asideFold,
  asideFullHandle,
  asidePersonalBox,
  asideRead,
  asideShape,
} from './aside-blocks';
import { asideContests } from './aside-contests';
import { asideEnd } from './aside-end';
import { asideFilterBar, filterBarWithTable } from './aside-filter-bar';
import { asideVirtual } from './aside-virtual';
import { asideWait } from './aside-wait';
import { barBell, scrollTopButton } from './bar-bell';
import { bitmapIcons } from './bitmap-icons';
import { blogPostFrame } from './blog-post-frame';
import { bylineTimes } from './byline-times';
import { calendarDayDates } from './calendar-day-dates';
import { choiceLabelOffset } from './choice-label-offset';
import {
  pictureOverlayClose,
  popupBoxSize,
  sourceHistoryRows,
  sourcePopupHead,
  sourcePopupTest,
  sourcePopupTestsLabel,
} from './codeforces-popups';
import { commentLayout } from './comment-layout';
import { compareButtonWidth } from './compare-button-width';
import { contestShortDates } from './contest-dates';
import { contestProblemColumns, contestProblemColumnsFrame, contestProblemPageParts } from './contest-problem-columns';
import {
  contestListDrawn,
  contestListWaits,
  contestRows,
  contestSolvedMark,
  contestsToAll,
  contestUnratedAllowed,
} from './contest-rows';
import { contestTimeWords } from './contest-time-words';
import { cutTextTips } from './cut-text-tips';
import { eduContentRead, eduPageRead } from './edu-content-read';
import { eduCourseFactColumnWidths, eduLogoThatFailedToLoad } from './edu-course-list';
import { eduCourseSteps } from './edu-course-steps';
import { eduCourseSummary, eduLessonTotal, eduSummaryPlace } from './edu-course-summary';
import { exactText } from './exact-text';
import { fieldFocusAtLoad } from './field-focus-at-load';
import { flagSlot } from './flag-slot';
import { fontColorChallenge } from './font-color-challenge';
import { footerFinished, footerUnfinished } from './footer-unfinished';
import { homePostSearch } from './home-post-search';
import {
  catalogActionButton,
  noticeCloseButton,
  popupCloseButton,
  popupCloseName,
  popupTextButton,
  spoilerTitleButton,
} from './keyboard-buttons';
import { nativeLineRest, nativeRest } from './native-rest';
import { pageHeading } from './page-heading';
import { pageShell } from './page-shell';
import { popupDimsPage } from './popup-dims-page';
import { popupTexts } from './popup-texts';
import { postHead, postUnfinished } from './post-head';
import { postImageKind } from './post-image-kind';
import { postTableNumbers } from './post-table-numbers';
import { problemHeadPlacement } from './problem-head-placement';
import { problemIdTiles } from './problem-id-tiles';
import { problemLimitsLine } from './problem-limits-line';
import { problemRowTags } from './problem-row-tags';
import { proseHeadingIds, proseLongCode } from './prose-heading-ids';
import { proseOutline, proseOutlinePlace } from './prose-outline';
import { questionAnswerParts, questionTextWrapping } from './question-text-wrapping';
import { ratingChangeSign } from './rating-change-sign';
import { ratingNumberRanks } from './rating-number-ranks';
import { richEditor } from './rich-editor';
import { sampleTestGroups } from './sample-test-groups';
import { selectInlineFontSize } from './select-inline-font-size';
import { selectList } from './select-list';
import { settingsBox, settingsFormSections, settingsFormWaits } from './settings-form-sections';
import { communityShortDates } from './short-dates';
import { captionArrow, sidebarLinkArrow } from './sidebar-arrows';
import { standingsHacks } from './standings-hacks';
import { standingsHead, standingsRows } from './standings-rows';
import { statementImageBackdrop } from './statement-image-backdrop';
import { statusSortOrder, statusSortOrderRoom, statusSortOrderRoomEnds } from './status-sort-order';
import { childMarkers, tabRowLayout } from './structure-markers';
import { submissionColumns, submissionRows, submissionsOfOnePerson } from './submission-columns';
import { submissionViewColumns } from './submission-view-columns';
import { submitFormLayout } from './submit-form-layout';
import { chosenColumns, tableColumns } from './table-columns';
import {
  tableCaptionRow,
  tableHeadWords,
  tableNoteLeavesTop,
  tableNoteUnderTable,
  tableShape,
  tableToolsInFilterBar,
} from './table-shape';
import { tableShortDates } from './table-short-dates';
import { talkRows } from './talk-rows';
import { textRepair } from './text-repair';
import { userHandles } from './user-handles';
import { voteNames } from './vote-names';
import { wideFormula } from './wide-formulas';

export type { SkinAdapter } from './adapter';
export { startSkinAdapters } from './scheduler';

/**
 * Every Codeforces element that needs a script because a stylesheet cannot fix it: the list of manually handled
 * elements. Each entry names its selector, the looks it runs in and the reason it exists.
 */
export const SKIN_ADAPTERS: readonly SkinAdapter[] = [
  tableColumns,
  chosenColumns,
  submissionRows,
  submissionsOfOnePerson,
  footerUnfinished,
  footerFinished,
  barBell,
  pageShell,
  asideWait,
  asideBlocks,
  asideFindUser,
  asidePersonalBox,
  asideRead,
  asideShape,
  asideEnd,
  homePostSearch,
  asideFold,
  asideBrokenImage,
  asideFullHandle,
  asideContests,
  asideActions,
  asideActionsMore,
  asideVirtual,
  filterBarWithTable,
  statusSortOrderRoom,
  asideFilterBar,
  statusSortOrderRoomEnds,
  statusSortOrder,
  ratingsPage,
  ratingsFilterBar,
  ratingsFilterBarWithTable,
  ratingsFriendsBar,
  pageHeading,
  aceEditorTheme,
  blogPostFrame,
  bylineTimes,
  contestTimeWords,
  postUnfinished,
  postHead,
  postTableNumbers,
  wideFormula,
  postImageKind,
  spoilerTitleButton,
  noticeCloseButton,
  catalogActionButton,
  calendarDayDates,
  choiceLabelOffset,
  commentLayout,
  communityShortDates,
  compareButtonWidth,
  fieldFocusAtLoad,
  fontColorChallenge,
  problemIdTiles,
  problemRowTags,
  proseHeadingIds,
  proseLongCode,
  proseOutlinePlace,
  proseOutline,
  ratingNumberRanks,
  ratingChangeSign,
  contestShortDates,
  problemHeadPlacement,
  problemLimitsLine,
  contestProblemColumnsFrame,
  contestProblemColumns,
  contestProblemPageParts,
  ratingsNameColumn,
  ratingsAllRank,
  ratingsFlags,
  ratingsRankTitles,
  ratingsRankBands,
  ratingsPager,
  ratingsPlaceAside,
  contestListWaits,
  contestListDrawn,
  contestRows,
  contestUnratedAllowed,
  contestSolvedMark,
  contestsToAll,
  sampleTestGroups,
  selectInlineFontSize,
  selectList,
  activityYears,
  settingsBox,
  settingsFormWaits,
  settingsFormSections,
  standingsHead,
  standingsHacks,
  standingsRows,
  tableCaptionRow,
  tableHeadWords,
  tableShape,
  tableToolsInFilterBar,
  tableNoteLeavesTop,
  tableNoteUnderTable,
  tableShortDates,
  talkRows,
  questionTextWrapping,
  questionAnswerParts,
  scrollTopButton,
  captionArrow,
  sidebarLinkArrow,
  statementImageBackdrop,
  eduContentRead,
  eduPageRead,
  eduLogoThatFailedToLoad,
  eduCourseFactColumnWidths,
  eduSummaryPlace,
  eduCourseSummary,
  eduLessonTotal,
  eduCourseSteps,
  submissionViewColumns,
  submitFormLayout,
  tabRowLayout,
  childMarkers,
  bitmapIcons,
  flagSlot,
  popupBoxSize,
  popupCloseName,
  popupCloseButton,
  popupTextButton,
  pictureOverlayClose,
  popupDimsPage,
  popupTexts,
  richEditor,
  sourcePopupHead,
  sourcePopupTestsLabel,
  sourcePopupTest,
  sourceHistoryRows,
  textRepair,
  userHandles,
  exactText,
  nativeRest,
  nativeLineRest,
  cutTextTips,
  voteNames,
  submissionColumns,
];
