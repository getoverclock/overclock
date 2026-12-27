# Usage counts

Overclock counts which of its own features are used and sends the counts once a day. This page says how the client works. The server is a separate repository, `overclock-telemetry`.

## What a ping holds

`buildPing()` in `src/telemetry/ping.ts` makes the body for the request and for the "See what Overclock sends" view, so the view cannot differ from the request.

| Field             | Content                                                                                                                                                                        |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `v`               | Format version, 1                                                                                                                                                              |
| `ext`, `chrome`   | Extension version, Chrome major version                                                                                                                                        |
| `look`, `theme`   | Classic, light or dark; the theme id, or `user` for any theme a person added. The server stores a name it does not know as `other`, so a new theme needs a server deploy first |
| `band`            | One of five wide rating bands, from data already in the cache; `none` when signed out                                                                                          |
| `iw`              | ISO week of the install                                                                                                                                                        |
| `new`, `fw`, `fm` | 1 for the first ping ever, of the ISO week, of the month                                                                                                                       |
| `c`               | Counter name to number (1 to 99) of the active days before today that no ping carried yet; empty when no control was used                                                      |
| `s`               | Names of the settings of the flag list that are on                                                                                                                             |
| `id`, `cv`, `h`   | Never in 1.0, where [usage with a handle](#usage-with-a-handle) is switched off                                                                                                |
| `e`               | Error reports                                                                                                                                                                  |

The names are in `src/telemetry/counters.ts`. The server holds the same list. To add one: add it to the server first, then here, then call `count('<area>.<action>')` where the person uses the control. A counter counts a use of an Overclock control. It never counts a page visit and never carries a URL, a problem, a handle or text.

## How a count travels

1. `count()` adds 1 to a number in the page's memory. Nothing else happens at the click.
2. At most every 30 seconds, and when the page goes away, the page sends one message to the service worker. The popup sends after 1 second.
3. The service worker (`src/telemetry/usage-counts.ts`) alone writes the `telemetry` key of `storage.local`.
4. A UTC day is active when Overclock ran on at least one Codeforces page, also when no counted control was used. The first page of a day tells the service worker, after it is parsed and idle; later pages see the stored day and stay silent, so nothing counts pages. This message sets an alarm for one minute later. The alarm sends the ping if sending is allowed at that moment. In the 24 hours after the notice the alarm waits until they are over.
5. Only a 2xx answer deletes the sent counts. After any other answer the ping is tried again after 60 minutes, or later when the server says so in `Retry-After`, at most 3 times a day. Then the counts wait for the next active day and are added to that day's ping.

Only the store build has the server's address (`tools/build/usage-server.ts`). A development build builds the body and shows it, and sends nothing. A lab build sends to a collector on this machine that only `pnpm lab usage` starts.

The request goes from the service worker, so the manifest needs no permission and no host for it.

## Error reports

A ping also carries Overclock's own errors since the last ping, so that a feature that breaks after a change on Codeforces is seen. `src/telemetry/error-report.ts` makes a report only when the first file in the stack is one of the package's files. It holds the feature name, the error name, a scrubbed message and up to 3 places (`file:line:column`), at most 10 kinds of error and 20 times each. An error whose message holds text from outside, such as an answer of Codeforces, is thrown as `OutsideTextError` and reported without its message. Errors that do not fit in the 4096 bytes the server accepts wait for the next ping. An error alone does not make a day active.

Report a caught failure with `logError(feature, error)` (`src/core/features/error-log.ts`), which also writes it to the console. Keep the source maps of each store release to find a place in the source.

## Consent

`src/telemetry/consent.ts` holds every rule.

| Mode     | Who                                                                                                                                | Counting starts                 | Sending starts                                          |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | ------------------------------------------------------- |
| `notice` | Nobody today. With `TELEMETRY_CONSENT_MODE = 'notice'`: everyone outside the EU, the EEA and the UK                                | When the notice was first shown | On the first active day, 24 hours later at the earliest |
| `ask`    | Everyone (D237). The time zones of the EU, the EEA and the UK, checked on the device, stay in this mode whatever the constant says | On **Share counts**             | On the first active day, 24 hours later at the earliest |

- Nothing leaves in the 24 hours after the notice was first shown, whatever the answer. It is a duration, not a UTC day. `noticeAt` holds the start. A yes that synced from another browser starts its own 24 hours at the first use here. Turning the counts off clears `noticeAt`, so a new yes after a no starts 24 hours of its own.
- Before the notice was shown, a page and the service worker both drop every count.
- The setting `usageCounts` syncs, so "off" reaches every browser of the person. Off deletes the counts, clears the alarm and stops counting.
- A backup file may turn the counts off. It never turns them on, and it carries no state of the counts.

## Usage with a handle

**Switched off in 1.0 (D257).** `HANDLE_QUESTION_ON` in `src/telemetry/handle-question.ts` is false in every build: no card, no switch in the settings, and no `id`, `cv` or `h` in a report, also when this browser holds an earlier yes. Use of the popup is then part of the daily report. **Delete my data** shows only in a browser that still holds a number, and it still asks the server to delete it. To bring the question back, set the constant to true, raise `CONSENT_VERSION` so that no earlier yes counts, and put the texts back into the policy, the listing and [privacy.md](privacy.md); `texts.test.ts` fails until they are there. The rest of this section says how it works when it is on.

Only after a separate yes, the ping also carries `id` (a random UUID made at the yes), `cv` (the version of the consent text) and `h` (the Codeforces handle that agreed). The rules are in `src/telemetry/over-time.ts`. Without the yes, a ping never has one of these fields. A handle that was never asked is not stored.

- **One yes covers one handle.** Answers are stored per handle. While another handle or nobody is signed in, the ping has no `id`, no `cv` and no `h`. The same holds when somebody else made some of its counts, or when they were made before the yes. The other handle is asked once for its own answer.
- **Use of the popup never carries the number.** The popup does not know who is signed in. While a handle of the browser shares, its counts are stored apart (`popupDays`) and leave in a second report (`buildPopupReport()`), by the same rule for retries. The day's own report keeps the number and everything else.
- **The two reports should not look like a pair.** Sent together with one install week, theme and band, they would name the person. The popup report is `{"v": 1, "kind": "popup", "ext", "c"}` and nothing else; the server refuses any other field. `kind` keeps it out of the active users. It leaves two days after the use, one day after the report about the same day, at a random time within 4 hours and never within 10 minutes of a ping. The server stores these reports in a table of their own in random order, and keeps only sums after the day ends. What is left to match is the version and the day, which can still be enough while there are few users.
- **An error in the popup's own code goes with the ping**, because the popup report cannot carry errors. The server stores errors without the number.
- **The handle travels once per yes.** `h` is in each ping until one that carried it got a 2xx answer, then never again. The server never asks for it.
- **An id belongs to one yes of one handle.** The server keeps the first handle of an id for good, so every new yes makes a new id. Earlier ids are kept only for the deletion.
- The consent card shows only on the home page, the problem list and a profile, after 3 seconds without input, to a signed-in person who said yes to the counts, with 5 active days and 7 days since the install. Never in a contest, in Zen mode, while a practice timer runs in the page or while a verdict is judged. A no is final. A yes is asked again only when `CONSENT_VERSION` rises, and until then no field is sent. A card without an answer shows once more after 30 days to the first handle of a browser.
- The card says before the choice that the handle is sent, that it is linked to the usage data, and how it is kept and deleted. Its two buttons are equal and the yes names the act. It has three paragraphs, so that it can be read whole at 360 by 640; the rest stands in the view behind its link. The switch in the settings asks the same question. It needs a signed-in handle, so in the popup it can only turn off. Changing what is sent needs a new `CONSENT_VERSION`, a new text and a new question.
- Consent, ids and handles stay in `storage.local` of one browser. They never sync and no backup carries them.
- **Delete my data** stops the sharing and forgets the id and every count that waits on this browser at once, then asks the server to delete it. The server keeps a hash of the deleted id for 30 days to refuse replays, so a later yes makes a new id. Without an answer Overclock asks again each day for 30 days. Requests run one after the other, so a ping never reaches the server after the deletion of its id.
- The server does not verify the handle.
- Turning the anonymous counts off also ends sharing with a handle.

## The notice

The welcome page asks first (`src/entrypoints/welcome/`, D253). A yes or a no there is final. "Skip question", or "Skip the rest" after that step was shown, is one of the 3 times. A person who presses "Start with defaults" before that step gives no answer and is asked on Codeforces for the first time (D263).

`features/usage-notice/` shows the card in the toast corner, on the same pages and at the same moments as the consent card. The first showing counts after 5 seconds in front of the person or on an answer. The notice comes back on each such page until **OK** or **Turn off**, for at most 3 days after the first showing; then it counts as told. An ask card without an answer comes back on two later days, a week apart.

Both cards share `card.ts`. The title, the close button and the two answers stay in view and the text between them scrolls. Under 480 px the card is docked to the bottom edge and takes at most 60% of the window. The first Tab goes to the card, and Escape closes the two questions without an answer.

## Texts

Every text is in `src/telemetry/texts.ts`. The table in [privacy.md](privacy.md#sentences-about-usage-data) names the code and the test behind each sentence, and `texts.test.ts` fails when a sentence, a field or a kind of counter is missing there.

Lab browsers start with the notice marked as shown (`launchLab` in `tools/lab/browser.ts`), so every gate, the Classic gate included, sees the pages without it. `pnpm lab usage` starts without that mark and checks the notice, the ping, the off switch, the keys and the card in a window of 360 by 740 and 360 by 640.
