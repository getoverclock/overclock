# Roadmap

Two lists, with no dates. **Planned** work is agreed and some of it is part built. **Ideas** are kept for later and are not agreed yet.

## Planned

| Item                         | State and next step                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Design systems as a switch   | The engine exists: `#oc-ds=<id>` pins a system, and systems live in `src/platforms/codeforces/skin/systems/`. Next: two or three more systems and a picker in the command palette with a preview.                                                                                                                                                                                                                                                         |
| Motion per design system     | One motion scale (durations and easings) in tokens, used by every component.                                                                                                                                                                                                                                                                                                                                                                              |
| Problem atlas                | Better tags and recommendations: a technique tree (parent tag, finer tag, main idea against helper idea), search by main idea, and a recommender on top.                                                                                                                                                                                                                                                                                                  |
| Achievement badges           | Badges from the user's own history: streak, consistency, accuracy, topic expert, hard solves ([adding-a-platform.md](adding-a-platform.md#planned-badges)).                                                                                                                                                                                                                                                                                               |
| Other sites                  | LeetCode and AtCoder on the same core. The code is already split per platform ([adding-a-platform.md](adding-a-platform.md)).                                                                                                                                                                                                                                                                                                                             |
| More browsers and polish     | Safari and Firefox builds, one z-index scale, a bar for signed-out visitors, Russian pages.                                                                                                                                                                                                                                                                                                                                                               |
| Style recalculation headroom | `problemset` in Dark still fails the budget in one of three sweeps (57.2 against 53.6 ms, [list](performance.md#budgets)). Most of what is left is recalculation that Codeforces' own scripts force (40.8 of 67.4 ms traced on `problemset`). Next: find which kit rules make those forced recalculations cost more, and move work of `home`'s post image check and the theme module out of load ([script table](performance.md#where-script-time-goes)). |

## Ideas

### Rating graph

1. Overlay a friend's line on your graph, with the gap shown on hover. Opt in; one `user.rating` request per handle.
2. A dashed line at your next rank limit with the points left.
3. A forecast range after the last contest, from the skill model (likely range after 5 contests).
4. A range of one year beside All time and Last 40, because the drawn graph has no zoom. No request needed.
5. The hover card shows the problems you solved in that contest and the rank, with a link to the debrief.

### Practice

6. Editorial in steps: hints first, the full text only on request.
7. Your solution next to a top solution, with the different blocks marked.
8. A warm-up button: three short problems under your level before a contest, with a timer.

### Feel

9. A year in review card (solved, best streak, rank path, top topics) that saves as an image.
10. Per-theme accent and wallpaper options; a theme switch that follows sunrise and sunset.
