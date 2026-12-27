# Everything that Overclock stores

This page is made from `src/platforms/codeforces/stored-data.ts`. Do not edit it by hand. After a change there, run `pnpm vitest run src/platforms/codeforces/stored-data.test.ts -u`.

**A new key needs a line in that file** with its kind, its limit and what ends it, and a place in `WHOSE` of `stored-data.test.ts`. Without them the test fails.

**Several people can use one browser.** What says something about one account holds its handle, in the key or in the value, and only that account sees it (D299). Notes, themes and settings belong to the browser: every account in it sees them.

- **work:** what a person made. No cleanup and no Clear button may touch it.
- **cache:** can be read again from Codeforces. Clear cached data deletes it.
- **state:** a small note of Overclock to itself.
- **copy:** repeats a setting, for a page that draws before extension storage answers.

What each key holds, in the words for people, is in [privacy.md](privacy.md). When the cleanup runs is in [architecture.md](architecture.md#storage-and-cache).

## Storage of the extension

| Key                       | Kind  | Whose                                  | Limit and end                                                                                       | Written by                                                             |
| ------------------------- | ----- | -------------------------------------- | --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `note:*`                  | work  | this browser, by its person            | Only the person deletes it                                                                          | `src/platforms/codeforces/notes/saved-notes.ts`                        |
| `noteReviews`             | work  | this browser, by its person            | Only the person deletes it                                                                          | `src/platforms/codeforces/notes/saved-notes.ts`                        |
| `timer:*`                 | work  | one account, handle in the key         | Only the person deletes it                                                                          | `src/platforms/codeforces/features/practice-timer/index.ts`            |
| `draft:*`                 | work  | one account, handle in the key         | Only the person deletes it                                                                          | `src/platforms/codeforces/drafts.ts`                                   |
| `kept:*`                  | work  | this browser, by its person            | Only the person deletes it                                                                          | `src/platforms/codeforces/kept-tests.ts`                               |
| `userThemes`              | work  | this browser, by its person            | Only the person deletes it                                                                          | `src/themes/user-themes.ts`                                            |
| `settings`                | work  | this browser, by its person            | Only the person deletes it                                                                          | `src/settings/settings.ts`                                             |
| `rankRecord:*`            | state | one account, handle in the key         | one per account of the person, or Clear cached data                                                 | `src/platforms/codeforces/promotion/record-store.ts`                   |
| `shareCard`               | state | this browser, by its person            | one value, replaced                                                                                 | `src/platforms/codeforces/features/share-card/index.ts`                |
| `shareCardTurnedOn:*`     | state | one account, handle in the key         | one per account of the person                                                                       | `src/platforms/codeforces/features/share-card/index.ts`                |
| `acceptedDraft:*`         | state | one account, handle in the key         | one id and handle per draft that was accepted                                                       | `src/platforms/codeforces/drafts.ts`                                   |
| `draftOwner:*`            | state | one account, handle in the value       | one handle per draft of version 1 or 2; goes with the draft                                         | `src/platforms/codeforces/drafts.ts`                                   |
| `openSubmit:*`            | state | one account, handle in the key         | one per submit without an answer, until the answer, the next press or the daily cleanup after a day | `src/platforms/codeforces/open-submit.ts`                              |
| `editorSubmit`            | work  | this browser, by its person            | Only the person deletes it                                                                          | `src/platforms/codeforces/editor-submit/options.ts`                    |
| `keptComment:*`           | state | one account, handle in the value       | 30 days, daily cleanup                                                                              | `src/platforms/codeforces/kept-comments.ts`                            |
| `olderComment:*`          | state | one account, handle in the value       | 30 days and the newest 20, daily cleanup                                                            | `src/platforms/codeforces/kept-comments.ts`                            |
| `cache:*`                 | cache | public, or one account with its handle | 7 days, or the time to live when longer, daily cleanup                                              | `src/core/storage/cache.ts`                                            |
| `people`                  | cache | one account, handle in the value       | 2,000 visited and 500 looked up; 30 days unused, daily cleanup                                      | `src/platforms/codeforces/people/people-store.ts`                      |
| `peoplePictures`          | cache | one account, handle in the value       | one per friend; goes with people                                                                    | `src/platforms/codeforces/features/people-cache/index.ts`              |
| `organizationIndex`       | cache | public                                 | one value, replaced; goes with people                                                               | `src/platforms/codeforces/features/people-cache/index.ts`              |
| `writerCards`             | cache | public                                 | 30 days each, daily cleanup                                                                         | `src/platforms/codeforces/people/writer-cards.ts`                      |
| `seenPosts`               | cache | this browser                           | the newest 50                                                                                       | `src/platforms/codeforces/features/seen-posts/index.ts`                |
| `homeVisit`               | cache | this browser                           | one value, replaced                                                                                 | `src/platforms/codeforces/features/home-activity/index.ts`             |
| `today2:*`                | state | one account, handle in the key         | the day, daily cleanup                                                                              | `src/platforms/codeforces/features/command-palette/palette.ts`         |
| `ability:*`               | state | one account, handle in the key         | one per account of the person                                                                       | `src/platforms/codeforces/features/profile-insights/profile-panel.ts`  |
| `recent`                  | state | one account, handle in the value       | the newest 20                                                                                       | `src/platforms/codeforces/recent-visits.ts`                            |
| `lastFail`                | state | one account, handle in the value       | one value, replaced                                                                                 | `src/platforms/codeforces/live-judged.ts`                              |
| `submissionReads`         | state | this browser                           | one hour, at most 40                                                                                | `src/platforms/codeforces/submission-source.ts`                        |
| `live`                    | state | one account, handle in the value       | one day                                                                                             | `src/platforms/codeforces/live-submissions.ts`                         |
| `verdictSounds`           | state | this browser                           | the newest, dropped on each write                                                                   | `src/platforms/codeforces/verdict-sound.ts`                            |
| `contestSounds`           | state | this browser                           | one hour, dropped on each write                                                                     | `src/platforms/codeforces/contest-sound-claim.ts`                      |
| `noteFolds`               | state | this browser, by its person            | 6 hours, dropped on each write                                                                      | `src/platforms/codeforces/features/practice-timer/index.ts`            |
| `closedFriendGroups`      | state | this browser, by its person            | one list per way of grouping                                                                        | `src/platforms/codeforces/features/friends-page/friends-list.ts`       |
| `practiceChoices`         | state | this browser, by its person            | 90 days, daily cleanup                                                                              | `src/platforms/codeforces/practice/practice-choices.ts`                |
| `practiceUi`              | state | this browser, by its person            | one value, replaced                                                                                 | `src/platforms/codeforces/practice/practice-sources.ts`                |
| `unsentFavourite`         | state | one account, handle in the value       | the next page                                                                                       | `src/platforms/codeforces/features/problem-page/favourite-button.ts`   |
| `homeMarkDrawing`         | state | this browser                           | one value, replaced                                                                                 | `src/platforms/codeforces/home-marks/drawing-loader.ts`                |
| `fullScreenHints`         | state | this browser                           | one value, replaced                                                                                 | `src/platforms/codeforces/features/full-screen/index.ts`               |
| `leftZen`                 | state | this browser                           | one value, replaced                                                                                 | `src/platforms/codeforces/features/zen-mode/left-zen.ts`               |
| `cleanedAt`               | state | this browser                           | one value, replaced                                                                                 | `src/platforms/codeforces/expired-data.ts`                             |
| `telemetry`               | state | this browser                           | the days not yet sent                                                                               | `src/telemetry/usage-counts.ts`                                        |
| `pause`                   | state | this browser                           | the end of the pause                                                                                | `src/core/availability/pause-keeper.ts`                                |
| `remoteFlags`             | state | this browser                           | one value, replaced                                                                                 | `src/core/availability/flags-keeper.ts`                                |
| `picturePacks`            | state | this browser                           | one per pack                                                                                        | `src/platforms/codeforces/pictures/pack-keeper.ts`                     |
| `pictureOfferClosed`      | state | this browser                           | one value, replaced                                                                                 | `src/platforms/codeforces/pictures/pack-control.ts`                    |
| `editorSubmitWaiting`     | state | this browser, by its person            | 10 minutes                                                                                          | `src/platforms/codeforces/editor-submit/keeper.ts`                     |
| `verdictBadge`            | state | this browser                           | the browser session                                                                                 | `src/platforms/codeforces/features/live-verdict/background-signals.ts` |
| `verdictNotifications`    | state | this browser                           | the browser session                                                                                 | `src/platforms/codeforces/features/live-verdict/background-signals.ts` |
| `stateBeforeFullScreen:*` | state | this browser                           | the full screen, or the browser session                                                             | `src/platforms/codeforces/features/full-screen/window-full-screen.ts`  |

## Storage of the site

Codeforces' own `localStorage` and `sessionStorage`. The 5 MB of `localStorage` are shared with Codeforces, so nothing here may grow for ever.

| Key                        | Kind  | Whose                                  | Limit and end                                   | Written by                                                            |
| -------------------------- | ----- | -------------------------------------- | ----------------------------------------------- | --------------------------------------------------------------------- |
| `oc-theme`                 | copy  | this browser, by its person            | one value, replaced                             | `src/themes/theme-controller.ts`                                      |
| `oc-theme-auto`            | copy  | this browser, by its person            | one value, replaced                             | `src/themes/theme-controller.ts`                                      |
| `oc-user-themes`           | copy  | this browser, by its person            | as many as the person has                       | `src/themes/theme-controller.ts`                                      |
| `oc-ds`                    | copy  | this browser, by its person            | one value, replaced                             | `src/themes/design-system-controller.ts`                              |
| `oc-bar-style`             | copy  | this browser, by its person            | one value, replaced                             | `src/themes/bar-style-controller.ts`                                  |
| `oc-reading`               | copy  | this browser, by its person            | one value, replaced                             | `src/platforms/codeforces/reading-width.ts`                           |
| `oc-problem-id`            | copy  | this browser, by its person            | one value, replaced                             | `src/platforms/codeforces/problem-id.ts`                              |
| `oc-problem-rows`          | copy  | this browser, by its person            | one value, replaced                             | `src/platforms/codeforces/problem-rows.ts`                            |
| `oc-problem-layout`        | copy  | this browser, by its person            | one value, replaced                             | `src/platforms/codeforces/problem-layout.ts`                          |
| `oc-desk-ratio`            | copy  | this browser, by its person            | one value, replaced                             | `src/platforms/codeforces/problem-layout.ts`                          |
| `oc-bench-ratio`           | copy  | this browser, by its person            | one value, replaced                             | `src/platforms/codeforces/problem-layout.ts`                          |
| `oc-samples-ratio`         | copy  | this browser, by its person            | one value, replaced                             | `src/platforms/codeforces/problem-layout.ts`                          |
| `oc-problem-list-settings` | copy  | this browser, by its person            | one value, replaced                             | `src/platforms/codeforces/features/spoiler-guard/index.ts`            |
| `oc-profile-layout`        | copy  | this browser, by its person            | one value, replaced                             | `src/platforms/codeforces/profile-layout.ts`                          |
| `oc-contests-layout`       | copy  | this browser, by its person            | one value, replaced                             | `src/platforms/codeforces/contests-layout.ts`                         |
| `oc-table-columns`         | copy  | this browser, by its person            | one row per kind of table                       | `src/platforms/codeforces/table-column-choice.ts`                     |
| `oc-table-columns-unsaved` | copy  | this browser, by its person            | one value, replaced                             | `src/platforms/codeforces/table-column-choice.ts`                     |
| `oc-sheet-width:*`         | copy  | this browser, by its person            | one per side sheet                              | `src/platforms/codeforces/ui/side-sheet-resize.ts`                    |
| `oc-favourite-icon`        | copy  | this browser, by its person            | one value, replaced                             | `src/platforms/codeforces/favourite-icon.ts`                          |
| `oc-new-entry-link`        | state | one account, handle in the value       | one value, replaced                             | `src/platforms/codeforces/new-entry-link.ts`                          |
| `oc-friend-marks-off`      | copy  | this browser, by its person            | one value, replaced                             | `src/platforms/codeforces/components/user-handle/friend-marks.ts`     |
| `oc-palette-off`           | copy  | this browser, by its person            | one value, replaced                             | `src/platforms/codeforces/palette-people-search.ts`                   |
| `oc-place-pictures-off`    | copy  | this browser, by its person            | one value, replaced                             | `src/platforms/codeforces/ratings/early-switch.ts`                    |
| `oc-organization-card-off` | copy  | this browser, by its person            | one value, replaced                             | `src/platforms/codeforces/ratings/early-switch.ts`                    |
| `oc-zen`                   | copy  | this browser, by its person            | one value, replaced                             | `src/platforms/codeforces/zen-state.ts`                               |
| `oc-paused`                | copy  | this browser, by its person            | one value, replaced                             | `src/core/availability/page-start.ts`                                 |
| `oc-flags`                 | copy  | this browser, by its person            | one value, replaced                             | `src/core/availability/page-start.ts`                                 |
| `oc-picture-packs`         | copy  | this browser, by its person            | the names of the packs that are here            | `src/platforms/codeforces/pictures/stored-pictures.ts`                |
| `oc-api-sent-at`           | state | this browser                           | one value, replaced                             | `src/platforms/codeforces/api/turn.ts`                                |
| `oc-request-rest`          | state | this browser                           | the next answer                                 | `src/platforms/codeforces/request-pace.ts`                            |
| `oc-background-at`         | state | this browser                           | one value, replaced                             | `src/platforms/codeforces/request-pace.ts`                            |
| `oc-code-size`             | state | this browser, by its person            | one value, replaced                             | `src/platforms/codeforces/features/problem-page/code-text-size.ts`    |
| `oc-bar-handle`            | state | one account, handle in the value       | one value, replaced                             | `src/platforms/codeforces/signed-in-account.ts`                       |
| `oc-friend-list`           | state | one account, handle in the value       | one value, replaced                             | `src/platforms/codeforces/components/user-handle/friend-store.ts`     |
| `oc-friends-page`          | state | this browser, by its person            | one value, replaced                             | `src/platforms/codeforces/features/friends-page/last-visit.ts`        |
| `oc-last-contest`          | state | this browser                           | one value, replaced                             | `src/platforms/codeforces/features/site-header/page-head.ts`          |
| `oc-own-rating`            | state | one account, handle in the value       | one value, replaced                             | `src/platforms/codeforces/own-rating.ts`                              |
| `oc-replay-button-until`   | state | one account, handle in the value       | 3 days after a promotion, at the next page      | `src/platforms/codeforces/promotion/replay.ts`                        |
| `oc-has-ability`           | state | this browser                           | one value, replaced                             | `src/platforms/codeforces/features/problem-lists/contest-page.ts`     |
| `oc-registered-contests`   | state | one account, handle in the value       | the newest                                      | `src/platforms/codeforces/my-contests.ts`                             |
| `oc-contest-plans`         | state | public                                 | the 20 newest contests                          | `src/platforms/codeforces/my-contests.ts`                             |
| `oc-contest-ends-at`       | state | this browser                           | one value, replaced                             | `src/platforms/codeforces/contest-clock.ts`                           |
| `oc-round-times`           | state | public, or one account with its handle | the end of each round                           | `src/platforms/codeforces/round-times.ts`                             |
| `oc-virtual-run-ends-at`   | state | one account, handle in the value       | one value, replaced                             | `src/platforms/codeforces/virtual-contest.ts`                         |
| `oc-contest-grid`          | state | this browser, by its person            | one value, replaced                             | `src/platforms/codeforces/components/contest-grid/grid-view-state.ts` |
| `oc-own-places`            | state | one account, handle in the value       | one value, replaced                             | `src/platforms/codeforces/skin/adapters/ratings/place-memory.ts`      |
| `oc-ratings-countries`     | state | public                                 | one per country                                 | `src/platforms/codeforces/skin/adapters/ratings/place-memory.ts`      |
| `oc-ratings-cities`        | state | public                                 | one name per city with a rating list            | `src/platforms/codeforces/skin/adapters/ratings/place-memory.ts`      |
| `oc-ratings-places`        | state | public, or one account with its handle | the 20 visited last                             | `src/platforms/codeforces/skin/adapters/ratings/place-memory.ts`      |
| `oc-aside-open:*`          | state | this browser, by its person            | one per box that folds                          | `src/platforms/codeforces/skin/adapters/aside-blocks.ts`              |
| `oc-contest-debrief:*`     | state | one account, handle in the value       | the 100 newest contests                         | `src/platforms/codeforces/features/contest-debrief/debrief-place.ts`  |
| `oc-contest-unrated:*`     | state | public                                 | the 100 newest contests                         | `src/platforms/codeforces/features/problem-lists/contest-page.ts`     |
| `oc-contest-clock:*`       | state | one account, handle in the value       | the tab                                         | `src/platforms/codeforces/contest-clock.ts`                           |
| `oc-contest-rank:*`        | state | one account, handle in the value       | the tab                                         | `src/platforms/codeforces/contest-clock.ts`                           |
| `oc-popup-text:*`          | state | one account, handle in the value       | the post of the text, an empty text, or the tab | `src/platforms/codeforces/skin/adapters/popup-texts.ts`               |
| `oc-timer-for-reload:*`    | state | one account, handle in the key         | the next load of the page, or the tab           | `src/core/features/reload-text.ts`                                    |
| `oc-code-for-reload:*`     | state | one account, handle in the key         | the next load of the page, or the tab           | `src/core/features/reload-text.ts`                                    |
| `oc-note-for-reload:*`     | state | this browser, by its person            | the next load of any page, or the tab           | `src/core/features/reload-text.ts`                                    |
| `oc-comment-for-reload:*`  | state | one account, handle in the value       | the next load of any page, or the tab           | `src/core/features/reload-text.ts`                                    |
| `oc-comment-posted`        | state | this browser                           | the next load of the page, or the tab           | `src/platforms/codeforces/features/comment-editor/editor-host.ts`     |
| `oc-practice-scroll`       | state | this browser                           | the tab                                         | `src/platforms/codeforces/features/practice-view/practice-view.ts`    |
| `oc-import-result`         | state | this browser                           | the next draw of the popup                      | `src/entrypoints/popup/main.ts`                                       |
| `oc-dev-*`                 | state | this browser                           | the tab                                         | `src/platforms/codeforces/contests-layout.ts`                         |
