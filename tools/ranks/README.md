# The rank emblems

The programs that draw `public/ranks/`: 12 emblems, each in three sizes and for dark and light pages ([D282](../../docs/decisions/decision-log.md)). They are our own artwork, written as shapes.

`pnpm generate:ranks` writes the 72 files and the table of artwork boxes in `src/platforms/codeforces/ui/rank-emblem.ts`. The boxes need `rsvg-convert` (`brew install librsvg`). Run it after each change here; `finished-files.test.ts` fails while a file differs from what the programs draw.

| File                                                   | What it holds                                                                   |
| ------------------------------------------------------ | ------------------------------------------------------------------------------- |
| `drawings/depth.mjs`                                   | The large emblem of each rank, with depth. Under 64 px it calls the flat ones.  |
| `drawings/tourist-depth.mjs`                           | The large emblem from a rating of 4000, and under 96 px `drawings/tourist.mjs`. |
| `drawings/flat.mjs`                                    | The small emblems from Expert up, Newbie and Unrated.                           |
| `drawings/first-ranks.mjs`                             | The small emblems of Pupil and Specialist.                                      |
| `drawings/parts.mjs`                                   | The crown and the stripes of the flat emblems.                                  |
| `drawings/workshop.mjs`, `drawings/depth-workshop.mjs` | Shield, metal, enamel, stones, feathers and shadows that the emblems share.     |
| `finished-files.ts`                                    | Makes files of the drawings: plain colours, short ids, no names.                |

- **Colours:** `COLORS` in `finished-files.ts` repeats `--oc-emblem-*` of `site-tokens.css`. Change both.
- **Light:** it comes from the upper left, made of gradients and shapes. No filter, no mask, no picture.
- **Names:** the drawings with depth mark their parts with `data-part` (wings, crown, shield, mark). The `full` files keep `data-part` and `data-root`, because the rank up scene moves these parts. The smaller files leave the names out.
- **Stable for the rank up scene:** it loads the `full` files and reads `data-part`, and `data-root` on the feathers and leaves. Change them together with `promotion/rank-layers.ts`.
- **Pictures of the 3D models:** `public/ranks/3d/` holds finished files. No program here makes them ([D314](../../docs/decisions/decision-log.md)).
