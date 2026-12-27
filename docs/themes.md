# Themes

A palette theme is one file, `src/themes/library/<id>.tokens.json`, in the [W3C Design Tokens format](https://www.designtokens.org/tr/2025.10/format/) (DTCG 2025.10). The file holds only the 18 base colors and up to 3 optional role overrides. One engine derives every other color role, checks contrast and writes the CSS, the same way for every theme. Nothing is written per theme.

## A theme file

```json
{
  "$schema": "./theme.schema.json",
  "$extensions": {
    "<THEME_EXTENSION_KEY>": {
      "id": "tokyo-night",
      "name": "Tokyo Night",
      "kind": "dark",
      "author": "enkia",
      "source": "https://github.com/tokyo-night/tokyo-night-vscode-theme",
      "license": "MIT"
    }
  },
  "base": {
    "$type": "color",
    "bg": { "$value": { "colorSpace": "srgb", "components": [0.0863, 0.0863, 0.1176], "hex": "#16161e" } },
    "...": "the other 17 base colors"
  },
  "override": {
    "$type": "color",
    "surface2": { "$value": { "colorSpace": "srgb", "components": [0.0784, 0.0784, 0.1059], "hex": "#14141b" } }
  }
}
```

- **Metadata** lives in the root `$extensions` under the reverse-domain key in `THEME_EXTENSION_KEY` (`src/themes/theme-file.ts`), shown as `<THEME_EXTENSION_KEY>` here. `id` is lowercase kebab-case and must match the file name. `kind` is `light` or `dark` and must match the colors.
- **Colors** use the DTCG 2025.10 color value: `colorSpace` must be `srgb`, `components` are 3 numbers from 0 to 1, `alpha` is 1 or left out. `hex` is optional; when both are given they must name the same color.
- **`$schema`** points at `theme.schema.json` in the same folder, so editors validate and complete the file.

### Base colors (all required)

| Group  | Tokens                                                       |
| ------ | ------------------------------------------------------------ |
| Page   | `bg`, `surface`, `line`                                      |
| Text   | `text`, `text2`, `text3`                                     |
| Accent | `accent`, `onAccent`, `link`                                 |
| Status | `ok`, `bad`, `warn`                                          |
| Syntax | `comment`, `keyword`, `string`, `number`, `function`, `type` |

### Overrides (optional)

`surface2`, `lineStrong` and `accentSoft`, only when the source palette defines those colors itself.

### Roles the engine derives

The engine derives every other role: some per theme in the generator (readable link, status, accent text, syntax and rank shades, Display P3 values), the rest once in `color-roles.generated.css`. The table of roles, with where each is computed, is in [design-system.md](design-system.md#what-is-derived).

## Adding a theme

1. Drop the file in `src/themes/library/`. To start from scratch, `pnpm theme:new <id>` (add `--light` for a light theme) writes a valid file based on Overclock Dark or Light.
2. Build. Every build runs `pnpm generate:themes` first, which lists the file in `library/index.generated.ts` and writes its CSS block. The theme then shows in the popup, the command palette and Match system. Run `pnpm generate:themes` yourself before `pnpm test`, because the tests check both generated files.
3. A theme from another project needs its entry in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md), or `pnpm test` fails ([steps](design-system.md#add-a-theme-as-config)).

Themes are listed with Overclock's own first, then by name.

## Importing a theme

```sh
pnpm theme:import <file> --source <url> --license <spdx> [--id <id>] [--author <name>]
```

- **Base16 and Base24** schemes (`.yaml`, tinted-theming format, flat or with `palette:`).
- **VS Code** color themes (`.json` or `.jsonc`).

The slot mapping is in the doc comment of `scripts/import-theme.ts`. The importer repairs only what the engine does not: `text2`, `text3` and `onAccent` reach 4.5:1. It prints each repair. Check the license of the source before committing the file.

## Validation

The same parser (`src/themes/theme-file.ts`) runs in the build, in the scripts, and in the popup for themes a user adds. `pnpm check` fails on any of these, with the file and the token path:

- a value that does not match the schema (wrong `colorSpace`, components out of range, bad hex, hex and components that differ)
- a missing base color, an unknown token in `base` or `override`, an unknown top-level key
- missing metadata, an id that is not kebab-case or does not match the file name, a `kind` that does not match `bg` and `text`
- `text`, `text2`, `text3` under 4.5:1 on `bg`, `surface` or `surface-2`, or `onAccent` under 4.5:1 on `accent`: the engine never moves these, so fix the file

`theme-file.test.ts` also checks that `theme.schema.json` lists the same base colors and overrides as the engine.

## Themes a user adds

In the popup, under **Your themes**, a user picks a `.tokens.json` file or pastes its JSON. The popup checks it with the same parser, saves the file's JSON in `storage.local` (key `userThemes`), and selects it. The content script reads the stored files, derives the CSS with the same `buildPaletteStylesheet` the build uses, and puts it in a `<style id="oc-user-themes">`. No rebuild is needed. A user theme's id gets a `user-` prefix, so it never replaces a built-in theme. **Remove** deletes it; if it was selected, the theme goes back to Classic.

Limits: at most 20 user themes, each file at most 64 KB, so at most 1.3 MB; a typical theme file is about 3.5 KB. That fits the smallest `storage.local` quota without `unlimitedStorage`: 10 MB in Chrome ([storage API](https://developer.chrome.com/docs/extensions/reference/api/storage)) and 5 MB in Safari ([Apple: browser compatibility](https://developer.apple.com/documentation/safariservices/assessing-your-safari-web-extension-s-browser-compatibility)). The extension also holds `unlimitedStorage`, which lifts both limits (Safari 16 and later).
