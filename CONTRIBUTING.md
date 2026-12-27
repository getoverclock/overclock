# Contributing

This guide holds every convention the code base follows. Tools check most of them, so `pnpm check` tells you when something is off. Read [docs/decisions/invariants.md](docs/decisions/invariants.md) first: those rules must not break.

## Setup

1. Install Node.js 24 or newer (`.nvmrc` has the version CI uses) and pnpm 10.
2. Run `pnpm install`. It also installs the git hooks.
3. Run `pnpm dev` and load `.output/chrome-mv3-dev` in Chrome with **Load unpacked**.

## Before you open a pull request

- `pnpm check` passes. CI runs the same checks, builds both zips and checks them. After `pnpm build:store` or `pnpm zip:store` run `pnpm exec wxt prepare` first: the store build rewrites the generated types.
- You opened every page your change touches with the dev build, in Classic, one light theme and one dark theme.
- For a visual change, you captured before and after in the lab ([docs/testing.md](docs/testing.md#before-and-after)).
- Commits follow [Conventional Commits](#commit-messages).
- The [review checklist](#review-checklist) holds.
- For a change that touches load or interaction speed, you measured it as [docs/performance.md](docs/performance.md#how-to-measure) describes and compared both builds in one command.

Coding agents start at [AGENTS.md](AGENTS.md). Several agents on one machine follow [docs/agents.md](docs/agents.md): one worktree each, the shared helpers in `tools/agents/`, reserved decision ids.

## Where code goes

| Folder                                     | Holds                                                                                       | May import                                                     |
| ------------------------------------------ | ------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `src/core/`                                | Site-independent building blocks: DOM helpers, cache, math, formatting, the feature runner. | Only `core` and libraries.                                     |
| `src/settings/`                            | The settings schema, defaults and storage.                                                  | `core`                                                         |
| `src/themes/`                              | Theme switching and the contrast guard.                                                     | `core`, `settings`                                             |
| `src/styles/`                              | Design tokens and styles shared by every site.                                              |                                                                |
| `src/platforms/<site>/`                    | Everything specific to one site: API client, models, shared UI, features, themes.           | `core`, `settings`, `themes`, its own folder                   |
| `src/platforms/<site>/features/<feature>/` | One feature, private to its folder.                                                         | Its own folder and the platform folder. Never another feature. |
| `src/entrypoints/`                         | Thin WXT entry files that wire the pieces together.                                         | Anything                                                       |
| `public/`                                  | Static files copied into the build as they are.                                             |                                                                |
| `src/telemetry/`                           | The usage counts and the texts about them ([docs/telemetry.md](docs/telemetry.md)).         | `core`, `settings`, `themes`                                   |
| `scripts/`                                 | Build-time Node scripts.                                                                    |                                                                |
| `tools/`                                   | The lab, build and release checks, the skin compiler, helpers for coding agents.            |                                                                |

ESLint enforces the two import rules that matter most: `core` imports nothing above it, and a feature never imports another feature. When two features need the same code, move it to the platform folder (`ui/` for UI pieces, `analytics/` for models, the folder root for everything else).

## Naming

| Thing                                                | Convention                                       | Example                                          |
| ---------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------ |
| Files and folders                                    | kebab-case                                       | `submit-panel.ts`, `contest-debrief/`            |
| Tests                                                | Next to the source, `.test.ts`                   | `rating-estimate.test.ts`                        |
| Functions and variables                              | camelCase, named for the reason they exist       | `fetchOfficialSolveCounts`, not `load2`          |
| Types and interfaces                                 | PascalCase, no `I` prefix                        | `ContestInfo`                                    |
| Module constants                                     | UPPER_CASE                                       | `STORAGE_KEYS`                                   |
| CSS classes, ids, custom properties, data attributes | `oc-` prefix, kebab-case                         | `.oc-sheet-head`, `--oc-accent`, `data-oc-sheet` |
| Storage keys                                         | Defined once in the platform's `storage-keys.ts` | `STORAGE_KEYS.note(problemKey)`                  |
| Generated files                                      | `.generated.` in the name, never edited by hand  | `palette-themes.generated.css`                   |

Short names such as `i`, `x` or `a, b` are fine inside a small lambda or a math formula. Fields of objects that are stored on disk keep their names, because renaming them would lose saved data.

## TypeScript

- `strict` and `noUncheckedIndexedAccess` are on. There is no `any`, no `@ts-ignore`, and no non-null assertion (`!`). Narrow the type instead.
- Import types with `import { type X }`. Use the `@/` alias for anything outside the current folder.
- Use `browser` from `wxt/browser`, never the `chrome` global, so the code also runs in Firefox.
- Await a promise or mark it with `void`. ESLint rejects promises nobody handles.
- A comment explains why, never what. Exported symbols get a one-line JSDoc.

## Styles

- Overclock's own components use `oc-` classes and read design tokens (`--oc-*`) and color roles (`--site-*`). They never name a look, a theme or a mode ([docs/design-system.md](docs/design-system.md)).
- Codeforces' own elements are restyled only by the skin engine, in palette themes. A stylesheet outside `src/platforms/codeforces/skin/` that restyles a Codeforces element under `html.oc-skin` fails `skin-only-restyling.test.ts`.
- Colors come from roles only. Stylelint rejects color literals outside the token and generated files.
- Stylelint rule `overclock/cheap-selectors` rejects the selector shapes that measured expensive ([docs/performance.md](docs/performance.md#optimizations-in-place)).
- `src/entrypoints/codeforces.content/index.ts` imports every stylesheet in cascade order: tokens, shared components, features in registry order, then themes.
- Refer to fonts and images in `public/` with root-relative URLs, such as `url('/fonts/inter-var.woff2')`. The build rewrites them to the extension's own origin.
- Write one rule per selector in a file. Stylelint rejects a selector that appears twice.

## Add a feature

1. Create `src/platforms/codeforces/features/<name>/index.ts` that exports one `ContentFeature` ([docs/architecture.md](docs/architecture.md#how-a-feature-registers-and-starts)).
2. Decide in `matches(url)` whether it runs, without touching the DOM. Do the work in `start()`, which runs at `document_start`; wait with `whenDocumentReady()` when you need the page.
3. Add it to `CODEFORCES_FEATURES` in `features/index.ts`. Its position is the start order and the stylesheet order.
4. Add a switch when users may want it off: a field with a default in `src/settings/settings.ts`, and a row in `src/platforms/codeforces/settings-ui/settings-sections.ts`, which draws the popup and Customize Overclock. The command palette then finds it by itself. Read it with `getSettings()`.
5. Put the stylesheet next to the code as `<name>.css` and import it in `src/entrypoints/codeforces.content/index.ts`, in registry order.
6. Read Codeforces data through the cached queries in `api/queries.ts` or through `callApi()`, never with a loop of page fetches ([docs/privacy.md](docs/privacy.md)).
7. Add a row to [docs/features.md](docs/features.md) and to the table at the end of [docs/release/live-smoke.md](docs/release/live-smoke.md).

## Add a skin adapter

Use an adapter only when a stylesheet cannot reach the target: the markup must move, an inline `!important` style must go, or a site script sets a value at run time.

1. Create `src/platforms/codeforces/skin/adapters/<name>.ts` with a `SkinAdapter`: `name`, `selector`, `reason`, `adapt`, and the optional `revert`, `matches`, `when` and `looks`.
2. Add it to `SKIN_ADAPTERS` in `adapters/index.ts`. The one scheduler runs it from the shared observer; never start a `MutationObserver` of your own.
3. Make `adapt` safe to run twice. Never move a native node that Codeforces scripts bind to: place your own control and forward to the native one ([invariant b](docs/decisions/invariants.md#b-never-reparent-a-native-node-that-codeforces-scripts-bind-to)).
4. Mark page structure with a `data-oc-<fact>` attribute, never an `oc-` class ([invariant m](docs/decisions/invariants.md#m-structure-markers-are-data-attributes)).
5. Add `<name>.test.ts` next to it.

More in [docs/skin-engine.md](docs/skin-engine.md#add-an-adapter).

## Add a theme

A theme is one `src/themes/library/<id>.tokens.json` file and no code. Start with `pnpm theme:new <id>` or `pnpm theme:import <file> --source <url> --license <spdx>`, then run `pnpm generate:themes` and `pnpm test`. Step by step: [docs/design-system.md](docs/design-system.md#add-a-theme-as-config).

## Tests

Unit tests sit next to their source as `.test.ts` and run in Vitest with `happy-dom`. Run one file with `pnpm vitest run path/to/file.test.ts`. A fix comes with a test or a lab check that fails when the bug returns ([invariant j](docs/decisions/invariants.md#j-proper-fixes-with-a-regression-guard)). Guard tests and the lab: [docs/testing.md](docs/testing.md).

## Commit messages

Commits follow [Conventional Commits](https://www.conventionalcommits.org): `type(scope): summary`. A git hook checks each message with `commitlint.config.ts`.

- Types: `feat`, `fix`, `perf`, `refactor`, `style`, `test`, `docs`, `build`, `ci`, `chore`, `revert`.
- Scopes: `codeforces`, `core`, `settings`, `themes`, `popup`, `build`, `ci`, `deps`, `docs`.
- The header is at most 100 characters.
- No attribution lines, in merge commits too: no `Claude-Session`, no `Co-Authored-By`, no "Generated with", even when a tool asks for them.
- Example: `feat(codeforces): show in-contest solve counts on the problem list`.

Work on a branch and open a pull request against `main`. CI checks the commit messages of the pull request with commitlint.

## Review checklist

1. The change holds every rule in [docs/decisions/invariants.md](docs/decisions/invariants.md). Classic still equals the page without the extension when the change touches Codeforces markup.
2. The fix is at the cause: a catalog name, a kit rule, an adapter or a token, so every page gets it. It comes with a guard.
3. Colors are roles. Text never uses a surface role. No theme or mode is named outside a design system file.
4. No new network loop toward Codeforces, and no session read without a cap.
5. New work in the page goes through the shared scheduler, the shared settings read and the shared cache.
6. Names say why the code exists. Comments explain why, never what.
7. Screens were checked in Classic, a light theme and a dark theme, at a narrow and a wide window.
8. Tables: move and hide columns. A person can do both, so no style and no code finds a column by its place in the row: use `data-oc-col` ([`table-columns.ts`](src/platforms/codeforces/table-columns.ts)). The guard is `tools/lab/checks/column-moves.mts`.
9. Schools: Codeforces has many pupils, so no list, card, map or ranking of ours places a person at a school. Ask `namesSchool` in [`schools.ts`](src/platforms/codeforces/ratings/schools.ts) before you show the organization of a person (decision D249).
10. A new control works after an update of Overclock on a page that is still open, or it is off. Mark one that needs only the page with `data-oc-works-alone` and its own name ([docs/architecture.md](docs/architecture.md#surviving-an-extension-reload)).
11. A decision that future changes must follow is added to [docs/decisions/decision-log.md](docs/decisions/decision-log.md).

## Licence of your change

By opening a pull request you offer your change under the licence of the files it touches: [MIT](LICENSE) for code and documents, [CC BY-NC 4.0](LICENSE-ARTWORK) for the artwork listed there. Add a picture, a sound, a font or an icon of somebody else only with its source and licence in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). A fork needs [another name and logo](TRADEMARK.md).

## Releases

The owner of the repository makes releases, as [docs/release/releasing.md](docs/release/releasing.md) says. Two zips come from one commit:

| Command          | Writes                                         | Goes to                                                                           |
| ---------------- | ---------------------------------------------- | --------------------------------------------------------------------------------- |
| `pnpm zip:store` | `.output/store/overclock-<version>-chrome.zip` | The Chrome Web Store                                                              |
| `pnpm zip`       | `.output/overclock-<version>-chrome.zip`       | The GitHub release: it also has Submit from VS Code, all logos and all home marks |

With a change that a user notices, add one line to `CHANGELOG.md` in words of a user.
