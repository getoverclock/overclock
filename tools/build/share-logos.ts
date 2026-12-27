import { existsSync } from 'node:fs';
import { join } from 'node:path';

import type { ShareLogosOfBuild } from '../../src/platforms/codeforces/features/share-card/places.ts';
import {
  type ListedShareLogo,
  logoFiles,
  SHARE_LOGO_DIR,
  SHARE_LOGOS,
  type ShareLogoId,
} from '../../src/platforms/codeforces/features/share-card/share-logos.ts';

const LOGOS = Object.entries(SHARE_LOGOS) as readonly (readonly [ShareLogoId, ListedShareLogo])[];
const filesOf = (logos: typeof LOGOS): ReadonlySet<string> => new Set(logos.flatMap(([, logo]) => logoFiles(logo)));

/** Every logo file of the share window, under `public/`. The GitHub package holds them all. */
export const ALL_SHARE_LOGO_FILES = filesOf(LOGOS);
/** The ones that the store build and the public source hold: none today (docs/share-logos.md). */
export const STORE_SHARE_LOGO_FILES = filesOf(LOGOS.filter(([, { isInStoreBuild }]) => isInStoreBuild));

/**
 * The logos that a build shows, for its code. The public source leaves out the files of
 * tools/release/github-overlay.json, so a logo counts only when all its files are there. One that the public source must
 * hold stops the build.
 */
export function shareLogosOfBuild(isStore: boolean, has: (file: string) => boolean): ShareLogosOfBuild {
  const missing = [...STORE_SHARE_LOGO_FILES].filter((file) => !has(file));
  if (missing.length > 0) throw new Error(`a logo of the share window is missing in public/: ${missing.join(', ')}`);
  return Object.fromEntries(
    LOGOS.filter(([, logo]) => (logo.isInStoreBuild || !isStore) && logoFiles(logo).every(has)).map(
      ([id, { file, darkFile, box }]) => [id, { file, ...(darkFile && { darkFile }), box }],
    ),
  );
}

/** The entry of the manifest that lets a page show them, only in a build that holds one. */
export const SHARE_LOGO_RESOURCES = `${SHARE_LOGO_DIR}*`;

export const isInPublicFolder = (file: string): boolean =>
  existsSync(join(import.meta.dirname, '..', '..', 'public', file));
