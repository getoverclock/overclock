# Invariants: what must not break

These rules are the core of Overclock. A change that breaks one is wrong, even when every page looks fine. Each rule names the decision or incident behind it and the check that enforces it. The ids (D17, RC-14, G-46) are rows of the [decision log](decision-log.md).

Unit tests run in `pnpm check` and in CI. The lab gates (`pnpm lab classic-native`, `pnpm lab perf-sweep`, `pnpm lab audit`) run by hand before a merge; CI does not run them ([testing.md](../testing.md)).

| Rule                                                                                                                            | Main guard                                          |
| ------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| [a. Classic is native](#a-classic-is-native)                                                                                    | `classic-native.test.ts`, `pnpm lab classic-native` |
| [b. Never reparent a native node](#b-never-reparent-a-native-node-that-codeforces-scripts-bind-to)                              | `site-bound-nodes.test.ts`                          |
| [c. Data colors stay vivid](#c-data-colors-stay-vivid-in-every-theme)                                                           | `rating-graph/colors.test.ts`                       |
| [d. Text colors never point at surfaces](#d-text-colors-never-point-at-surface-tokens)                                          | `text-color-roles.test.ts`                          |
| [e. Colors only through role tokens](#e-colors-only-through-role-tokens)                                                        | `no-color-literals.test.ts`, Stylelint              |
| [f. No bulk reads, no session for bulk reads](#f-never-bulk-read-codeforces-and-never-use-the-signed-in-session-for-bulk-reads) | `submission-source.test.ts`, `client.test.ts`       |
| [g. The lab stays offline](#g-the-lab-stays-offline-and-read-only)                                                              | `tools/lab/offline.test.ts`, `pnpm lab offline`     |
| [h. No account-changing action](#h-no-account-changing-action-by-tools-or-tests)                                                | Lab structure; review                               |
| [i. One skin engine, themes are config](#i-one-skin-engine-themes-are-config)                                                   | `skin-only-restyling.test.ts`, compiler tests       |
| [j. Proper fixes with a regression guard](#j-proper-fixes-with-a-regression-guard)                                              | Review                                              |
| [k. Performance budgets](#k-performance-budgets)                                                                                | `pnpm lab perf-sweep`                               |
| [l. No expensive selector shapes](#l-no-expensive-selector-shapes)                                                              | Stylelint `overclock/cheap-selectors`               |
| [m. Structure markers are data attributes](#m-structure-markers-are-data-attributes)                                            | `structure-markers.test.ts`                         |
| [n. Open tabs survive an extension reload](#n-open-tabs-survive-an-extension-reload-or-update)                                  | `extension-context.test.ts`                         |
| [o. Paused means native](#o-paused-means-native)                                                                                | `pnpm lab classic-native --paused`                  |

## a. Classic is native

- **Rule:** In Classic every Codeforces block looks, sits and reads exactly as with the extension off; Overclock only adds its own tools next to it.
- **What Overclock may add** (D99):
  - A block between Codeforces blocks. It may move what follows it down, and the plain containers around it (`div`, `form`, `body`) may get taller.
  - A tool inside a Codeforces line, cell or menu, when it takes no room: out of the flow, so no Codeforces element changes its width, height, number of lines, text or text decoration. Rows, cells, headings, paragraphs, list items and links never change size, also when they hold the tool.
  - A stand-in for a native control, only by a decision, named in `CLASSIC_STAND_INS` (`tools/lab/classic-boxes.ts`), and with the box of the control it replaces. Today that is the language select of the submit and custom test forms (D17d).
  - A layer that the user opens. It lies over the page: nothing of Codeforces covers it.
- **Why:** The project decided that Classic keeps everything original, including the profile section (D17, with the details in D17a to D17f). At the first gate run only 2 of 52 pages were pixel equal.
- **Guard:**
  - `src/platforms/codeforces/themes/classic-native.test.ts`, describe "Classic leaves Codeforces as Codeforces draws it": "styles a Codeforces element only under html.oc-skin, html[data-oc-ds] or a class the user turns on", "flags a rule that restyles a Codeforces element outside the palette guard", "runs only adapters that leave Codeforces as it is in Classic".
  - `src/platforms/codeforces/features/profile-card/profile-card.test.ts`: "shows the Codeforces profile as drawn in Classic, with every Overclock part hidden".
  - Lab gate `pnpm lab classic-native --build <name> --out <dir>` (`tools/lab/classic-native.ts`), two checks on every lab page: with Overclock's nodes hidden, Classic equals the extension off pixel for pixel; with them in place, every Codeforces element keeps its size, lines, text and decoration (`tools/lab/classic-boxes.ts`). Manual, not in CI.
  - Lab check `pnpm lab layers --build <name>` (`tools/lab/layers.ts`): opens every Overclock layer with real input; the page covers none of its points or controls. Manual, not in CI.

## b. Never reparent a native node that Codeforces scripts bind to

- **Rule:** An adapter never moves a native node that Codeforces scripts bind to or find by position; Overclock places its own controls and forwards to the native ones.
- **Why:** RC-14: an adapter moved `.datatable .filter` into the filter bar, and table search stopped working on the problemset, status and past contests (severity 1). The same class of bug: G-26 and E-4, where an svg inside the submit form broke Codeforces' `className.split`.
- **Guard:**
  - `src/platforms/codeforces/skin/adapters/site-bound-nodes.test.ts`, describe "site-bound table tools": "keep every ancestor Codeforces gave them after every skin adapter ran, so its scripts still find them".
  - The svg rule (E-4) has no automated guard.

## c. Data colors stay vivid in every theme

- **Rule:** Rank colors, verdict colors and the rating graph bands are never dimmed by mode; surfaces and text follow the theme, data marks do not.
- **Why:** D19: the dark rating graph looked dull next to Codeforces' original colors.
- **Guard:**
  - `src/platforms/codeforces/rating-graph/colors.test.ts`, describe "rating graph colors": "uses the same band colors in light and dark themes", "reads the $id band name at 4.5:1 or more", "separates the line and the points from the $id band at 3:1 or more".
  - The profile "Solved by rating" bars read the same band tokens (`--oc-rank-<id>-band`) as the rating graph (owner decision 2026-12-20, profile redesign). No automated guard for rating chips; they are still dimmed in dark themes (N-1).

## d. Text colors never point at surface tokens

- **Rule:** A text color uses a text role; a surface, line or state role colors text only when the same rule fills the area behind it.
- **Why:** The move from literals to roles mapped ten text colors to surface, line and pressed roles; in dark themes typed code, the source viewer, the sample diff and the verdict pill fell to 1.1 to 1.7 contrast (G-46, b060f1f).
- **Guard:**
  - `src/themes/text-color-roles.test.ts`, describe "text colors": "never use a surface, line or state role unless the same rule fills the area behind the text".
  - Lab audit rule form-text-contrast: `src/platforms/codeforces/dev/design-audit-rules.test.ts`, describe "form text contrast". Run with `pnpm lab audit`.

## e. Colors only through role tokens

- **Rule:** Stylesheets and scripts that draw on Codeforces take every color from a role variable; only token files and generated files hold color values.
- **Why:** A new palette theme must apply fully with no stylesheet change; about 470 color literals were removed (G-25). The theme engine design keeps derived colors out of themes (P-4).
- **Guard:**
  - `src/themes/no-color-literals.test.ts`, describe "color literals": "appear in no TypeScript file that draws on Codeforces: colors come from CSS role variables", "keeps every exempt file on the list only while it still needs it". The one exempt file is `src/platforms/codeforces/features/live-verdict/verdict-signals.ts` (`SIGNAL_COLORS`, browser surfaces outside the page theme, G-28).
  - Stylelint in `stylelint.config.ts`: `color-no-hex`, `color-named` and `function-disallowed-list` on `src/**/*.css`, with token files exempt.
  - Skin compiler: `tools/skin/compiler/compile.test.ts`, "refuses anything that would tie the skin to one theme".
  - `src/styles/own-component-tokens.test.ts`: Overclock's own components have every token and role in every look.

## f. Never bulk-read Codeforces, and never use the signed-in session for bulk reads

- **Rule:** Overclock reads Codeforces data through the public API without cookies, one call at a time, and caches the answers; reads that need the session (submission source and tests) have an hourly cap.
- **Why:** Codeforces restricts an account that opens about 100 submissions in one hour (G-37), and the API allows about one call per 2 seconds (G-2).
- **Budgets and where they live:**
  - API: one limit for all tabs of a host, at least 2100 ms between calls, `credentials: 'omit'`, at most 2 requests for a call that a person waits for, the second after the shared rest, and 1 for the background, for a verdict and after a 403. `MIN_INTERVAL_MS` in `src/platforms/codeforces/api/client.ts`.
  - Background requests of every kind (D297): one at a time over all tabs, at least 3 s after the answer before. After an error they rest 3 s, doubled with each one, 5 minutes at most, or as long as `Retry-After` names. `src/platforms/codeforces/request-pace.ts`.
  - A plain no (D304), such as a 404 or a call that `FAILED`, lets nothing rest. A view and the background of one page do not ask the same address again for 5 minutes. `NO_COUNTS_FOR_MS` in the same file.
  - Session reads of submissions: 40 per hour, counted in `storage.local`. `SUBMISSION_READS_PER_HOUR` in `src/platforms/codeforces/submission-source.ts`.
  - Friends for the palette (D203): one `user.info` per about 450 friends at most once a day, without cookies, at least 3 s after the request before it, never while a contest runs. `DAY_MS` in the same file, `BACKGROUND_GAP_MS` in `src/platforms/codeforces/request-pace.ts`.
  - People search, the one bounded exception (D112), with the session because Codeforces refuses these pages without its cookies: weekly, the own profile page and at most 30 rating pages of the user's organization, one at a time, at least 3 s after each answer, never while a contest runs, and only after the user turns it on (`peopleSearch`, off by default). `MAX_ORGANIZATION_PAGES` in `src/platforms/codeforces/features/people-cache/index.ts`.
  - Cache: time to live per query (1 minute to 30 days) in `src/platforms/codeforces/api/queries.ts`, stored by `src/core/storage/cache.ts`, which deletes an entry 7 days after its load, or at its time to live when that is longer.
  - Lab mirror, when filling its cache: `/api/` at most once per 2200 ms and at most 2 other requests at once, without cookies. `API_SPACING_MS` and `MAX_PARALLEL_UPSTREAM` in `tools/lab/server.ts`.
- **Guard:**
  - `src/platforms/codeforces/submission-source.test.ts`, describe "submissionReadAllowance": "allows a read while the last hour holds fewer reads than the allowance", "asks to wait until the oldest read of the hour is one hour old", "forgets reads older than one hour".
  - `src/platforms/codeforces/features/people-cache/index.test.ts`, describe "people refresh"; `src/core/storage/cache.test.ts`, describe "cache lifetime".
  - `src/platforms/codeforces/api/client.test.ts`, describe "callApi": "retries a rate-limited call and returns the result"; describe "one API limit for all tabs of a host": "lets 10 tabs ask 3 times each without a refusal, and the visible tab goes first".
  - `src/core/storage/cache.test.ts`: "loads once and serves the stored value while it is fresh", "shares one storage read between callers that read the same entry at the same time".
  - `src/platforms/codeforces/api/every-call.test.ts`: each API call after a refusal, an empty answer, "limit exceeded" and no answer, with the spacing of 2 s and without cookies.
  - `src/platforms/codeforces/request-pace.test.ts`, describe "the background requests of all tabs", "what a person waits for" and "every request to Codeforces": "goes through the shared pace, and a new reader must name who asks".

## g. The lab stays offline and read only

- **Rule:** No lab run contacts Codeforces or any other outside host. The mirror serves saved pages only and answers every request that is not a GET with 403. Only the mirror fetches from Codeforces, and only when `OC_LAB_LIVE=1` is set. The lab browser resolves no host name except `127.0.0.1` and `localhost`, so no request of any protocol leaves the machine.
- **Why:** A path that was neither saved nor cached made the mirror fetch it from Codeforces during test runs (G-36). The lab exists so that many checks run at once and nothing can be submitted (G-22). On 2026-12-19 a `pnpm lab shot` run still reached `pubsub.codeforces.com` over a WebSocket, because the old block matched only `http` and `https` URLs.
- **Guard:** `tools/lab/offline.test.ts` (in `pnpm check`) fails when a lab browser starts without the host rules `MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost`. `pnpm lab offline --build <name>` loads lab pages in a real lab browser, records every network target from DevTools Network events (WebSockets included) and exits 1 when an outside host answered. The mirror rule lives in `tools/lab/server.ts` (offline miss returns 404, non-GET returns "the lab is read only").

## h. No account-changing action by tools or tests

- **Rule:** No tool, test or lab run submits a solution, presses Submit or Hack, registers for a contest, sends a message or changes account settings or the saved extension settings.
- **Why:** Tools run next to a signed-in Codeforces account. D11 states it for the Hack button: never press it in any test. G-22 built the lab so that nothing in it can sign in or submit.
- **Guard:** No automated guard for real Chrome. In the lab the guard is structural: the mirror refuses every non-GET request and the lab browser cannot reach codeforces.com (`tools/lab/server.ts`, `tools/lab/browser.ts`, `docs/lab.md`).

## i. One skin engine; themes are config

- **Rule:** Only the skin engine restyles Codeforces in palette themes, and a theme is one token file with no rule of its own; no rule or adapter names a theme.
- **Why:** Lava became one palette theme and the legacy native skin was removed (G-40); every theme, including a user theme, must work with no extra rule (E-3, G-38).
- **Guard:**
  - `src/platforms/codeforces/themes/skin-only-restyling.test.ts`, describe "palette themes are drawn only by the skin engine": "leaves restyling Codeforces under html.oc-skin or html[data-oc-ds] to the skin engine", "lists only exemptions that still restyle Codeforces in palette looks".
  - `tools/skin/compiler/compile.test.ts`: "refuses anything that would tie the skin to one theme", "refuses raw Codeforces names outside the catalog", "allows a light or dark branch only in a design system file, with its reason, and reports it".
  - `src/themes/theme-file.test.ts`, describe "theme files": "match the JSON Schema: the same required base colors and the same overridable roles as the engine".
  - Stylelint `selector-disallowed-list` in `stylelint.config.ts` rejects selectors keyed to a theme.

## j. Proper fixes with a regression guard

- **Rule:** A fix changes the rule that caused the bug (catalog name, kit rule, adapter or token) so every page gets it, and adds a test or lab check that fails if the bug returns.
- **Why:** The project's standing rule for fix rounds is to fix causes, not cases, and always ship a proper fix. RC-14 is the model: the fix came with `site-bound-nodes.test.ts`; D15 came with a test on the profile fixtures.
- **Guard:** No automated guard; this is a review rule. CI runs every unit test, so a guard test, once written, holds.

## k. Performance budgets

- **Rule:** On every measured page Overclock stays within the lab budgets: layout shift 0.2 (problem page 0.05), contrast guard work at load 50 ms, at most 2 idle guard wakes, 1 settings read per page, and style recalculation at most the page without Overclock plus 40 ms.
- **Why:** The long blog entry in Dark recalculated styles in 561 ms against 22 ms with the extension off (G-32); pages read the settings 5 to 8 times (G-24).
- **Guard:** `pnpm lab perf-sweep --build <name> --out <dir>` exits non-zero when a budget in `BUDGETS` (`tools/lab/perf.ts`) breaks. Manual, not in CI.

## l. No expensive selector shapes

- **Rule:** No `:has()` anchored on html, body or a page container, no subject only inside `:is()`, `:where()` or `:not()`, and no class substring match.
- **Why:** Eight `:has()` rules made every DOM insertion restyle the whole page; selector time fell from 901 ms to 81 ms after their removal (G-33).
- **Guard:** Stylelint rule `overclock/cheap-selectors` in `stylelint.config.ts`; `tools/selector-cost/selector-cost.test.ts`; `tools/skin/compiler/compile.test.ts`, "rejects selector shapes that restyle the whole page or test every element".

## m. Structure markers are data attributes

- **Rule:** Adapters mark Codeforces elements with `data-oc-*` attributes and never add an oc- class to them; an oc- class marks only Overclock's own elements.
- **Why:** The contrast guard skips everything under an oc- class, so one marker on `#pageContent` stopped it on the API page in Dark: 0 colors fixed instead of 118 (G-34).
- **Guard:** `src/platforms/codeforces/skin/adapters/structure-markers.test.ts`, describe "structure markers": "are data-oc attributes, never oc- classes, because the contrast guard skips everything under an oc- class", "add no oc- class to Codeforces elements". `src/themes/contrast-guard-markers.test.ts`: "recolors unreadable text under a marked container and skips Overclock elements".

## n. Open tabs survive an extension reload or update

- **Rule:** When the extension context is gone, scripts in open tabs stop quietly, switch off each own control that needs the extension, keep the others, all links and the fields of Codeforces working, and offer one reload notice. No reload that we offer loses a text (D308).
- **Why:** A script left in an open tab threw "Extension context invalidated" when the timer saved on page hide, and the verdict poll kept calling the extension (G-15).
- **Guard:** `tools/lab/checks/after-update.mts`, `src/platforms/codeforces/controls-after-update.test.ts`, and `src/core/features/extension-context.test.ts`, describe "extension context": "stops Overclock controls and shows one reload notice once the extension is gone", "keeps Codeforces links and typing in its own fields working", "keeps the notice buttons working".

## o. Paused means native

- **Rule:** While Overclock is paused, a Codeforces page is the page without the extension, in every saved look, from the first frame on. No attribute, element, listener or stylesheet of a look is on it. Everything the content script does starts in `startOverclock` (`src/entrypoints/codeforces.content/overclock.ts`), behind `startUnlessPaused`. The page world scripts start only where `data-oc-mode` is on `<html>`.
- **Why:** The pause is the way out when Overclock breaks a page during a contest (D130). A pause that leaves one part running is no way out.
- **Guard:**
  - Lab gate `pnpm lab classic-native --build <name> --out <dir> --paused` (`tools/lab/classic-native.ts`): every lab page, paused with the saved theme Classic, Overclock Light and Overclock Dark (`--themes all` for every theme), equals the page without the extension. Nothing is hidden or masked for Overclock, and every sign of it that shows for even one frame fails the page. Manual, not in CI.
  - `src/core/availability/page-start.test.ts`: "starts nothing and adds no listener on a paused page".
