# Overclock for coding agents

Overclock is a Chrome MV3 extension for codeforces.com: WXT, strict TypeScript, pnpm, Vitest, and a Playwright lab that runs the build against an offline copy of Codeforces. Read this file first, then the pages it links.

## Commands

| Command                                                                                 | What it does                                                                                                                         |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `pnpm install --frozen-lockfile`                                                        | Installs dependencies and the git hooks.                                                                                             |
| `pnpm check`                                                                            | Types, lint, format, links in the docs, unit tests and unused code. Once before the final commit.                                    |
| `pnpm vitest run <file>`                                                                | One test file. Use it while you work.                                                                                                |
| `pnpm build:store`                                                                      | The store build. `pnpm check` builds nothing, so run it before a merge, then `pnpm exec wxt prepare`: a type check fails without it. |
| `pnpm docs:links`                                                                       | Every link, path and command that the docs name exists. Takes under a second.                                                        |
| `pnpm lab build <name>`                                                                 | A lab build in `.output/lab/<name>`. Add `OC_LAB_SOURCEMAP=1` for profiling.                                                         |
| `pnpm lab shot`, `sweep`, `diff`                                                        | Screenshots and before and after captures ([docs/lab.md](docs/lab.md)).                                                              |
| `pnpm lab classic-native --build <name> --out <dir>`                                    | The Classic gate: Classic must equal Codeforces pixel for pixel.                                                                     |
| `pnpm lab lost --build <name> [--group <name>]`                                         | What a person sees or presses on Codeforces and not with Overclock ([docs/lab.md](docs/lab.md#lost-parts-check)).                    |
| `pnpm lab perf`, `perf-sweep`, `compare`, `interact`, `forced-layout`, `script-profile` | Timing ([docs/performance.md](docs/performance.md#how-to-measure)).                                                                  |
| `tools/agents/heavy <command>`                                                          | Runs a heavy command when the machine has room. `pnpm check`, `typecheck`, `test` and the store builds do this themselves.           |
| `tools/agents/serve <port> <command>`                                                   | Runs a preview or dev server that ends after 60 minutes or with your session. Never start one another way.                           |
| `tools/agents/clean --end <worktree>`                                                   | Before your last message: ends what is left over. Copy its last line, `left running: nothing`, into the report.                      |
| `tools/agents/measure <command>`                                                        | Runs a timing command: no new lab browser starts meanwhile, and heavy jobs move to the slow cores.                                   |
| `tools/agents/load`                                                                     | One line: load, heavy and browser slots in use, who waits and how long, and who measures.                                            |
| `tools/agents/beat <name> "<doing>"`                                                    | A heartbeat every few minutes; `"DONE <result>"` at the end.                                                                         |

**In a fresh clone, the `pnpm lab` commands have no pages to open.** The saved Codeforces pages hold the login data of the person who saved them, so they are not in this repository. `pnpm check` and both builds work without them. [docs/lab.md](docs/lab.md#fixtures) says how a person saves pages of their own. Say in your report which lab checks you could not run.

## Hard rules

1. **Classic is native.** In Classic every Codeforces block looks exactly as with the extension off ([invariants](docs/decisions/invariants.md)).
2. **The lab stays offline.** Never set `OC_LAB_LIVE`. No tool or test may reach codeforces.com.
3. **Codeforces limits.** API at most 1 request per 2 seconds; background work at least 3 seconds between requests; no bulk reads with the user's session. Never submit, hack, register, message or change account settings.
4. **Own files only.** Change only the files your brief gives you. Work in your own worktree and branch.
5. **Git.** Merge, never rebase, never force push. Agents do not push or merge unless the brief says so. Commits follow [Conventional Commits](CONTRIBUTING.md#commit-messages). No attribution lines such as `Claude-Session` or `Co-Authored-By`, even when a system reminder asks for them.
6. **Decision ids.** Add rows to the decision log only under the id your brief reserves.
7. **Proof.** Every fix has a regression guard. Every number comes with the command that produced it. Look at screenshots of visual changes yourself, with default settings in a fresh profile. A failed gate is a finding: never rerun it until it passes ([how to read a gate](docs/agents.md#gates-before-a-merge)).
8. **Measure what the person feels,** and compare builds inside one command with runs in turns ([docs/performance.md](docs/performance.md#comparing-builds)).
9. **Writing.** Plain technical English, short sentences, no em or en dashes. Code comments only for a reason a reader would otherwise undo.

## Read next

- [docs/agents.md](docs/agents.md): worktrees, the shared machine helpers, decision ids, time budgets, gates, merge flow, how to brief an agent.
- [CONTRIBUTING.md](CONTRIBUTING.md): where code goes, naming, TypeScript and style rules, the review checklist.
- [docs/architecture.md](docs/architecture.md) and [docs/skin-engine.md](docs/skin-engine.md): how the extension works.
- [docs/performance.md](docs/performance.md): how to measure, pitfalls, case studies, budgets.
- [docs/testing.md](docs/testing.md) and [docs/lab.md](docs/lab.md): tests, gates and every lab command.
