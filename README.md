<p align="center">
  <img src="docs/assets/logo.svg" alt="Overclock logo" width="80">
</p>
<h1 align="center">Overclock</h1>
<p align="center">A Chrome extension for Codeforces: submit under the statement, find anything with one key, keep notes, and pick a theme if you want one.</p>
<p align="center">
  <a href="#install">Install</a> &nbsp;|&nbsp; <a href="docs/features.md">All features</a> &nbsp;|&nbsp; <a href="#privacy">Privacy</a> &nbsp;|&nbsp; <a href="CONTRIBUTING.md">Contribute</a>
</p>

<p align="center">
  <img src="docs/store/screenshots/1-submit.png" alt="Submit right under the problem: the submit box with code, and an Accepted verdict" width="100%">
</p>
<p align="center">
  <img src="docs/store/screenshots/2-find.png" alt="Find anything from one field: the search with two friends for the word lantern" width="49%">
  <img src="docs/store/screenshots/5-looks.png" alt="33 themes, or keep Classic: the same code in three themes" width="49%">
</p>
<p align="center"><sub>The pictures show themes that you can pick, with invented people. After the install you see Classic.</sub></p>

**Your first minute**

1. Open any problem on Codeforces. Paste your code in the box under the statement and submit. The verdict arrives on the same page.
2. Press `Ctrl K` (`Cmd K` on a Mac). Type a problem, a contest, a person, an organization, a setting or `dp 1600 unsolved`.
3. Type `theme` in the same field to try one of 33 themes. Until you pick one, Codeforces looks as it always did.

## What you get

- **Submit box:** paste, check the samples, submit and watch the verdict without leaving the problem. A small pill follows the verdict across tabs.
- **Command palette:** people, problems, contests, organizations, countries, every setting and your notes from one field, in groups with icons. Typing errors are forgiven.
- **Layouts and Zen mode:** the statement beside your code with `D` (in Overclock themes), or only the statement and a slim editor with `Z`.
- **Contests and people:** solve counts, a card with your result, a debrief after the contest, and gold stars on your friends. Themes add a Friends page, contest cards, ratings pages with photos and maps, and an emblem for every rank.
- **A new rank gets its moment.** With an Overclock theme, after the contest that raised your rank, your new rank opens once over the whole page.
- **Comments and Talks:** in themes, a clear editor for comments, and private messages as a message window. A comment you did not post waits for you.
- **Private notes:** one note per problem with links, tables, code and videos. Later you can search them and revise them as cards.
- **Themes:** Classic, the default, keeps Codeforces as it is. 26 dark and 7 light themes redraw the whole site, and you can add your own.
- **Profile and practice tools:** what you left open, an upsolve tracker, solved problems by rating, and a practice timer. Ratings and tags can stay hidden.

Every feature, its switch and its key: **[docs/features.md](docs/features.md)**

## Install

**[Download the full version](../../releases/latest/download/overclock-full.zip)**, then follow the **[install guide with pictures and a video](https://overclock.page/install/)**. It takes about a minute.

1. Unpack the zip file and keep the folder. Chrome loads Overclock from there.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Press **Load unpacked** and choose the folder **Overclock**. Then reload Codeforces.

Developer mode is only for code that you trust. Read the source, ask your own AI agent to audit it, or start with the [security audit by Codex](docs/security-audit-1.0.0.md).

**Chrome Web Store:** coming soon.

<!-- STORE LINK: replace the line above with the store address on the day the item is public. No other file names it. -->

Two builds come from the same code. Overclock needs Chrome 123 or newer.

| Build  | How you get it                                                          | What is different                                                                                                                                                                                 |
| ------ | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Store  | Chrome Web Store, soon. Updates by itself.                              | Asks whether it may send anonymous usage counts. Holds only logos of organizations with a free licence.                                                                                           |
| GitHub | Zip file on the [Releases](../../releases) page. You update it by hand. | Adds [Submit from VS Code](docs/features.md#submit-from-vs-code), more logos of organizations, 16 more photos of places and the home marks drawn from the Codeforces logo. Sends no usage counts. |

The package on GitHub also shows the logos of 15 places in the share window; their files are not in this source, and a build from it shows the names ([list](tools/release/github-overlay.json)).

### Build it yourself

You need [Node.js](https://nodejs.org) 24 or newer and [pnpm](https://pnpm.io) 10.

1. Download this source and run `pnpm install`, then `pnpm build`.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and pick the folder `.output/chrome-mv3`.

To update, get the new source, build it again and press the reload button of Overclock on `chrome://extensions`. Your settings and notes stay. Use one build at a time.

## Privacy

- There is no account and no advertising. Notes stay in your browser. So do settings, unless Chrome sync copies them to your other browsers.
- Overclock reads from Codeforces, and from YouTube only for a video in a note. At most once in 3 hours it also reads a [small public file](docs/release/flags.md) on overclock.page that can switch off a broken part. It never submits, adds a friend or changes your account without a press from you.
- The store build can send anonymous counts of used features. It asks first and counts nothing without your yes, and one switch turns the counts off again.
- What is stored, each request and each permission: **[docs/privacy.md](docs/privacy.md)**

## How it works

1. A small script starts before Codeforces draws the page and sets the theme, so nothing flashes.
2. Each feature is one folder. It starts only on its own pages, and one that fails does not stop the others.
3. In Classic, Overclock adds its tools and leaves every Codeforces block as it is.
4. In a theme, the [skin engine](docs/skin-engine.md) redraws Codeforces' own markup. A theme is one file of 18 colours.
5. Public data comes from a cache and one queue, at most one API request in two seconds.
6. Tests run on an [offline copy of Codeforces](docs/lab.md), and every page type has a time budget.

Read more: [architecture](docs/architecture.md), [skin engine](docs/skin-engine.md), [performance](docs/performance.md), [testing](docs/testing.md), [the lab](docs/lab.md).

## For developers

You need [Node.js](https://nodejs.org) 24 or newer and [pnpm](https://pnpm.io) 10.

```sh
pnpm install
pnpm dev      # rebuilds and reloads on save
pnpm check    # types, lint, format, tests, unused code, links in the docs
```

Load `.output/chrome-mv3-dev` with **Load unpacked** while `pnpm dev` runs. `pnpm build` writes the GitHub build to `.output/chrome-mv3`.

```text
src/
  entrypoints/   Content scripts, service worker, popup
  platforms/     Codeforces: features, API client, skin engine
  core/          Parts that know no site: cache, DOM helpers, sound
  settings/      Settings and their defaults
  themes/        Theme files and the theme switch
  telemetry/     Usage counts of the store build
tools/           The lab, build and release checks
docs/            Everything you can read
```

- **People:** [CONTRIBUTING.md](CONTRIBUTING.md) has the setup, the rules and the steps to add a feature or a theme.
- **Coding agents:** [AGENTS.md](AGENTS.md) is the entry point: commands, hard rules and what to read next. [docs/agents.md](docs/agents.md) is for several agents at once.
- **Security:** [SECURITY.md](SECURITY.md). **Conduct:** [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md). **Changes:** [CHANGELOG.md](CHANGELOG.md).

<details>
<summary>All documents</summary>

| Document                                                                                         | Answers                                                   |
| ------------------------------------------------------------------------------------------------ | --------------------------------------------------------- |
| [features.md](docs/features.md)                                                                  | What Overclock does, with each switch and key             |
| [overview.html](docs/overview.html)                                                              | The whole system on one page (open it in a browser)       |
| [architecture.md](docs/architecture.md)                                                          | What runs where, and what one page load does              |
| [skin-engine.md](docs/skin-engine.md), [design-system.md](docs/design-system.md)                 | How themes redraw Codeforces, colour roles                |
| [codeforces-boxes.md](docs/codeforces-boxes.md)                                                  | Where each box that Codeforces adds goes                  |
| [themes.md](docs/themes.md), [sound-profiles.md](docs/sound-profiles.md)                         | The theme file, the sound file                            |
| [testing.md](docs/testing.md), [lab.md](docs/lab.md), [performance.md](docs/performance.md)      | Tests, the offline browser, how to measure                |
| [share-logos.md](docs/share-logos.md)                                                            | Whose logos the share window shows                        |
| [stored-data.md](docs/stored-data.md)                                                            | Every stored key, its limit and its end                   |
| [privacy.md](docs/privacy.md), [telemetry.md](docs/telemetry.md)                                 | What is stored and sent                                   |
| [invariants.md](docs/decisions/invariants.md), [decision-log.md](docs/decisions/decision-log.md) | Rules that must not break, and why things are as they are |
| [releasing.md](docs/release/releasing.md)                                                        | How a version goes out                                    |
| [roadmap.md](docs/roadmap.md), [adding-a-platform.md](docs/adding-a-platform.md)                 | Planned work, how another site would join                 |

</details>

## Creator

Overclock is made by [Dipankar Kumar Singh](https://github.com/Dipankar-Kumar-Singh).

## Licence

Overclock is free, with open source code. Different parts have different licences:

| Part                                                                               | Licence                                                                                  | In short                                                                        |
| ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Code and documents                                                                 | [MIT](LICENSE)                                                                           | Use, change and sell it. Keep the notice.                                       |
| Our own artwork: rank symbols, name styles, sounds, drawings, store pictures       | [CC BY-NC 4.0](LICENSE-ARTWORK), with the list of files                                  | Share and change it with credit, but not commercially.                          |
| The name Overclock and its logo                                                    | [Reserved](TRADEMARK.md)                                                                 | A fork needs another name and logo.                                             |
| Work of others: photos, flags, maps, fonts, icons, theme palettes, logos, packages | [Their own licences](THIRD_PARTY_NOTICES.md), [photos of places](docs/place-pictures.md) | See each entry. A build also holds `THIRD-PARTY-LICENSES.txt` for npm packages. |

**Overclock is not affiliated with Codeforces and not endorsed by it.** Codeforces is a trademark of its owner.
