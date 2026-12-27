# Skin engine

The skin engine draws every Codeforces element from one pipeline, so a design system changes in one click the way a theme does. It runs for every palette theme, light or dark. Classic never loads it.

![The five stages: catalog, adapters, kit, design system, theme](assets/skin-pipeline.svg)

The catalog names are `@custom-selector` rules in `catalog/`, the kit has one file per component, and `adapters/index.ts` lists every adapter. Where the engine sits in a page load: [architecture.md](architecture.md#one-page-load). The rules it must keep: [decisions/invariants.md](decisions/invariants.md).

| Stage         | Lives in                                  | Holds                                                                      |
| ------------- | ----------------------------------------- | -------------------------------------------------------------------------- |
| Catalog       | `src/platforms/codeforces/skin/catalog/`  | One name per component, part and state, mapped to raw Codeforces selectors |
| Adapters      | `src/platforms/codeforces/skin/adapters/` | A small script for each element a stylesheet cannot fix                    |
| Kit           | `src/platforms/codeforces/skin/kit/`      | One stylesheet per component, written against names and tokens             |
| Design system | `src/platforms/codeforces/skin/systems/`  | Token values, plus a few anatomy overrides                                 |
| Top bar style | `src/platforms/codeforces/skin/bars/`     | Token values for the top bar, plus a few rules of its own                  |
| Theme         | `src/themes/` (data)                      | Color roles (`--site-*`) per theme, set with `html[data-oc-theme]`         |

The compiler (`tools/skin/compiler/`) runs inside the WXT build and writes `skin/kit.css`, one `skin/ds-<id>.css` per design system, one `skin/bar-<id>.css` per top bar style except the default one, and `skin/catalog.json`.

## Rules the compiler enforces

A kit or design system file fails the build when it contains any of these:

- A selector that can never match, in the catalog or after compiling: `html` or `body` under another element, an id under itself. The html element is `:--oc-root`; a catalog name for `html` would compile to `html html`.
- `>`, `+` or `~` right before a name whose raw selector has more than one part (`:--oc-toast-title + :--oc-toast-text`): the combinator would point at the first part. Define a name for the whole relation in the catalog.
- A raw Codeforces class or id. Only vocabulary names (`:--oc-table-cell`), tags, pseudo-classes and Overclock's own `oc-` classes are allowed. A new raw selector goes into the catalog.
- A literal color (`#fff`, `rgb()`, `white`). Colors come from theme roles (`var(--site-text)`), from `color-mix()` of roles, or from a relative color that starts at a role. A new theme therefore needs no change in the skin.
- A theme name: `[data-oc-theme=...]`, `.oc-theme-*`, `.oc-ui-dark`, `.oc-skin`.
- `!important`, a nested rule, or `@custom-selector` outside the catalog.
- A light or dark branch (`[data-oc-mode]`) in a kit file. A design system file may hold one only with a comment right above it that starts with `mode:` and gives the reason. The build lists every branch in `skin/catalog.json` under `modeBranches`. There are three today, all for images that cannot take a color role: dark bitmap icons are inverted, a transparent statement image drawn in dark ink gets a light tile, and a diagram in a post drawn on white is inverted with a half turn of hue.

A rule that hides a part of Codeforces says what it hides by a class, an id or a mark of ours. A place (`:first-child`, `> div`) or an inline style is no name: Codeforces can put a message there tomorrow. Such a rule is bound to `:not([data-oc-rest])`, which the `native-rest` adapter sets while the box holds more than what we replace (`skin/adapters/native-rest.ts`, guard: `skin/hide-rules.test.ts`, D270).

The catalog fails the build when a name mentions a theme or a mode, or when a selector is heavier than one id, four classes and three tags.

The catalog, and Stylelint (`overclock/cheap-selectors`) in every hand-written sheet, also fail on the selector shapes that measured expensive (`tools/selector-cost/`): `:has()` on `html`, `body` or a page container (`#body`, `#pageContent`, `#sidebar`, `#header`, `#footer`) or with one of them inside it, which restyles the whole page on every DOM change (414 of 525 ms of style recalculation on a long blog entry); a subject that exists only inside `:is()`, `:where()` or `:not()`, which Chrome tests on every element in every recalculation; and a substring match on `class` (`[class*=]`, `[class^=]`). The catalog allows the class prefix match, because Codeforces' newer pages have only hashed module class names. Rules that still break these shapes carry `stylelint-disable-next-line overclock/cheap-selectors`; that list is the work left.

## How Overclock wins over the site's stylesheet

Authors never write the mechanism. The compiler does two things to every rule (`tools/skin/compiler/win.ts`, swappable through the `WinStrategy` interface):

1. It starts every selector with `html[data-oc-ds]:not(#_#_)`. Two ids beat every site selector (the site uses at most one id). Design system rules get a third id, so they beat the kit. The same compound pads the selector so every vocabulary name weighs the same, whatever raw selectors it stands for. Order in the kit decides between two names, never the shape of Codeforces' markup.
2. It adds `!important` to paint and box properties, which beats inline `style` attributes and the site's own 175 important declarations. It never forces properties that site scripts drive (`display`, `visibility`, `opacity`, `position`, `width`, `height`, `transform`, `overflow` and similar), custom properties, transitions or animations, nor `position-area`, whose fallbacks an important value would beat. A hidden dialog stays hidden and keyframes keep running.

Measured on five real pages with one rule on every element: specificity alone lost 62 to 1,978 element properties per page; cascade layers with forced declarations lost 0 to 9 but froze a keyframe animation and showed 13 to 126 elements that the site hides inline; the chosen mix lost 2 to 9, kept the animation and kept every inline hide. Cascade layers are not used, because a normal declaration in a layer loses to every unlayered site rule. Names expand to plain selector lists: `:where()` wrappers measured 103 to 392 ms per style recalculation against 12 to 23 ms for plain selectors.

## Add a component

1. `catalog/<component>.css`: declare the names. One `@custom-selector` per part and state, with a comment that lists the parts.
   ```css
   @custom-selector :--oc-tag .tag-box, .notice;
   @custom-selector :--oc-tag-active .tag-box.selected;
   ```
2. `systems/_defaults-<package>.css`: declare the component's tokens. Each one defaults to a system token (`--oc-tag-radius: var(--oc-radius-chip)`).
3. `kit/<component>.css`: write the anatomy against the names and tokens. A state or variant goes after its base in the same file. Two components must not style the same element; narrow the catalog instead.
4. Check it in the lab in a light theme, a dark theme and the test system: `pnpm lab shot --build <b> --path "/problemset#oc-ds=rail" --theme dark`. Use the hash form of the pin: the lab mirror fetches the live site for a query it has no saved page for.
5. Run the three gates below. Palette themes start from a clean page: no hand-written stylesheet outside `skin/` restyles Codeforces' own elements under `html.oc-skin` or `html[data-oc-ds]` (`themes/skin-only-restyling.test.ts` fails if one does, apart from the exemptions it lists), so the kit never fights old rules.

## Add an adapter

Use an adapter only when a stylesheet cannot reach the target: the markup must move, an inline `!important` style must go, or a site script sets a value at run time. Create `adapters/<name>.ts` with a `SkinAdapter` (`name`, `selector`, `reason`, `adapt`, optional `revert`, `matches`, `when`, `looks`) and add it to `adapters/index.ts`. That list is the full list of manually handled elements.

- A part named in `EARLY_PARTS` (`skin/adapters/adapter.ts`) is adapted as soon as the parser has closed it, before `DOMContentLoaded`. Use it only for a part at the top of a page whose adapter changes its height, where waiting would move what is under it.
- One scheduler runs every adapter from one `MutationObserver`, the only observer of nodes added to the page. It matches added nodes against the union of all selectors first, so 40 adapters cost about the same as 2 (11.7 ms against 59.4 ms for 40 separate observers on a 10,000 element page). An adapter may own a `ResizeObserver`, an `IntersectionObserver` or a `MutationObserver` on its own element (its attributes or the text a site script rewrites), and disconnects it on revert.
- A fact about page structure that only `:has()` on `html`, `body` or a page container could express becomes a `data-oc-<fact>` attribute that an adapter sets once (`adapters/structure-markers.ts`), never an `oc-` class: the contrast guard and other checks treat an element with an `oc-` class as Overclock's own and skip everything inside it. Such a `:has()` restyles the whole page on every insertion: 8 of them cost 414 of 525 ms of style recalculation on a long blog entry in Dark.
- The text of a problem statement stays as Codeforces wrote it, because Codeforces compares it between two visits and tells the reader that the statement changed. An element placed inside `.problem-statement` goes through `leaveOutOfStatementText` (`src/platforms/codeforces/statement-text.ts`), and an adapter that rewrites text skips elements for which `isInStatement` is true. `adapters/statement-text.test.ts` runs every adapter on a problem page and checks this (D144).
- `adapt` must be safe to run twice. `looks: 'skinned'` adapters run only while `data-oc-ds` is set and are reverted when it goes. `'restyled'` runs while `oc-skin` is set, which is every look except Classic; `'all'` includes Classic.
- An adapter never names a theme. It reads roles (`getComputedStyle` of `--site-*`) when it needs a color, for example to redraw a chart.
- Never insert a bare `<svg>` as a direct child of a container that Codeforces scripts scan: site code calls `className.split`, and an SVG element's `className` is not a string. Wrap it in a `<span>`.

## What the engine owns besides elements

| Surface                                                           | Owner           | How                                                                                             |
| ----------------------------------------------------------------- | --------------- | ----------------------------------------------------------------------------------------------- |
| Images and sprites with baked colors (box corners, stars, arrows) | icon, card      | Hidden where the kit draws the shape; `--oc-bitmap-filter`; an adapter swaps the rest for masks |
| Canvas and SVG charts (rating graph, activity map)                | chart           | An adapter redraws with role colors when the theme changes                                      |
| Ace editor and the code highlighter                               | code            | Themes generated from the `--site-syntax-*` roles                                               |
| MathJax                                                           | math            | The container is styled; the formula inherits color; inner nodes are an exception               |
| Inline styles and presentational attributes                       | every component | Forced declarations beat them; adapters remove what must go                                     |
| Colors that site scripts set at run time                          | adapters        | One adapter per script, mapped to a role                                                        |
| Scrollbars, selection, form controls, autofill                    | page, input     | `color-scheme` (set per theme), `scrollbar-color`, `accent-color`, `::selection`, `:autofill`   |

Elements the skin does not style one by one are in `catalog/exceptions.json`, each with its reason.

Where the side boxes and notices of Codeforces go, and which pages have a sidebar column: [codeforces-boxes.md](codeforces-boxes.md).

## Overclock's own components

Elements that Overclock creates (every `oc-` class: buttons, chips, switches, menus, toasts, the side sheet, the command palette) exist in every look, Classic included, and Classic never loads the engine. They are therefore plain stylesheets that every look loads, outside the compiler: `src/styles/components.css` for the shared components and one stylesheet next to each feature.

- **One implementation.** A component rule reads design tokens (`--oc-*`) and color roles (`--site-*`) and never names a look, a theme or a mode. In a palette theme both come from the engine: `skin/kit.css` and `skin/ds-<id>.css` set the tokens on `<html>`, the theme sets the roles. A design system or a theme therefore restyles Overclock's components with no rule of its own.
- **Classic is a token and role set**, not a second stylesheet: the block `html:not([data-oc-theme])` in `src/styles/tokens.css`. It gives every token and role a component reads a value that looks native on Codeforces' own page: its radii (3, 4 and 6 px), its gray line, flat fills, no shadow, and Inter as the typeface. `<html>` has `data-oc-theme` exactly while a palette theme is drawn, so the Classic set and the engine's values never apply together. Custom properties change nothing on Codeforces' own elements.
- **Why not a second compiler output.** The compiler exists to win over Codeforces' stylesheet (two ids and forced declarations) and to keep raw site selectors in the catalog. An `oc-` class has neither problem: the site has no rule for it. One block of custom properties does the whole job, with no build step and nothing new to load.
- **The check.** `src/styles/own-component-tokens.test.ts` reads every stylesheet outside `skin/` and fails when a token or role it reads has no value under Classic, under a light theme or under a dark theme. A component that needs a new token declares it in `systems/_defaults-<package>.css` for palette themes and in the Classic set.
- **Class names are the mock's** (`oc-button`, `oc-button--primary`, `oc-menu__item`), so a component and the Codeforces element the kit draws under the same name read the same tokens and look the same. A static part of a rule that Codeforces' link colors would beat (`a:visited`) is forced through a private property: `color: var(--oc-button-ink) !important`, and a variant sets `--oc-button-ink`.
- **Floating layers** open as a popover (`[popover]`, open while `:popover-open`) or a `dialog` element (open while `[open]`); a toast enters when it is added to `.oc-toasts` and leaves when it gets the `hidden` attribute. Entrance values come from `@starting-style`; `display` and `overlay` are in the transition list with `allow-discrete`, so a closing layer stays painted until its exit ends. Durations are the `--oc-layer-*` tokens; under reduced motion a layer only fades and nothing travels.
- **Text.** A component sets `font:` from a text token (`--oc-text-ui`, `--oc-text-small`). The `.oc` root keeps a line height that is a ratio (1.45), so a feature that sets only a font size still gets a line height that fits it. A fixed line height on the root changes the height of every such panel and moves Codeforces' own tables under Classic.
- **Toasts from script** go through `src/platforms/codeforces/ui/toast-stack.ts`: `toastStack()` is the one `.oc-toasts` element, `dismissToast()` runs the exit and removes the node, and `showMessageToast()` shows one line for 4 seconds. A toast keeps its element while its content changes, so it enters once.
- `src/styles/unported-components.css` holds the rules of features that are not ported to the mock yet, and the older short names (`--ink`, `--surface`, `--line`) are aliases of roles in `tokens.css`. Both go when the last feature is ported.

## Add a design system

A design system is one file of token values, `systems/<id>.css`, and one entry in `src/themes/design-systems.ts`. The token contract is `systems/_defaults.css`:

- **System tokens** are the DNA: type (`--oc-font-*`, `--oc-text-*`, `--oc-weight-*`, `--oc-tracking-*`), space (`--oc-space-*`), shape (`--oc-radius-*`, `--oc-corner-shape`), density (`--oc-size-*`), borders (`--oc-border`), elevation (`--oc-shadow-*`), focus (`--oc-focus-*`), motion (`--oc-dur-*`, `--oc-ease-*`) and layout (`--oc-page-*`, `--oc-app-*`, `--oc-shell-*`). The tokens of the top bar are a contract of their own, `bars/_contract.css`: see [Add a top bar style](#add-a-top-bar-style).
- **Component tokens** (`--oc-button-radius`) default to system tokens. Set one only where that component truly differs.
- Corners: the build (`tools/build/corner-shape.ts`) writes the matching `corner-shape` after every radius in every stylesheet. A corner reads `--oc-corner-shape`; a pill or a circle gets `round`. A design system picks its corner shape with that one token, and writes a capsule with `--oc-radius-full`, never a fixed half height, so it keeps round ends.
- A design system file sets tokens only. It holds no kit rule and no color literal: a color is a role from `color-roles.generated.css`.
- A duration is written `calc(<time> * var(--oc-motion))`. `kit/page.css` sets `--oc-motion` to 0 for reduced motion, and a design system never sets it.

The names and values are the design mock's. `systems/overclock.css` sets what is Overclock's own (its typefaces). `systems/rail.css` is the second system, a port of the mock's proof: 60 token lines move the navigation into a left rail and square the corners. It ships in development builds only. The switch, the token families and the looks are in [design-system.md](design-system.md).

## Add a top bar style

The user picks the look of the top bar apart from the theme and the design system. A style is data, in two places:

1. **One row in `BAR_STYLES`** (`src/themes/bar-styles.ts`): the id, the label, the group in the picker, who it is for in at most 6 words, the height of the bar in px, and the options it refuses, each with its reason. The picker, the command palette, the settings check, the backup and the tests read this list. The picker and its commands show from the second style on.
2. **One file `skin/bars/<id>.css`** with a block of tokens on `:--oc-root`. It starts with `--oc-bar-style: <id>` and sets only what differs from the contract, `skin/bars/_contract.css`, where every token has a default and a comment.

Nothing else changes: not the markup, the overflow routine, the settings, the picker or its preview. Dock is built this way, with 9 lines in the list and a 45 line file.

- **Modes before rules.** Five tokens hold a word instead of a value, and `kit/topbar-modes.css` holds the rules behind each word: `--oc-bar-home`, `--oc-nav-labels`, `--oc-nav-place`, `--oc-nav-fit` and `--oc-jump-mode`. The overflow routine (`ui/bar-row.ts`) reads the mode, never the id of a style. It also places the tabs of the picker's previews.
- **Own rules last.** What no token can say goes under the token block, inside `@container oc-bar style(--oc-bar-style: <id>)`, which the compiler requires, so it reaches the page's bar and the style's preview and no other bar.
- **The light on the current tab is the user's.** A style that does not refuse the option `light` sets no token of the mark, its line or the pointer light: `kit/topbar-lights.css` holds them, one block per row of `TAB_LIGHTS`, for the page and for every preview. A style whose own mark is part of its look names its reason in `refuses.light`, sets those tokens itself, and the row in Customize shows the reason. A new light is one row and one block. `pnpm lab bar-light` checks its sides, and `tools/skin/bar-lights.test.ts` its contrast in every theme.
- **A mark with a part of a fixed size** draws that part with the line (`--oc-nav-edge-*`). While the mark travels, the row's script scales it to the width of the next tab and scales both parts back, so each goes from its old size to its new one and a fixed one does not change.
- **A design system beats a style.** `systems/rail.css` stands the bar on its side whatever the style is.
- **The compiler** puts the default style into `skin/kit.css` and writes every other one to `skin/bar-<id>.css`, so a page loads the rules of one style. It applies the rules above to these files too, and `tools/skin/bar-styles.test.ts` compares the list with the folder.
- **Check it** with a pin for one tab in a development or lab build: `#oc-bar=<id>`, with options after commas: `#oc-bar=dock,labels=icons,sticky=never`. Look at 1440, 1024 and 720 px, signed in and signed out, in a light and a dark theme, with the current tab inside More.
- **What every bar shares is not the style's to draw**: the hover field, the focus ring (`--oc-bar-focus-offset`), the four layers (`ui/bar-menu.ts` places them one `--oc-layer-gap` under the bar), and the page colour behind the room above a floating bar. The mark has no transition: the row's script moves it on a press, with `transform` alone, in the time and on the curve that `kit/nav.css` gives it, and it stands on the new tab when the next page comes.
- **The home mark is the user's.** `kit/topbar-mark.css` draws the mark they picked in every style, on the baseline of the tabs. A style says only which form it wants with `--oc-bar-home`: `logo` (the full form), `text` (the full form on one line), `mark` (the short form) or `none`. Under 640 px every style shows the short form. The drawings are outlines, so no typeface moves the tabs.

### The gate for a top bar style

A style is ready when this prints `"ok":true` (D146):

```sh
pnpm lab build <name>
pnpm lab bar-style --build <name> --style <id>
```

It takes about 10 minutes. `--themes overclock-dark` runs one look while you work. It uses the bar the way a person does, in Overclock Dark and Light, at 1440, 1024, 720, 390 and 360 px, with Labels Text, Icons and Both, and checks:

1. every control, icon and label on one centre line (0.5 px, a label 1 px), with equal room above and below;
2. equal room at the left and right end, equal gaps between the tools, and the edges on the site's column (the inside of `#body`) from 720 px up. The head row stands on the same edges, except on a page of posts in one column (`/top`, and every page of a post under 1000 px): its head and posts share a narrower frame, centred in the column;
3. one hover field: the same fill, height and radius for tabs, More, tools and the account; with a tab light, a light under the pointer and no fill on the tabs;
4. one focus ring with one offset on every control, and a ring on the rows of a layer;
5. the current tab: its label at 4.5:1 on the mark, the mark visible beside a hovered neighbour, and never in the colour of the page;
6. the mark on its tab (0.5 px) at rest, after a resize, after the labels change width, and on More while the current page is inside it;
7. nothing shares space or leaves the bar, and every control can be hit in 32 px (24 in the group Space saving);
8. nothing of a scrolled standings table can be read above or through the bar;
9. More, the account menu, the bell and the tab editor: one gap, radius, padding, shadow and row; Escape closes each and gives the focus back; one is open at a time;
10. ratings Shown, Colour and Hidden, and Rating in the bar switched off, show nothing beyond the mode; a picture that fails leaves the initial, and one that is not square stays inside its ring;
11. the card of the picker has the bar's home slot, tools, fill and height, and the open panel leaves the bar in view;
12. a guest sees Enter and Register, and the language choice only in More;
13. an open list or panel of the page (the language list, the tag filter) lies over the bar where the two meet: the bar's layer is `--oc-bar-layer`, under every popover of the page, and its own menus are in the browser's top layer;
14. with the command palette switched off the bar has no Jump to and no gap in its place, and once it is on again the field is back and opens the palette;
15. with pages that answer after 600 ms, the mark rests on the pressed tab within 250 ms of the press, animates only `transform` and `opacity` and does not move again on the next page; it stays for a press that opens another tab, and comes back after a press or a page load that is given up.

A failure names the place, the element and the measured value, for example `light 390 both: Problemset and Jump to share 6 px`. The in-page measures are in `tools/lab/checks/bar-style.js`, the steps and limits in `tools/lab/bar-style.ts`. It does not judge looks: view the bar at each width yourself, in one more theme and with a pin for the [second design system](design-system.md) (`#oc-ds=rail`).

The gate takes a home mark with `--mark <id>`. The store build leaves out the Codeforces logo and starts with the plain word. See the store's bar on the lab's pages with `pnpm lab build <name> --store-logo`, and run the gate on that build too.

## The home marks

The list is `src/themes/home-marks.ts`: one line per mark. `src/themes/home-marks-of-build.ts` holds the first marks of the full build and its default, the Original; `tools/build/store-logo.ts` puts the plain word, Wide and Serif in their place in the store build.

- **One tile per name.** Marks of the same name are forms of one tile, and the form is chosen with the colours. A mark has at most four colour presets.
- **Taking a mark out** is one line in the list and one in `SUCCESSORS`, which says what a person who saved it sees from then on. A mark in `SAVED_ONLY_HOME_MARKS` keeps working and has a tile only for a person who has it.
- **The drawings** are in `src/platforms/codeforces/home-marks/drawings/<id>.json`, one file per mark, with the mark and its short form; `paint.ts` scales it for the lower and the higher bar. No font file ships. `pnpm home-marks:licences <folder>` writes the credits of their typefaces.
- **A mark of a material** (Fold, Neon, Plaque) gets one colour per letter in `--c` and computes its tones from it, with `--oc-mark-day` for light themes. Plaque adds a small grey light map, so one render serves every theme.
- **A page holds one mark.** The default is in the content script. For any other mark the service worker reads its file from the package, paints it and keeps it in `storage.local` (`homeMarkDrawing`), so the next page draws it in the first frame of the bar. Only the very first page after a new choice on another device waits: its slot is empty for a moment. The other drawings are read when the picker opens.
- **A preset is a set of roles**, never a colour. `preset-contrast.ts` computes for every theme how much text ink a preset needs to reach 4.5:1 on the bar, and the picker leaves out a preset that no share can save.
- **Check them** with `pnpm lab home-mark --build <name>`: the first frame, the drawings that were read, the keys of the picker, and every mark at 1440, 1024, 430 and 360 px. `--out <dir>` also saves the pictures.

## Port a component from the mock

1. **Find the name.** A mock class maps to a catalog name: `.oc-button` is `:--oc-button`, `.oc-button--primary` is `:--oc-button-primary`, a part `.oc-table__head` is `:--oc-table-head`. Look in `catalog/<component>.css`, and add a name there when a part or state has none. A state the site marks with a class gets a name; a pointer state stays a pseudo-class (`:--oc-button:hover`).
2. **Copy the anatomy** from the mock's kit into `kit/<component>.css` and keep every `var()` as it is: the token and role names are the same. Then make it pass the compiler: no nesting (write `:--oc-button:hover` in full), no `.is-hover` twin classes, no `@layer`, no literal color, no `!important`, no raw Codeforces class.
3. **Leave script-owned properties out** unless the element needs them: a `display`, `position`, `width`, `height`, `opacity` or `transform` in the kit beats the site's own stylesheet, so it can show an element the site hides.
4. **Check the contract**: `pnpm exec tsx tools/skin/contract-check.ts` must print 0 missing tokens and roles. When the mock gained a token, add it to `systems/_defaults.css` with the mock's value and run the script with `--update`.
5. **Check it on screen** in `overclock-light`, `overclock-dark`, one imported theme and `#oc-ds=rail`, with `--do hover:<selector>` and `--do focus:<selector>`, then **check leaks**: `pnpm exec tsx tools/skin/leaks.ts --build <lab build> --theme overclock-dark` reports, per catalog component, every visual property that still comes from the site.

The button is the worked example. The mock:

```css
.oc-button {
  background: var(--oc-button-background);
  box-shadow:
    inset 0 0 0 var(--oc-button-border-width) var(--oc-button-border-color),
    var(--oc-button-shadow);
  &:hover,
  &.is-hover {
    background: color-mix(in oklab, var(--site-text) 5%, var(--oc-button-background));
  }
}
```

`kit/button.css`:

```css
:--oc-button {
  background: var(--oc-button-background);
  box-shadow:
    inset 0 0 0 var(--oc-button-border-width) var(--oc-button-border-color),
    var(--oc-button-shadow);
}

:--oc-button:hover {
  background: color-mix(in oklab, var(--site-text) 5%, var(--oc-button-background));
}
```

A pseudo-class adds weight to a name, so `:--oc-button:hover` beats `:--oc-button-primary`. Give a variant its own rule for every state its base has. The mock's `display: inline-flex` is left out: Codeforces buttons are `input` elements, and the site hides some of them.

## Add a theme

A theme is data: one entry of base role colors (see [Themes](design-system.md#themes)). The skin reads roles at run time and never compiles a theme's value into its stylesheets, so a new theme needs no change here. A role may carry a wide gamut value: `oc-gamut(<sRGB value>, <P3 value>)` compiles to the sRGB value plus the P3 value under `@media (color-gamut: p3)`.

## Motion

Design systems set the motion tokens (`--oc-dur-1` to `-4`, five easing curves, `--oc-enter-shift`). Pages do not cross-fade: `@view-transition { navigation: auto }` held back the first contentful paint of every page by about 50 ms and then faded for 150 ms more (D166). The mark of the current tab does not wait for the next page: `features/site-header/next-page.ts` hears where the person goes from a press on a link of the bar and from the browser's `navigate` event, and the mark leaves at once (D166). `prefers-reduced-motion` sets `--oc-motion` to 0 in `kit/page.css`, which makes every duration 0.

## Loading

The service worker registers one content script stylesheet list, `[skin/kit.css, skin/ds-<id>.css]`, for the saved design system (`src/themes/design-system-loader.ts`), followed by `skin/bar-<id>.css` when the saved top bar style is not the default one. A design system's rules still win over it, because they carry one id more. The browser injects it at `document_start`, as early as a manifest stylesheet. No other system's rules reach the page. `src/themes/design-system-controller.ts` sets `data-oc-ds` on `<html>` from a copy of the setting in the page's `localStorage`, and removes it in Classic. For a live switch, a first run or a browser without dynamic registration, the page asks the service worker to insert the missing sheets with `scripting.insertCSS`. Every system rule is guarded by its own `data-oc-ds` value, so an older inserted sheet stops matching after a switch.

`src/themes/bar-style-controller.ts` does the same for the top bar: `data-oc-bar` and the attributes of its options stand on `<html>` before the first paint, read from the copy `oc-bar-style` in `localStorage`. While every choice is the default, no copy is written.

## Coverage: the three gates

| Gate      | Command                                                                        | Passes when                                                                                       |
| --------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| Unhandled | `pnpm exec tsx tools/skin/coverage.ts`                                         | Every element on every lab page matches a name, sits in prose, or is a listed exception           |
| Leaks     | `pnpm exec tsx tools/skin/leaks.ts --build <lab build> --theme overclock-dark` | For every element and visual property, the winning declaration comes from an Overclock stylesheet |
| Probe     | `pnpm lab probe` (theme audit)                                                 | No baked color, image or script-set color is left                                                 |

The leak report counts leaks per catalog component, so a package can see its own number. It counts inherited values too: a table cell whose font size still comes from the site's `body` rule leaks until the page component sets it. `tools/skin/inventory.ts` lists every element kind on the lab pages; rerun it when fixtures change. All three write to `.local/skin-engine/`. Classic is checked with `pnpm lab sweep --themes classic` and `pnpm lab diff` against the baseline.
