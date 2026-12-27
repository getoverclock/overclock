# Working on Overclock with coding agents

Several coding agents can work on Overclock at the same time, on one machine. This page is the working agreement they follow, and it describes the helpers in `tools/agents/` that keep their builds, tests and timing runs from spoiling each other. A person who runs agents uses it to write briefs; an agent reads [AGENTS.md](../AGENTS.md) first, which links here.

## One worktree and one branch per agent

- Each agent works in its own git worktree, on its own branch from `main`:

  ```sh
  git worktree add -b <branch> ../overclock-worktrees/<branch> main
  pnpm --dir ../overclock-worktrees/<branch> install --frozen-lockfile --prefer-offline
  ```

- Use absolute paths or the tool's folder flag (`git -C <dir>`, `pnpm --dir <dir>`). Many agent shells do not keep the working folder from one command to the next.
- The brief lists the files the agent owns. The agent changes only those. When a file outside them must change, it makes the smallest exact edit, reads the file again right before the edit, and names the edit in its report.
- Two agents never own the same file. Shared tables (the decision log, the docs list in the README) get one owner, or each agent appends only its own rows.
- A new worktree has no lab fixtures, because `.local/` is not in git. Link the ones of the main checkout:

  ```sh
  mkdir -p <worktree>/.local/lab
  ln -s <main checkout>/.local/lab/fixtures <worktree>/.local/lab/fixtures
  ln -s <main checkout>/.local/lab/cache <worktree>/.local/lab/cache
  ```

- Lab builds go to `.output/lab/<name>` of the worktree that built them. Give builds names that say whose they are (`people-before`, `people-after`), and delete them at the end: `rm -rf <worktree>/.output/lab/<name>`.
- Scripts and notes in a folder that agents share go to a folder of the branch, `<shared folder>/<branch>-own/`. No file with a general name stands in the shared folder: two agents both wrote `edit.py`, and one of them ran the edits of the other in a foreign worktree.
- A script that changes files names its worktree with a full path and stops when that worktree is not on its own branch:

  ```sh
  [ "$(git -C <worktree> branch --show-current)" = <branch> ] || exit 1
  ```

- All agents share one lab mirror on port 8787. The first lab command that finds no mirror starts one, which serves the fixtures of its own worktree. An agent that adds a fixture to its own copy runs its commands with its own `OC_LAB_PORT`, and builds with the same one: a lab build runs on the port it was built for.

Example of an ownership table in a brief:

| Agent           | Owns                                                                                         |
| --------------- | -------------------------------------------------------------------------------------------- |
| `ratings-draw`  | `src/platforms/codeforces/skin/adapters/ratings/**`, `skin/kit/location-picker.css`          |
| `people-search` | `src/platforms/codeforces/features/command-palette/**`, `src/platforms/codeforces/people/**` |
| `docs`          | `docs/**` except other agents' decision rows, `tools/agents/**`, `AGENTS.md`                 |

## Sharing the machine: `tools/agents`

Builds, test runs and browsers of several agents compete for the same cores. A timing run next to a test run measures the test run as much as the page. The limits marked as automatic hold without a wrapper; the rest needs a helper.

| Work                                                          | Limit                                                                                                                     | Wrap it?                                                       |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Browsers of every `pnpm lab` and skin command                 | Automatic: 5 to 10 at once over all worktrees, by the heavy jobs that run and the load (below); the others queue in order | No, except timing runs in `measure`                            |
| Vitest workers                                                | Automatic: 4 per run, unless `VITEST_MAX_WORKERS` is set or the run is in CI                                              | A full run through `pnpm exec` in `heavy`; one test file alone |
| `pnpm check`, `typecheck`, `test`, `build:store`, `zip:store` | Automatic: they take a heavy slot themselves                                                                              | No                                                             |
| ESLint or `tsc` on it all through `pnpm exec`, rendering      | None                                                                                                                      | `heavy`                                                        |
| Timing runs                                                   | None                                                                                                                      | `measure`                                                      |
| A browser that your own script starts directly                | None. Start it with a launch helper of `tools/lab/browser.ts`, which joins the pool                                       | `heavy` when it cannot                                         |
| A preview or dev server                                       | None                                                                                                                      | `serve`                                                        |

The helpers are bash scripts that run on macOS and Linux. They and the browser pool keep their state in `.local/agents/` of the main checkout (git ignores it), so every worktree of one clone sees the same slots and heartbeats. `OC_AGENTS_DIR` points them at another folder.

| Helper                                                   | Use it for                                                                                           | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `tools/agents/heavy <command...>`                        | Builds, full Vitest runs, `tsc` or ESLint on the whole tree                                          | Runs the command when the machine has room (below) and returns its exit code. Inside another heavy job, inside `measure` and in CI it starts the command at once.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `tools/agents/measure <command...>`                      | Every timing run: `lab perf`, `perf-sweep`, `compare`, `interact`, `forced-layout`, `script-profile` | Waits for its turn (below), then runs alone: the next measurement starts when it has ended. Inside another measurement it starts the command at once. After 600 seconds (`OC_MEASURE_LIMIT`, at most 1200) it ends the command and everything the command started, with exit code 76, so split a longer job into parts. While one runs, no lab browser of another command starts, and every process under a heavy slot moves to the slow cores. It moves back when the measurement ends.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `tools/agents/scrollbars hold <pid>`                     | Nobody by hand: the lab calls it for checks of the room of a scrollbar                               | Gives the test browser scrollbars that take room until that process ends, then brings the old value back ([docs/lab.md](lab.md))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `tools/agents/load`                                      | A look at the machine, by a person or a script                                                       | One line with fixed keys: `load=8.41 heavy=2/8 browsers=6/6 waiting=5 measure=none requests=2 largest=4 oldest_waiting=48s oldest_running=95s limit_from=heavy measures_waiting=1 measure_reason=rest heavy_waiting=0 heavy_reason=none waits=none measure_time=none oldest_holder=rank-up:43170:4`. The number after the slash of `browsers` is the limit in force, and `limit_from` says where it came from: `heavy` (the jobs that run), `load` (the load of the machine), `env` (`OC_LAB_BROWSERS` of your shell), `file` (`limits`) or `old` (commands of worktrees without the live limit cap it at 6). `measure_reason` says why the next measurement waits: `priority`, `requests`, `rest`, `slot`, or `turn` when it is about to look. `waiting` counts the browser slots asked for, `requests` who asks, `largest` the slots of the largest request. `oldest_running` is the age of the slot held longest. `measure` is the process id of the running measurement. `waits` says who waits for its end: `browser:12->measure:34,measure:56->measure:34`. `measure_time=312s/600s` is the time of the running measurement and its limit, and `oldest_holder` names the worktree, process id and browsers of the slot held longest. |
| `tools/agents/serve [--minutes <n>] <port> <command...>` | Every preview or dev server                                                                          | Runs the server for 60 minutes, or `n`. It also ends with the session that started it. `serve <port>` gives it that time again, `serve --stop <port>` ends it. A port in use is refused, with the command that has it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `tools/agents/clean [--end] [<worktree>]`                | The end of a task, and a look at leftovers                                                           | Shows what was left behind. `--end` ends and deletes only the lines marked `LEFT`: their owner is gone, or they are temporary files older than a day. `LOOK` lines need a decision. The last line is for the report. Ports that must stay are in `.local/agents/keep`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `tools/agents/empty <folder>...`                         | A run folder that must be empty before the next run                                                  | Deletes what is inside each folder and keeps the folder. It takes full paths below a `scratchpad` folder, `TMPDIR`, `.output` or `.local/tmp`, and refuses links, repositories and every other place. Use it in place of `rm` with a variable or a pattern ([Never hang](#never-hang)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `tools/agents/beat <name> <text>`                        | A heartbeat every few minutes; `DONE <result>` at the end                                            | Writes the agent's last line and appends it to `.local/agents/logs/beats-history.tsv`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `tools/agents/watch [prefix]`                            | A parent's look at its children                                                                      | One line per agent: `ok`, `done` or `STALE` (no heartbeat for over `OC_STALE_SECONDS`, 240), the age and the last text.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `tools/agents/stale [seconds] [prefix]`                  | A parent that waits without spending model turns                                                     | Prints every agent that is not `DONE` and sent no heartbeat for that long (420 s). Exits 0 when it found one, 1 when none.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

The same helpers run as `pnpm agents:heavy`, `pnpm agents:measure`, `pnpm agents:load`, `pnpm agents:serve`, `pnpm agents:clean`, `pnpm agents:beat`, `pnpm agents:watch` and `pnpm agents:stale`.

Heavy jobs follow the state of the machine:

- **Three start at once,** also on a busy machine.
- **More start while cores are idle,** up to two for every three cores and at most 8 (`OC_HEAVY_SLOTS`). Idle means that 20% of the CPU did nothing in the last second (`OC_HEAVY_MIN_IDLE`).
- **On a busy machine the fourth and fifth wait at most 60 seconds** (`OC_HEAVY_PATIENCE`).
- **Nothing starts with under 25% free memory** (`OC_HEAVY_MIN_FREE`). When no heavy job runs at all, one starts after 300 seconds.
- **The job that waited longest goes first.** A job that waits says so on stderr: `heavy: waiting for 15 s (cpu), 3 heavy jobs run`. The reasons are `cpu`, `memory`, `slots` and `turn` (others came first).
- **Priority stays normal.** A lower one made type checks slower beside other work, and slow cores more so (measured 2026-12-25). macOS already puts the apps of the person first (priority 46 for Chrome and Finder, 31 for these jobs).

What ends by itself:

- **Commands.** When `heavy` or `measure` is told to end, its command ends with it. After a `kill -9` the next `heavy` ends what was left.
- **Browsers.** A lab browser ends with its command, and its slot comes back. The next lab command deletes its profile.
- **Servers** that run through `serve`.

What an agent does itself:

- **Close each page after its check, and open at most 6 at once in one browser.** The `problem-rows` check took 174 s with 2 pages at once, 95 s with 4, 68 s with 6 and 72 s with 10 (2026-12-25, busy machine).
- **Build once per change** and give every check the same build name.
- **Before the last message** run `tools/agents/clean --end <worktree>` and copy its last line into the report: `left running: nothing`.

The browser pool (`tools/lab/browser-pool.ts`):

- **The limit follows the machine.** Each time a request looks, the limit is 10 browsers with 0 or 1 heavy jobs, 8 with 2 or 3 and 6 with 4 or more. The load of the last minute lowers it too, because work of other projects is only there: at most 8 from a load of 2 per core and 5 from 4 per core (24 and 48 on 12 cores). It is never more than the cores. Browsers that are open stay open. `OC_LAB_BROWSERS` sets another number for one command.
- **Old worktrees.** Commands of a worktree without the live limit know only the limit 6. While one of them is in the pool, the limit is at most 6 for everyone, so it keeps its turn. Merge `main` to get the higher limits.
- **Queue time is printed.** A command that waited more than 10 seconds says so on stderr: `lab: waited 34 s for a browser slot`. That is not the page being slow.
- **No slot idles while a request that fits waits.** Requests start in order, but one that does not fit lets later ones pass. After it has waited 120 seconds nothing passes it except the priority lane, so the slots it needs come together.
- **Priority lane.** `OC_LAB_PRIORITY=1 pnpm lab ...` takes the next free slots before every normal request. It never takes the last slot, so the normal line goes on beside a full run. There is one level; keep it for work that others wait for, such as a merge gate.
- **Slots always come back.** A slot is free again when the browser process has ended, when its command exits, and when its command was killed: the next command that looks clears the slots of dead processes.
- **No deadlock.** A command takes its heavy or measure slot first and browser slots after it, never the other way round, so the two kinds cannot wait for each other. A lab command under `heavy` takes one of each. `classic-native` and `probe` keep two browsers open per worker, so they take the slots of all their workers in one step. They start with the pairs that are free, at least one, and run that many workers, up to `--concurrency`. A new tool with such pairs starts through `withBrowserPairs`.
- **Last resort.** When no slot changed hands for `OC_LAB_BROWSER_WAIT` seconds (600), the first command in line starts over the limit and says so.
- **Beside a measurement.** Browsers of other commands wait until it ends. A command that waited `OC_MEASURE_HOLD` seconds (3600) in total ends with exit code 75 and the last line `lab: not a result, exit code 75. ...`, so a runner does not take it for a red gate (pnpm adds a line of its own). It never starts beside a measurement. A measurement whose process has ended holds nobody back, also when its process id was given to another process. `measure` first waits until the browsers already open have closed, at most `OC_MEASURE_WAIT` seconds (60), and prints what else was alive: `measure: other browsers 0, heavy jobs 2 at the start, after 14 s`. The measured browsers take pool slots too, ahead of the ones that wait.

Measurements take turns with the browsers of other commands, the one that waited longest first:

- **A full run goes first.** No measurement starts while a command with `OC_LAB_PRIORITY=1` waits for browsers, however long the measurement has waited.
- **Requests first.** A measurement does not start while a browser request has waited over 120 seconds, unless the measurement itself has waited 600 seconds.
- **Then a rest.** After a measurement ends, the next one waits until browsers had as much time as it ran. This holds after the 600 seconds too, so measurements take at most about half of the time.
- `measure` prints `measure: waited 84 s for its turn (last reason: rest)` when it waited more than 10 seconds.

**Tune a running swarm** with the file `.local/agents/limits` of the main checkout. Every command of every worktree with this version reads it at each look, and it wins over the environment. It has one `<key>=<whole number>` per line; the last line of a key counts, other lines are ignored, and without the file the defaults hold:

| Key                   | Default             | Sets                                                                         | Environment              |
| --------------------- | ------------------- | ---------------------------------------------------------------------------- | ------------------------ |
| `heavy_slots`         | By cores, at most 8 | Heavy jobs at once                                                           | `OC_HEAVY_SLOTS`         |
| `browsers`            | By jobs and load    | Browsers at once, at least 1                                                 | `OC_LAB_BROWSERS`        |
| `measure_slots`       | 1                   | 0 lets no new measurement start; more than 1 counts as 1                     | `OC_MEASURE_SLOTS`       |
| `measure_request_age` | 120 s               | A request that waited longer goes before measurements                        | `OC_MEASURE_REQUEST_AGE` |
| `measure_patience`    | 600 s               | After this wait a measurement goes before such requests                      | `OC_MEASURE_PATIENCE`    |
| `measure_rest`        | 100 %               | Time for browsers after a measurement, as a share of the time it ran         | `OC_MEASURE_REST`        |
| `measure_hold`        | 3600 s              | After this wait for measurements, in total, a command ends with exit code 75 | `OC_MEASURE_HOLD`        |
| `measure_limit`       | 600 s               | The longest time of a measurement, at most 1200                              | `OC_MEASURE_LIMIT`       |
| `measure_wait`        | 60 s                | How long a measurement waits for open browsers to close                      | `OC_MEASURE_WAIT`        |

More rules:

- **Never wrap a measurement in `heavy`.** `measure` slows every process under a heavy slot, so a measurement inside one would slow itself.
- **A full check runs under `heavy`,** every job of it. No timing run starts while a release check runs: write `measure_slots=0` into the limits file and remove the line when the check ends.
- **Set the browser limit by load and free memory, not by swap.** macOS keeps swap in use long after the load has ended: it stayed near 7 GB at load 9 (2026-12-25).
- **Slow cores by system.** On macOS `measure` moves the processes with `taskpolicy -b` (the efficiency cores) and back with `taskpolicy -B`. Elsewhere it gives them `renice -n 19`; a user cannot lower the nice value again, so those builds stay at low priority until they end. Free memory comes from `memory_pressure` on macOS and `/proc/meminfo` on Linux; with neither, `heavy` skips the memory check.
- **One measurement at a time.** Two at once share caches, memory and the test server, so each changes the numbers of the other.
- **Changing a helper.** Write the new version to another file and `mv` it over the old one. bash reads a running script from its file as it goes, so writing into the file breaks every copy that runs.
- **A parent waits on its children** with a shell loop on `stale` (for example `until tools/agents/stale 480 docs; do sleep 60; done`), not with a model turn per minute.

What the efficiency cores buy, measured on an Apple M3 Pro (6 performance and 6 efficiency cores): `pnpm lab perf --path /ratings --theme overclock-dark --runs 7 --idle 3000`, medians of 7 loads, alone, then beside `pnpm exec vitest run` repeated in a loop, then beside the same loop started under `taskpolicy -b`:

| Load of `/ratings`                              | Script        | Long tasks    | Layout         |
| ----------------------------------------------- | ------------- | ------------- | -------------- |
| Alone                                           | 286 ms        | 190 ms        | 35.9 ms        |
| Next to a normal test run                       | 367 ms (+28%) | 299 ms (+57%) | 43.4 ms (+21%) |
| Next to a test run held on the efficiency cores | 308 ms (+8%)  | 199 ms (+5%)  | 36.3 ms (+1%)  |

The held run is still 1% to 8% slower than a quiet machine, so compare builds inside one command with the runs in turns ([performance.md](performance.md#comparing-builds)); noise then falls on both builds alike.

## Never hang

Claude Code asks a person before some shell commands, also when permission prompts are off. At night nobody answers: the command never starts, no process exists, and its time limit never counts, because it counts from the start of the command. No helper here can end such a wait. On 25 December 2026 four agents stood still for 14 to 91 minutes this way.

- **No `rm` with a variable and a pattern, or with variables alone.** `rm -f $S/*.log` and `rm -f "$D/$f"` both wait. Empty a run folder with `tools/agents/empty <folder>`, use a new folder for each run, or write each path in full.
- **No zsh flags** such as `${(f)"$(...)"}`, also in a command that deletes nothing. Use a bash file or `python3 -I`.
- **No long code heredoc after lines that set variables.** Write the script with the file tool to a full path and start it in a second, simple command.
- **Everything over 1 minute runs in the background,** and the wait for it has a time limit.
- **Commit or save before a long step,** and send a heartbeat every few minutes.
- **The parent looks for hung agents in every round.** No heartbeat, no changed file and no process of its own for 15 minutes means hung. The surest sign is the time of the last line in the agent's output file, against the clock.

## Decision ids

The [decision log](decisions/decision-log.md) is one table, and code comments cite its ids, so an id never changes. Two branches that both append "the next id" collide, and `tools/docs/decision-log.test.ts` fails when two rows share an id.

- The person who starts the agents reserves an id for each agent in its brief, for example D87 for the Ratings list draw, D88 for the site bar, D89 for people search and D90 for this guide.
- An agent writes rows only under its reserved ids. An agent without one writes its rows without an id in its report, and the person merging numbers them.
- At a merge conflict in the log, keep both rows in id order.

## Time budgets

Every brief gives an expected time and an upper limit, for example "75 minutes, 100 at most".

- Commit a first working cut within 20 to 25 minutes, then finish the rest.
- At the upper limit, stop: commit what works and report what is left.
- After two failed tries of one approach, change the approach or report the blocker. Never repeat the same failing step.
- The final report gives the time used, split into work, checks and waiting.

## Gates before a merge

| Gate                       | Command                                                                                           | When                                                                                                                                                           |
| -------------------------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| All checks                 | `pnpm check`                                                                                      | Once, before the final commit. While working, run `tsc` and the tests of the touched files.                                                                    |
| Store build                | `pnpm build:store`                                                                                | Before a merge; `pnpm check` builds nothing.                                                                                                                   |
| Release gate               | `pnpm zip:store`, then `pnpm release:verify`                                                      | When the change touches the manifest, `public/`, the build or a dependency. A new permission or host stops here ([releasing.md](release/releasing.md)).        |
| Classic gate               | `pnpm lab classic-native --build <name> --out <dir>`                                              | When the change touches Codeforces markup or code that runs in Classic.                                                                                        |
| Submit gate                | `pnpm exec tsx tools/lab/checks/site-check.mts <name>`                                            | Before every commit that touches the submit box, its form or the boxes of the problem sidebar. Its result goes into the report.                                |
| Performance budgets        | `tools/agents/measure pnpm lab perf-sweep --build <name> --out <dir> --runs 5`                    | When the change touches the load path; once, on the merged branch.                                                                                             |
| Screenshots checked by eye | `pnpm lab sweep --build <name> --themes overclock-light,overclock-dark --pages <ids> --out <dir>` | For every visual change: the changed pages at 1440 px, one light and one dark theme. Look at the contact sheet (`sheet-<theme>.png`), not only at the numbers. |

The full list of gates and what each catches: [testing.md](testing.md).

How to read a gate:

- **A gate counts only after it has ended,** by its exit code and its last line. Lines of a run that still works say nothing.
- **A Classic page that differs is a real failure.** Find the cause. Never run the gate again until it passes, and never add a number of allowed pixels.
- **The user box of a profile is no exception.** Codeforces places its rows on half a pixel, and Chrome drew a repainted line 1 px away from a line painted once, with Overclock and without it. Since 2026-12-25 the gate draws both sides once anew before the pictures, so such a difference is a failure as any other.
- **A test that fails only on a busy machine is run again alone,** with `pnpm vitest run <file>` and nothing beside it. Never loosen its limit or raise its timeout. When it also fails alone, it is a real failure.
- **`pnpm test` does this itself after a measurement.** `measure` holds heavy jobs on the slow cores, where a sound test was 4 times slower alone and about 30 times beside 9 other copies (2026-12-25). When every failed file ran wholly during such a hold, `tools/agents/test-run.ts` waits for its end and runs those files again at full speed, once. That run decides; when it was held too and is red, the reason is "held twice". Each first failure stays in the output with its reason and is added to the list `flaky.md` in the private working folder. A person or an agent explains every such entry before RC1 and looks whether the test hides a race. One failure outside a hold, or an error outside a test, stays red at once. A release run sets `OC_TEST_ONCE=1`: there nothing runs again. `vitest run` under `heavy` has no second run, so use `pnpm test <file>` there.
- **After a store build, prepare the types.** `pnpm build:store` and `pnpm zip:store` rewrite the generated types in `.wxt/` without the parts that only the GitHub build has, and the next type check fails. Run `pnpm exec wxt prepare` before `pnpm check`.
- **Look at pictures with default settings in a fresh profile.** That is what a new user sees. A picture from a profile with saved settings hides faults of the defaults.
- **Compare two builds inside one command, with their runs in turns** ([performance.md](performance.md#comparing-builds)). Two commands one after the other measure the machine, not the change.
- **A new setting that is pinned in the page address goes into `STORED_PINS`** in `tools/lab/browser.ts` in the same commit ([lab.md](lab.md#commands)). Codeforces reads the address as a selector, and some of its pages throw on a pin that is not in the list.
- **One whole round per release.** The round for 1.0.0 had 139 parts and took about three and a half hours with up to four browsers. Run it once on the release commit. After a repair, run only the checks of the area that the repair touches, then build and verify both packages again. The report names the commit behind each result.

## Merge flow

- Each agent commits on its own branch. Agents never push and never merge; the person who runs them does.
- Merge, never rebase, and never force push. A merge keeps each agent's commits as they were tested.
- Before a merge, look at the files of the branch (`git diff --stat main...<branch>`). A file that does not belong to its task stops the merge until its agent has explained it.
- Merge one branch at a time into `main`, and run `pnpm check` on the result before the next one.
- Commit messages follow [Conventional Commits](../CONTRIBUTING.md#commit-messages): scopes `codeforces`, `core`, `settings`, `themes`, `popup`, `build`, `ci`, `deps`, `docs`, a header of at most 100 characters.
- Remove the worktree after its branch is merged: `git worktree remove <worktree>`.

## Codeforces and the lab

- **The lab stays offline.** Never set `OC_LAB_LIVE`. Without it the mirror sends Codeforces nothing, and every lab command refuses a mirror that was started live ([invariant g](decisions/invariants.md#g-the-lab-stays-offline-and-read-only)). Only a person fills the lab cache, after adding a page.
- **Request limits.** Code that talks to Codeforces keeps to these limits ([invariant f](decisions/invariants.md#f-never-bulk-read-codeforces-and-never-use-the-signed-in-session-for-bulk-reads)):
  - the API at most 1 request per 2 seconds (the client waits 2.1 s between calls);
  - background work, such as filling a cache, at least 3 seconds between requests;
  - a new kind of request gets a row in [privacy.md](privacy.md#requests-toward-codeforces) in the same commit;
  - no bulk reads with the user's session: session reads of submissions stay under 40 per hour.
- **No account action.** No agent or tool submits, hacks, registers, sends a message or changes account settings ([invariant h](decisions/invariants.md#h-no-account-changing-action-by-tools-or-tests)).
- **A person's signed-in browser.** An agent that checks a development build in a real Chrome opens at most 2 tabs, waits 1.5 s between page loads on codeforces.com, and never reloads the extension unless its brief makes it the owner of that build.

## How to brief an agent

A brief is the only context a new agent has. Give it these parts, in this order:

```text
Goal:          One outcome a person can check, in one or two sentences.
Measured facts: The numbers behind the task, each with the command that produced it.
Owned files:   The paths it may change. Paths other agents are changing: do not edit.
Scripts:       Its own folder <shared folder>/<branch>-own/, and the check of the worktree before a script edits.
Rules:         Offline lab, Codeforces limits, merge never rebase, its decision id, the gates it runs.
Time:          Expected time and upper limit. A first working cut within 25 minutes.
Heartbeat:     tools/agents/beat <name> "<doing>" every few minutes; "DONE <result>" at the end.
Report:        Under N lines: files changed, each command run with its result, what was not checked.
```

- State the symptom to measure ("the open click feels slow"), not the tool. The agent picks the tool from [How to measure](performance.md#how-to-measure).
- Hand over facts, not conclusions: a number with its command, not "the scheduler is slow".
- Ask for numbers with the command that produced them, and for what the agent did not check.
