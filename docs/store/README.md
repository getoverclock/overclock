# The store pack

What the Chrome Web Store asks for at an upload. The package itself and the order of a whole release are in [releasing.md](../release/releasing.md).

| File                                        | What it is for                                                             |
| ------------------------------------------- | -------------------------------------------------------------------------- |
| [listing.md](listing.md)                    | Every text and answer to paste, and the open points for the owner          |
| `screenshots/1-submit.png` to `5-looks.png` | The five screenshots, in the order of their numbers                        |
| `promo/tile-440x280.png`                    | The small promo tile                                                       |
| `promo/marquee-1400x560.png`                | The marquee                                                                |
| [privacy-policy.html](privacy-policy.html)  | The one source of the public privacy policy. The site carries a copy of it |

## On the day of the upload

1. Decide the open points in section 6 of [listing.md](listing.md), and put the answers in the texts.
2. Bring the text of `privacy-policy.html` to the site, publish the site, and open the page once.
3. Run `pnpm check`, then `pnpm exec tsx tools/store/check-pack.mts`.
4. Run `pnpm release:pack` in the main checkout. It builds the zip and checks it.
5. In the dashboard, upload the zip. For the first upload, follow "First release only" in [releasing.md](../release/releasing.md): the usage counts server needs the new item ID.
6. Fill in the Store listing tab from section 2 of `listing.md`: description, category, language, five screenshots, tile, marquee.
7. Fill in the Privacy practices tab from section 3: single purpose, permissions, remote code, data usage, certifications, policy address. Paste section 4 into the test instructions.
8. Choose the visibility, turn automatic publishing off, and submit for review.

## Make the pictures again

After a change that shows in a picture:

```sh
OC_LAB_PORT=8825 pnpm lab build store-pack --store-logo
OC_LAB_PORT=8825 pnpm exec tsx tools/store/shoot.mts store-pack .local/store/raw
pnpm exec tsx tools/store/compose.mts .local/store/raw <folder of the scene>
pnpm exec tsx tools/store/check-pack.mts
```

`shoot.mts` puts invented people and our own problem in place of real ones. It prints `real handles: none | real names: none | mail: none` for each part, and fails when something real still shows. It does not know every real name, so look at each picture at full size too. The words and the places of the parts are in `tools/store/pack.ts`. The scene behind the pictures is a render that stays with the owner's raw files: `world-6400x800.png`, `world-tile.png` and `world-marquee.png`. With `--out <folder>`, `compose.mts` writes a trial there and leaves the finished pictures alone.

The logo is `docs/assets/logo.svg`. Under 128 px it is never scaled: `src/assets/logo` has one drawing on whole pixels for each of 16, 24, 32 and 48 px, and two grey ones for the toolbar icon of a paused Overclock. After a change of a drawing, `pnpm exec tsx tools/store/icon.mts` draws all of `public/icon` again. Only `128.png`, the store icon, has the padding that the store asks for.
