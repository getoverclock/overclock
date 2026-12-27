import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Plugin } from 'vite';

import { FIRST_HOME_MARKS, SAVED_ONLY_HOME_MARKS } from '../../src/themes/home-marks-of-build';
import { REPO_DIR } from '../lab/paths';
import type { PublicFile } from './store-build';

/** The kit file that draws the redrawn Codeforces logo in the top bar. */
export const LOGO_KIT_FILE = 'topbar-logo.css';

/**
 * What starts the picker of the store build, in place of the marks drawn from the Codeforces logo: the name alone, in
 * one ink and without a symbol, then two marks that the full build shows only to a person who has one.
 */
const STORE_FIRST_HOME_MARKS = [{ id: 'word', name: 'Plain word', colors: 'word' }, ...SAVED_ONLY_HOME_MARKS] as const;

/** The default home mark of the store build. */
export const STORE_DEFAULT_HOME_MARK = STORE_FIRST_HOME_MARKS[0].id;

/**
 * Whether a build with this environment leaves the logo out: the store build, and a lab build made with
 * `pnpm lab build <name> --store-logo`, which shows the store's top bar and share window on the lab's pages.
 */
export function leavesOutLogo(env: Readonly<Partial<Record<string, string>>>): boolean {
  return env.OC_STORE === '1' || (env.OC_LAB === '1' && env.OC_LAB_STORE_LOGO === '1');
}

/** What takes the place of each source module that holds the logo. */
const LOGO_FREE_MODULES: readonly (readonly [path: RegExp, code: string])[] = [
  [/\/features\/site-header\/brand-logo\.ts$/, 'export const brandRow = () => null;'],
  [/\/codeforces\/themes\/logo-tokens\.css$/, ''],
  [
    /\/src\/themes\/home-marks-of-build\.ts$/,
    [
      `export const DEFAULT_HOME_MARK = ${JSON.stringify(STORE_DEFAULT_HOME_MARK)};`,
      `export const FIRST_HOME_MARKS = ${JSON.stringify(STORE_FIRST_HOME_MARKS)};`,
      `export const ONE_COLOR_HOME_MARK = ${JSON.stringify(STORE_DEFAULT_HOME_MARK)};`,
      'export const SAVED_ONLY_HOME_MARKS = [];',
    ].join('\n'),
  ],
  [
    /\/codeforces\/home-marks\/default-drawing\.ts$/,
    `export { m as DEFAULT_FULL_FORM, short as DEFAULT_SHORT_FORM } from './drawings/${STORE_DEFAULT_HOME_MARK}.json';`,
  ],
];

/**
 * Leaves the redrawn Codeforces logo, its colors and its sponsor line out of the store build, whose default home mark
 * is the name alone in one ink: the Chrome Web Store may read a redrawn logo of another site as a copy.
 */
export function leaveOutBrandLogo(): Plugin {
  return {
    name: 'overclock:store-logo',
    enforce: 'pre',
    load(id) {
      const path = id.replaceAll('\\', '/').split('?', 1)[0] ?? '';
      return LOGO_FREE_MODULES.find(([module]) => module.test(path))?.[1] ?? null;
    },
  };
}

const DRAWINGS_DIR = join(REPO_DIR, 'src', 'platforms', 'codeforces', 'home-marks', 'drawings');

/** The drawings of the home marks that a build offers, as files of the package, each read when a person picks it. */
export function homeMarkFiles(withoutLogo: boolean): PublicFile[] {
  const leftOut = new Set<string>(withoutLogo ? FIRST_HOME_MARKS.map(({ id }) => id) : [STORE_DEFAULT_HOME_MARK]);
  return readdirSync(DRAWINGS_DIR)
    .filter((file) => !leftOut.has(file.replace('.json', '')))
    .map((file) => ({
      relativeDest: `home-marks/${file}`,
      contents: JSON.stringify(JSON.parse(readFileSync(join(DRAWINGS_DIR, file), 'utf8'))),
    }));
}

/** The home marks whose outlines stand in `script`. A page must pay for one drawing, so a content script holds one. */
export function homeMarksDrawnIn(script: string): string[] {
  return readdirSync(DRAWINGS_DIR).flatMap((file) => {
    const { m } = JSON.parse(readFileSync(join(DRAWINGS_DIR, file), 'utf8')) as { m: string };
    const outlines = [...m.matchAll(/ d="([^"]{40,})"/g)].map(([, outline]) => outline ?? '');
    // Two marks can share a simple letter, so only the whole word tells them apart.
    const isDrawn = outlines.length > 0 && outlines.every((outline) => script.includes(outline));
    return isDrawn ? [file.replace('.json', '')] : [];
  });
}

/**
 * Text that only the logo's markup, rules, colors, rows and sponsor line put into a build. The id `logo` alone is a word
 * that other code uses too; the drawing and the name of that mark tell.
 */
const LOGO_MARKS = new RegExp(
  [
    String.raw`oc-brand__\w+|--oc-brand-[\w-]+|--logo-bar-\d|Sponsored by|logo-sponsor|data-oc-home-mark=["']logo`,
    ...FIRST_HOME_MARKS.flatMap(({ id, name }) => (id === 'logo' ? [name] : [id, name])).map(
      (word) => `["'\`]${word}["'\`]`,
    ),
  ].join('|'),
  'g',
);

/** The parts of the logo that `text` holds, each once. */
export function logoMarksIn(text: string): string[] {
  return [...new Set(text.match(LOGO_MARKS))];
}

/** Every file of the build in `dir` that holds a part of the logo, as `<file>: <parts>`. */
export function logoLeaks(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.(?:js|css|html|json|svg)$/.test(file))
    .flatMap((file) => {
      const marks = logoMarksIn(readFileSync(join(dir, file), 'utf8'));
      return marks.length > 0 ? [`${file}: ${marks.join(', ')}`] : [];
    });
}
