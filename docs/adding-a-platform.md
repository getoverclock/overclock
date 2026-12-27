# Adding a platform

This is the path for a new site such as LeetCode or AtCoder. Nothing in `src/core/`, `src/settings/` or `src/themes/` knows about Codeforces, so a new site adds folders and touches only a few shared files.

1. **Create the platform folder.** Add `src/platforms/<site>/` with the same shape as `src/platforms/codeforces/`: `api/`, `features/`, `storage-keys.ts`, and `themes/` if the site gets themes.
2. **Write the API client.** Put response types in `api/types.ts` and a client in `api/client.ts` that respects the site's rate limits. Wrap calls whose results can be reused in `cached()` from `@/core/storage/cache`.
3. **Add features.** Each feature is a folder in `features/` that exports a `ContentFeature`. List them in `features/index.ts`.
4. **Add the content script.** Create `src/entrypoints/<site>.content/index.ts`. Copy the Codeforces entry: import the shared styles, call `startThemeController()` if the site supports themes, then `startFeatures(<SITE>_FEATURES, new URL(location.href))`. Set `matches` to the site's URLs.
5. **Allow the host.** Add the site's URL patterns to `host_permissions` and `web_accessible_resources` in `wxt.config.ts`.
6. **Add settings.** New switches go in `src/settings/settings.ts` with a default, and with a row in the settings of the platform (for Codeforces `src/platforms/codeforces/settings-ui/settings-sections.ts`, which the popup and the panel on the page both draw).
7. **Check.** Run `pnpm check`, then open the site's pages with `pnpm dev`.

Code that turns out to be useful to two platforms moves into `src/core/` once it no longer mentions either site.

## Planned: badges

Badges (streaks, consistency, topic mastery, accuracy) are computed from the same data the profile panel already loads. Each platform computes its own facts in `src/platforms/<site>/analytics/`, and the badge rules that only need those facts can live in `src/core/` so every platform shares them.
