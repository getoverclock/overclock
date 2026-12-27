/**
 * Draws every file of `public/icon`. The icons of the toolbar and the extensions page fill their size, and each has its
 * own drawing on whole pixels in `src/assets/logo`. The store icon is `docs/assets/logo.svg`: the store wants the artwork
 * of this size at 96 by 96 with transparent padding (https://developer.chrome.com/docs/webstore/images).
 *
 *   pnpm exec tsx tools/store/icon.mts
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { launchOfflineChromium } from '../lab/browser';
import { REPO_DIR } from '../lab/paths';
import { ICON_ARTWORK, ICON_FILE, ICON_SIZE, LOGO_DIR, LOGO_FILE, TOOLBAR_ICONS } from './pack';

const icons = [
  ...TOOLBAR_ICONS.map(([name, size]) => ({
    drawing: join(LOGO_DIR, `${name}.svg`),
    file: join(dirname(ICON_FILE), `${name}.png`),
    size,
    artwork: size,
  })),
  { drawing: LOGO_FILE, file: ICON_FILE, size: ICON_SIZE, artwork: ICON_ARTWORK },
];

const browser = await launchOfflineChromium();
try {
  const page = await browser.newPage();
  for (const { drawing, file, size, artwork } of icons) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(
      `<!doctype html><style>body { margin: ${String((size - artwork) / 2)}px; } img { display: block; }</style>
       <img src="data:image/svg+xml;base64,${readFileSync(drawing).toString('base64')}" width="${String(artwork)}" height="${String(artwork)}">`,
    );
    await page.locator('img').evaluate((image: HTMLImageElement) => image.decode());
    await page.screenshot({ path: file, omitBackground: true });
    console.log(file.slice(REPO_DIR.length + 1));
  }
} finally {
  await browser.close();
}
