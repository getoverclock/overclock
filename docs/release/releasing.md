# Releasing Overclock

How the owner makes a release for the Chrome Web Store and for GitHub, checks it, and takes it back. Only the owner uploads, publishes, tags and pushes. The texts for the store are in [store/listing.md](../store/listing.md).

One commit gives two zips:

| Zip    | Command          | File                                           | Goes to                                                                         |
| ------ | ---------------- | ---------------------------------------------- | ------------------------------------------------------------------------------- |
| Store  | `pnpm zip:store` | `.output/store/overclock-<version>-chrome.zip` | The Chrome Web Store, and the GitHub release as `overclock-<version>-store.zip` |
| GitHub | `pnpm zip`       | `.output/overclock-<version>-chrome.zip`       | Only the GitHub release, as `overclock-<version>-github.zip`                    |

Never upload the GitHub zip to the store: it has a fixed key, the VS Code part and logos without a free license.

## Versions and the changelog

- The first public version is `1.0.0`. A fix raises the last number (`1.0.1`). A new feature raises the middle number (`1.1.0`).
- The store takes only a version higher than the one before: "Each new version must have a larger version number than the previous version" ([Update your item](https://developer.chrome.com/docs/webstore/update)).
- Each release has one tag, `v<version>`, on the commit that was packed.
- `version` in `package.json` is always the next release. Raise it right after a tag, because `pnpm release:verify` refuses a version that has a tag already, also in CI.
- `CHANGELOG.md` has one entry per version. Write it for a person who uses Overclock: what they can do now, or what works again. Leave out refactors, tests and tools.

## Never add a required permission or host

An update that adds a required permission with a warning turns Overclock off for every user: "the extension will be disabled until the user accepts the new permission" ([Permission warnings](https://developer.chrome.com/docs/extensions/develop/concepts/permission-warnings)). Use an optional permission and ask when the person turns the feature on. An update that removes one does not turn Overclock off.

`tools/release/manifest-snapshot.json` holds the reviewed permissions, hosts and content script addresses, the content security policy, `externally_connectable`, `commands` and `web_accessible_resources` of the manifest, the license files that must ship, and the size budget. Change it by hand, in the same commit as the change it allows.

## Order

| Step | Do                                                                                                                                                                                                                                                                             | Go on when                                                                     |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| 1    | Merge everything for the release into `main`. Finish the entry in `CHANGELOG.md` and put the date in its heading, `## <version> (YYYY-MM-DD)`. Set `version` in `package.json`. Commit.                                                                                        | `git status` shows no change                                                   |
| 2    | Check [the six addresses](#the-six-addresses): each one is set and opens.                                                                                                                                                                                                      | `pnpm release:pack` does not stop with "This is no release yet"                |
| 3    | Deploy the usage counts server first when the release has a new counter, theme, field of a report or consent text ([telemetry.md](../telemetry.md)). The README of `overclock-telemetry` has the commands.                                                                     | The deploy command ended without an error                                      |
| 4    | `pnpm check`                                                                                                                                                                                                                                                                   | It passes                                                                      |
| 5    | `pnpm release:pack`, in the main checkout. A worktree is deleted later, and its packages with it.                                                                                                                                                                              | It prints one JSON line. An error names each problem                           |
| 6    | First release: upload the zip, publish it as Private for your trusted testers, install it from the store, and walk the [live smoke checklist](live-smoke.md). Later releases: walk the checklist with the packed zip, unzipped and loaded with **Load unpacked**, then upload. | Every step passed, or you accept a failed one and wrote it in the result table |
| 7    | Submit for review with automatic publishing off. Check the privacy answers and the listing text against [privacy.md](../privacy.md).                                                                                                                                           | The review is complete. You have up to 30 days to publish                      |
| 8    | Publish to everyone. For the first release, change Private to Public; expect a review for it.                                                                                                                                                                                  | The store page shows the new version                                           |
| 9    | `git tag v<version> <commit>` with the commit from `release.json`. Push the tag. Open the [draft release](#the-github-release) that it makes, read it, and publish it. Raise `version` in `package.json` and commit.                                                           | CI passes on `main`                                                            |
| 10   | Install or update from the store and walk the update and usage report steps of the checklist.                                                                                                                                                                                  | They passed                                                                    |

### The six addresses

Step 2 of the order. `pnpm release:pack`, `pnpm release:verify --strict` and the release workflow stop with one message that names each address that is still empty. Every other build may have empty addresses: they hide their links.

The first five are in `SHIPPED_LINKS` in `src/platforms/codeforces/support-links.ts`. The last one is `FLAGS_ADDRESS` in `src/core/availability/flags-address.ts`.

| Address         | What to write                                                                                                                                        | Where people meet it                                                                                                          |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `report`        | The new issue page of the public repository, `https://github.com/<owner>/<repo>/issues/new`. The code adds the form (`bug_report.yml`) and the facts | "Report a problem" at the foot of the toolbar popup and of Customize                                                          |
| `email`         | A support address made for Overclock, without `mailto:`                                                                                              | "Report a problem", only while `report` is empty                                                                              |
| `site`          | The home page of Overclock                                                                                                                           | Nowhere in the extension yet                                                                                                  |
| `privacy`       | The page with [the policy](../store/privacy-policy.html)                                                                                             | "Privacy" at the foot of the popup and of Customize, and in the view of the usage report. The store asks for the same address |
| `uninstall`     | The page that asks why                                                                                                                               | The browser opens it once after Overclock is removed                                                                          |
| `FLAGS_ADDRESS` | The flags file ([flags.md](flags.md))                                                                                                                | Nobody sees it. Overclock asks it every few hours, and a flag then switches a broken part off                                 |

Since 1.0.0 all six are set. When one changes, change the texts that name it in the same commit: the [policy](../store/privacy-policy.html), [privacy.md](../privacy.md#pages-the-browser-opens-for-support), [flags.md](flags.md), `SECURITY.md`, `CODE_OF_CONDUCT.md` and `THIRD_PARTY_NOTICES.md`. `support-links.test.ts` fails when the policy says that there are none.

### Notes on the order

- **First release only.** The store gives the item its ID at the first upload. The usage counts server refuses reports from any other ID, so set the ID there and deploy it before the private item goes out.
- **Why a later release is not checked from a private listing.** A public item has one listing for everybody. A test item needs its own store item with "BETA" in its name ([Distribution](https://developer.chrome.com/docs/webstore/cws-dashboard-distribution)), so it is another zip with another ID, and the usage counts server refuses its reports.
- **Partial rollout** is "Available to items with over 10,000 seven-day active users" ([Update your item](https://developer.chrome.com/docs/webstore/update)). Before that, a release reaches everybody.

## The GitHub release

A pushed tag `v<version>` starts `.github/workflows/release.yml`. It never publishes, and it uploads nothing to the store.

1. It stops when the tag is not `v` and the version of `package.json`, when the commit is not on `main`, or when the entry in `CHANGELOG.md` has no date.
2. It runs `pnpm check`, builds both zips and runs `pnpm release:verify` on each, for the store zip with `--strict`. It stops while one of [the six addresses](#the-six-addresses) is empty.
3. It makes a **draft** release with the entry of the changelog as its text, and with `overclock-<version>-store.zip`. A draft is visible only to people with write access.

The workflow cannot make the GitHub zip. That package also holds the logos of the places in the share window, and [their files are not in the public source](../share-logos.md). Make it by hand and add it to the draft, with its SHA-256 in the text:

1. In a fresh checkout of the released commit, delete the tag there only, with `git tag -d v<version>`, because `release:verify` refuses a version that has a tag. Never push that deletion. Run `pnpm install --frozen-lockfile`.
2. `pnpm release:overlay <folder of the private checkout>`. It copies the files that `tools/release/github-overlay.json` names, and nothing when one of them is missing or is another file.
3. `git status --short` shows exactly those files. Then `pnpm zip` and `pnpm release:verify --strict --full`, which wants every logo. Name the zip `overclock-<version>-github.zip`.

Before you publish the draft, download the GitHub zip, load it with **Load unpacked** and open one problem.

**This workflow has not run on GitHub yet.** Its commands ran on a developer's computer, except the ones that need a tag or GitHub: the check of the tag, `git tag -d` and `gh release create`. So read the log of the first run. If it fails, delete nothing: make the release by hand from the two zips above, with `pnpm exec tsx tools/docs/changelog-section.ts <version>` for its text.

`release:verify` refuses a version that has a tag. In this workflow the tag is the one of the release itself, so the workflow removes it from its own copy of the repository first. The tag on GitHub stays.

## What `pnpm release:verify` refuses

It checks the zip of `pnpm zip:store`, or the zip whose path you give it. CI runs it on every push to `main` and every pull request.

- A manifest `key`, a version other than the one in `package.json`, a version not higher than the newest `v*` tag.
- A permission, host or content script address that differs from the snapshot, or a content security policy, `externally_connectable`, `commands` or `web_accessible_resources` that does.
- An address of a development machine, development or lab code, a source map, code that runs text as code.
- Usage counts that go anywhere but a name of `overclock.page`, or any `workers.dev` address: it shows the name of our Cloudflare account.
- A photo of a place that is only for the GitHub build, or one without a credit in the package (D225).
- A logo without a free license, a part of the redrawn Codeforces logo, a missing license file. The build writes `THIRD-PARTY-LICENSES.txt` from the npm packages whose code is in the scripts, and stops at one without a license text. It also writes `THIRD-PARTY-NOTICES.txt` from [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md), `LICENSE-lava.txt`, and the licences of Overclock itself: `LICENSE.txt`, `LICENSE-ARTWORK.txt` and `TRADEMARK.txt`.
- A photo of a place or a logo that the package should hold and does not, and code that asks for one from anywhere else.
- A trace of a part that only the full build has, such as submitting from VS Code (D209). `pnpm release:verify --full` checks the other way: the full zip must hold it. It compares the manifest and the license files of the full zip with the same snapshot. It also takes a build of the public source and says so; with `--strict` it wants the GitHub package.
- A logo of the share window, code that names its file, or a manifest that opens the folder of these logos ([share-logos.md](../share-logos.md)). With `--full` it checks the other way: a package with logos must name each of them in its code.
- A zip over the size budget.

A pass does not say that Overclock works on the live site. That is what the checklist is for.

## When a release is broken

Take the first row that contains the damage.

| Order | Way                                        | Reaches users                                                                                                                                                                                                       | How                  |
| ----- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| 1     | A remote flag, for versions from 1.0.0 on. | Within hours, no review                                                                                                                                                                                             | [flags.md](flags.md) |
| 2     | The store rollback                         | The store shows the old version "within a minute", and "This step does not require any reviews" ([Rollback](https://developer.chrome.com/docs/webstore/rollback)). Each browser takes it with its next update check | Developer dashboard  |
| 3     | A fixed version                            | After a store review                                                                                                                                                                                                | The order above      |

About the store rollback:

- "A rollback requires a new version number under which the previous version of your extension will be re-published." Give it the next free number.
- It goes back to the version published before this one, and to no other. A second rollback brings the broken version back.
- Put a tag with the new number on the commit of the version that is live again, and raise `version` in `package.json` above it. Then the gate knows the number is used.
- The old version reads the data that the broken one saved. Before a release that changes stored data, check that the version before it still reads it.

## Where releases are kept

`pnpm release:pack` writes `.local/releases/v<version>/`:

| File                                    | What it is                                                                                                               |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `overclock-<version>-chrome.zip`        | The package to upload                                                                                                    |
| `overclock-<version>-chrome.zip.sha256` | Its checksum. Run `shasum -a 256 -c <file>` in that folder before an upload                                              |
| `release.json`                          | The JSON line, with the commit                                                                                           |
| `maps/`                                 | The source map of each script in the zip. They turn the `file:line:column` of an error report into a place in the source |

Git ignores `.local/`, so these files exist only on this computer. Copy the folder of each release to a place off this computer on the day you publish it. Do not make the maps public by accident: they hold the whole source.
