# Architecture

Overclock is a Manifest V3 extension built with [WXT](https://wxt.dev). Almost all of its code runs as content scripts in Codeforces tabs. The service worker and the popup are small.

![Overclock architecture: popup, service worker, the Codeforces tab with its isolated and page worlds, browser storage and Codeforces](assets/architecture.svg)

## Layers

Each layer may import only the layers above it in this table, with one exception: settings reads the theme ids and their normalizers from `src/themes/themes.ts`, which imports no settings. ESLint (`eslint.config.ts`) checks these directions:

- `core` imports nothing above it.
- `settings` imports `core` and, from the themes, only `@/themes/themes`.
- `telemetry` imports `core`, `settings` and `themes`, no platform and no entrypoint.
- `themes` and `styles` import no platform and no entrypoint.
- Platform code outside `skin/` and `features/` imports neither of them.
- A feature never imports another feature.

Test files are exempt from the themes, styles and platform rules, so a test can check a palette stylesheet or a skin adapter.

| Layer       | Folder                                      | Holds                                                                                                            |
| ----------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Core        | `src/core/`                                 | Site-independent parts: DOM helpers, the feature runner, the storage cache, math, time format, sound.            |
| Settings    | `src/settings/`                             | The settings schema, defaults and storage. Reads theme ids from `src/themes/themes.ts`.                          |
| Themes      | `src/themes/`                               | Theme and design system switching, the theme file parser, the contrast guard, the 33 palette themes.             |
| Styles      | `src/styles/`                               | Classic tokens and Overclock's own components (`oc-` classes), the same in every look.                           |
| Telemetry   | `src/telemetry/`                            | The anonymous usage counts: counting, consent, the daily ping ([telemetry.md](telemetry.md)).                    |
| Platform    | `src/platforms/codeforces/`                 | Everything that knows Codeforces: API client, routes, ranks, analytics, shared UI.                               |
| Skin engine | `src/platforms/codeforces/skin/`            | Catalog, adapters, kit and design systems that draw Codeforces' own elements ([skin-engine.md](skin-engine.md)). |
| Features    | `src/platforms/codeforces/features/<name>/` | One folder per feature, private to itself ([features.md](features.md)).                                          |
| Entrypoints | `src/entrypoints/`                          | Thin WXT entry files: the content scripts, the service worker, the popup.                                        |
| Tools       | `tools/`, `scripts/`                        | The lab, the skin compiler and checks, the selector cost model, theme generation. Never shipped.                 |

## Where code runs

| World                    | File                                                 | Runs                                                                                                                                                                                                                                                 |
| ------------------------ | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Content script, isolated | `src/entrypoints/codeforces.content/index.ts`        | At `document_start` on every Codeforces page. Starts the theme, the skin, the contrast guard and the features.                                                                                                                                       |
| Page world (`MAIN`)      | `src/entrypoints/codeforces-mathjax.content.ts`      | At `document_idle`. Typesets statements that features insert, with Codeforces' own MathJax.                                                                                                                                                          |
| Page world (`MAIN`)      | `src/entrypoints/codeforces-rating-graph.content.ts` | At `document_idle` on profiles. Redraws the rating graph from the page's own data in palette themes. The logic is in `src/platforms/codeforces/rating-graph/page-world-graph.ts`.                                                                    |
| Page world (`MAIN`)      | `src/entrypoints/renew-check.ts`                     | Only after a submit used the answer of Codeforces' Cloudflare check, or the check had to start again. Calls the public `reset()` of the widget, as Codeforces' own page does, so that the person gets a new check. It reads nothing.                 |
| Service worker           | `src/entrypoints/background.ts`                      | Registers the skin stylesheets, drives the verdict badge and notifications, reloads tabs after an update, sends the daily usage counts.                                                                                                              |
| Popup                    | `src/entrypoints/popup/`                             | The settings screen behind the toolbar icon, and the import of user theme files. Its rows come from `src/platforms/codeforces/settings-ui/`, which the Customize Overclock panel on the page draws too.                                              |
| Welcome page             | `src/entrypoints/welcome/`                           | The page that opens once after the install (`src/platforms/codeforces/welcome-page.ts`) and again from the popup. It saves through the same settings functions as the popup. Its preview draws invented problems with the roles of the chosen theme. |

The isolated script and the page world talk only through `window.postMessage` (`src/platforms/codeforces/mathjax-bridge.ts`).

## One page load

![The four phases of a page load: document_start, parsing, DOM ready, idle](assets/page-load.svg)

A paused page stops here: `startUnlessPaused()` (`src/core/availability/page-start.ts`) reads the copy of the pause first, and only an unpaused page loads and runs `startOverclock()` in `codeforces.content/overclock.ts`, which does the steps below. The same copy names the parts that [remote flags](release/flags.md) switched off: `startFeatures()` skips those features, and `getSettings()` gives those settings as off ([invariant o](decisions/invariants.md#o-paused-means-native)).

1. **Before the first paint.** Chrome injects the content script stylesheet (tokens, components, feature styles, theme roles). In a palette theme it also injects `skin/kit.css` and `skin/ds-<id>.css`, which the service worker registered for the saved design system (`src/themes/design-system-loader.ts`).
2. **Theme.** `startThemeController()` reads the copy of the theme choice in Codeforces' `localStorage` and sets `data-oc-theme`, `data-oc-mode` and the look classes on `<html>`. It then confirms the choice from `storage.sync`. The page never paints in the wrong theme.
3. **Design system.** `startDesignSystemController()` sets `data-oc-ds` the same way, and removes it in Classic. `startBarStyleController()` then sets `data-oc-bar` and the options of the top bar.
4. **Skin adapters.** `startSkinAdapters()` runs every adapter on the elements already parsed, then on each added element, from one `MutationObserver`.
5. **Contrast guard.** `startContrastGuard()` lightens or darkens Codeforces text that misses 4.5:1 in a palette theme. It works in idle callbacks and sleeps when the page is quiet.
6. **Features.** `startFeatures()` starts every feature whose `matches(url)` is true, in registry order.
7. **Idle.** The page world scripts run. Data that only one action needs, such as the command palette's problem list, loads when that action happens.

## How a feature registers and starts

A feature is one folder in `src/platforms/codeforces/features/` that exports a `ContentFeature` (`src/core/features/content-feature.ts`):

```ts
export interface ContentFeature {
  readonly name: string;
  readonly topFrameOnly?: boolean;
  matches(url: URL): boolean;
  start(url: URL): void | Promise<void>;
}
```

1. `matches(url)` decides from the URL alone. It must not touch the DOM.
2. `start(url)` runs at `document_start`. A feature that needs the page waits with `whenDocumentReady()`.
3. The registry, `CODEFORCES_FEATURES` in `features/index.ts`, is the start order. It is also the stylesheet order: `codeforces.content/index.ts` imports each feature's CSS in the same order, and `stylesheet-order.test.ts` next to it fails when the two differ.
4. A feature that throws is logged as `[Overclock] <name> failed`, and the others keep running.
5. Development builds record each feature's start time as a `performance.measure` named `oc:<name>`.

Code that two features share lives one level up: `api/` (client, types, cached queries), `analytics/` (skill model, estimators), `ui/` (shared UI pieces) and the platform root (routes, ranks, languages, storage keys).

UI that only one feature builds lives inside that feature's folder, for example the models of Contest strengths in `features/profile-insights/strengths/`. Skin adapters, which restyle Codeforces' own elements, live in `skin/adapters/`; the ratings page adapters and their location picker are in `skin/adapters/ratings/`.

Features talk to each other only through the typed events in `src/platforms/codeforces/page-events.ts`, the only channel between them. Features read API cache entries only through the peek functions of `src/platforms/codeforces/api/queries.ts`, the only reader of those entries.

## Storage and cache

| Store                      | Holds                                                                                             | Read pattern                                                                   |
| -------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `storage.sync`             | Settings, one key.                                                                                | One read per page, kept current by the change event. Each save reads it first. |
| `storage.local`            | Notes, timers, drafts, unposted comments, kept tests, the skill model, recent pages, user themes. | Per key, never a read of the whole area.                                       |
| `storage.local`, `cache:`  | Public API answers with their load time.                                                          | One read per entry per page, shared by every feature that asks.                |
| `storage.session`          | The service worker's verdict badge memory, notification targets and full screen state.            | Read by the service worker.                                                    |
| Codeforces' `localStorage` | Copies that must apply before `storage` answers, and small page state (listed below).             | Synchronous, at `document_start` or when the page needs it.                    |

Every key stands once in `src/platforms/codeforces/stored-data.ts`, with its kind (work, cache, state or copy), its limit and what ends it. [stored-data.md](stored-data.md) is the list. A guard test reads every storage write in the code and fails for a key that is not registered. "Clear cached data" and the sizes in Settings use the same list.

**The cleanup** (`expired-data.ts`) runs from an alarm in the service worker once a day, in groups of 25 entries, and never touches what a person made. It waits 30 minutes and looks again while Codeforces is the active tab of the window in front, or while a contest or gym page is the active tab of any window. After 7 days without a quiet moment it runs anyway. A step that fails stops no other. In the site's `localStorage` a page keeps only the newest 100 of the entries that grow per contest, once it is loaded and idle. When a new version comes, the service worker deletes every `cache:` entry, because the new version may read an old value as another shape.

Where the keys are:

- `storage.local`: in `src/platforms/codeforces/storage-keys.ts`, except the user themes key (`USER_THEMES_KEY` in `src/themes/user-themes.ts`) and the `cache:` keys (`cacheStorageKey()` in `src/core/storage/cache.ts`).
- `storage.session`: in the modules the service worker runs, `features/live-verdict/background-signals.ts` and `features/full-screen/window-full-screen.ts`.
- Codeforces' `localStorage`: in the module that reads each key (`rg -n "localStorage" src` lists them).
  - Copies: the theme id, the Match system pair, user themes, the design system, the reading width, the form of problem IDs, the columns of tables, the zen state, the side sheet widths, the problem list settings, the friend marks switch.
  - Page state: the friend list, the last contest in the page head, the contest problem hints, the aside box folds, the signed-in handle.

`updateStoredValue(key, change)` in `src/core/storage/stored-value.ts` is the only way to read, change and write a `storage.local` key that tabs share: it runs the three steps inside a Web Lock named by the key, so two tabs never overwrite each other. Web Locks are per origin, so the lock covers the tabs of one host (codeforces.com, or one mirror such as m1.codeforces.com), not tabs on two different hosts (D68). Stored settings are checked against the types of the defaults on every read and write: a field of the wrong type falls back to its default, and a reader drops an unknown key, but `saveSettings` changes only the settings in its patch and keeps every other stored value of the same type as it is. So an older browser never erases a setting that a newer version added, and never puts a default in place of a theme or layout it does not know (D70, D277).

All settings are one object, so a save reads it, changes it and writes it back. Within one page `saveSettings` runs these saves one after another, and `getSettings()` holds a change from the call on. A listener of `onSettingsChanged` or `onSavedSettingsChanged` never gets a state older than what its page saved or still saves. A control may therefore show a choice at once, call `saveSettings` and follow the changes too, with no guard of its own. A control that waits before it calls `saveSettings`, as the drag lines of the problem page do, must leave out the settings that wait (D210).

`cached()` in `src/core/storage/cache.ts` serves a fresh entry, loads a missing or old one, and serves an old value marked `stale` when a reload fails. Callers that miss the same key at the same time share one load, also in several tabs: one tab loads and the others read what it stored, or load themselves after 5 seconds. A visible tab does not wait for a hidden one, and a call that waited for its turn looks again in the store before it leaves, so the same answer is asked for once. An entry from a time more than 10 minutes ahead of the clock counts as missing. `ageCached()` marks an entry as old with a small entry of its own, so a large value is not written again. The time to live is set per query in `api/queries.ts`: 12 hours for the problemset, 24 hours for contest metadata, 6 hours for user info, 30 minutes for rating history and 5 minutes for a submission summary.

Every request to Codeforces goes through `src/platforms/codeforces/request-pace.ts`, which decides when it leaves (D297). Each request says who asked (`askedBy`), and a reader never asks again by itself:

| Who asks     | When it leaves                                         | After an error (403, 429, 5xx, no answer)                                                      |
| ------------ | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `press`      | At once                                                | At once                                                                                        |
| `verdict`    | At once                                                | At once, unless Codeforces names a time (`Retry-After`). The poll has its own rests            |
| `view`       | At once                                                | After 3, 6 and then 12 s. An API call asks a second time, a page does not. Nothing after a 403 |
| `background` | 3 s after the last one of all tabs, and after the view | After 3 s, doubled with each error, 5 minutes at most, or the time that Codeforces names       |

Calls of the API also keep the limit of the next paragraph, whoever asks. `request-pace.test.ts` fails when a file calls `fetch` around this module.

`callApi()` in `api/client.ts` keeps one limit for all tabs of a host: calls leave at least 2.1 seconds apart, without cookies. The calls of a tab wait in one queue. The tab that sends holds the Web Lock `overclock-api` for 2.1 seconds after the send, not until the answer, and `oc-api-sent-at` in `localStorage` tells the next page of the same tab when that was. `api/turn.ts` sets the order (D292): the verdict of a submission first (`askedBy: 'verdict'`), then the visible tabs in turns with the focused window first, then the hidden tabs one at a time. A visible tab holds the shared lock `overclock-api-visible-work` while it has calls, and a hidden tab gives its turn back as long as somebody holds that lock, for 30 seconds at most. Locks end with their tab, so a closed tab blocks nobody. When no call left for 6 seconds, a visible tab takes the lock from the tab that hangs; a hidden one does so after 2 minutes, because Chrome runs its timers late. A call gets at most 4 tries, 2 when Codeforces does not answer in time, and 1 after a 403. [privacy.md](privacy.md) lists every request toward Codeforces.

## Surviving an extension reload

When the extension reloads or updates, the content script in an open tab loses its connection: every `browser.*` call then throws "Extension context invalidated".

- `watchExtensionContext()` (`src/core/features/extension-context.ts`) runs first in the content script. An update tells the page nothing, so a visible tab looks every 2 seconds, without a request and without a read of storage, and a hidden one when it comes back. When the context is lost, it stops clicks and keys on Overclock's own controls from reaching handlers that would call the lost extension, it switches those controls off, and it shows a notice that asks for a page reload. The notice promises a text back only while the tab holds it (`reload-text.ts`), and else asks to copy it. While a dialog of ours covers the page, the notice stands inside it, because the browser makes all else dead. A script that the tab loads later has its own copy of the module and asks the browser whether the extension is there.
- **A new control is off after an update, unless you mark it.** Ask whether its handler, and all that it calls, needs only the page: no storage, no message, no file of the extension, no request. If so, give it `data-oc-works-alone: '<own name>'` in `el()`, with a name that no other mark has. The mark stays only when the check below has pressed the control after an update and seen that it works. Else do nothing: the control gets `data-oc-off` and `aria-disabled`, and a press on it shows the notice. A mark holds for all inside it; `data-oc-works-alone="false"` takes a part out again. A link with a real address and a form of Codeforces work without a mark. A shortcut that needs only the page calls `letKeyWorkAlone()`. The guard is `pnpm exec tsx tools/lab/checks/after-update.mts <build>`, which presses every control before and after an update (D308). A control in a shadow root is known only by its host: give a host with one control `data-oc-holds-control`, so that it also looks off.
- Every reload that we offer goes through `reloadUnlessTextIsLost()`: it keeps all texts, reads them back, and does not reload when one would be lost.
- `startOverclock()` runs once in a page: a second script that finds `data-oc-runs` on `<html>` draws nothing.
- Code that reaches the extension without a click (timers, tab and page events) checks `isExtensionGone()` first.
- What a person writes after that is kept in the tab by `src/core/features/reload-text.ts` (code, notes and comments, and the practice timer), and the next load of the tab stores it. A private message is never kept (D262): the notice asks to copy it. A new writing place needs a kind there.
- `startOverclock()` starts each part in its own `try`, so one that throws takes no other with it.
- For an unpacked build, the service worker reloads every open Codeforces tab after an update, so a developer never works in an orphaned tab.
- The page itself keeps working in every case: Codeforces' own scripts never depend on Overclock.

## Styles and themes

- Overclock's own components (`oc-` classes) read design tokens (`--oc-*`) and color roles (`--site-*`) and never name a look. Classic gives them native values in `src/styles/tokens.css`.
- A palette theme is one `src/themes/library/<id>.tokens.json` file. `pnpm generate:themes` writes `palette-themes.generated.css` and `color-roles.generated.css`.
- The skin engine draws Codeforces' own elements in palette themes. Classic never loads it. See [skin-engine.md](skin-engine.md) and [design-system.md](design-system.md).
- Stylesheets refer to `public/` files with root-relative URLs. A Vite plugin in `wxt.config.ts` rewrites them to `chrome-extension://__MSG_@@extension_id__/...`, because Chrome resolves URLs in content script stylesheets against the page.
- The rank emblems are SVG files in `public/ranks/`, named `<rank>-<full, compact or mini>-<dark or light>.svg`. `rankEmblem()` in `ui/rank-emblem.ts` picks one by size and rating (D282). `pnpm generate:ranks` draws them ([tools/ranks](../tools/ranks/README.md)). On screens of 2x and up the profile card shows a picture of the 3D model instead, for each emblem that `ui/rank-picture.ts` names as approved. Its three files stand in a folder `3d` beside the drawings: `<rank>-large.avif` (1200 px), `<rank>-card-dark.avif` and `<rank>-card-light.avif` (640 px).

## Skill model

`analytics/skill-model.ts` fits one ability number per user from contest submissions. Each solved or failed contest problem moves the ability with a logistic step, and the uncertainty grows on days without contests. Every solve chance in the UI comes from `solveProbability()`. The profile panel saves the fitted model under `STORAGE_KEYS.ability(handle)`, so other pages show solve chances without refitting. The model choices and their backtests are in [research/analytics.md](research/analytics.md).

## Sound

Sound effects live in `src/core/sound/` and ship no audio files: the Web Audio API synthesizes every sound from data in the profile folders of `profiles/` ([sound profiles](sound-profiles.md)). Features call `playSound('verdict-accepted')` and nothing else. One `AudioContext` starts on the first click or key press after sound is on, and suspends after 20 seconds without a sound, unless a profile's background hum plays. `pnpm sound:render <profile>` renders every moment of a profile offline, and the tests fail when a sound misses its role's tier budget in `roles.ts`.

## Performance

What Overclock costs on a page, how to measure it, the current numbers and the budgets are in [performance.md](performance.md). The limits that `pnpm lab perf-sweep` enforces live in `BUDGETS` in `tools/lab/perf.ts`.

## Two builds

One code base gives two packages. The differences are in `tools/build/`; `pnpm build:store` and `pnpm zip:store` set `OC_STORE=1`, which turns the store build on.

| Part                               | GitHub build (`pnpm build`, `pnpm zip`) | Store build (`pnpm build:store`, `pnpm zip:store`)                        |
| ---------------------------------- | --------------------------------------- | ------------------------------------------------------------------------- |
| Submit from VS Code                | Included, off by default                | No code of it. `pnpm release:verify` refuses a zip with a trace           |
| Institution logos                  | Also those without a free license       | Only those with a free license                                            |
| Photos of places                   | 241                                     | 225, without the buildings that a law may protect (D225)                  |
| Logos in the share window          | 15, from files outside this repository  | None, plain names ([share-logos.md](share-logos.md), D288)                |
| Home marks                         | 11, the Original first                  | 12, without the ones drawn from the Codeforces logo; the plain word first |
| Address of the usage counts server | None, so nothing is sent                | Included ([telemetry.md](telemetry.md))                                   |
| Extension ID                       | Fixed, by a `key` in the manifest       | Given by the store                                                        |

Both packages have the same permissions, and both hold `THIRD-PARTY-LICENSES.txt`, `THIRD-PARTY-NOTICES.txt` and `LICENSE-lava.txt`.

The photos of places and the logos of organizations are in the package of each build. A part that shows one of them calls `drawPicture()` and never writes its address itself.

## Related

- [decisions/invariants.md](decisions/invariants.md): the rules that must not break.
- [decisions/decision-log.md](decisions/decision-log.md): every decision and where it lives.
- [adding-a-platform.md](adding-a-platform.md): how a new site joins.
