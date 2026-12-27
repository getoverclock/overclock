# Design system

Overclock draws two kinds of elements: its own components (`oc-` classes) and Codeforces' own markup. Both read the same two sets of variables: **design tokens** (`--oc-*`: shape, type, space, density, motion) and **color roles** (`--site-*`). A look decides where the values come from. No component names a look, a theme or a mode.

| Look         | What the user sees                                                      | Tokens and roles come from                                                    |
| ------------ | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Classic      | Codeforces as it draws itself, plus Overclock's own tools. The default. | `html:not([data-oc-theme])` block in `src/styles/tokens.css`. No skin engine. |
| Light theme  | Every element redrawn by the skin engine, light colors.                 | Design system file plus the theme's roles.                                    |
| Dark theme   | The same layout as light, dark colors.                                  | Design system file plus the theme's roles.                                    |
| Match system | One light and one dark theme that follow the system.                    | `lightTheme` and `darkTheme` settings.                                        |

Themes change color only. Sizes, spacing, radii and type are the same in every light and dark theme, because they come from the design system.

## Tokens

The token contract is `src/platforms/codeforces/skin/systems/_defaults.css`. A design system file overrides values; it never adds a rule.

| Family               | Tokens                                                                                            | Values in the default system                                                 |
| -------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Space                | `--oc-space-0` to `--oc-space-10`                                                                 | 2, 4, 8, 12, 16, 20, 24, 32, 40 px (a 4 px grid)                             |
| Radius               | `--oc-radius-xs`, `-sm`, `-md`, `-lg`, `-xl`, `-full`                                             | 4, 6, 8, 12, 16, 999 px                                                      |
| Size                 | `--oc-size-xs` to `--oc-size-xl` (control heights)                                                | 20, 24, 28, 32, 40 px                                                        |
| Type                 | `--oc-text-caption`, `-small`, `-ui`, `-body`, `-read`, `-title-s`, `-title`, `-display`, `-mono` | 11/16, 12/16, 13/20, 14/22, 17/28, 15/22, 20/28, 28/34, 13/20 (px size/line) |
| Weight               | `--oc-weight-regular`, `-text`, `-medium`, `-strong`                                              | 400, 450, 500, 600                                                           |
| Measure              | `--oc-statement-measure`, `--oc-prose-measure`, `--oc-read-measure`                               | 76 and 88 characters of running text (narrow reading width only); 720 px     |
| Layout               | `--oc-page-max`, `--oc-page-pad`, `--oc-page-bottom`                                              | 1320, 24, 80 px                                                              |
| Border and elevation | `--oc-border`, `--oc-shadow-xs`, `-bar`, `-pop`, `-modal`                                         | 1 px; shadows from `--shadow-ink` and `--shadow-ring`                        |
| Focus                | `--oc-focus-width`, `--oc-focus-offset`, `--oc-focus-color`                                       | 2 px, 2 px, the accent                                                       |
| Motion               | `--oc-dur-1` to `--oc-dur-4`, `--oc-ease-out`, `-in`, `-in-out`, `-glide`, `-spring`              | 90, 150, 220, 380 ms, each times `--oc-motion`                               |

- **Measures** count characters of running text. `--oc-measure-char` is the average advance of running text (0.44 em), so a measure of 88 characters holds about that many in a full line.
- **Reading width** is a user setting (`readingWidth`). Comfortable, the default, leaves every measure token at `none`: prose fills its column, and on reading pages the main column takes all the width the aside leaves (`--oc-read-columns`, the list page grid, 40 px gap). Narrow sets `data-oc-reading="narrow"` on `<html>` before the first paint (a copy in the page's `localStorage`, like the design system). Then `_defaults-reading.css` sets two measures at the reading size, `--oc-statement-measure` of 76 characters (568 px) for a statement and `--oc-prose-measure` of 88 (658 px) for posts, comments, help and the other reading pages, and `kit/page.css` centers the content of the main column as one block of that measure between the page's left edge and the aside, like a reading site. The columns and the aside stay where comfortable puts them, so switching never moves the aside; the page head (contest name and tabs) stays on the left edge. The measure sits on the frame, never on the text inside a wider frame: title, byline, text, code, tables, pictures and foot share both edges, and the text of a comment ends on the right one (D199, `pnpm lab reading`). On a problem page the block is as wide as the statement's text (`--oc-statement-measure`, `data-oc-read-block="statement"` on `#body`), so the breadcrumb, title, limits, samples and editor end on one edge. The control sits in the problem head after the timer and the note, and at the end of a blog entry's byline; `W`, the popup and the command palette switch it too. Classic hides the control and ignores the attribute.
- **Motion** is one scale. Every duration is multiplied by `--oc-motion`, and `kit/page.css` sets it to 0 when the user asks for reduced motion. A design system never sets `--oc-motion`.
- **Component tokens** (`--oc-button-radius`, `--oc-table-*`) default to system tokens in `systems/_defaults-<package>.css`. Set one only where that component truly differs.

## Color roles

Every color is a role. Stylesheets and TypeScript use roles only: Stylelint rejects hex, named, `rgb()`, `hsl()` and `oklch()` colors outside the token and generated files, and `src/themes/no-color-literals.test.ts` rejects color literals in TypeScript. A translucent color is `color-mix(in srgb, var(--role) N%, transparent)`.

| Role group | Roles                                                                             | Use                                              |
| ---------- | --------------------------------------------------------------------------------- | ------------------------------------------------ |
| Surfaces   | `--site-bg`, `--site-surface`, `--site-surface-2`, `--site-raised`, `--site-well` | Page, cards and inputs, inset areas              |
| Text       | `--site-text`, `--site-text-2`, `--site-text-3`, `--site-on-accent`               | Primary, secondary, tertiary, text on the accent |
| Lines      | `--site-line`, `--site-line-soft`, `--site-line-strong`                           | Separators, control borders (3:1)                |
| Accent     | `--site-accent`, `--site-accent-soft`, `--site-accent-text`, `--site-link`        | Selection, focus, links                          |
| State      | `--site-hover`, `--site-pressed`, `--site-selected`                               | State layers of the text color                   |
| Status     | `--site-ok`, `--site-bad`, `--site-warn` and their `-soft`, `-line`               | Verdicts and warnings only                       |
| Data       | `--oc-rank-*` (alias `--rank-*`), `--chart-*`, `--topic-*`, `--site-syntax-*`     | Rank colors, charts, topics, code                |

- **Text colors never point at surface roles.** A text color is a text, link, status or rank role. `src/themes/text-color-roles.test.ts` fails otherwise.
- **Data colors stay vivid.** Data marks keep Codeforces' colors at full strength in every theme, dark ones included (decision D19, [invariant c](decisions/invariants.md#c-data-colors-stay-vivid-in-every-theme)). The rating graph does this today; the profile's "Solved by rating" bars and rating chips are still dimmed in dark themes and are the open part. Text in a rank color uses the readable shade: the same hue, moved in lightness until it reaches 4.5:1 on the theme's backgrounds (`src/themes/rank-scale.ts`).
- Contrast floors: text 4.5:1, or 3:1 at 24 px and larger; control borders and focus rings 3:1.

## The kit

The kit is the anatomy of every component, written once against catalog names and tokens: one file per component in `src/platforms/codeforces/skin/kit/` (button, table, tabs, input, menu, dialog, prose, rating and the rest). The compiler joins them into `skin/kit.css`. A kit file holds no color literal, no theme name and no light or dark branch. The rules, the compiler and how to port a component are in [skin-engine.md](skin-engine.md).

Overclock's own components live outside the engine, in `src/styles/components.css` and one stylesheet per feature. Their class names match the kit's names (`oc-button`, `oc-button--primary`, `oc-menu__item`), so an Overclock button and a Codeforces button drawn by the kit read the same tokens and look the same. `src/styles/own-component-tokens.test.ts` fails when a token or role they read has no value under Classic, a light theme or a dark theme.

## Design systems as a switch

A design system is one token file, `src/platforms/codeforces/skin/systems/<id>.css`, plus one entry in `DESIGN_SYSTEMS` in `src/themes/design-systems.ts`. It switches the way a theme does: the setting `designSystem` holds the id, `<html>` carries `data-oc-ds="<id>"`, and the service worker registers `skin/kit.css` with `skin/ds-<id>.css` for the next page load.

| System      | File                    | Ships in                                                                                                                         |
| ----------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `overclock` | `systems/overclock.css` | Every build. The default.                                                                                                        |
| `rail`      | `systems/rail.css`      | Development builds only. A test of the engine: about 60 token lines move the navigation into a left rail and square the corners. |

Pin a system for one tab in a development build with `#oc-ds=<id>` in the page URL.

## Themes

A palette theme is data: one `src/themes/library/<id>.tokens.json` file in the W3C Design Tokens format (DTCG 2025.10). The library has 33 themes: Overclock Light and Dark, Lamplight with our own colours, 29 themes ported from editor palettes, and Lava, the palette of the Codeforces dark theme by Gaurang Tandon. Each file names its author, source and license. File format, import and validation details are in [themes.md](themes.md).

A theme sets 18 base colors (`BASE_COLOR_NAMES` in `src/themes/theme-model.ts`) and up to 3 overrides. The generator derives every other role and checks contrast. Nothing is written per theme by hand.

| Group  | Base colors                                                  |
| ------ | ------------------------------------------------------------ |
| Page   | `bg`, `surface`, `line`                                      |
| Text   | `text`, `text2`, `text3`                                     |
| Accent | `accent`, `onAccent`, `link`                                 |
| Status | `ok`, `bad`, `warn`                                          |
| Syntax | `comment`, `keyword`, `string`, `number`, `function`, `type` |

Optional overrides: `surface2`, `lineStrong`, `accentSoft`, only when the source palette defines them.

### Add a theme as config

The real example is `src/themes/library/nord.tokens.json` (39 lines). Its shape, with the metadata key written as a placeholder for the value of `THEME_EXTENSION_KEY` in `src/themes/theme-file.ts`:

```json
{
  "$schema": "./theme.schema.json",
  "$extensions": {
    "<THEME_EXTENSION_KEY>": {
      "id": "nord",
      "name": "Nord",
      "kind": "dark",
      "author": "Arctic Ice Studio (Sven Greb)",
      "source": "https://github.com/nordtheme/visual-studio-code",
      "license": "MIT"
    }
  },
  "base": {
    "$type": "color",
    "bg": { "$value": { "colorSpace": "srgb", "components": [0.1804, 0.2039, 0.251], "hex": "#2e3440" } },
    "surface": { "$value": { "colorSpace": "srgb", "components": [0.2314, 0.2588, 0.3216], "hex": "#3b4252" } },
    "text": { "$value": { "colorSpace": "srgb", "components": [0.9255, 0.9373, 0.9569], "hex": "#eceff4" } },
    "accent": { "$value": { "colorSpace": "srgb", "components": [0.5333, 0.7529, 0.8157], "hex": "#88c0d0" } }
  },
  "override": {
    "$type": "color",
    "lineStrong": { "$value": { "colorSpace": "srgb", "components": [0.298, 0.3373, 0.4157], "hex": "#4c566a" } }
  }
}
```

The real file holds all 18 base colors; this excerpt shows 4.

1. Write the file. `pnpm theme:new <id>` (add `--light` for a light theme) starts from Overclock Dark or Light. `pnpm theme:import <file> --source <url> --license <spdx>` converts a Base16, Base24 or VS Code theme.
2. Run `pnpm generate:themes`. It lists the theme in `library/index.generated.ts`, writes its block into `palette-themes.generated.css`, and fails with the color and the ratio when a text color misses 4.5:1.
3. Name the project in "Theme palettes" of [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md): the theme, the `source` of the file, and the copyright line exactly as in the licence file of the project. Another licence than MIT needs its own text there.
4. Run `pnpm test`. The notices test, the theme file test, the role contrast test and the generated file checks must pass.
5. Look at it: `pnpm lab shot --build <name> --path /problemset --theme <id> --out <file>.png`, then a profile page and a problem page.

No stylesheet changes. The theme shows up in the popup, the command palette and Match system.

### What is derived

One role set serves the design mock and the engine. Each color is computed in one place. A kit stylesheet uses the names in the first column.

| Role                                                                                                                               | Computed in                                                                                                                                                                                                                                                                           | Replaces in the mock                                                                                                               |
| ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `--site-bg`, `--site-surface`, `--site-line`, `--site-text`, `--site-text-2`, `--site-text-3`, `--site-accent`, `--site-on-accent` | Theme file, written as is by the generator                                                                                                                                                                                                                                            | The same 8 base roles                                                                                                              |
| `--site-link`, `--site-ok`, `--site-bad`, `--site-warn`                                                                            | Generator, per theme: the theme's color moved in lightness to 4.5:1 on every text background                                                                                                                                                                                          | 4 base roles                                                                                                                       |
| `--site-accent-text`                                                                                                               | Generator, per theme: accent 82% with text, moved to 4.5:1                                                                                                                                                                                                                            | `--site-accent-text` (a fixed mix in the mock)                                                                                     |
| `--syn-keyword`, `--syn-string`, `--syn-number`, `--syn-function`, `--syn-type`, `--syn-comment`                                   | Generator, per theme (as `--site-syntax-*`, 4.5:1 on every code background, comments included); `--syn-*` is the alias                                                                                                                                                                | 6 base roles                                                                                                                       |
| `--rank-gray` to `--rank-red`, `--rank-first`, `--rank-black`                                                                      | Generator, per theme (as `--oc-rank-*`, `src/themes/rank-scale.ts`); `--rank-*` is the alias                                                                                                                                                                                          | The fixed `light-dark()` rank scale                                                                                                |
| `--oc-rank-display-gray` to `-red`, `--oc-rank-display-legendary`: rank colors for type of 24 px and up, emblems and bars          | Generator, per theme (`displayRankColors` in `src/platforms/codeforces/ranks.ts`): Codeforces' own hue. Light: moved in lightness only, until 3:1 on the page, the surface and a 14% wash. Dark: all the chroma sRGB has, at 4.5:1, or at 3:1 where 4.5:1 costs over 20% of it (D147) | None: smaller text keeps `--rank-*`                                                                                                |
| `--oc-rank-<rank>-tint`, `--oc-rank-<color>-glow`: the tint behind the profile head in Standard and in Player                      | Generator, only in themes where the plain mix would leave the large rank color under 3:1 (`rankTints` in `src/platforms/codeforces/ranks.ts`): the same hue and chroma, deeper on dark themes (D147)                                                                                  | None: without the token the stylesheet's own mix applies                                                                           |
| Display P3 values of accent, ok, bad, warn and ranks                                                                               | Generator, per theme, under `data-oc-vivid`                                                                                                                                                                                                                                           | The mock's `@media (color-gamut: p3)` blocks                                                                                       |
| `--site-surface-2`                                                                                                                 | CSS: text 4% in surface, or the theme's `override.surface2`                                                                                                                                                                                                                           | The 19th base role                                                                                                                 |
| `--site-hover`, `--site-pressed`, `--site-selected`                                                                                | CSS: text at 6%, 11%, 8%, translucent                                                                                                                                                                                                                                                 | The same                                                                                                                           |
| `--site-line-soft`, `--site-line-strong`                                                                                           | CSS: line at 62%; text 14% in line, or `override.lineStrong`                                                                                                                                                                                                                          | The same                                                                                                                           |
| `--site-accent-soft`, `--site-accent-line`, `--site-accent-hover`, `--site-accent-pressed`                                         | CSS: accent 12% and 42% in surface (or `override.accentSoft`); accent 90% and 80% with on-accent                                                                                                                                                                                      | The same                                                                                                                           |
| `--site-ok-soft`, `--site-ok-line` and the same for `bad` and `warn`                                                               | CSS: 12% (warn 13%) and 36% in surface                                                                                                                                                                                                                                                | The same                                                                                                                           |
| `--site-raised`, `--site-well`, `--site-glass`, `--site-bar`, `--site-lit`                                                         | CSS, one value per mode                                                                                                                                                                                                                                                               | The same (`light-dark()` in the mock)                                                                                              |
| `--site-on-status`, `--site-knob`, `--site-scrim`, `--site-tooltip`, `--site-on-tooltip`, `--shadow-ink`, `--shadow-ring`          | CSS, fixed neutrals per mode                                                                                                                                                                                                                                                          | The same                                                                                                                           |
| `--site-shine`, `--site-accent-shine`, `--site-accent-rim`, `--site-glow`, `--site-brand`                                          | CSS, per mode                                                                                                                                                                                                                                                                         | Literal colors inside the mock's tokens `--oc-top-light`, `--oc-button-primary-shadow`, `--oc-nav-glow-color`, `--oc-brand-forces` |
| `--topic-math` to `--topic-strings`, `--topic-other`, `--chart-1` to `--chart-4`, `--chart-grid`, `--chart-axis`, `--oc-gamut`     | CSS, fixed per mode; chroma times 1.22 on Display P3 under `data-oc-vivid`, and so for the fills of problem rows (D256)                                                                                                                                                               | The same                                                                                                                           |

"Generator" is `src/platforms/codeforces/themes/palette-css.ts` with `src/themes/theme-model.ts`, which write one block per theme into `palette-themes.generated.css`. "CSS" is `color-roles.generated.css`: one stylesheet for every theme and every design system, written by the same generator with `color-mix(in oklab, ...)`. A mode is `data-oc-mode` on `<html>`, so no role needs `light-dark()`. A design system file never computes a color.

`--site-focus`, `--site-shadow-color`, `--site-shadow-pop`, `--site-chart-1` to `-3`, `--site-syntax-*` and `--oc-rank-*` are older names that Overclock's features that are not ported yet read. The `.oc` short names (`--ink`, `--surface`, `--line`, `--accent`) are aliases of roles in `src/styles/tokens.css` for the same features. New stylesheets do not use either. `--site-knob` is the knob of a switch: white in a light theme and near white in a dark theme, whatever the theme's on-accent color is.

### What the generator checks

`pnpm generate:themes` writes `palette-themes.generated.css`, one `html[data-oc-theme='<id>']` block per theme, and fails with the theme, color and ratio when a rule breaks:

- `text`, `text2` and `text3` reach 4.5:1 on `bg`, `surface` and `surface-2`, and `onAccent` reaches 4.5:1 on `accent`. These are never adjusted: fix the data.
- `link`, `ok`, `bad`, `warn` and the 8 rank colors reach 4.5:1 on every background text sits on, tinted rows included. When a source color misses, the generator keeps its OKLCH hue and chroma and moves its lightness until it passes. `rankColor()` computes the same shades at runtime.
- Syntax colors, comments included, reach 4.5:1 on every code background (surface, inset surface and the dark well), by the same lightness move.
- Secondary text on a highlighted menu or list row (hover, keys, selected) uses text-2: `components.css` maps `--site-text-3` to `--site-text-2` on those rows, because text-3 misses 4.5:1 on the state fills.
- Rank colors come from one reference scale, the mock's (`src/themes/rank-scale.ts`). A theme takes the smallest shared lightness shift at which every rank reaches 4.5:1 on its page and its surface, so a theme with the mock's backgrounds gets the mock's values. The coloured ranks stay in one contrast band on the surface (at most 1.2 to 1 in dark themes, 1.15 in light) and neighbours in rank order stay at least 0.10 apart in OKLab.
- `src/themes/role-contrast.test.ts` holds the floors for every theme: text, secondary and tertiary text, links, accent text, ok, bad and warn reach 4.5:1 on the page, the surface and the inset surface; the label on the accent reaches 4.5:1 (3:1 in the hover and pressed states); a status color reaches 4.5:1 on its own tint.

### Wide-gamut colors

Each theme block has a second block inside `@media (color-gamut: p3)`, applied only while `<html>` has `data-oc-vivid` (the **Richer colours** setting, on by default). It holds `color(display-p3 ...)` values for the ranks, `ok`, `bad`, `warn` and the accent: the same hue and lightness with more chroma, clipped to Display P3 and checked against the same contrast rules. The generated CSS uses only `#hex`, `color(display-p3 ...)` and `color-mix(in srgb, ...)`, which Chrome 111+ and Safari 16.2+ both render.

### How a theme applies

The theme controller sets `data-oc-theme="<id>"` and `data-oc-mode="light|dark"` on `<html>`, plus two classes: `oc-ui-dark` for dark looks and `oc-skin` for every look except Classic. The last choice is mirrored in the page's `localStorage`, so the theme applies at `document_start` with no flash. Development builds pin any theme id per tab with `sessionStorage['oc-dev-theme']`.

Users pick a theme in the command palette (type `theme`, or `theme tokyo`; moving the selection previews it live, Escape restores, Enter saves) or in the popup. Match system uses two settings, `lightTheme` and `darkTheme`.

## Sound

Sound is off by default. The user turns it on in the popup or with **Sound: turn on** in the command palette, then picks a pack (Soft, Glass, Mechanical, Arcade, Minimal), a volume and the groups that play.

| Group      | Plays when                                                                                | Length      |
| ---------- | ----------------------------------------------------------------------------------------- | ----------- |
| Verdicts   | A verdict arrives (accepted, rejected) and sample runs finish (passed, failed)            | up to 0.6 s |
| Actions    | Submit is sent, an item is chosen, a switch flips, a Copy button copies, the timer nudges | up to 0.3 s |
| Navigation | The command palette opens, the selection moves in the palette or the language list        | under 40 ms |
| Hover      | The mouse moves onto a main button. Off until the user turns it on                        | under 40 ms |

- Sounds confirm something the user did or waited for. A page load, a background refresh or a toast never plays one.
- Accepted rewards without a fanfare that lasts: under 600 ms. Rejected is clear and lower, never louder than accepted.
- Ticks (hover, moving the selection) stay at least 12 dB below the pack's accepted sound, and hover ticks at most once per 60 ms.
- Every sound fades to exact silence and peaks below -3 dBFS at full volume, so nothing clicks or clips.
- Reduced motion does not mute sounds: sound is opt-in and each group has its own switch, so the user's choice wins.

## Checking a page

`pnpm lab audit --build <name> --themes overclock-light,overclock-dark --out <dir>` checks rendered pages against these tokens: radii and border widths, font sizes and families, text that is too small or too thin, control heights and gaps, hit areas, box padding, table row and head heights, text that is clipped or too long, alignment, and contrast. Details are in [lab.md](lab.md#design-audit). The rules live in `src/platforms/codeforces/dev/design-audit.ts`.
