import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Plugin } from 'vite';
import { defineConfig } from 'wxt';

import { CODEFORCES_PAGES } from './src/platforms/codeforces/site-pages';
import { HANDLE_QUESTION_ON } from './src/telemetry/handle-question';
import { addCornerShape, cornerShapeInStylesheets, pillRadiusTokens } from './tools/build/corner-shape';
import { CSS_TARGET, MINIMUM_CHROME_VERSION } from './tools/build/css-target';
import { escapeNoncharactersInScripts } from './tools/build/escape-noncharacters';
import { labFlagsAddress } from './tools/build/flags-address';
import { noticeFiles } from './tools/build/notices';
import {
  factsOf,
  labPicturesAddress,
  leavePacksOut,
  packsIn,
  pictureModes,
  SAVED_PACKS_FILE,
  savedPacksText,
} from './tools/build/picture-packs';
import {
  keepOnlyStorePictures,
  leavesOutFullPictures,
  placePictureIndex,
  readPlacePictures,
} from './tools/build/place-pictures';
import { isInPublicFolder, SHARE_LOGO_RESOURCES, shareLogosOfBuild } from './tools/build/share-logos';
import {
  EDITOR_SUBMIT,
  keepOnlyFreeLogos,
  keepOnlyStoreShareLogos,
  leaveOutFullBuildEntrypoints,
  STORE_BUILD,
} from './tools/build/store-build';
import { homeMarkFiles, leaveOutBrandLogo, leavesOutLogo, LOGO_KIT_FILE } from './tools/build/store-logo';
import { labSupportLinks } from './tools/build/support-links';
import { bundledLicenses, LICENSES_FILE } from './tools/build/third-party-licenses';
import { usageServer } from './tools/build/usage-server';
import { compileSkin } from './tools/skin/compiler/build';

const SKIN_SYSTEMS_DIR = join('src', 'platforms', 'codeforces', 'skin', 'systems');

/** Radius tokens that draw pills and circles in any look; their corners stay round under every corner shape. */
const PILL_RADIUS_TOKENS = pillRadiusTokens(
  [
    join('src', 'styles', 'tokens.css'),
    ...readdirSync(SKIN_SYSTEMS_DIR)
      .filter((file) => file.endsWith('.css'))
      .map((file) => join(SKIN_SYSTEMS_DIR, file)),
  ].map((file) => readFileSync(join(import.meta.dirname, file), 'utf8')),
);

/**
 * Lab builds (`OC_LAB=1`, see docs/lab.md) also run on the local read-only Codeforces mirror. Every other build gets
 * exactly the normal manifest.
 */
const LAB_ORIGIN = process.env.OC_LAB === '1' ? `http://127.0.0.1:${process.env.OC_LAB_PORT ?? '8787'}` : null;
if (LAB_ORIGIN && STORE_BUILD)
  throw new Error('OC_LAB and OC_STORE are both set: a store build must not carry the lab mirror');

const WITHOUT_LOGO = leavesOutLogo(process.env);
const SHARE_LOGOS_OF_BUILD = shareLogosOfBuild(WITHOUT_LOGO, isInPublicFolder);
const WITHOUT_FULL_PICTURES = leavesOutFullPictures(process.env);
/** The kit file of the offer and the fallbacks, which a build with all pictures leaves out. */
const PICTURES_KIT_FILE = 'pictures.css';
const PICTURE_MODES = pictureModes(STORE_BUILD, process.env);
const PICTURES_OF_BUILD = { places: WITHOUT_FULL_PICTURES, logos: STORE_BUILD };
const PACKS_APART = packsIn('download', PICTURE_MODES, PICTURES_OF_BUILD);
const PACKS_SAVED = packsIn('bundled-and-saved', PICTURE_MODES, PICTURES_OF_BUILD);
const HAS_PACKS_APART = Object.keys(PACKS_APART).length > 0;
const HAS_PACKS_SAVED = Object.keys(PACKS_SAVED).length > 0;

function withLabOrigin(patterns: string[]): string[] {
  if (!LAB_ORIGIN) return patterns;
  const lab = patterns.filter((p) => p.startsWith('https://codeforces.com/')).map((p) => LAB_ORIGIN + p.slice(22));
  return [...patterns, ...lab];
}

/**
 * Public key that pins the extension ID to dibigkeceipekdalneapkphepelhpell for unpacked builds, so settings and
 * notes survive moving or rebuilding the output folder. It holds no secret. The store build leaves it out: the Chrome
 * Web Store assigns its own ID.
 */
const EXTENSION_PUBLIC_KEY =
  'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAwD4U602d/qDxBQHGpt3PFDiLQgDCLNn8WrePBLSjsEipnFjTE3QifFxo7QOaTbaAbly6TIWAPNULI/FVaWC5y8KqRX8LrJf8aLLdxXWJJIIYh2H+UWZ43bPT/Wf2JDrNtW5iQCMKKYoL17Lqnl3Afyhv8EZYwieDVqy9CijonohMYVDQmXrr2TuYgcFFF0lDiDFNJNDWu0ej2EMCL+lq+Lm1ZW3LjDkcXVP66YJxAk4TKUojeXdfTLWgK0RvCyfQ0FrpvdQdx7NO2LysbYA47BRntsxyqOG7NVWKTPEuDw8gI0KTClsNhEG7+C8vQIZoB6ba7MABWkfZuP7h+FhEfwIDAQAB';

/** The URL scheme of extension files, by target browser. Stylesheets cannot call `runtime.getURL`. */
const EXTENSION_SCHEMES: Record<string, string> = { safari: 'safari-web-extension', firefox: 'moz-extension' };

/** Folders under `public/` that stylesheets reference with root-relative URLs such as `url("/fonts/x.woff2")`. */
const PUBLIC_ASSET_URL = /url\((["']?)\/(fonts|languages|themes)\//g;

/**
 * Chrome resolves URLs in a content script stylesheet against the page, so `/fonts/x.woff2` would load from
 * codeforces.com. This rewrites them to the extension origin after Vite has bundled the stylesheet.
 */
function serveContentStyleAssetsFromExtension(scheme: string): Plugin {
  return {
    name: 'overclock:content-style-assets',
    enforce: 'post',
    generateBundle(_options, bundle) {
      for (const output of Object.values(bundle)) {
        if (output.type !== 'asset' || !output.fileName.startsWith('content-scripts/')) continue;
        if (!output.fileName.endsWith('.css') || typeof output.source !== 'string') continue;
        output.source = output.source.replaceAll(PUBLIC_ASSET_URL, `url($1${scheme}://__MSG_@@extension_id__/$2/`);
      }
    },
  };
}

const licenses = bundledLicenses();

export default defineConfig({
  srcDir: 'src',
  publicDir: 'public',
  outDir: process.env.OC_OUT_DIR ?? '.output',
  imports: false,
  manifest: {
    name: 'Overclock for Codeforces',
    short_name: 'Overclock',
    description:
      'Practice tools for Codeforces: submit with live verdicts, notes, timer, search, themes, and optional rating and tag hiding.',
    ...(STORE_BUILD ? {} : { key: EXTENSION_PUBLIC_KEY }),
    minimum_chrome_version: MINIMUM_CHROME_VERSION,
    permissions: ['storage', 'unlimitedStorage', 'alarms', 'scripting'],
    optional_permissions: ['notifications'],
    host_permissions: withLabOrigin(CODEFORCES_PAGES),
    action: { default_title: 'Overclock' },
    // Chrome's default, written down so a loosening shows in review.
    content_security_policy: { extension_pages: "script-src 'self'; object-src 'self'" },
    web_accessible_resources: [
      {
        resources: [
          'fonts/*',
          'languages/*',
          'flags/*',
          'institutions/*',
          'maps/*',
          'places/*',
          'ranks/*',
          'share-pictures/*',
          ...(Object.keys(SHARE_LOGOS_OF_BUILD).length > 0 ? [SHARE_LOGO_RESOURCES] : []),
        ],
        matches: withLabOrigin(CODEFORCES_PAGES),
      },
    ],
  },
  hooks: {
    // eslint-disable-next-line @typescript-eslint/naming-convention -- WXT hook name.
    'build:before': () => void execFileSync('pnpm', ['generate:themes'], { stdio: 'inherit' }),
    // eslint-disable-next-line @typescript-eslint/naming-convention -- WXT hook name.
    'entrypoints:found': (_wxt, found) => {
      if (STORE_BUILD) leaveOutFullBuildEntrypoints(found);
    },
    // eslint-disable-next-line @typescript-eslint/naming-convention -- WXT hook name.
    'build:manifestGenerated': (_wxt, manifest) => {
      for (const script of manifest.content_scripts ?? []) script.matches = withLabOrigin(script.matches ?? []);
    },
    // The skin compiler turns the catalog, the kit, the design systems and the top bar styles into `skin/*.css`
    // (docs/skin-engine.md).
    // eslint-disable-next-line @typescript-eslint/naming-convention -- WXT hook name.
    'build:publicAssets': (wxt, files) => {
      const skin = compileSkin(join(wxt.config.srcDir, 'platforms', 'codeforces', 'skin'), {
        leaveOut: [...(WITHOUT_LOGO ? [LOGO_KIT_FILE] : []), ...(HAS_PACKS_APART ? [] : [PICTURES_KIT_FILE])],
      });
      for (const [relativeDest, contents] of skin.files) {
        // The catalog as data is for the coverage tools; a release build ships only the stylesheets.
        if (wxt.config.mode === 'production' && relativeDest.endsWith('.json')) continue;
        files.push({
          relativeDest,
          contents: relativeDest.endsWith('.css') ? addCornerShape(contents, PILL_RADIUS_TOKENS) : contents,
        });
      }
      files.push(...homeMarkFiles(WITHOUT_LOGO), ...noticeFiles());
      // WXT calls this after the last script is built.
      const licensesText = licenses.text();
      if (licensesText) files.push({ relativeDest: LICENSES_FILE, contents: licensesText });
      if (STORE_BUILD) {
        keepOnlyFreeLogos(files, (path) => readFileSync(path, 'utf8'));
      }
      if (WITHOUT_LOGO) keepOnlyStoreShareLogos(files);
      if (WITHOUT_FULL_PICTURES) keepOnlyStorePictures(files, (path) => readFileSync(path, 'utf8'));
      leavePacksOut(files, PACKS_APART);
      if (HAS_PACKS_SAVED) files.push({ relativeDest: SAVED_PACKS_FILE, contents: savedPacksText(PACKS_SAVED) });
    },
  },
  vite: (env) => ({
    define: {
      'import.meta.env.OC_HANDLE_QUESTION': JSON.stringify(HANDLE_QUESTION_ON),
      'import.meta.env.OC_USAGE_SERVER': JSON.stringify(usageServer(process.env)),
      'import.meta.env.OC_FLAGS_ADDRESS': labFlagsAddress(process.env),
      'import.meta.env.OC_SUPPORT_LINKS': labSupportLinks(process.env),
      'import.meta.env.OC_EDITOR_SUBMIT': JSON.stringify(EDITOR_SUBMIT),
      'import.meta.env.OC_PICTURES_APART': JSON.stringify(HAS_PACKS_APART),
      'import.meta.env.OC_PICTURES_SAVED': JSON.stringify(HAS_PACKS_SAVED),
      'import.meta.env.OC_PICTURES_ADDRESS': labPicturesAddress(process.env),
      OC_DOWNLOADED_PACKS: JSON.stringify(factsOf(PACKS_APART)),
      OC_SHARE_LOGOS: JSON.stringify(SHARE_LOGOS_OF_BUILD),
      OC_PLACE_PICTURES: JSON.stringify(placePictureIndex(readPlacePictures(), WITHOUT_FULL_PICTURES)),
    },
    plugins: [
      ...(WITHOUT_LOGO ? [leaveOutBrandLogo()] : []),
      serveContentStyleAssetsFromExtension(EXTENSION_SCHEMES[env.browser] ?? 'chrome-extension'),
      escapeNoncharactersInScripts(),
      licenses.plugin(),
      cornerShapeInStylesheets(PILL_RADIUS_TOKENS),
    ],
    // `pnpm lab script-profile` maps CPU profile samples back to source files.
    build: { cssTarget: CSS_TARGET, ...(process.env.OC_LAB_SOURCEMAP === '1' ? { sourcemap: true } : {}) },
  }),
  webExt: { disabled: true },
});
