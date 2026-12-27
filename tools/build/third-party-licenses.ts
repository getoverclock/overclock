import { readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';

import type { Plugin } from 'vite';

/** The file in every build that holds the licenses of the npm packages whose code is in its scripts. */
export const LICENSES_FILE = 'THIRD-PARTY-LICENSES.txt';

const ROOT = join(import.meta.dirname, '..', '..');

/** An installed package, or one that pnpm put next to it because it needs it. */
const installed = (name: string, neededBy?: string): string => {
  const folder = join(ROOT, 'node_modules', neededBy ?? name);
  return neededBy ? join(realpathSync(folder), '..', name) : folder;
};

/** Modules that the build tools write into a script themselves, by the start of their name. */
const WRITTEN_BY_TOOLS: readonly (readonly [prefix: string, folder: string])[] = [
  ['virtual:wxt-', installed('wxt')],
  ['rolldown/', installed('rolldown', 'vite')],
  ['vite/', installed('vite')],
];

/** Packages that ship without a license file, with their license and the file that holds its text. */
const TEXT_ELSEWHERE: Readonly<Record<string, { readonly license: string; readonly file: string }>> = {
  // One repository, one license: https://github.com/wxt-dev/wxt/blob/main/LICENSE
  wxt: { license: 'MIT', file: join(installed('@wxt-dev/storage', 'wxt'), 'LICENSE') },
  // Copied into the script of @wxt-dev/storage, so it is not installed here.
  dequal: { license: 'MIT', file: join(import.meta.dirname, 'licenses', 'dequal.txt') },
};

export interface BundledPackage {
  readonly name: string;
  readonly version: string;
  readonly license: string;
  readonly text: string;
}

/** The folder of the npm package that a bundled module comes from, or null for a module of Overclock. */
export function packageFolder(moduleId: string): string | null {
  if (moduleId.startsWith('\0')) {
    const name = moduleId.slice(1);
    const tool = WRITTEN_BY_TOOLS.find(([prefix]) => name.startsWith(prefix));
    if (!tool) throw new Error(`The build holds "${name}". Name its package in WRITTEN_BY_TOOLS, for its license.`);
    return tool[1];
  }
  return /^.*\/node_modules\/(?:@[^/]+\/)?[^/]+/.exec(moduleId)?.[0] ?? null;
}

/** Packages that the publisher of `code` copied into it, as its bundler marked them. */
export function copiedPackages(code: string): { name: string; version: string }[] {
  return [...code.matchAll(/^\/\/#region (\S*)\bnode_modules\/((?:@[^/\s]+\/)?[^/\s]+)\//gm)].map(
    ([, place = '', name = '']) => ({ name, version: /@(\d[A-Za-z\d.-]*)[^/]*\/$/.exec(place)?.[1] ?? '' }),
  );
}

function licenseText(name: string, folder: string | null): string {
  const file = folder && readdirSync(folder).find((entry) => /^licen[cs]e(?:\.(?:md|txt))?$/i.test(entry));
  const path = folder && file ? join(folder, file) : TEXT_ELSEWHERE[name]?.file;
  if (!path) {
    throw new Error(
      `The build holds code of the npm package ${name}, which ships no license text. Add its text to TEXT_ELSEWHERE in tools/build/third-party-licenses.ts.`,
    );
  }
  // After its own license, Vite lists the ones of its build tools, whose code is in no script of Overclock.
  const [own = ''] = readFileSync(path, 'utf8').split(/^# Licenses of bundled dependencies$/m);
  return own.trim();
}

/** The package in `folder` and every package that was copied into its bundled `modules`. */
export function packagesIn(folder: string, modules: readonly string[]): BundledPackage[] {
  const { name, version, license } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as {
    name: string;
    version: string;
    license?: string;
  };
  return [
    { name, version, license: license ?? 'see the text', text: licenseText(name, folder) },
    ...modules
      .flatMap((path) => copiedPackages(readFileSync(path, 'utf8')))
      .map((copied) => ({
        ...copied,
        text: licenseText(copied.name, null),
        license: TEXT_ELSEWHERE[copied.name]?.license ?? 'see the text',
      })),
  ];
}

/** The text of the license file: one part for each package, in the order of their names. */
export function licensesText(packages: readonly BundledPackage[]): string {
  const parts = new Map(
    packages.map(({ name, version, license, text }) => [
      `${name}@${version}`,
      `${name} ${version}\nLicense: ${license}\n\n${text}\n`,
    ]),
  );
  const rule = `\n${'-'.repeat(80)}\n\n`;
  return [
    'The scripts of Overclock hold code of these npm packages. Each is used under its own license.\n',
    ...[...parts].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, part]) => part),
  ].join(rule);
}

/**
 * Notes the packages whose code is in the scripts of a build. `text` gives the license file for them, once every
 * script is built; it is null when nothing was built, as in the first step of the development server.
 */
export function bundledLicenses(): { plugin: () => Plugin; text: () => string | null } {
  const modules = new Map<string, Set<string>>();
  return {
    plugin: () => ({
      name: 'overclock:bundled-licenses',
      enforce: 'post',
      generateBundle(_options, bundle) {
        for (const output of Object.values(bundle)) {
          if (output.type !== 'chunk') continue;
          for (const id of Object.keys(output.modules)) {
            const path = id.replace(/\?.*$/, '');
            const folder = packageFolder(path);
            if (!folder) continue;
            const known = modules.get(folder) ?? new Set();
            if (!path.startsWith('\0')) known.add(path);
            modules.set(folder, known);
          }
        }
      },
    }),
    text: () =>
      modules.size === 0
        ? null
        : licensesText([...modules].flatMap(([folder, paths]) => packagesIn(folder, [...paths]))),
  };
}
