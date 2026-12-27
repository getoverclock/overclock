import type { KnipConfig } from 'knip';

const config: KnipConfig = {
  entry: [
    'src/entrypoints/**/*.{ts,html}',
    'scripts/*.ts',
    'tools/agents/test-run-report.ts',
    'tools/lab/server.ts',
    'tools/lab/checks/activity-looks.mts',
    'tools/lab/checks/activity-still.mts',
    'tools/lab/checks/after-update.mts',
    'tools/lab/checks/contests-aside.mts',
    'tools/lab/checks/desk-samples.mts',
    'tools/lab/checks/editor-submit.mts',
    'tools/lab/checks/new-account.mts',
    'tools/lab/checks/rank-up.mts',
    'tools/lab/checks/place-map.mts',
    'tools/lab/checks/place-picture-contrast.mts',
    'tools/lab/checks/organization-card.mts',
    'tools/lab/checks/picture-first-paint.mts',
    'tools/lab/checks/picture-packs.mts',
    'tools/lab/checks/place-pictures.mts',
    'tools/lab/checks/site-check.mts',
    'tools/lab/checks/ratings-page.mts',
    'tools/lab/checks/slim-bar.mts',
    'tools/skin/*.ts',
    'tools/flags/*.ts',
    'tools/institutions/*.ts',
    'tools/maps/build.ts',
    'tools/people/*.ts',
    'tools/places/build.ts',
    'tools/sound/*.ts',
    'tools/public-copy/*.ts',
    'tools/store/*.mts',
  ],
  project: ['src/**/*.ts', 'scripts/**/*.ts', 'tools/**/*.ts'],
  ignoreExportsUsedInFile: true,
  // tools/flags/copy-flags.ts copies files out of the package, tools/institutions/logos.ts runs uv for image work, and
  // tools/sound/render-profile.ts runs ffmpeg for MP3 copies when it is installed.
  ignoreDependencies: ['country-flag-icons'],
  ignoreBinaries: ['uv', 'ffmpeg', 'rsvg-convert'],
};

export default config;
