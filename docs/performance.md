# Performance

Overclock runs inside every Codeforces page, so its cost is the user's cost. This page lists the current numbers, how to measure each kind of slowness, how to compare two builds, the pitfalls that gave wrong numbers before, worked examples, the optimizations that keep the numbers low, and the budgets that later changes must keep.

## Current numbers

The numbers on this page come from these runs on one machine:

| Field        | Value                                                                                                                                                   |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sweep run    | Lab build of commit `ff0674e3` (version 1.0.0), 2026-12-23, 02:40 to 02:50 UTC, under `tools/agents/measure`. Feeds "Page cost by theme" and "Budgets". |
| Script run   | Map build of commit `b0240b5`, 2026-12-20. Feeds the first table of "Where script time goes".                                                           |
| Coverage run | Lab build of commit `79315ce`, 2026-12-19. Feeds "Theme coverage".                                                                                      |
| Machine      | Apple M3 Pro, 12 cores, 36 GB, macOS 27.2.1, Node.js 26.15.0. Load average 2 to 3 in the sweep run; one other lab browser was open in its first minute. |
| Browser      | Headless Chromium (Playwright), fresh profile per load, no host but the mirror resolves                                                                 |
| Pages        | Offline lab fixtures, so the network does not add noise                                                                                                 |

A commit id on this page names the build that was measured; your copy of the repository may not have it.

Lab numbers compare builds and themes on one machine. They are not the times a user sees on a real network.

### Page cost by theme

Command: `pnpm lab perf-sweep --build fin --out <dir> --runs 5` on commit `ff0674e3`. Median of 5 loads per cell. "Off" is the same page without the extension; "Dark" is Overclock Dark.

| Page                | Style recalculation ms: off / Classic / Dark | Script ms: off / Classic / Dark | Layout shift: off / Classic / Dark |
| ------------------- | -------------------------------------------- | ------------------------------- | ---------------------------------- |
| `home`              | 9.1 / 16.3 / 31.7                            | 61.2 / 75.7 / 137.4             | 0.0015 / 0.0059 / 0                |
| `problemset`        | 13.4 / 21.4 / 45                             | 47.8 / 65.2 / 100.7             | 0.0639 / 0.0333 / 0.0001           |
| `problem`           | 17.6 / 27.4 / 32.5                           | 72.6 / 118.6 / 154.9            | 0.0411 / 0.0337 / 0.0258           |
| `contest-standings` | 15.1 / 24.9 / 49.8                           | 58.7 / 95.3 / 126.5             | 0 / 0.004 / 0.0198                 |
| `blog-entry`        | 20.6 / 28.2 / 66.9                           | 98.9 / 151.8 / 213.4            | 0.0137 / 0.0083 / 0.0245           |
| `profile`           | 6.7 / 22.3 / 40.3                            | 50.2 / 61.4 / 77.2              | 0.0166 / 0.0037 / 0                |
| `problemset-status` | 6.3 / 11.8 / 24                              | 47.9 / 57.7 / 71.6              | 0.0588 / 0.0009 / 0.0408           |
| `submission`        | 4.4 / 9.2 / 16.3                             | 38.6 / 47.7 / 55.8              | 0.0025 / 0.0009 / 0                |

The same run, on every page and theme (Classic, Dark, Tokyo Night):

| Measure                                     | Result                                                                 |
| ------------------------------------------- | ---------------------------------------------------------------------- |
| Settings reads from `storage.sync` per page | 1 on all 24 page and theme pairs                                       |
| Contrast guard work at load                 | 0 ms in Classic; at most 30 ms (`problem` in Tokyo Night)              |
| Contrast guard wakes in 3 idle seconds      | 0 on 20 pairs; 1 on `contest-standings` and `profile` in both palettes |
| Long tasks at load                          | 0 to 107 ms; most on `blog-entry` in Dark (0 ms without the extension) |

**The first paint is later than it was, on every page measured and also in Classic.** On a problem page in Overclock Dark it comes at 176 ms (172 to 180), against 124 ms (120 to 136) in the build of `8259c76` and 96 ms (88 to 104) without Overclock; medians of 9 loads, builds in turns. The cause on the problem page is known and not fixed: [The first frame that waits for the end of the page](#the-first-frame-that-waits-for-the-end-of-the-page-d218).

### Where script time goes

Command: `OC_LAB_SOURCEMAP=1 pnpm lab build w6finalmap`, then `pnpm lab script-profile --build w6finalmap --path <path> --theme overclock-dark --runs 3` per page. The command records a DevTools CPU profile from navigation until the page is quiet, and bills each sample of the content script to the first feature or skin adapter on its stack, else to the shared module that ran. "Adapter scheduler" is the matching of added elements against the adapter selectors. Sampling adds overhead, so the values rank costs; they are not the `script` column above. Median of 3 loads per value, in ms.

```text
owner                                       problemset    problem  standings     status       blog    profile       home
themes                                            22.2       51.7       39.5       26.6       51.7       25.6       20.2
feature site-header                               17.2         18       15.6       13.9         30       15.9       24.2
adapter scheduler                                 16.8       12.3       30.2        8.7       48.1        7.7       10.9
core/storage                                        33        8.1        0.4          0        0.1        8.1        0.1
adapter post-image-kind                              0          0          0          0        7.1          0       33.3
content script, unmapped                           5.1          4        4.5        3.8        4.9        4.1          4
platforms/codeforces/components/user-handle        2.5        2.4        2.5        2.8        3.4        2.6        2.8
feature command-palette                            2.4        2.1        0.9          5        1.3        1.5        3.2
adapter bitmap-icons                               5.2        0.5        0.4        0.3        4.4        1.5        2.5
querySelectorAll                                   1.9        1.2        3.3          1        4.9        0.7          1
content script, all                              131.7      122.6      115.1       73.4      180.1       81.9      117.1
page scripts                                      73.5      104.9       99.8       60.8      151.9       64.7       62.6
```

Script time added over the page without the extension, Overclock Dark, from `perf-sweep` (before: commit `d699f4a`, 3 loads; now: the sweep above, commit `ff0674e3`):

| Page                | Dark over off, before ms | Dark over off, now ms |
| ------------------- | ------------------------ | --------------------- |
| `home`              | 86.8                     | 76.2                  |
| `problemset`        | 56                       | 52.9                  |
| `problem`           | 107.4                    | 82.3                  |
| `contest-standings` | 82.8                     | 67.8                  |
| `blog-entry`        | 194                      | 114.5                 |
| `profile`           | 26.9                     | 27                    |
| `problemset-status` | 57.9                     | 23.7                  |
| `submission`        | 57.8                     | 17.2                  |

The largest cut came from the adapter scheduler. The parser reports every element it inserts, and the scheduler also searched the subtree of every added element that already had children, so a deep comment tree was walked once per level. On the long blog entry its matching time fell from 128 to 19 ms (`html[data-oc-adapters]` in a development build), with the same elements adapted on 5 pages.

### Start time on the problem page and standings

`start` on the problem page and on `contest-standings` is about 2.2 s. It is waiting, not CPU work: the `problem-page` feature waits for `user.status` (the solved state of the head row) and `standings-card` waits for `user.rating` (the user's rating change), and the API queue in `src/platforms/codeforces/api/client.ts` spaces calls at least 2,100 ms apart (invariant f). In the lab every load starts with a fresh profile, so the cache is empty and the second call of the page waits for the first. A lab build with the spacing set to 0 brought every feature's `start()` under 300 ms on both pages (`performance.getEntriesByType('measure')`, the `oc:<feature>` measures). On a real visit within 10 minutes of the last one the summary comes from the cache and nothing waits. The spacing protects the account, so it stays; nothing on the page waits for these answers before its first paint (solutions box, filter bar row and theme are in place first).

### Where style time goes

Commands: `pnpm lab perf --selectors --build <name> --path <path> --theme overclock-dark --out <dir> --top 60` on `contest-standings`, `blog-entry` and `problemset`. The trace slows style work, so the times rank selectors and are not real costs.

- **Inline style tests above the subject.** 44 kit rules (52 selectors) tested `[style*=...]` on an ancestor or a sibling, so every inline style change on the page (MathJax, jQuery) restyled the descendants they named. Twelve structure markers in `CHILD_MARKERS` now carry those facts, and no such rule is left in `kit.css` or the content stylesheet.
- **The skeleton shimmer.** It animated `background-position`, so every frame while data loaded ran a style recalculation: 175 recalculations on `contest-standings` in Dark, about 8 ms. The shimmer now moves a pseudo-element with `transform`, which the compositor runs: 77 recalculations, 51.9 ms against 56.8 ms (`lab perf --runs 5`). A paused frame of the old and new shimmer differs by at most 2 of 255 in any channel.
- **Rules tested on every element.** 52 kit rules have a subject with no class, id or tag that Chrome can bucket on, so Chrome tests them on every element in every recalculation: 10.6 of 36.8 ms of kit selector time on the blog entry. The 25 table column rules (`tr > :nth-child(n)`) now name `td` and `th`. The rest are class prefix matches for Codeforces' hashed and numbered class names (`_FilterByTagsFrame_*`, `topic-vote-*`, `flot-*`, `user-*`, `cell-*`), about 4 ms in the trace.
- **Subjects with no key in the content stylesheet.** Zen mode and the profile sections added 8 rules whose subject is `*` (`.oc-zen-bar > *`, `.oc-editor-card > * > *`, `.oc-pi-sections > * + *`, the hide rating column `tr > :nth-last-child(2)`). The content stylesheet loads on every page, so Chrome tested each of them on every element in every recalculation of every page, about 12,000 tests per `problemset` load. Paired loads in Dark (7 each, `lab perf --runs 1`): `problemset` 47.2 ms before them, 52.0 ms with them; the kit was not the cause (the old `kit.css` in the new build: 51.4 against 51.3 ms), the content stylesheet was, and removing only these 8 rules gave back about 3 ms. Each rule now names its elements: `problemset` 47.3 against 49.4 ms with them, at the same recalculation count 44.6 to 47.3 against 48.8 to 49.4 ms. `blog-entry` rose by about 3 ms (56.9 to 59.9) and fell to 59.3 against 61.7 ms; those ranges overlap, so about 2 ms of its rise is not explained.
- **What is left.** Recalculations that Codeforces' own scripts force (jQuery and MathJax reading layout after a change) are most of the time: 40.8 of 67.4 ms traced on `problemset` in Tokyo Night. Each costs more with the kit loaded, because every restyled element is matched against more rules.

### Theme coverage

Command: `pnpm lab probe --build w5docs --out <dir> --pages problemset,problem`. Exit code 0. The share of pixels that do not change with the theme is at most 0.0001, on `problemset`.

### Bundle size

Command: `pnpm build:store` for version 1.0.0, 2026-12-24 UTC. Sizes as WXT prints them, before compression.

| File                                         | Size      | Loaded                    |
| -------------------------------------------- | --------- | ------------------------- |
| `content-scripts/codeforces.js`              | 1.17 MB   | Every Codeforces page     |
| `content-scripts/codeforces.css`             | 412.38 kB | Every Codeforces page     |
| `skin/kit.css`                               | 945.76 kB | Palette themes only       |
| `skin/ds-overclock.css`                      | 0.65 kB   | Palette themes only       |
| `content-scripts/codeforces-rating-graph.js` | 24.65 kB  | Profile pages, page world |
| `note-editor.js`                             | 672.47 kB | Only with a note open     |
| `comment-editor.js` (D262)                   | 81.97 kB  | Pages with comments       |
| `comment-answers.js` (D262)                  | 1.82 kB   | The same, page world      |
| `talk-window.js` (D272)                      | 30.85 kB  | Reply dialog of Talks     |
| `background.js`                              | 74.65 kB  | Service worker            |

The sizes of the packages come from RC1. `pnpm release:verify` refuses a store zip over its size budget. The GitHub build is larger, because it also has the institution logos without a free license.

## How to measure

Decide first what the person feels, then pick the tool. Each command loads offline lab pages in headless Chromium ([lab.md](lab.md)). When other work runs on the machine, run the command under `tools/agents/measure`: it waits until the lab browsers already open have closed, lets no new one of another command start, and moves heavy jobs to the slow cores ([agents.md](agents.md#sharing-the-machine-toolsagents)).

| What the person feels                  | What to measure                                                                                  | Command                                                                                                                             |
| -------------------------------------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| A page takes longer to appear          | Script, style, layout and task time at load, against the same page without the extension         | `pnpm lab perf --build <name> --path <path> --theme <id> --runs 5`, then the same with `--no-extension`                             |
| Which code makes the load slow         | Sampled script time per feature (`owners`) and self time per function (`functions`)              | `OC_LAB_SOURCEMAP=1 pnpm lab build <name>`, then `pnpm lab script-profile --build <name> --path <path> --theme <id> --runs 3`       |
| Style work is high                     | Time and match attempts per selector, and what forced each style recalculation                   | `pnpm lab perf --selectors --build <name> --path <path> --theme <id> --out <dir>`                                                   |
| Layout is slow, or scripts force it    | Layout and style events that a script forced, by source file, at load and on a window resize     | `pnpm lab forced-layout --builds <name> --path <path> --theme <id> --resize 1000` (a source map build)                              |
| A click, a key or a menu feels slow    | Input to paint per interaction (Event Timing), Long Animation Frames, Chrome's counters per step | `pnpm lab interact --builds <name> --path <path> --theme <id> --do click:<selector> --do type:<text>`                               |
| Scrolling stutters                     | Gaps between animation frames during a real wheel scroll, Long Animation Frame blocking          | `pnpm lab interact ... --do wheel:<selector>`                                                                                       |
| The tab holds too much memory          | JS heap after the steps and a garbage collection (`heapMb`)                                      | `pnpm lab interact ...`                                                                                                             |
| Text rewraps right after it appears    | Fonts that finish after the first frame with text, and the shifts after them                     | `pnpm lab fonts --build <name> --theme overclock-dark`                                                                              |
| Content jumps while the page loads     | Layout shift and the elements that moved                                                         | `pnpm lab perf` (`cls`, `cls<fcp`, `shiftSources`)                                                                                  |
| One function or one setting costs much | The pure function's time on real fixture data, for each value of the setting                     | A throwaway Vitest file that times the function over the fixture ([Ratings lists](#ratings-lists-d82))                              |
| A change made some page slower         | 8 page types in 3 themes against the budgets                                                     | `pnpm lab perf-sweep --build <name> --out <dir> --runs 5`                                                                           |
| Build B is faster than build A         | The same measure on both builds, runs in turns                                                   | `pnpm lab compare --builds a,b ...`; `interact` and `forced-layout` take `--builds a,b` too ([Comparing builds](#comparing-builds)) |

### Interactions: `lab interact`

`pnpm lab interact --builds <a[,b]> --path <path> [--theme <id>] [--runs 5] [--scale 2] --do <step>...` opens the page once per build per run, each time in a fresh browser, and runs the steps with real input:

- `click:<selector>` moves the mouse to the centre of the first match and clicks (`page.mouse`).
- `type:<text>` types with 120 ms between keys, and `press:<key>` presses one key (`page.keyboard`).
- `wheel:<selector>` scrolls 40 wheel steps of 400 px over the first match, 16 ms apart.
- `wait:<selector or ms>` waits and measures nothing.

After each step it waits 500 ms, then keeps:

| Measure                                      | Meaning                                                                                                                                                               |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `worstEventMs`                               | The longest Event Timing entry of the step: from the input to the next paint. Chrome reports only entries of 16 ms or more, rounded to 8 ms; 0 means all were faster. |
| `loafBlockingMs`                             | The sum of `blockingDuration` of the Long Animation Frames of the step.                                                                                               |
| `scriptMs`, `recalcMs`, `layoutMs`, `taskMs` | The change of Chrome's counters (`Performance.getMetrics`) over the step and its 500 ms wait. Use these for differences under 8 ms.                                   |
| `slowFrames`, `worstFrameGapMs`              | Wheel steps only: of 89 gaps between animation frames, those over 33 ms, and the longest.                                                                             |
| `heapMb`                                     | JS heap in use after the last step and a garbage collection.                                                                                                          |

Each measure is printed as the median and the range over the runs, per build: a table on stderr, JSON on stdout. Example, the organization list of the Ratings page (open, search, scroll, close):

```sh
pnpm lab interact --builds before,after --path /ratings --theme overclock-dark --runs 5 --scale 2 \
  --do 'wait:[data-oc-loc=oc-loc-organization] > button' --do wait:3000 \
  --do 'click:[data-oc-loc=oc-loc-organization] > button' --do type:univ \
  --do 'wheel:[data-oc-loc=oc-loc-organization] .oc-loc-list' --do press:Escape
```

### Forced layout: `lab forced-layout`

`pnpm lab forced-layout --builds <a[,b]> --path <path> [--theme <id>] [--runs 5] [--resize <width>]` records a Chrome trace of the load (`devtools.timeline` with JavaScript stacks), and with `--resize` a second trace of a window resize to that width. It needs builds made with `OC_LAB_SOURCEMAP=1`.

- It sums the `Layout` and `UpdateLayoutTree` (style) events of the page's main thread: `layoutMs` and `styleMs`.
- An event that carries a JavaScript stack ran because a script read a size or a style before the frame: it was forced (`forcedLayouts`, `forcedLayoutMs`, `forcedStyles`, `forcedStyleMs`).
- Each forced event is billed to the first Overclock source file on its stack, through the build's source map, else to the page script on top: `forced ms, platforms/codeforces/features/site-header/site-bar.ts` or `forced ms, page jquery-1.8.3.js`. A file shows only in the runs where it forced work; the JSON `values` list says in how many.

### Script per function: `lab script-profile`

Besides `owners` (time billed to the first feature or skin adapter on the stack), `script-profile` prints `functions`: the self time of each content script function, named `file:line` of the line where the function starts, the 25 most expensive first. A layout that a function forces counts as its self time, so a small function with a high self time often hides a forced layout; `forced-layout` confirms it.

## What is measured

| Measure            | Command                                                                             | What it gives                                                                                                                                                                                            |
| ------------------ | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| One page           | `pnpm lab perf --build <name> --path <path> --theme <id> --runs 5`                  | Medians over fresh browsers: start-up, each feature, layout shift and its sources, long tasks, Chrome's script, style and layout time at load and over `--idle` ms. `--no-extension` gives the baseline. |
| Every page type    | `pnpm lab perf-sweep --build <name> --out <dir>`                                    | `perf` on 8 page types in Classic, Dark and Tokyo Night and once without the extension. Exits non-zero on a broken budget.                                                                               |
| Selector cost      | `pnpm lab perf --selectors --build <name> --path <path> --theme <id> --out <dir>`   | Time, match attempts and matches per CSS selector, mapped to `file:line` in `src/`, and the style recalculations with their cause.                                                                       |
| Script per feature | `pnpm lab script-profile --build <name> --path <path> --theme <id> --runs 3`        | Sampled main-thread ms of the content script per feature, skin adapter and shared module, and self time per function. Needs a build made with `OC_LAB_SOURCEMAP=1`.                                      |
| Two or more builds | `pnpm lab compare --builds <a,b> --path <path> --theme <id> --runs 7`               | First paint (`fcpMs`) and Chrome's load counters of each build, one load per build per run in turns: median and range per build. A build can be `none` (no extension) or `<name>:paused`.                |
| Interactions       | `pnpm lab interact --builds <a[,b]> --path <path> --theme <id> --do <step>...`      | Per real click, key run and wheel scroll: input to paint, Long Animation Frames, Chrome's counters and frame gaps; JS heap at the end.                                                                   |
| Forced layout      | `pnpm lab forced-layout --builds <a[,b]> --path <path> --theme <id> [--resize <w>]` | Layout and style time of the load and of a resize, the part scripts forced, and that part per source file. Needs a build made with `OC_LAB_SOURCEMAP=1`.                                                 |
| Theme coverage     | `pnpm lab probe --build <name> --out <dir> --pages <ids>`                           | Colors and pixels that do not change with the theme. Not a speed measure, but it runs on the same builds.                                                                                                |

Column names in `perf.txt`, from `tools/lab/perf.ts`:

| Column                                              | Meaning                                                                                                                                                                                                                                                         |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `start`                                             | Milliseconds from the content script start until the last feature's `start()` finished, waits for data included. The problem page and standings show about 2.2 s, the API queue's spacing on a cold cache (see "Start time on the problem page and standings"). |
| `cls`, `cls<fcp`                                    | Layout shift over the load, and the part before the first contentful paint.                                                                                                                                                                                     |
| `script`, `recalc`, `layout`, `task`                | Chrome's `ScriptDuration`, `RecalcStyleDuration`, `LayoutDuration` and `TaskDuration` at load, in ms. `recalc#` and `layout#` count them.                                                                                                                       |
| `guard`                                             | Contrast guard work at load, in ms.                                                                                                                                                                                                                             |
| `set#`                                              | Reads of the settings from `storage.sync`.                                                                                                                                                                                                                      |
| `idle guard`, `idle cb`, `idle recalc`, `idle task` | Over 3 idle seconds: contrast guard wakes, timer and observer callbacks, style recalculation ms, task ms.                                                                                                                                                       |

## Budgets

`perf-sweep` holds every change to these limits. They live in `BUDGETS` in `tools/lab/perf.ts`; change both together.

| Budget                                                               | Limit                           | Worst now (run above)                | State            |
| -------------------------------------------------------------------- | ------------------------------- | ------------------------------------ | ---------------- |
| Layout shift on any page                                             | 0.2                             | 0.0408, `problemset-status` in Dark  | Holds            |
| Layout shift on the problem page                                     | 0.05                            | 0.0337, Classic                      | Holds            |
| Layout shift on filter bar pages (`problemset`, `problemset-status`) | 0.1                             | 0.0408, `problemset-status` in Dark  | Holds            |
| Contrast guard work at load                                          | 50 ms                           | 30 ms, `problem` in Tokyo Night      | Holds            |
| Contrast guard wakes in 3 idle seconds                               | 2                               | 1, `contest-standings` and `profile` | Holds            |
| Settings reads per page                                              | 1                               | 1                                    | Holds            |
| Style recalculation at load                                          | Page without Overclock + 40 ms  | +46.3 ms, `blog-entry` in Dark       | Broken by 6.3 ms |
| Script time at load                                                  | Page without Overclock + 115 ms | +114.5 ms, `blog-entry` in Dark      | Holds, just      |

**Known cost, not held by `perf-sweep`:**

| Page                                       | Cost over the page without Overclock                                  | State                   |
| ------------------------------------------ | --------------------------------------------------------------------- | ----------------------- |
| Paused page: compile of the content script | +27 ms on the main thread, of which +2.6 ms script; first paint +4 ms | Accepted for 1.0 (D130) |

A paused page runs no feature, but Chrome still loads and compiles the whole content script (about 940 KB) and its stylesheet, because the script itself reads the pause. `OC_LAB_PORT=8807 tools/agents/measure pnpm lab compare --builds none,ss-plain:paused,ss-plain --path /problemset/problem/2296/J --theme classic --runs 11`, 2026-12-22, a build without source maps, medians with ranges in ms:

| Measure                | Without Overclock    | Paused                 | On, in Classic         |
| ---------------------- | -------------------- | ---------------------- | ---------------------- |
| First paint (`fcpMs`)  | 112 (84 to 188)      | 116 (96 to 212)        | 184 (164 to 216)       |
| Script (`scriptMs`)    | 70.7 (67.6 to 77.1)  | 73.3 (69.2 to 100.3)   | 99.4 (96.9 to 105.4)   |
| Main thread (`taskMs`) | 170.3 (161.9 to 202) | 197.1 (183.5 to 279.3) | 340.6 (332.3 to 378.2) |

The first paint is what a person sees, and the main thread time is how long the page cannot answer a click. A run on a busier machine (9 other browsers) gave +16 ms on the main thread and a script time and first paint inside the noise.

The sweep of the release candidate broke the style budget in 8 cells on four pages. [One nested rule](#one-nested-rule-that-styled-every-page-again-d216) was the cause, and after its fix one page is left: `blog-entry` in Dark and Tokyo Night, so `perf-sweep` exits 1. That page is a post with 309 comments. No single rule is left to fix: 456 Overclock rules share about 46 ms in the selector trace, and the largest takes 1.7 ms. The budget stays at +40 ms. Values in ms, each limit from its own run:

| Page                | Theme       | Release candidate (`16e53948`) | Its limit | Now (`ff0674e3`) | Limit now |
| ------------------- | ----------- | ------------------------------ | --------- | ---------------- | --------- |
| `home`              | Dark        | 50                             | 48.6      | 31.7             | 49.1      |
| `home`              | Tokyo Night | 50.5                           | 48.6      | 33.7             | 49.1      |
| `problemset`        | Dark        | 94.2                           | 52.5      | 45               | 53.4      |
| `problemset`        | Tokyo Night | 92.8                           | 52.5      | 44.5             | 53.4      |
| `contest-standings` | Dark        | 76.1                           | 54.3      | 49.8             | 55.1      |
| `contest-standings` | Tokyo Night | 75.4                           | 54.3      | 49.6             | 55.1      |
| `blog-entry`        | Dark        | 119.9                          | 60.5      | 66.9             | 60.6      |
| `blog-entry`        | Tokyo Night | 117.6                          | 60.5      | 66.9             | 60.6      |

The two columns come from two sweeps an hour apart, so compare builds with `pnpm lab compare`, not across sweeps.

The script time budget was set to the worst script time over the page without the extension on commit `8259c76` (+91.9 ms, `blog-entry` in Dark) plus about 25%, rounded to 5 ms: 115 ms. It was 130 ms before. `blog-entry` in Dark is now at +114.5 ms, so the next feature that works on a long post must give time back first. `home` moved between +75.7 and +105.6 ms over earlier sweeps of nearly the same code, so a `home` near 105 ms can come close to the limit; compare such a result with `pnpm lab compare` before you change code. Older versions of `checkBudgets()` rounded every limit to one decimal, so the 0.05 problem page budget acted as 0.1; `tools/lab/perf.test.ts` now holds the 0.05 case.

## Comparing builds

The lab machine is rarely quiet: a browser, an editor and other builds run beside the lab (load average about 6 in the runs above). The same build moves by 5 ms or more between sweeps, and one load in seven can be twice the median. So a sweep says whether a budget holds today, and a difference between two builds needs both builds measured in one command, with their runs in turns.

1. Put both lab builds in one worktree. A lab build is a plain folder: build `after` on the branch (`pnpm lab build after`), build `before` in a worktree of `main`, and copy its `.output/lab/before` folder into the branch worktree's `.output/lab/`. Add `OC_LAB_SOURCEMAP=1` when you need `forced-layout` or `script-profile`.
2. Measure both in one command:
   ```sh
   pnpm lab compare --builds before,after --path /problemset --theme overclock-dark --runs 7
   pnpm lab interact --builds before,after --path /ratings --theme overclock-dark --runs 5 --do ...
   pnpm lab forced-layout --builds before,after --path /ratings --theme overclock-dark --runs 5 --resize 1000
   ```
   Each run loads every build once, each in a fresh browser, and the first build changes every run (`interleavedRuns` in `tools/lab/compare.ts`). No build is always the cold first load, and noise from other work falls on both builds alike.
3. Use 5 runs or more, 7 for load counters. Report the median and the range (lowest to highest) of each build; the commands print both.
4. Claim no difference smaller than the range of the runs.
5. Say what else ran on the machine. `tools/agents/measure` prints it: `measure: other browsers 0, heavy jobs 2 at the start, after 14 s`. Heavy jobs held on the slow cores still add 1% to 8% ([agents.md](agents.md#sharing-the-machine-toolsagents)). Other lab browsers are held back for `OC_MEASURE_HOLD` seconds (180) and then start, so split a measurement that takes longer.
6. On `problemset` the recalculation count is either about 73 or about 88 to 92, depending on when the problem data arrives, and loads with the higher count cost 3 to 5 ms more. When the two builds have a different mix, compare loads with the same count (`recalcCount` in the JSON `values`).

## Pitfalls

Each of these gave a wrong number once.

- **Measure what the person feels.** Decide the symptom first (load cost, input to paint, scroll smoothness, memory), then pick the tool from [How to measure](#how-to-measure). A function made twice as fast changes nothing when nobody waits for it.
- **Clicks from a script are not input.** `element.click()` and `dispatchEvent` in the page create untrusted events, and Event Timing ignores them. Drive the page with Playwright's `page.mouse` and `page.keyboard`, as `lab interact` does.
- **Waiting for a frame is not work.** Awaiting `requestAnimationFrame` after each key mostly measures the wait for the next frame, about 16 ms. Use the change of Chrome's counters (`Performance.getMetrics`) or Event Timing.
- **Event Timing is coarse.** Its durations are rounded to 8 ms, and entries under 16 ms are not reported. Use it to tell "within a frame or not"; use Chrome's counters for smaller differences.
- **A CPU profile gives self time per function.** In a DevTools CPU profile, `callFrame.lineNumber` is the line where the function starts, not the line that ran. A layout that a function forces counts as that function's self time.
- **Code for `page.evaluate` goes in a string.** `tsx` wraps every named function in a `__name` helper that does not exist in the page, so a function passed to `page.evaluate` that declares a named function fails there. The lab tools pass such code as a string.
- **Report what a fix moves, not only what it saves.** A total can stay the same while the part the person waits on drops ([Site bar](#site-bar-d88)).
- **One command, runs in turns.** Two commands minutes apart differ by what else ran in between. Compare builds inside one command, runs interleaved, medians over 5 or more runs, and say what else was running ([Comparing builds](#comparing-builds)).
- **A timer can read what nobody sees.** When a stylesheet arrives between two frames, a timer lays the page out before the resize observers have drawn, and reads a height that is never painted. Read places with an `IntersectionObserver`, which gets them at the end of a frame (`tools/lab/painted-activity.ts`). `layout-shift` does not settle it either: one frame can report two steps before its first paint. A trace with `Layout` and `Paint` does.
- **macOS shell tools differ.** `find -mmin` takes whole numbers only; check an age with the file's modified time (`date -r <file> +%s` works on macOS and Linux).
- **bash reads a running script from its file.** Replace a helper script with `mv` from a new file, never by writing into it; writing into it breaks every copy that runs.

## Case studies

### Ratings lists (D82)

- **Symptom.** Opening the organization list on `/ratings` and typing in its search felt slow, and every load of the page did work that nobody saw.
- **Measured with.** `lab script-profile` (`functions`) for the load, `lab interact` for the open click, the keys, the scroll and the heap, and a throwaway Vitest file that timed the list build at each cutoff.
- **Finding 1.** The page holds 22,072 hidden `option` elements in its dropdowns. The parser reports each one as an added node, and the skin scheduler read them all: 62 ms at every load. No adapter targets a dropdown item, so the scheduler now drops parser records whose parent is a dropdown, before it reads their nodes; a test checks every adapter.
- **Finding 2.** The list build cost depends on the cutoff of people per organization. The cutoff of 10 keeps 554 of the 562 organizations that have a logo, at 8.5 ms. The smaller ones sit under a closed "Fewer than 10 people" row, and search still finds them.

| Cutoff (people) | List build time | Organizations with a logo kept |
| --------------- | --------------- | ------------------------------ |
| 1               | 68 ms           | 562                            |
| 5               | 15.4 ms         | 560                            |
| 10              | 8.5 ms          | 554                            |
| 20              | 4.7 ms          | 538                            |

| Measure (`lab interact`, Dark) | Before  | After   |
| ------------------------------ | ------- | ------- |
| Open click, input to paint     | 80 ms   | 56 ms   |
| Worst key in the search        | 40 ms   | 24 ms   |
| JS heap after the steps        | 28.6 MB | 12.9 MB |

### Site bar (D88)

- **Symptom.** Every page paid for a layout of the whole page while it loaded, because of the site bar.
- **Measured with.** `lab forced-layout` on `/ratings`, `/problemset` and `/profile`, at 1440 and 1000 px, 5 runs.
- **Finding.** Reading `document.fonts.ready` while the page loads forced a style and layout of the whole page: 8 to 11 ms of layout and 4 to 7 ms of style per load in Dark, and 17 to 24 ms of layout in Classic on `/ratings`. The fit loop added up to 16 small forced layouts per load and 11 per resize.
- **Fix.** The bar measures only in its ResizeObserver callback, where layout is already done. It reads every size first, then writes, and decides which tabs move into More by arithmetic.
- **Result.** No forced layout from the bar at load or on resize, in any look. The total layout and style time of a load did not drop: the same work moved from a forced, synchronous layout inside the bar's script into the page's own layout pass. What the person waits for did drop: on `/ratings`, the site header feature's own start time, as the perf probe reports it per feature (`lab perf`, `features`), went from 72 to 101 ms down to 51 ms.
- **Lesson.** Report what a fix moves as well as what it saves. The total layout time alone would have called this fix useless.

### Ratings list draw (D87)

- **Symptom.** After D82, the organization list on `/ratings` still had slow keys in its search, and the page ran one long idle task at load to read the dropdown.
- **Measured with.** The script that became `lab interact`: both builds in turns, 5 runs, medians. Chrome traces for the idle tasks and for the time between the open click and the next frame.
- **Change.** The picker reads the 22,072 native options in idle turns of at most 4 ms (slices of 500). It builds the search index and the rows of an empty search in later idle callbacks. It focuses the search field before it draws the rows.

| Measure                                | Before      | After               |
| -------------------------------------- | ----------- | ------------------- |
| Organization list open, input to paint | 48 ms       | 48 ms               |
| Organization search, worst key         | 24 ms       | 16 ms               |
| Country list open, input to paint      | 24 ms       | 24 ms               |
| Longest idle task at load (traced)     | 44 to 48 ms | 18 ms (index build) |

- **Not solved, with the trace evidence:**
  - The first list opened on a page waits about 20 ms between the click handler and the next frame. The wait is inside `BeginMainFrame`: 12.6 ms of wall time but 1.7 ms of CPU. Images, list height, row building, focus, the scroll box and the popover were each ruled out, one at a time.
  - The first `focus()` on the search field costs 4 to 6 ms of Chrome's own work, which ends in a message to `autofill.mojom.AutofillDriver`. It drops to 0.8 ms when the native select with 22,072 options is emptied, and plain Chrome without Overclock pays the same cost.
  - A follow-up (D91) removes the native options in Overclock looks. Its result comes later.
- **Lesson.** Remove one suspected cause at a time and measure again. Before blaming our code, check whether plain Chrome without the extension pays the same cost.

### People search (D89)

The command palette searches about 4,660 cached people and 2,333 organizations on every key press, then asks Codeforces' own handle search after 3 characters. The goal was to stay within one frame per key press.

Measured in the lab with real key presses (`page.keyboard`). The before and after builds ran in turns inside one `measure` call, with 171 keys per side:

| Measure                                | Before | After  |
| -------------------------------------- | ------ | ------ |
| Key handler, median                    | 1.3 ms | 1.8 ms |
| Key handler, p95                       | 2.4 ms | 4.2 ms |
| Key handler, worst                     | 3.9 ms | 6.3 ms |
| Key to next paint, median              | 3.7 ms | 6.4 ms |
| Forced layouts at load, per page (D92) | 3 to 9 | 0      |

- **Search work:** the search itself takes at most 0.83 ms per key on 5,000 people, timed in Node with the same code. Most of the extra time per key is drawing the new rows.
- **Index:** it is built once when the palette opens, in about 24 ms. Names are lower-cased and split into words once.
- **Narrowing:** a key that extends the text searches only the previous matches, and keeps the best rows by insertion.
- **Codeforces lookup:**
  - It is cancelled when the text changes.
  - Each answer is kept for the page. A longer text reuses a shorter text's answer when that answer was the whole list.
  - Its rows replace a loader row inside the People group, so the groups below move once.
- **Forced layouts:** the palette's start read `document.fonts.ready`, which forced a whole-page layout on every page (the same cause as D88). D92 removed it.

Lesson: time the search and the drawing separately. The search was under 1 ms, so the next gains are in drawing fewer or cheaper rows, not in a faster search.

### Fonts before the first paint (D143)

- **Symptom.** In every skinned look the text rewrapped right after the page appeared.
- **Measured with.** `pnpm lab fonts` for the order of events, and a script that loads both builds in turns (`tools/agents/measure`, 3 loads per page) and compares each line of text in the frame of the first paint with the loaded page.
- **Finding 1.** Chrome requests a font only when a layout finds text that uses it. Geist (70 kB) was requested about 100 ms after navigation, in the layout of the first frame, and finished 20 to 98 ms later. That frame had the fallback font. The content script runs 60 ms earlier, at about 40 ms.
- **Finding 2.** A character that no font of the stack has makes Chrome load every file of the stack to look for it. The command key sign in the site bar cost every page Inter (48 kB), which then drew nothing.
- **Fix.** The skin start adds a `FontFace` for the text font, and for the code font on pages that always draw code, and loads it at `document_start` (`skin/early-fonts.ts`). Every `@font-face` rule has a `unicode-range` with exactly the characters of its file.
- **What did not work.** `document.fonts.load()` found 0 faces at `document_start`, because the injected stylesheets are not in place yet. Chrome did not give a `<link rel="preload">` of an extension file to the `@font-face` rule: it read the file again at the first layout, and the swap stayed.
- **The tabs of the top bar.** In about 1 of 24 loads the font still came after the first frame, and the row of tabs moved 5 px. The tabs have a small font of their own, 16 kB with the English and Russian letters, inside the content script (`skin/tab-font.woff2`, made by `tools/skin/tab-font.py`). It needs no request. A fallback face with `size-adjust` does not do this: with Arial at the same total width the tabs still stand up to 3 px beside their place, because each letter differs.
- **Not needed for the rest.** `font-display: block` and a fallback face with adjusted metrics only help when the font is late. It now finishes 59 to 180 ms before the frame of the first paint, and 188 to 317 ms before it with the CPU slowed 4 times.

Overclock Dark, medians of 3 loads on a busy machine (load over 20), so read the shift and the order, not single milliseconds. The frame is the last one that started before the first contentful paint; on `main` an earlier frame often had the fallback font already:

| Page                | Loads in which lines changed width | Geist ready before the first paint's frame | First contentful paint | Layout shift within 100 ms after a font |
| ------------------- | ---------------------------------- | ------------------------------------------ | ---------------------- | --------------------------------------- |
| `home`              | 1 of 3, now 0                      | -7 to 51 ms, now 59 to 64 ms               | 196 ms, now 148        | 0.0296, now 0.0007                      |
| `problemset`        | 2 of 3, now 0                      | -10 to 25 ms, now 76 to 180 ms             | 180 ms, now 208        | 0.0179, now 0.0000                      |
| `problem`           | 2 of 3, now 0                      | -34 to 23 ms, now 64 to 88 ms              | 200 ms, now 152        | 0.0235, now 0.0010                      |
| `profile`           | 3 of 3, now 0                      | -7 to 1 ms, now 87 to 91 ms                | 152 ms, now 156        | 0.0004, now 0.0000                      |
| `contests`          | 2 of 3, now 0                      | -13 to 49 ms, now 65 to 72 ms              | 192 ms, now 156        | 0.0131, now 0.0000                      |
| `contest-standings` | 1 of 3, now 0                      | -8 to 47 ms, now 78 to 98 ms               | 252 ms, now 188        | 0.0004, now 0.0000                      |

`home` has 2 and `problemset` 16 lines with live values that change in both builds; they are not counted.

- **Top bar.** The first tab of the site bar moved 5.6 px to the left at the swap in 16 of 18 loads. It now keeps its place in 18 of 18.
- **Files per page, before and after.** `home`, `problemset`, `contest-standings` and `profile` need only Geist (70 kB, was 118 kB with Inter). `contests` and problem pages also load JetBrains Mono (40 kB) early, and since the side column of `home` shows a countdown, `home` does too. Problem and submit pages also loaded Geist Mono (71 kB) late, for the return sign in the hint of the empty code editor; that hint now uses the text font. A post with code requests JetBrains Mono when its text is laid out. Classic loads Inter for Overclock's own controls, as before.
- **What is left.** The large shifts of `contest-standings` (0.245, see D159) and of the problem page (the head tools and maths) are in both builds and do not come from fonts. Codeforces sends the aside of `home` before the feed, so a paint in between shows the aside alone and then moves it by 0.18. Both builds do this in every load with the CPU slowed 4 times. At full speed it happens in some loads of both builds.
- **Lesson.** A font that finishes before the time Chrome reports as first paint can still be late: the frame was laid out up to 80 ms earlier. Compare with the start of the first frame that has text.

### The table that moves after the first paint (D159)

- **Symptom.** On `contest-standings` the table jumped after the first paint, with a layout shift of 0.2452 in 5 of 5 loads. Every page with a filter bar had a smaller jump.
- **Measured with.** `pnpm lab still`, which reads the top of the table, the top of the first aside box and the left edge of the problem head's tools in every frame, and the sources of each `layout-shift` entry.
- **Cause 1, the bar.** The filter bar was built after the page was parsed. The row kept for it was a margin, which collapses into the margin of the standings card, and which was one row high where the Gyms bar has two. The caption row of the table went away at the same time, and so did the 13 px over the first title of the aside.
- **Cause 2, the columns.** The kinds of the standings columns were also marked after the last row. Until then the participant column took 874 px of 1272, then 240 px. This was most of the 0.2452.
- **Fix.** The bar is built when its table enters the page: the forms and the aside are complete by then. The caption is read at the same moment, and the standings columns are marked once the head row is complete.
- **The same rule on the problem page.** The timer and the Note button came one or more frames after the head, because storage answers late, and the tools grew 163 px to the left. The head now keeps their room. A slow computer painted the aside before the content, with the native submit box in it, and then moved the boxes below by 337 px. The aside is now drawn once the content starts (`skin/adapters/aside-wait.ts`). Where it stands under the content, it is drawn at the end of parsing, not at the footer: Codeforces' script gives an empty table its line "No items" only then.
- **What did not work.** `#sidebar` hidden by a `:last-child` rule while the page arrives: Chrome does not match `:last-child` in styles while the parser is inside the parent, but `element.matches()` says it does.
- **What is left.** An extra standings column without a value in any row goes only after the last row (0.02). On `gyms`, `groups` and `user-contests` the column widths are chosen after the last row, so the rows change height. On pages without a bar (`friends`, `ratings/friends`, a gym contest) the caption row still goes after the page is parsed.
- **Native, leave it.** The text of a problem moves when Codeforces' MathJax puts its previews in (shift 0.0229, 233 to 248 ms) and again when it draws the formulas (0.0270, 479 to 512 ms). No Overclock code takes part.
- **Lesson.** Read the size of each moved box, not only its place. The first report named the 24 px of the bar, and the wide column was next to it in the same frame.

### One nested rule that styled every page again (D216)

- **Symptom.** Every page with formulas took longer to answer a click while it loaded. The longest task of the long blog post was 141 ms, against 84 ms in the build of `8259c76`.
- **Measured with.** `perf-sweep` found the style budget broken in 8 cells. `lab compare --builds base,rc` confirmed it, a bisect over the merges of `main` found the merge (`0200b007`, the Desk and Bench layouts), and the invalidation sets of a DevTools trace named the rule.
- **Cause.** `problem-desk.css` had `& #footer > div:nth-child(3)` with `&::before` nested in it. Chrome rejects a normal rule early when no ancestor is `#footer`. It does not do so for a nested rule, so it tested `div:nth-child()` on every `div` of every page. That test marks the parent of the `div` as one whose children depend on their place, and `<body>` is such a parent. Each box that MathJax adds to `<body>` then restyled every link, `span` and `div`: 4,997 elements in one step on the blog post.
- **Fix.** The inner rule stands beside the outer one with its whole selector. The look is the same in every pixel.
- **Sibling cases.** Rules that Chrome can look up by no tag, class or id are tested on every element: states nested in a list (`&:hover`), `& > :first-child`, and three lists with `:has()` that Lightning CSS wrapped in `:is()` because the CSS target named Firefox 120, which has no `:has()`. They name their elements now, and the target is Firefox 121. Three costly kit selectors use a marker of the page adapter.
- **Guard.** `overclock/cheap-selectors` (Stylelint) fails on both kinds of nested rule, a test of the CSS target fails when a list with `:has()` is wrapped, and the `perf-sweep` budget holds the sum.
- **Lesson.** A rule for one block can cost every page. When style time rises, look at the largest single recalculation and at what it was invalidated by, before the list of slow selectors: that list showed 143 new rules of about 0.1 ms each, and not the cause.

`OC_LAB_PORT=8830 tools/agents/measure pnpm lab compare --builds base,rc,fix2 --path <path> --theme overclock-dark --runs 5`, style recalculation at load in ms, median and range. `base` is `8259c76`, `rc` is `16e53948`:

| Page         | `8259c76`           | Before the fix         | After the fix       |
| ------------ | ------------------- | ---------------------- | ------------------- |
| `blog-entry` | 57.4 (56 to 67.2)   | 118.3 (114.5 to 134.2) | 67.8 (66.1 to 70.6) |
| `problemset` | 42.8 (41.6 to 51.9) | 88.1 (86.9 to 93)      | 42.6 (41.4 to 48.8) |
| `home`       | 24.1 (23.5 to 24.5) | 43.6 (43.1 to 49.7)    | 29.1 (28.4 to 32.8) |

### Hide solved without a page load (D216)

- **Symptom.** A press on "Hide solved" on the problemset loaded the whole page again and lost the place in the list.
- **Cause.** The switch saved the setting and called `location.reload()`, although the setting only sets one class.
- **Fix.** The switch sets the class at once, saves, and follows a change from another tab. A hidden row has no width, so the tags of a solved row are fitted when the row is drawn (`problem-row-tags.ts`).
- **Result.** From the press to the drawn list, 7 runs in turns in the lab: 310 ms (297 to 337) before, 68 ms (62 to 82) after. On a real network the page load took longer.
- **Guard.** `problemset-toolbar.test.ts` fails when the switch loads the page, and `problem-row-tags.test.ts` holds the tags of a hidden row.

### The first frame that waits for the end of the page (D218)

Open: the cause is known, and no fix is in place.

- **Symptom.** The page stays blank longer than in the build of `8259c76`. First contentful paint in ms, median and range, builds in turns:

| Page and look         | Without Overclock | `8259c76`        | `06efb5e1`       | Loads |
| --------------------- | ----------------- | ---------------- | ---------------- | ----- |
| Problem page, Dark    | 96 (88 to 104)    | 124 (120 to 136) | 176 (172 to 180) | 9     |
| Problem page, Classic | 92 (84 to 108)    | 104 (80 to 140)  | 172 (128 to 200) | 7     |
| `problemset`, Dark    | 108 (84 to 112)   | 104 (100 to 116) | 176 (148 to 180) | 7     |
| `home`, Dark          | 108 (100 to 132)  | 124 (116 to 128) | 152 (148 to 156) | 7     |

- **Measured with.** A script under `tools/agents/measure` that loads the builds in turns and reads `first-contentful-paint`, and a DevTools trace of the main thread, the compositor and the GPU process up to that paint. Only the problem page in Dark was bisected.
- **Step 1, commit `53f903a2` (D88).** 124 ms (124 to 144) before it, 148 ms (140 to 156) with it. Before it the site bar forced a layout of the whole page while the parser ran. The parser then gave way, and Chrome drew a frame before `DOMContentLoaded`. Without that layout the parser reaches the end in one go. `DOMContentLoaded` comes 26 ms earlier (98 to 72 ms), but its handlers, Overclock's and jQuery's, now run before the first frame.
- **Step 2, merge `8205415c` (D114), less certain.** The submit box is built at `DOMContentLoaded`, no longer after the progress request. In the trace the layout before the first paint rose from 23.8 to 30.5 ms and the first paint from 150 to 166 ms (medians of 5). Without the trace it is 152 ms (148 to 168) against 164 ms (148 to 224), so the ranges overlap.
- **Two costs that are not a step.** Chrome parses the content script on every load: 8 ms at 555 kB, 15 ms at 1,071 kB. And the build with every `corner-shape` removed painted at 160 ms (156 to 164) against 176 ms (152 to 180), and at 156 ms (136 to 168) against 172 ms (148 to 180) in a second run. The ranges overlap. The lab starts with an empty profile, so the GPU process has no stored shaders.
- **What did not work.**
  - Reading the skin's marker properties in the next frame, not at `DOMContentLoaded`: that read forces 18 ms of layout, but the frame needs the same layout. 176 ms (172 to 184) against 172 ms (148 to 180).
  - One forced layout when `#footer` arrives, as the site bar once did by accident: 148 ms (144 to 160) against 172 ms (156 to 272), which confirms step 1. In a second run it was 152 ms (148 to 204) against 160 ms (152 to 176), and `problemset` and `home` did not change. It works only when a frame happens to be due, so it is no fix.
  - Building the submit box after the first frame (commit `272e96d4`, never merged). On a contest problem in Bench, Overclock Dark, with stored notes, drafts and submissions, opened by a click in a warm profile, 9 loads in turns: the statement was painted at 116 ms (100 to 160) against 124 ms (96 to 168), and at 84 ms (68 to 100) without Overclock. The code box came later, at 189 ms (160 to 231) against 160 ms (143 to 194), and so did the last formula, at 337 ms (309 to 370) against 317 ms (296 to 354). In Bench the box is in the first screen.
- **Repaired shift.** The same loads with a long saved note and a draft had a layout shift of 0.57, against 0.005 without Overclock. The note was read early, but it was drawn only after the stored submissions answered (438 kB), so it pushed a painted statement down by 168 px. `startPracticeTimer` now draws the note before it waits, and the timer keeps its room and stays hidden until the submissions say whether the problem is solved. Layout shift of a contest problem with a three line note, median of 3 loads, before and after: Bench 0.046 and 0.007, Column 0.060 and 0.006, Column in Classic 0.061 and 0.009, Dark at 390 px 0.141 and 0.035, Classic at 390 px 0.182 and 0.027. Without a note both builds are equal. The statement is not later: 116 ms (88 to 180) against 128 ms (92 to 220) before, 9 loads in turns in Bench.
- **Known shift.** A stored draft widens the line numbers of a painted code box, about 0.23 in Bench. And at 390 px in Overclock Dark the page without a note has 0.052, over the budget of 0.05.
- **Plan.** Work that Overclock does at `DOMContentLoaded` moves to the moment its part of the page is parsed, as the filter bar did (D159), so that a frame before the end of the page is already complete. Then the work that no first screen needs moves after the first frame. Each adapter with `when: 'parsed'` needs its own check with `pnpm lab still`. A first paint budget over the page without Overclock belongs in `BUDGETS` with that change.
- **Lesson.** Removing a forced layout can make the first paint later. Read the first paint next to the layout time: D88 measured only the second.

## Optimizations in place

| Optimization                              | Where                                                                                                              | Why it exists                                                                                                                                                                                                                                                                                             |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Selector budget in the catalog            | `NAME_WEIGHT` in `tools/skin/compiler/win.ts`; Stylelint `overclock/cheap-selectors`; `tools/selector-cost/`       | A catalog selector may weigh at most 1 id, 4 classes and 3 tags. `:has()` on a page container, a subject only inside `:is()`, `:where()` or `:not()`, and class substring matches are refused: 8 such `:has()` rules cost 414 of 525 ms of style recalculation on a long blog entry when they were found. |
| Plain selector lists                      | `tools/skin/compiler/expand.ts`                                                                                    | Catalog names expand to plain lists, not `:where()` wrappers: 12 to 23 ms against 103 to 392 ms per recalculation when measured.                                                                                                                                                                          |
| One adapter scheduler                     | `src/platforms/codeforces/skin/adapters/scheduler.ts`                                                              | One `MutationObserver` tests added nodes against the union of all adapter selectors: 11.7 ms against 59.4 ms for 40 separate observers on a 10,000 element page, when measured.                                                                                                                           |
| Only the chosen design system loads       | `src/themes/design-system-loader.ts`                                                                               | The service worker registers `kit.css` and one `ds-<id>.css`. Classic loads neither.                                                                                                                                                                                                                      |
| Theme before the first paint              | `src/themes/theme-controller.ts`                                                                                   | The theme id is copied in the page's `localStorage`, so no repaint follows the extension storage read.                                                                                                                                                                                                    |
| First screen fonts at `document_start`    | `src/platforms/codeforces/skin/early-fonts.ts`; `unicode-range` in `src/styles/tokens.css`                         | Without it the first paint has the fallback font and the text rewraps; without the ranges every page loads Inter for a character it does not have (D143).                                                                                                                                                 |
| One settings read per page                | `getSettings()` in `src/settings/settings.ts`                                                                      | Every feature shares one promise. Pages read the settings 5 to 8 times before this.                                                                                                                                                                                                                       |
| One cache read per entry                  | `readsInProgress` in `src/core/storage/cache.ts`                                                                   | The problemset entry is several megabytes; features that ask at the same time share one read and one parse.                                                                                                                                                                                               |
| Cached API answers                        | `src/platforms/codeforces/api/queries.ts`                                                                          | Time to live from 5 minutes to 24 hours, so most page loads call no API.                                                                                                                                                                                                                                  |
| Idle contrast work                        | `src/themes/contrast-guard.ts`                                                                                     | The guard works in `requestIdleCallback` (100 ms timeout) and sleeps when the page is quiet.                                                                                                                                                                                                              |
| Lazy data                                 | `prepare()` in `features/command-palette/palette.ts`; page world scripts at `document_idle`                        | The palette loads problems and contests when it first opens. The rating graph script runs on profiles only.                                                                                                                                                                                               |
| Structure markers as attributes           | `src/platforms/codeforces/skin/adapters/structure-markers.ts`                                                      | A fact that only an expensive `:has()` could express becomes a `data-oc-*` attribute, set once.                                                                                                                                                                                                           |
| Filter bar built with its table           | `filterBarWithTable` in `src/platforms/codeforces/skin/adapters/aside-filter-bar.ts`                               | The aside and the forms come before the table in Codeforces' markup, so the bar is built when the table enters the page, before either is painted. It replaced a kept row, whose margin and height did not match every bar (D159).                                                                        |
| Standings columns sized from the head row | `standingsHead` in `src/platforms/codeforces/skin/adapters/standings-rows.ts`                                      | The column kinds are marked once the head row is complete. Marked after the last row, every cell of the first screen moved (D159).                                                                                                                                                                        |
| 9 more `:has()` rules as markers          | `CHILD_MARKERS` in `structure-markers.ts`; `tools/selector-cost/` refuses the shape                                | The contest box, list, group, settings, calendar, location and post tag rules. `div:has(> form#locationSelect)` alone made every `div` re-check its children: 55,000 element restyles on a long blog entry.                                                                                               |
| Solutions box before the first paint      | `src/platforms/codeforces/features/problem-page/index.ts`                                                          | The box mounts once the aside is parsed instead of after the progress fetch (about 2.2 s), so the aside boxes below it do not move: layout shift on the problem page in Classic went from 0.0599 to 0.0348 (sweep above).                                                                                 |
| Inline style facts as markers             | `CHILD_MARKERS` in `structure-markers.ts`; `STYLE_ABOVE_SUBJECT_MESSAGE` in `tools/selector-cost/`                 | A rule that tests `[style*=...]` above its subject restyles what it names on every inline style change on the page. The guard refuses the shape in the catalog, the expanded kit and Stylelint. A copy of the build without those tests cut the blog entry's restyles from 9,756 to 4,994.                |
| Skeleton shimmer on the compositor        | `.oc-skeleton::after` in `src/styles/components.css`                                                               | A `background-position` animation recalculates style in every frame: about 8 ms on `contest-standings` while it waited for data.                                                                                                                                                                          |
| Table column rules name the cell          | `:--oc-table-num-col`, `-short-col`, `-name-col`, `-col-low` in `catalog/table.css`                                | A subject of only `:nth-child(n)` is tested on every element; `td:nth-child(n)` only on cells.                                                                                                                                                                                                            |
| One scan per added subtree                | `handleRecords` in `skin/adapters/scheduler.ts`                                                                    | An element whose children the parser reported in the same batch is tested alone, not with its subtree: scheduler matching on the blog entry from 128 to 19 ms.                                                                                                                                            |
| Theme library parsed at build time        | `themes.generated.json` from `pnpm generate:themes`; `PALETTE_THEMES` in `src/themes/palette-themes.ts`            | Every page parsed the 33 theme files and checked their contrast at load: about 10 ms of script in `themes/color`, `themes/palette-themes` and `themes/theme-file` on every page (`lab script-profile`). A test keeps the copy equal to the files.                                                         |
| Post images read near the viewport        | `post-image-kind` adapter, one `IntersectionObserver` with a 600 px margin                                         | Reading an image's pixels costs about 2 ms; `home` read all 17 at load (33.3 ms), now only those near the view (0.6 ms). An image in a closed spoiler is read when the spoiler opens.                                                                                                                     |
| Every subject has a key                   | `UNIVERSAL_SUBJECT_MESSAGE` in `tools/selector-cost/`; Stylelint `overclock/cheap-selectors` and the catalog check | A subject of only `*` or a pseudo-class is tested on every element in every recalculation, on every page that loads the stylesheet: 8 such Zen and profile rules cost about 3 ms on `problemset`. The few that stay are in `UNIVERSAL_SUBJECT_ALLOWED`, each with its reason.                             |
| Debrief's room before the first paint     | `debrief-place.ts` and `index.ts` in `src/platforms/codeforces/features/contest-debrief/`                          | The debrief waits for spaced API calls. A contest whose debrief the user saw before keeps its room from the first paint; one that is not known to have a debrief gets the card at the end of the content column, where no Codeforces block of the column follows it (`pnpm lab debrief-shift`).           |
| Marks that pulse come to rest             | `src/platforms/codeforces/ui/pulse-in-view.ts`; `src/themes/endless-animations.test.ts`                            | The endless ring in the SVG of the rating graph cost about 240 layout runs in 10 s. Now three pulses in an HTML element, then none. Only a sign of work, such as a spinner, may turn without end                                                                                                          |

## Profiling how-to

### In the lab

1. Build: `pnpm lab build mybuild`.
2. Measure one page against the baseline:
   ```sh
   pnpm lab perf --build mybuild --path /problemset --theme overclock-dark --runs 5
   pnpm lab perf --build mybuild --path /problemset --theme overclock-dark --runs 5 --no-extension
   ```
3. When style recalculation is high, rank selectors: `pnpm lab perf --selectors --build mybuild --path /problemset --theme overclock-dark --out .local/lab/selectors`. Open `selectors-<label>.txt`; each row has the selector's `file:line`.
4. When the load is slow and the cause is not a selector, find the code: `pnpm lab script-profile` per function, and `pnpm lab forced-layout` for layouts that scripts force (build with `OC_LAB_SOURCEMAP=1`).
5. When an interaction is slow, script it with real input: `pnpm lab interact --builds mybuild --path /ratings --theme overclock-dark --do click:<selector> --do type:<text>`.
6. To tell whether a change made a page slower, compare both builds in one command ([Comparing builds](#comparing-builds)), not two sweeps.
7. Before a merge, run the whole sweep once, when nothing else builds: `pnpm lab perf-sweep --build mybuild --out .local/lab/perf --runs 5`. It exits non-zero on a broken budget.

### In Chrome DevTools

1. Load the development build (`pnpm dev`, then **Load unpacked** on `.output/chrome-mv3-dev`) and open a Codeforces page.
2. Open DevTools, **Performance**, and record a reload. In the **Timings** track, each feature shows as a measure named `oc:<feature>`.
3. Select a long **Recalculate style** event. With **Enable CSS selector stats** on in the Performance panel settings, the **Selector stats** tab lists the costly selectors.
4. Ask the page for Overclock's own numbers. In the console of the Codeforces tab:
   ```js
   window.postMessage({ type: 'oc-dev-perf' }, '*');
   ```
   The answer arrives as a message of type `oc-dev-perf-ok`: start time per feature, layout shifts with their elements, long animation frames, every `chrome.storage` read with its size, and API calls. `{ type: 'oc-dev-perf', idleMs: 10000 }` also counts timer and observer callbacks and DOM writes over 10 idle seconds. The probe lives in `src/platforms/codeforces/dev/perf-probe.ts` and exists only in development builds.
