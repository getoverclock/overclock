/**
 * Says whether a store zip is safe to upload (docs/release/releasing.md): `pnpm release:verify [zip]`. Prints one JSON
 * line, or every problem in a sentence and exits 1. Without a path it takes the zip of `pnpm zip:store`.
 *
 * `pnpm release:verify --full [zip]` checks the zip of `pnpm zip`: its manifest and license files as in the store zip,
 * and the other way round that it holds everything the store check looks for of the features the store build leaves out.
 *
 * `--strict` is for a release: it also refuses a checkout with an empty address (launch-addresses.ts), and with `--full`
 * a zip without the files of github-overlay.json, which a build of the public source does not have.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual, parseArgs } from 'node:util';

import { SHARE_LOGO_DIR } from '../../src/platforms/codeforces/features/share-card/share-logos';
import { NOTICES_FILE } from '../../src/platforms/codeforces/notices-file';
import type { PackId } from '../../src/platforms/codeforces/pictures/picture-packs';
import type { PlacePictureFile } from '../../src/platforms/codeforces/ratings/place-picture-data';
import { TELEMETRY_SERVER } from '../../src/telemetry/server';
import { otherHosts } from '../build/host-scope';
import {
  type BuiltPack,
  PACK_IDS,
  packFileNames,
  packOfCheckout,
  PICTURE_DOWNLOAD_MARKS,
  type PictureModes,
  pictureModes,
  SAVED_PACKS_FILE,
} from '../build/picture-packs';
import { PLACES_DIR, PLACES_FILE, readPlacePictures } from '../build/place-pictures';
import { ALL_SHARE_LOGO_FILES, SHARE_LOGO_RESOURCES, STORE_SHARE_LOGO_FILES } from '../build/share-logos';
import { EDITOR_SUBMIT_MARKS } from '../build/store-build';
import { logoMarksIn } from '../build/store-logo';
import { LICENSES_FILE } from '../build/third-party-licenses';
import { isFreeLicense } from '../institutions/logo-license';
import { launchAddressProblem } from './launch-addresses';
import { readZip } from './read-zip';

const ROOT = join(import.meta.dirname, '..', '..');
const LOGO_DIR = 'institutions/logos/';
const SNAPSHOT_FILE = 'tools/release/manifest-snapshot.json';

/** What the last reviewed store manifest asked for, the license files that must ship, and the size budget. */
export interface ManifestSnapshot {
  readonly permissions: readonly string[];
  readonly optional_permissions: readonly string[];
  readonly host_permissions: readonly string[];
  readonly optional_host_permissions: readonly string[];
  /** By the first script file of the entry. */
  readonly content_script_matches: Readonly<Record<string, readonly string[]>>;
  /** These four as they stand in the manifest, null for one it must not have. */
  readonly content_security_policy: unknown;
  readonly externally_connectable: unknown;
  readonly commands: unknown;
  readonly web_accessible_resources: readonly WebResources[];
  readonly license_files: readonly string[];
  readonly max_zip_bytes: number;
}

interface WebResources {
  readonly matches?: readonly string[];
  readonly resources?: readonly string[];
}

interface StoreManifest {
  readonly key?: string;
  readonly version?: string;
  readonly permissions?: readonly string[];
  readonly optional_permissions?: readonly string[];
  readonly host_permissions?: readonly string[];
  readonly optional_host_permissions?: readonly string[];
  readonly content_scripts?: readonly { readonly matches?: readonly string[]; readonly js?: readonly string[] }[];
  readonly web_accessible_resources?: readonly WebResources[];
  readonly content_security_policy?: unknown;
  readonly externally_connectable?: unknown;
  readonly commands?: unknown;
}

/** What a change in each of these manifest entries can open. */
const COMPARED_WHOLE = {
  content_security_policy: 'It says which scripts the pages of Overclock may run.',
  externally_connectable: 'It says which web pages and extensions may send messages to Overclock.',
  commands: 'It says which keys Overclock takes in the whole browser.',
  web_accessible_resources: 'It says which files of Overclock a web page may read.',
} as const;

/** What the zip is compared with. */
export interface ReleaseFacts {
  readonly snapshot: ManifestSnapshot;
  readonly packageVersion: string;
  readonly tags: readonly string[];
  /** File names of the logos whose license allows the store build to ship them. */
  readonly freeLogos: ReadonlySet<string>;
  /** Paths in the package of the place pictures the store build may ship. */
  readonly storePictures: ReadonlySet<string>;
  /** The handles of `people/top-people.json`, which every build brings along. */
  readonly wellKnownHandles: readonly string[];
  /** The address that the store build sends the usage counts to. */
  readonly usageServer: string;
  readonly pictures: PictureFacts;
}

/** Where the pictures of a build have to be, as `PICTURE_MODES` in `tools/build/picture-packs.ts` says. */
export interface PictureFacts {
  readonly modes: PictureModes;
  /** Paths in the package of all pictures of a pack. */
  readonly files: Readonly<Record<PackId, readonly string[]>>;
  /** The packs that the build downloads, as this checkout makes them. */
  readonly apart: Partial<Record<PackId, Pick<BuiltPack, 'facts'>>>;
  /** The text of the public privacy policy. */
  readonly policy: string;
}

const FORBIDDEN_TEXT: readonly (readonly [pattern: RegExp, meaning: string])[] = [
  [/localhost/i, 'an address of a development machine'],
  [/127\.0\.0\.1/, 'an address of a development machine'],
  [/(?:https?|wss?):\/\/(?:\d{1,3}(?:\.\d{1,3}){3}|\[[\da-f:]+\])/i, 'a server named by its number'],
  [/[\w-]+\.workers\.dev\b/i, 'a server address with the name of a Cloudflare account'],
  [/oc-dev/, 'development code'],
  [/OC_LAB/, 'lab code'],
  [/sourceMappingURL=|"sourcesContent"/, 'a source map'],
  [/\beval\s*\(/, 'code that runs text as code, which the store refuses'],
  [/(?<![\w$])Function\s*\(/, 'code that runs text as code, which the store refuses'],
  [/\bimportScripts\b/, 'code that loads other scripts, which the store refuses'],
  ...Object.values(EDITOR_SUBMIT_MARKS).map(
    (mark) => [mark, 'a part of submitting from VS Code, which only the full build has'] as const,
  ),
];

const versionParts = (version: string): number[] => version.split('.').map(Number);

function isHigher(version: string, than: string): boolean {
  const [a, b] = [versionParts(version), versionParts(than)];
  for (let part = 0; part < Math.max(a.length, b.length); part++) {
    const difference = (a[part] ?? 0) - (b[part] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  return false;
}

/** The highest `v<version>` tag. Tags that are no version, such as `v2-idea`, do not count. */
export function newestReleaseTag(tags: readonly string[]): string | null {
  let newest: string | null = null;
  for (const tag of tags) {
    if (!/^v\d+(?:\.\d+){0,3}$/.test(tag)) continue;
    if (newest === null || isHigher(tag.slice(1), newest.slice(1))) newest = tag;
  }
  return newest;
}

function versionProblems(version: string | undefined, { packageVersion, tags }: ReleaseFacts): string[] {
  if (version === undefined || !/^\d+(?:\.\d+){0,3}$/.test(version)) {
    return [
      `The manifest version is ${version ?? 'missing'}. Chrome takes one to four numbers with dots between them.`,
    ];
  }
  const problems: string[] = [];
  if (version !== packageVersion) {
    problems.push(
      `The zip is version ${version}, but package.json says ${packageVersion}. Build it again: pnpm zip:store.`,
    );
  }
  const newest = newestReleaseTag(tags);
  if (newest !== null && !isHigher(version, newest.slice(1))) {
    problems.push(
      `Version ${version} is not higher than the newest release tag, ${newest}. The store refuses it. Raise "version" in package.json and build again.`,
    );
  }
  return problems;
}

const DISABLES_FOR_EVERYONE =
  'If Chrome has a warning for it, the update turns Overclock off for every user: Codeforces pages lose Overclock, and Chrome asks the person to accept a new permission before it runs again. Remove it, or make it an optional permission that Overclock asks for when a person needs it.';
const ASKED_AT_USE = 'Users see a question when Overclock asks for it. The store listing must explain it first.';

function listProblems(
  what: string,
  actual: readonly string[],
  expected: readonly string[],
  whenAdded: string,
): string[] {
  const list = (values: readonly string[]): string => values.join(', ');
  const added = actual.filter((value) => !expected.includes(value));
  const removed = expected.filter((value) => !actual.includes(value));
  return [
    ...(added.length > 0
      ? [`${what} has a new entry: ${list(added)}. ${whenAdded} If it was reviewed, add it to ${SNAPSHOT_FILE}.`]
      : []),
    ...(removed.length > 0
      ? [
          `${what} no longer has: ${list(removed)}. A feature that needs it stops working. If that is intended, remove it from ${SNAPSHOT_FILE}.`,
        ]
      : []),
  ];
}

function accessProblems(manifest: StoreManifest, snapshot: ManifestSnapshot): string[] {
  const problems = [
    ...listProblems('permissions', manifest.permissions ?? [], snapshot.permissions, DISABLES_FOR_EVERYONE),
    ...listProblems(
      'optional_permissions',
      manifest.optional_permissions ?? [],
      snapshot.optional_permissions,
      ASKED_AT_USE,
    ),
    ...listProblems(
      'host_permissions',
      manifest.host_permissions ?? [],
      snapshot.host_permissions,
      DISABLES_FOR_EVERYONE,
    ),
    ...listProblems(
      'optional_host_permissions',
      manifest.optional_host_permissions ?? [],
      snapshot.optional_host_permissions,
      ASKED_AT_USE,
    ),
  ];
  const matches = new Map<string, string[]>();
  for (const script of manifest.content_scripts ?? []) {
    const name = script.js?.[0] ?? '(no script file)';
    matches.set(name, [...(matches.get(name) ?? []), ...(script.matches ?? [])]);
  }
  for (const name of new Set([...matches.keys(), ...Object.keys(snapshot.content_script_matches)])) {
    problems.push(
      ...listProblems(
        `matches of the content script ${name}`,
        matches.get(name) ?? [],
        snapshot.content_script_matches[name] ?? [],
        DISABLES_FOR_EVERYONE,
      ),
    );
  }
  return problems;
}

function wholeEntryProblems(manifest: StoreManifest, snapshot: ManifestSnapshot): string[] {
  return (Object.keys(COMPARED_WHOLE) as (keyof typeof COMPARED_WHOLE)[])
    .filter((entry) => !isDeepStrictEqual(manifest[entry] ?? null, snapshot[entry]))
    .map(
      (entry) =>
        `${entry} of the manifest is ${JSON.stringify(manifest[entry] ?? null)}, not ${JSON.stringify(snapshot[entry])}. ${COMPARED_WHOLE[entry]} If the change was reviewed, write it to ${SNAPSHOT_FILE}.`,
    );
}

function textProblems(files: ReadonlyMap<string, Buffer>): string[] {
  const problems: string[] = [];
  for (const [name, contents] of files) {
    if (name.endsWith('.map')) {
      problems.push(`${name} is a source map. Source maps stay in .local/releases/, never in the zip.`);
      continue;
    }
    // One character per byte, so a file of any kind is searched and none is skipped by its extension.
    const text = contents.toString('latin1');
    for (const [pattern, meaning] of FORBIDDEN_TEXT) {
      const found = pattern.exec(text);
      if (!found) continue;
      const around = text.slice(Math.max(0, found.index - 30), found.index + found[0].length + 30);
      problems.push(
        `${name} holds "${found[0]}", ${meaning}. Remove it from the source. Around it: ${JSON.stringify(around)}`,
      );
    }
    const logo = logoMarksIn(text);
    if (logo.length > 0) {
      problems.push(
        `${name} holds parts of the redrawn Codeforces logo: ${logo.join(', ')}. Build with pnpm zip:store.`,
      );
    }
  }
  return problems;
}

/** The store build sends the usage counts to a name of Overclock, and the zip was built with that name. */
function usageServerProblems(files: ReadonlyMap<string, Buffer>, server: string): string[] {
  if (!/^https:\/\/[\w-]+\.overclock\.page$/.test(server))
    return [
      `The usage counts go to ${server || 'no address'}, not to a name of overclock.page. Correct TELEMETRY_SERVER.`,
    ];
  const isBuiltIn = [...files].some(([name, contents]) => name.endsWith('.js') && contents.includes(server));
  return isBuiltIn
    ? []
    : [`No script holds ${server}, so this zip sends no usage counts there. Build with pnpm zip:store.`];
}

/** A row of the well-known people the package brings along, as the minifier writes it: the handle and what follows. */
const personRow = (handle: string): RegExp =>
  new RegExp(`\\[\\s*(["'\`])${handle.replaceAll('.', '\\.')}\\1\\s*,([^\\]]*)\\]`, 'g');
const NAME_WITH_VALUE = /["'`]?\b(?:firstName|lastName|realName|fullName|englishName)["'`]?\s*:\s*(["'`])[^"'`]+\1/;

/**
 * The package holds people as handle and rating, never a real name (D245): a name shows only when Codeforces answers
 * it in the person's own browser. A list that is not found at all is a problem too, or this check would look at nothing.
 */
function personNameProblems(files: ReadonlyMap<string, Buffer>, wellKnownHandles: readonly string[]): string[] {
  const problems: string[] = [];
  const found = new Set<string>();
  for (const [name, contents] of files) {
    if (!/\.(?:js|json|html)$/.test(name)) continue;
    const text = contents.toString('utf8');
    const field = NAME_WITH_VALUE.exec(text);
    if (field) problems.push(`${name} holds the name of a person: ${field[0]}. Remove it from the source.`);
    for (const handle of wellKnownHandles) {
      for (const [row, , rest = ''] of text.matchAll(personRow(handle))) {
        if (/^\s*[\d.e]+\s*$/.test(rest)) found.add(handle);
        else problems.push(`${name} holds more than handle and rating of a person: ${row}. Remove the rest.`);
      }
    }
  }
  const lost = wellKnownHandles.filter((handle) => !found.has(handle));
  if (lost.length > 0)
    problems.push(
      `The scripts hold no row "handle, rating" of ${lost.slice(0, 3).join(', ')}. The list of well-known people is missing, or its form changed and this check no longer finds it. Correct personNameProblems.`,
    );
  return problems;
}

/** License files that are not in public/, with the module that writes each into the package. */
const WRITTEN_BY_BUILD: Readonly<Record<string, string>> = {
  [LICENSES_FILE]: 'tools/build/third-party-licenses.ts',
  [NOTICES_FILE]: 'tools/build/notices.ts',
  'LICENSE-ARTWORK.txt': 'tools/build/notices.ts',
  'LICENSE-lava.txt': 'tools/build/notices.ts',
  'LICENSE.txt': 'tools/build/notices.ts',
  'TRADEMARK.txt': 'tools/build/notices.ts',
};

function missingLicenseProblems(files: ReadonlyMap<string, Buffer>, snapshot: ManifestSnapshot): string[] {
  return snapshot.license_files
    .filter((name) => (files.get(name)?.length ?? 0) === 0)
    .map(
      (name) =>
        `The license file ${name} is missing or empty. Overclock may not ship the files it covers without it. ${WRITTEN_BY_BUILD[name] ? `The build writes it: see ${WRITTEN_BY_BUILD[name]}.` : 'Put it back in public/.'}`,
    );
}

function logoProblems(files: ReadonlyMap<string, Buffer>, freeLogos: ReadonlySet<string>): string[] {
  const notFree = [...files.keys()].filter(
    (name) => name.startsWith(LOGO_DIR) && !freeLogos.has(name.slice(LOGO_DIR.length)),
  );
  if (notFree.length === 0) return [];
  const shown = notFree.slice(0, 5).join(', ');
  const more = notFree.length > 5 ? ` and ${notFree.length - 5} more` : '';
  return [
    `The zip holds a logo without a free license: ${shown}${more}. Build with pnpm zip:store, which leaves such logos out.`,
  ];
}

const shareLogosIn = (files: ReadonlyMap<string, Buffer>): ReadonlySet<string> =>
  new Set([...files.keys()].filter((name) => name.startsWith(SHARE_LOGO_DIR)));
const listOf = (names: ReadonlySet<string>): string => [...names].join(', ');
/** The logo files that a script, a stylesheet or the manifest of a zip names. */
function shareLogosNamedIn(files: ReadonlyMap<string, Buffer>): ReadonlySet<string> {
  const texts = [...files]
    .filter(([name]) => /\.(?:js|css|html|json)$/.test(name))
    .map(([, contents]) => contents.toString('latin1'));
  return new Set([...ALL_SHARE_LOGO_FILES].filter((file) => texts.some((text) => text.includes(file))));
}

function shareLogoProblems(files: ReadonlyMap<string, Buffer>): string[] {
  const shipped = shareLogosIn(files);
  const refused = shipped.difference(STORE_SHARE_LOGO_FILES);
  const missing = STORE_SHARE_LOGO_FILES.difference(shipped);
  const named = shareLogosNamedIn(files).difference(STORE_SHARE_LOGO_FILES);
  return [
    ...(named.size > 0
      ? [`The code of the zip names a logo of the share window that the store build may not have: ${listOf(named)}.`]
      : []),
    ...(refused.size > 0
      ? [
          `The zip holds a logo of the share window that the store build may not have: ${listOf(refused)}. Build with pnpm zip:store, or read docs/share-logos.md.`,
        ]
      : []),
    ...(missing.size > 0 ? [`The zip lacks a logo of the share window: ${listOf(missing)}.`] : []),
  ];
}

/** Whose logos a full zip holds: those of the GitHub package, or only those of the public source. */
const isBuiltFromPublicSource = (files: ReadonlyMap<string, Buffer>): boolean =>
  shareLogosIn(files).symmetricDifference(STORE_SHARE_LOGO_FILES).size === 0;

/** The snapshot is of the store build, whose manifest has no entry for logos that it does not hold. */
const withShareLogoResources = (snapshot: ManifestSnapshot): ManifestSnapshot => ({
  ...snapshot,
  web_accessible_resources: snapshot.web_accessible_resources.map(({ matches, resources = [] }) => ({
    resources: [...resources, SHARE_LOGO_RESOURCES],
    matches,
  })),
});

function fullShareLogoProblems(files: ReadonlyMap<string, Buffer>, isGitHubPackage: boolean): string[] {
  if (!isGitHubPackage && isBuiltFromPublicSource(files)) return [];
  const shipped = shareLogosIn(files);
  const missing = ALL_SHARE_LOGO_FILES.difference(shipped);
  const unknown = shipped.difference(ALL_SHARE_LOGO_FILES);
  // The store check looks for these names, so a full build that no longer has them leaves it with nothing to find.
  const unnamed = shipped.intersection(ALL_SHARE_LOGO_FILES).difference(shareLogosNamedIn(files));
  return [
    ...(unnamed.size > 0 ? [`No code of the zip names these logos of the share window: ${listOf(unnamed)}.`] : []),
    ...(missing.size > 0
      ? [
          `The zip lacks logos of the share window: ${listOf(missing)}. The GitHub package needs all of them: pnpm release:overlay, then pnpm zip.`,
        ]
      : []),
    ...(unknown.size > 0 ? [`The zip holds a logo that share-logos.ts does not name: ${listOf(unknown)}.`] : []),
  ];
}

/** The pictures of the full build that `files` hold, and the ones without a credit in the package. */
function pictureProblems(files: ReadonlyMap<string, Buffer>, storePictures: ReadonlySet<string>): string[] {
  const pictures = [...files.keys()].filter((name) => name.startsWith(PLACES_DIR) && name !== PLACES_FILE);
  const notForStore = pictures.filter((name) => !storePictures.has(name));
  const list = files.get(PLACES_FILE);
  const credits = list?.length ? (JSON.parse(list.toString('utf8')) as PlacePictureFile).pictures : [];
  const credited = new Set(credits.map(({ key }) => `${PLACES_DIR}${key}.avif`));
  const uncredited = pictures.filter((name) => !credited.has(name));
  return [
    ...(notForStore.length > 0
      ? [`The zip holds place pictures of the full build only: ${notForStore.join(', ')}. Build with pnpm zip:store.`]
      : []),
    ...(uncredited.length > 0
      ? [`${PLACES_FILE} has no credit for ${uncredited.join(', ')}. The licences ask for one.`]
      : []),
  ];
}

/** The host of the picture packs, which the policy must name before a build asks it for anything. */
const PICTURES_HOST = 'pictures.overclock.page';

/**
 * Whether the pictures are where the switch says: all in the zip, or none of a pack and the address, the version and the
 * hash of exactly the pack of this checkout. The credits must be in the zip in both cases.
 */
export function picturePackProblems(files: ReadonlyMap<string, Buffer>, facts: PictureFacts): string[] {
  const { modes, files: pictures, apart, policy } = facts;
  const texts = [...files].filter(([name]) => name.endsWith('.js')).map(([, contents]) => contents.toString('utf8'));
  const problems: string[] = [];
  for (const pack of PACK_IDS) {
    const inZip = pictures[pack].filter((name) => files.has(name)).length;
    const wanted = modes[pack] === 'download' ? 0 : pictures[pack].length;
    if (inZip !== wanted) {
      problems.push(
        `The switch in tools/build/picture-packs.ts says that the pack ${pack} is "${modes[pack]}", but the zip holds ${inZip} of its ${pictures[pack].length} pictures. Build again.`,
      );
    }
    const sha256 = apart[pack]?.facts.manifestSha256;
    if (sha256 !== undefined && !texts.some((text) => text.includes(sha256))) {
      problems.push(
        `No script holds the hash of the pack ${pack} of this checkout, ${sha256}. A picture changed after the build. Build again, and deploy the new pack.`,
      );
    }
  }
  const downloads = PACK_IDS.some((pack) => modes[pack] === 'download');
  const marks = Object.entries(PICTURE_DOWNLOAD_MARKS).filter(([, mark]) => texts.some((text) => mark.test(text)));
  if (downloads && marks.length < Object.keys(PICTURE_DOWNLOAD_MARKS).length)
    problems.push('The build leaves pictures out but holds no code that downloads them.');
  if (downloads && !policy.includes(PICTURES_HOST)) {
    problems.push(
      `The build downloads pictures from ${PICTURES_HOST}, but docs/store/privacy-policy.html does not name it. Say there first what that server sees.`,
    );
  }
  const saves = PACK_IDS.some((pack) => modes[pack] === 'bundled-and-saved');
  const leftover = marks.filter(([name]) => name !== 'pictures.invalid' || !saves).map(([name]) => name);
  if (!downloads && leftover.length > 0)
    problems.push(
      `The build has all pictures in the zip, but it holds code that downloads them: ${leftover.join(', ')}.`,
    );
  if (saves !== files.has(SAVED_PACKS_FILE))
    problems.push(`${SAVED_PACKS_FILE} is ${saves ? 'missing' : 'in the zip'}, and the switch says otherwise.`);
  return problems;
}

/** The budget is for a zip with every picture, so a pack that is not in it takes its own bytes away from it. */
const sizeBudget = ({ snapshot, pictures }: Pick<ReleaseFacts, 'snapshot' | 'pictures'>): number =>
  PACK_IDS.reduce((budget, pack) => budget - (pictures.apart[pack]?.facts.bytes ?? 0), snapshot.max_zip_bytes);

/** Every reason not to upload `zip`, each as a sentence a person can act on. Empty when the zip is safe. */
export function storeZipProblems(zip: Buffer, facts: ReleaseFacts): string[] {
  const files = readZip(zip);
  const manifestFile = files.get('manifest.json');
  if (!manifestFile) return ['The zip has no manifest.json at its top level. Build it with pnpm zip:store.'];
  const manifest = JSON.parse(manifestFile.toString('utf8')) as StoreManifest;
  return [
    ...(manifest.key === undefined
      ? []
      : ['The manifest has a "key". That is the GitHub build. Upload the zip of pnpm zip:store.']),
    ...versionProblems(manifest.version, facts),
    ...accessProblems(manifest, facts.snapshot),
    ...wholeEntryProblems(manifest, facts.snapshot),
    ...otherHosts({ web_accessible_resources: manifest.web_accessible_resources ?? [] }).map(
      (pattern) =>
        `The manifest lets pages of ${pattern} read the files of Overclock. Overclock runs on https://codeforces.com only (D130). Remove it.`,
    ),
    ...textProblems(files),
    ...usageServerProblems(files, facts.usageServer),
    ...personNameProblems(files, facts.wellKnownHandles),
    ...missingLicenseProblems(files, facts.snapshot),
    ...logoProblems(files, facts.freeLogos),
    ...shareLogoProblems(files),
    ...pictureProblems(files, facts.storePictures),
    ...picturePackProblems(files, facts.pictures),
    ...(zip.length > sizeBudget(facts)
      ? [
          `The zip has ${zip.length} bytes, over the budget of ${sizeBudget(facts)}. Find what grew. If the growth is worth it, raise max_zip_bytes in ${SNAPSHOT_FILE}.`,
        ]
      : []),
  ];
}

/**
 * Every reason not to publish the zip of the full build. Every mark that the store check looks for must be there to be
 * found, and the manifest opens no more than the one of the store build. The GitHub package also holds every logo of the
 * share window; another full zip may be a build of the public source.
 */
export function fullZipProblems(
  zip: Buffer,
  { snapshot, pictures, wellKnownHandles }: Pick<ReleaseFacts, 'snapshot' | 'pictures' | 'wellKnownHandles'>,
  isGitHubPackage = false,
): string[] {
  const files = readZip(zip);
  const manifestFile = files.get('manifest.json');
  if (!manifestFile) return ['The zip has no manifest.json at its top level. Build it with pnpm zip.'];
  const manifest = JSON.parse(manifestFile.toString('utf8')) as StoreManifest;
  const texts = [...files]
    .filter(([name]) => /\.(?:js|css)$/.test(name))
    .map(([, contents]) => contents.toString('utf8'));
  const missingMarks = Object.entries(EDITOR_SUBMIT_MARKS)
    .filter(([, mark]) => !texts.some((text) => mark.test(text)))
    .map(
      ([name]) =>
        `No script or stylesheet of the full build holds "${name}". Submitting from VS Code is missing, or it was renamed and the store check no longer finds it. Correct EDITOR_SUBMIT_MARKS in tools/build/store-build.ts.`,
    );
  return [
    ...accessProblems(manifest, snapshot),
    ...wholeEntryProblems(manifest, shareLogosIn(files).size > 0 ? withShareLogoResources(snapshot) : snapshot),
    ...missingLicenseProblems(files, snapshot),
    ...picturePackProblems(files, pictures),
    ...personNameProblems(files, wellKnownHandles),
    ...fullShareLogoProblems(files, isGitHubPackage),
    ...missingMarks,
  ];
}

/** The facts of this checkout: its snapshot, package version, tags and logo licenses. */
export function releaseFactsOfCheckout(isStore = true): ReleaseFacts {
  const json = (path: string): unknown => JSON.parse(readFileSync(join(ROOT, path), 'utf8'));
  const logos = json('public/institutions/logo-attribution.json') as { file: string; license: string | null }[];
  const modes = pictureModes(isStore, process.env);
  const pictureFiles = (pack: PackId): string[] =>
    packFileNames(pack, isStore).map((name) => `${pack === 'places' ? PLACES_DIR : LOGO_DIR}${name}`);
  return {
    pictures: {
      modes,
      files: { places: pictureFiles('places'), logos: pictureFiles('logos') },
      apart: Object.fromEntries(
        PACK_IDS.filter((pack) => modes[pack] === 'download').map((pack) => [pack, packOfCheckout(pack, isStore)]),
      ),
      policy: readFileSync(join(ROOT, 'docs', 'store', 'privacy-policy.html'), 'utf8'),
    },
    snapshot: json(SNAPSHOT_FILE) as ManifestSnapshot,
    packageVersion: (json('package.json') as { version: string }).version,
    tags: execFileSync('git', ['-C', ROOT, 'tag', '--list', 'v*'], { encoding: 'utf8' }).split('\n').filter(Boolean),
    freeLogos: new Set(logos.filter((logo) => isFreeLicense(logo.license)).map((logo) => logo.file)),
    wellKnownHandles: (json('src/platforms/codeforces/people/top-people.json') as [handle: string][]).map(
      ([handle]) => handle,
    ),
    usageServer: TELEMETRY_SERVER,
    storePictures: new Set(
      readPlacePictures()
        .filter(({ builds }) => builds === 'both')
        .map(({ key }) => `${PLACES_DIR}${key}.avif`),
    ),
  };
}

/** Where `pnpm zip:store` puts the zip of a version. */
export const storeZipPath = (version: string): string =>
  join(ROOT, '.output', 'store', `overclock-${version}-chrome.zip`);

/** The line that names a zip exactly: compare its `sha256` before an upload. */
export function zipSummary(zip: Buffer, facts: ReleaseFacts) {
  return {
    version: facts.packageVersion,
    files: readZip(zip).size,
    bytes: zip.length,
    maxBytes: sizeBudget(facts),
    pictures: facts.pictures.modes,
    sha256: createHash('sha256').update(zip).digest('hex'),
    newestTag: newestReleaseTag(facts.tags),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { full: { type: 'boolean', default: false }, strict: { type: 'boolean', default: false } },
  });
  const isFull = values.full;
  const missingAddresses = values.strict ? launchAddressProblem() : null;
  if (missingAddresses !== null) {
    console.error(missingAddresses);
    process.exit(1);
  }
  const facts = releaseFactsOfCheckout(!isFull);
  const path =
    positionals[0] ??
    (isFull
      ? join(ROOT, '.output', `overclock-${facts.packageVersion}-chrome.zip`)
      : storeZipPath(facts.packageVersion));
  if (!existsSync(path)) {
    console.error(`There is no zip at ${path}. Build it first: pnpm ${isFull ? 'zip' : 'zip:store'}.`);
    process.exit(1);
  }
  const zip = readFileSync(path);
  const problems = isFull ? fullZipProblems(zip, facts, values.strict) : storeZipProblems(zip, facts);
  if (problems.length > 0) {
    console.error(
      `Do not ${isFull ? 'publish' : 'upload'} ${path}:\n${problems.map((problem) => `- ${problem}`).join('\n')}`,
    );
    process.exit(1);
  }
  console.log(
    JSON.stringify(
      isFull
        ? {
            files: readZip(zip).size,
            bytes: zip.length,
            pictures: facts.pictures.modes,
            marks: Object.keys(EDITOR_SUBMIT_MARKS),
            shareLogos: isBuiltFromPublicSource(readZip(zip))
              ? 'only those of the public source, so this is not the GitHub package'
              : 'all',
          }
        : zipSummary(zip, facts),
    ),
  );
}
