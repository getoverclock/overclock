# The skill model: choices and tests

`src/platforms/codeforces/analytics/skill-model.ts` turns contest submissions into one ability number, and that number into a chance to solve a problem. This page says which models were tried, which were kept, and what each one cannot do. The models were tested on the public contest history of a few accounts. That data is not in this repository, so the page gives no measured values.

## Kept

| Question                                        | Model                                                                                                                                                                             | Limits                                                                                      |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| At which rating do I solve problems today?      | One ability number. Each contest problem moves it with a logistic step. Its uncertainty grows with each day without a contest, up to a cap.                                       | Needs contests. After a long break the range is wide, and the page says so.                 |
| What is my chance on this problem?              | The logistic curve of ability minus problem rating, flattened by the uncertainty. A small constant chance to fail covers an easy problem that goes wrong.                         | An estimate. It is off by default (`solveChance`) and never shows while numbers are hidden. |
| Which problem slot decides my result?           | Solve rate and median minute per slot and round type, with one solved and one failed problem added so that a slot with few contests does not read 0% or 100%.                     | A round type with few contests is left out.                                                 |
| Which round types suit me?                      | Mean of performance minus rating per round type, pulled toward the overall mean when there are few contests.                                                                      | The first six contests of an account are left out: Codeforces shows them with an offset.    |
| How long does a problem like this take me?      | A straight line of the logarithm of minutes against rating minus ability, plus a factor per tag.                                                                                  | Contest solves only.                                                                        |
| I am stuck. How often does this still end well? | The share of past waits of this length that ended with an accepted answer in the next 30 minutes. Waits that the end of the contest cut off count as unfinished, not as failures. | Hidden while too few waits are known.                                                       |
| Where could my rating go?                       | Many simulated contests, drawn from the last 20 performances.                                                                                                                     | Says what past results allow, not what practice will do.                                    |

## Unrated and virtual contests

In an unrated or virtual contest only the problems a person opened count. A problem that was never opened is no failure there: people often join such a round for one or two problems. Before this rule, strong accounts with many unrated rounds got an ability far under their rating.

## Tried and cut

- **Ability per tag from contest results:** no tag differed enough from the person's own ability to be more than noise.
- **A bad contest after a bad contest:** the next result did not depend on the last one.
- **Time of day and length of a session:** the first try rate stayed flat.
