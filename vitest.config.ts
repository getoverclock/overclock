import { defineConfig } from 'vitest/config';
import { WxtVitest } from 'wxt/testing/vitest-plugin';

import { SHARE_LOGOS } from './src/platforms/codeforces/features/share-card/share-logos.ts';
import { HANDLE_QUESTION_ON } from './src/telemetry/handle-question';
import { placePictureIndex, readPlacePictures } from './tools/build/place-pictures.ts';

// Several agents run tests on one machine at once: one worker per core, Vitest's own default, made tests time out.
// The timeout detects a hang; speed is measured by the lab's timing commands. Vitest reads VITEST_MAX_WORKERS itself.
const sharedMachine = process.env.CI
  ? {}
  : {
      testTimeout: 20_000,
      hookTimeout: 20_000,
      ...(process.env.VITEST_MAX_WORKERS ? {} : { maxWorkers: 4 }),
    };

export default defineConfig({
  plugins: [WxtVitest()],
  define: {
    OC_PLACE_PICTURES: JSON.stringify(placePictureIndex(readPlacePictures(), false)),
    OC_DOWNLOADED_PACKS: '{}',
    // All of them, also in a checkout without the files of tools/release/github-overlay.json.
    OC_SHARE_LOGOS: JSON.stringify(SHARE_LOGOS),
  },
  test: {
    environment: 'happy-dom',
    globals: true,
    // Tests run the full build's code. That the store build has none of it is checked on the zip itself.
    // Without a flags address of their own, so that the address of a release changes no test.
    env: { OC_EDITOR_SUBMIT: 'true', OC_FLAGS_ADDRESS: '', OC_HANDLE_QUESTION: HANDLE_QUESTION_ON ? 'true' : '' },
    ...sharedMachine,
    setupFiles: [
      'tools/test-setup/fail-tests-that-reach-the-network.ts',
      'tools/test-setup/treat-test-events-as-user-input.ts',
      'tools/test-setup/custom-highlights.ts',
      'tools/test-setup/storage-get-keys.ts',
      'tools/test-setup/shadow-roots.ts',
    ],
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts', 'tools/**/*.test.ts'],
    coverage: { provider: 'v8', include: ['src/**/*.ts'], exclude: ['src/entrypoints/**', '**/*.test.ts'] },
  },
});
