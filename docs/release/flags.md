# Remote flags

A small JSON file on the web can switch a broken part of Overclock off, without a store review. It holds names and one sentence. It never holds code, markup, a selector or an address, because Chrome Web Store forbids remote code.

The address is `FLAGS_ADDRESS` in `src/core/availability/flags-address.ts`: https://overclock.page/flags.json, a file in the `public/` folder of the website. An empty address turns the flags off: nothing is fetched.

## The host

- An `https` address that does not change and does not redirect. A redirect is refused.
- It must send the header `Access-Control-Allow-Origin: *`. Overclock asks for no permission for this host, so the browser blocks an answer without that header.
- It must not be a Codeforces host.
- Use a host whose cache is short. Overclock asks with `no-store`, but a cache on the server side can still delay an edit.

## The file

```json
{
  "v": 1,
  "notice": "Inline submit is off while we fix a Codeforces change.",
  "rules": [{ "off": ["setting:inlineSubmit", "feature:problem-peek"], "upTo": "1.0.3" }]
}
```

| Field    | Meaning                                                                                                                                     |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `v`      | Always the number `1`.                                                                                                                      |
| `notice` | Plain text for the popup, at most 160 characters. The popup shows it only while a rule applies to the version. Without it, a standard line. |
| `rules`  | A list. Every rule that fits the version applies.                                                                                           |
| `off`    | The names to switch off, from the list below.                                                                                               |
| `upTo`   | The last version the rule is for, that version included. Without it the rule is for every version, also the one with the fix.               |

Always write `upTo`. Then the version with the fix works at once, and the file needs no second edit.

[`flags.example.json`](flags.example.json) is a valid file that a test reads.

**A bad file changes nothing.** Overclock refuses the whole file when it is over 4 KB, is not JSON, has another `v` or has one value of a wrong type. The last good file stays in force. A name that a version does not know is skipped, and the rest of the file applies.

**To lift every flag,** publish `{ "v": 1, "rules": [] }`. Do not delete the file: a missing file is an error, so the last good file stays in force.

## What each kind does

| Name             | Effect                                                                                                                                                                                                                                                                                                                          |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `setting:<key>`  | The setting reads as off. Its row in Customize Overclock and in the popup is disabled and says "Switched off for now while a problem is fixed". The person's own choice stays saved and comes back after.                                                                                                                       |
| `feature:<name>` | The feature does not start on any page. The rows of the settings that only this feature reads are off as above, and the command palette does not offer its commands (`settings-ui/setting-features.ts`). Its entries elsewhere go too: in the top bar, the account menu, the menu of Classic, the problem head and the key map. |
| `adapter:<name>` | One change that the looks make to a block of Codeforces does not happen. The name is the `name` of the adapter in `src/platforms/codeforces/skin/adapters`. Load the page with it first: styles that count on the adapter may look wrong without it.                                                                            |
| `skin`           | Every page is drawn as Classic. The saved theme stays.                                                                                                                                                                                                                                                                          |
| `all`            | Nothing of Overclock runs, as when it is paused. The popup says so and has no button to turn it on.                                                                                                                                                                                                                             |

Use the smallest name that covers the fault: a setting before a feature, a feature or an adapter before `skin`, and `all` last.

Two names show what a person chose to hide: `setting:hideTags` and `feature:spoiler-guard`. Use them only when the page is broken without them.

## How late a flag arrives

- Overclock asks at most once every 3 hours, and when the browser starts if the last request is that old. A flag reaches an open browser within 3 hours.
- A page that is already open keeps what it runs. The flag applies when the page is loaded the next time.
- After a failed request it asks again 3 hours later.

## Edit the file from a phone

1. Open the file on the site of its host and edit it there.
2. Change only the text between quotes. Copy names from this page.
3. Save, then open the address in a browser. It must show the new text, and it must start with `{` and end with `}`.

## Check that a flag arrived

1. Open the popup. While a flag applies, it shows the notice at the top.
2. For the details, open `chrome://extensions`, turn on Developer mode, open the service worker of Overclock and run `chrome.storage.local.get('remoteFlags')`. `askedAt` is the time of the last request in milliseconds, and `file` is the last good file.

## Every name

A test fails when this list is not the list of the code (`src/platforms/codeforces/flag-names.ts`).

- **Whole look or everything:** `skin`, `all`.
- **Skin adapters:** `adapter:<name>` for every adapter; the list is `SKIN_ADAPTERS` in the code.
- **Settings:** `setting:showUnrated`, `setting:solveChance`, `setting:hideTags`, `setting:revealAfterSolve`, `setting:hideRatingsInVirtual`, `setting:inlineSubmit`, `setting:editorColors`, `setting:quickLinks`, `setting:contestRatings`, `setting:contestSolveCounts`, `setting:problemRowColours`, `setting:commentEditor`, `setting:profilePanel`, `setting:nativeRatingGraph`, `setting:vividColors`, `setting:cleanMode`, `setting:practiceTimer`, `setting:notes`, `setting:practicePage`, `setting:practiceStrip`, `setting:practiceLeftOpen`, `setting:practiceFacts`, `setting:noteToolbar`, `setting:zenMode`, `setting:samplesBeforeSubmit`, `setting:standingsCard`, `setting:solutionsBox`, `setting:palette`, `setting:singleKeyShortcuts`, `setting:peopleSearch`, `setting:debrief`, `setting:psHideSolved`, `setting:liveVerdict`, `setting:soundEnabled`, `setting:verdictNotifications`, `setting:verdictInTabTitle`, `setting:toolbarBadge`, `setting:verdictAnimation`, `setting:rankUpMoment`, `setting:hoverCards`, `setting:userCards`, `setting:friendMarks`, `setting:writerPhotos`, `setting:friendsSortReversed`, `setting:friendsPictures`, `setting:placePictures`, `setting:organizationCard`, `setting:homeSeenLine`, `setting:contestTimeLine`, `setting:showMyRankInContest`.
- **Features:** `feature:site-header`, `feature:settings-panel`, `feature:profile-card`, `feature:profile-insights`, `feature:live-verdict`, `feature:spoiler-guard`, `feature:problem-page`, `feature:problem-desk`, `feature:problem-lists`, `feature:command-palette`, `feature:practice-timer`, `feature:notes-view`, `feature:practice-view`, `feature:zen-mode`, `feature:contest-facts`, `feature:contest-time-line`, `feature:contest-sounds`, `feature:standings-card`, `feature:ratings-names`, `feature:friends-page`, `feature:submit-page`, `feature:problem-peek`, `feature:blog-entry-reading-width`, `feature:seen-posts`, `feature:home-activity`, `feature:contest-debrief`, `feature:debrief-marks`, `feature:contest-list`, `feature:copy-feedback`, `feature:back-to-top-keyboard`, `feature:favourite-stars`, `feature:full-screen`, `feature:hover-cards`, `feature:user-handles`, `feature:comment-editor`, `feature:talk-window`, `feature:people-cache`, `feature:usage-notice`, `feature:rank-up`, `feature:editor-submit` (full build only).
