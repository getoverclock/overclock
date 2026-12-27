import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';

import { barLoadedProperty, barStyleFile } from '../../../src/themes/bar-styles';
import { type Catalog, type CatalogSource, parseCatalog } from './catalog';
import { compileStylesheet, type ModeBranch } from './compile';
import { ROOT_ID_PREFIX, type SkinScope, type WinStrategy } from './win';

/** An element kind the skin leaves alone on purpose, with the reason. */
export interface CatalogException {
  readonly selector: string;
  readonly reason: string;
}

export interface SkinBuild {
  /** Output files by path inside the extension, such as `skin/kit.css`. */
  readonly files: ReadonlyMap<string, string>;
  readonly catalog: Catalog;
  readonly exceptions: readonly CatalogException[];
  readonly systems: readonly string[];
  /** The top bar styles that have a stylesheet, by id. */
  readonly bars: readonly string[];
  /** Every rule that differs between light and dark mode, with its reason. */
  readonly modeBranches: readonly ModeBranch[];
}

export interface SkinBuildOptions {
  readonly win?: WinStrategy;
  /** Kit files to leave out, such as `topbar-logo.css` in the store build. */
  readonly leaveOut?: readonly string[];
}

/** The custom properties the kit and each design system stylesheet set, so the page can tell what is loaded. */
const LOADED_KIT_PROPERTY = '--oc-kit-loaded';
const LOADED_SYSTEM_PROPERTY = '--oc-ds-loaded';

function cssFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith('.css'))
    .sort()
    .map((name) => join(dir, name));
}

const isShared = (file: string): boolean => basename(file).startsWith('_');

/** Reads the catalog and the exception list from a skin folder. */
export function readCatalog(skinDir: string): { catalog: Catalog; exceptions: CatalogException[] } {
  const sources: CatalogSource[] = cssFiles(join(skinDir, 'catalog')).map((file) => ({
    component: basename(file, '.css'),
    css: readFileSync(file, 'utf8'),
  }));
  const exceptionFile = join(skinDir, 'catalog', 'exceptions.json');
  const exceptions = existsSync(exceptionFile)
    ? (JSON.parse(readFileSync(exceptionFile, 'utf8')) as CatalogException[])
    : [];
  return { catalog: parseCatalog(sources), exceptions };
}

/**
 * Compiles a skin folder (`catalog/`, `kit/`, `systems/`, `bars/`) into the stylesheets the extension ships:
 * `skin/kit.css` (every component, shared by all design systems, with the default top bar style), `skin/tokens.css`
 * (only the shared tokens, for the extension popup), `skin/ds-<id>.css` (one per design system), `skin/bar-<id>.css`
 * (one per top bar style other than the default) and `skin/catalog.json` (the vocabulary as data, for the coverage
 * tools).
 */
export function compileSkin(
  skinDir: string,
  { win = ROOT_ID_PREFIX, leaveOut = [] }: SkinBuildOptions = {},
): SkinBuild {
  const { catalog, exceptions } = readCatalog(skinDir);
  const files = new Map<string, string>();

  const modeBranches: ModeBranch[] = [];
  const onModeBranch = (branch: ModeBranch): void => {
    modeBranches.push(branch);
  };
  const compile = (file: string, folder: string, scope: SkinScope, mayBranch = false): string =>
    compileStylesheet(readFileSync(file, 'utf8'), {
      catalog,
      scope,
      file: `${folder}/${basename(file)}`,
      win,
      ...(mayBranch ? { onModeBranch } : {}),
    });

  const systemFiles = cssFiles(join(skinDir, 'systems'));
  // Files that start with an underscore hold token values every design system shares; they compile into the kit.
  const shared = systemFiles.filter(isShared).map((file) => compile(file, 'systems', { kind: 'kit' }, true));
  // The extension popup draws Overclock's own components only, so it needs the shared tokens and none of the kit.
  files.set('skin/tokens.css', `${shared.join('\n')}\n`);

  const barFiles = cssFiles(join(skinDir, 'bars'));
  const kit = [
    ...shared,
    ...barFiles.filter(isShared).map((file) => compile(file, 'bars', { kind: 'kit' })),
    ...cssFiles(join(skinDir, 'kit'))
      .filter((file) => !leaveOut.includes(basename(file)))
      .map((file) => compile(file, 'kit', { kind: 'kit' })),
  ];

  const bars: string[] = [];
  for (const file of barFiles) {
    if (isShared(file)) continue;
    const id = basename(file, '.css');
    bars.push(id);
    const compiled = compile(file, 'bars', { kind: 'bar', id });
    const sheet = barStyleFile(id);
    if (sheet === null) kit.push(compiled);
    else files.set(sheet, `${compiled}\nhtml[data-oc-ds] { ${barLoadedProperty(id)}: 1; }\n`);
  }
  files.set('skin/kit.css', `${kit.join('\n')}\nhtml[data-oc-ds] { ${LOADED_KIT_PROPERTY}: 1; }\n`);

  const systems: string[] = [];
  for (const file of systemFiles) {
    if (isShared(file)) continue;
    const id = basename(file, '.css');
    systems.push(id);
    const compiled = compile(file, 'systems', { kind: 'system', id }, true);
    files.set(`skin/ds-${id}.css`, `${compiled}\nhtml[data-oc-ds="${id}"] { ${LOADED_SYSTEM_PROPERTY}: ${id}; }\n`);
  }

  const names = Object.fromEntries(
    [...catalog.values()].map((entry) => [entry.name, { component: entry.component, selectors: entry.selectors }]),
  );
  files.set('skin/catalog.json', JSON.stringify({ names, exceptions, modeBranches }, null, 1));
  return { files, catalog, exceptions, systems, bars, modeBranches };
}
