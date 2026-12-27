# Logos in the share window

The share window of a new rank names 15 places where a person can post the card ([D288](decisions/decision-log.md)). The usual five stand open, and the rest are under **More places**.

- **This repository and the store package** hold no logo of these places. The window shows plain names.
- **The package on GitHub** also shows the logos of the 15 places. Their files are not in this repository; `tools/release/github-overlay.json` lists each one with its SHA-256, and [releasing.md](release/releasing.md) says how the package is made.
- `src/platforms/codeforces/features/share-card/share-logos.ts` holds one line for each logo. `isInStoreBuild` in that line decides for the store package and for this repository together. Today it is `false` in every line.
- `pnpm release:verify` refuses a store package with a file of these logos, with code that names one, or with a manifest that opens their folder.

Every logo belongs to its owner. Overclock uses it only to name the place, and no owner supports or checks Overclock.
