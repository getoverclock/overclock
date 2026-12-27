import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type {
  PackFacts,
  PackFile,
  PackId,
  PackManifest,
  PackPart,
} from '../../src/platforms/codeforces/pictures/picture-packs.ts';
import type { PlacePictureFile } from '../../src/platforms/codeforces/ratings/place-picture-data.ts';
import { isFreeLicense } from '../institutions/logo-license.ts';
import { PLACES_FILE } from './place-pictures.ts';
import type { PublicFile } from './store-build.ts';

/**
 * Where a build has the pictures of a pack:
 * - `bundled`: in its package. No request, nothing is stored.
 * - `bundled-and-saved`: in its package, and also saved in the browser once. For the last version before `download`, so
 *   that people keep their pictures when the next version comes without them.
 * - `download`: not in its package. The person downloads them with one press.
 */
export type PictureMode = 'bundled' | 'bundled-and-saved' | 'download';
export type PictureModes = Readonly<Record<PackId, PictureMode>>;

/** THE SWITCH. Before `download`, the server has to answer with these packs and the policy has to name it. */
export const PICTURE_MODES: Readonly<Record<'store' | 'full', PictureModes>> = {
  store: { places: 'bundled', logos: 'bundled' },
  full: { places: 'bundled', logos: 'bundled' },
};

const MODES: readonly PictureMode[] = ['bundled', 'bundled-and-saved', 'download'];
export const PACK_IDS: readonly PackId[] = ['places', 'logos'];
/** The same folders as `PACK_FOLDERS` of the extension, which a build tool cannot import with its browser API. */
const FOLDERS: Readonly<Record<PackId, string>> = { places: 'places/', logos: 'institutions/logos/' };
/**
 * Files of about 1 MB, because Cloudflare Pages does not answer a request for a part of a file: a lost connection then
 * costs one of them. A picture stays in its file by its name, so another picture changes one file and not all.
 */
const PARTS: Readonly<Record<PackId, number>> = { places: 8, logos: 4 };
const PUBLIC_DIR = join(import.meta.dirname, '..', '..', 'public');

/** The host of every lab build's packs. It leads nowhere until a lab browser maps it to a server of its own run. */
export const LAB_PICTURES_HOST = 'pictures.localhost';

/** The value of `import.meta.env.OC_PICTURES_ADDRESS` as code; undefined in every build but one of the lab. */
export const labPicturesAddress = (env: NodeJS.ProcessEnv): string =>
  env.OC_LAB === '1' && env.OC_STORE !== '1' ? JSON.stringify(`http://${LAB_PICTURES_HOST}`) : 'undefined';

/** The committed modes, or for a trial the ones of `OC_PICTURES_PLACES` and `OC_PICTURES_LOGOS`. */
export function pictureModes(isStore: boolean, env: NodeJS.ProcessEnv): PictureModes {
  const mode = (pack: PackId, asked: string | undefined): PictureMode => {
    if (!asked) return PICTURE_MODES[isStore ? 'store' : 'full'][pack];
    const known = MODES.find((each) => each === asked);
    if (!known) throw new Error(`"${asked}" is no mode of the pack ${pack}: ${MODES.join(', ')}`);
    return known;
  };
  return { places: mode('places', env.OC_PICTURES_PLACES), logos: mode('logos', env.OC_PICTURES_LOGOS) };
}

interface CreditedLogo {
  readonly file: string;
  readonly license: string | null;
}

/** The files of a pack by their credits, so a file without a credit is in no pack. */
export function packFileNames(pack: PackId, onlyForStore: boolean): string[] {
  const json = (path: string): unknown => JSON.parse(readFileSync(join(PUBLIC_DIR, path), 'utf8'));
  const names =
    pack === 'places'
      ? (json(PLACES_FILE) as PlacePictureFile).pictures
          .filter(({ builds }) => !onlyForStore || builds === 'both')
          .map(({ key }) => `${key}.avif`)
      : (json('institutions/logo-attribution.json') as CreditedLogo[])
          .filter(({ license }) => !onlyForStore || isFreeLicense(license))
          .map(({ file }) => file);
  return [...new Set(names)].sort();
}

const sha256 = (bytes: Buffer | string): string => createHash('sha256').update(bytes).digest('hex');

export interface BuiltPack {
  readonly facts: PackFacts;
  readonly manifest: PackManifest;
  /** `manifest` as the server sends it. */
  readonly manifestText: string;
  /** The contents of each part by its path. */
  readonly parts: ReadonlyMap<string, Buffer>;
}

/** The same files give the same bytes on every computer, so a build and the server agree without a shared file. */
export function makePack(pack: PackId, names: readonly string[], read: (name: string) => Buffer): BuiltPack {
  const count = PARTS[pack];
  const groups = Array.from({ length: count }, (): { file: PackFile; contents: Buffer }[] => []);
  for (const name of names) {
    const contents = read(name);
    const group = Number.parseInt(sha256(name).slice(0, 8), 16) % count;
    groups[group]?.push({ file: { name, bytes: contents.length, sha256: sha256(contents) }, contents });
  }
  const parts = new Map<string, Buffer>();
  const list: PackPart[] = [];
  for (const group of groups) {
    if (group.length === 0) continue;
    const contents = Buffer.concat(group.map((each) => each.contents));
    const path = `parts/${sha256(contents).slice(0, 16)}.bin`;
    parts.set(path, contents);
    list.push({ path, files: group.map(({ file }) => file) });
  }
  const manifest: PackManifest = { pack, parts: list };
  const manifestText = JSON.stringify(manifest);
  const manifestSha256 = sha256(manifestText);
  const bytes = list.flatMap(({ files }) => files).reduce((sum, file) => sum + file.bytes, 0);
  return {
    facts: { version: manifestSha256.slice(0, 16), files: names.length, bytes, manifestSha256 },
    manifest,
    manifestText,
    parts,
  };
}

/** A pack made from `public/`. */
export const packOfCheckout = (pack: PackId, onlyForStore: boolean): BuiltPack =>
  makePack(pack, packFileNames(pack, onlyForStore), (name) => readFileSync(join(PUBLIC_DIR, FOLDERS[pack], name)));

/** The packs that `modes` put into `mode`, for the pictures of the store or of the full build. */
export function packsIn(
  mode: PictureMode,
  modes: PictureModes,
  onlyForStore: Readonly<Record<PackId, boolean>>,
): Partial<Record<PackId, BuiltPack>> {
  return Object.fromEntries(
    PACK_IDS.filter((pack) => modes[pack] === mode).map((pack) => [pack, packOfCheckout(pack, onlyForStore[pack])]),
  );
}

/** What the extension holds of the packs that it downloads. */
export const factsOf = (packs: Partial<Record<PackId, BuiltPack>>): Partial<Record<PackId, PackFacts>> =>
  Object.fromEntries(PACK_IDS.flatMap((pack) => (packs[pack] ? [[pack, packs[pack].facts]] : [])));

/**
 * Takes the pictures of `packs` out of the files of the package. The credits stay. Stops when the folder holds another
 * picture than the pack, because the person could then never get it.
 */
export function leavePacksOut(files: PublicFile[], packs: Partial<Record<PackId, BuiltPack>>): void {
  for (const pack of PACK_IDS) {
    const built = packs[pack];
    if (!built) continue;
    const folder = FOLDERS[pack];
    const isPicture = ({ relativeDest }: PublicFile): boolean =>
      relativeDest.startsWith(folder) && relativeDest !== PLACES_FILE;
    const taken = files.filter(isPicture).map(({ relativeDest }) => relativeDest.slice(folder.length));
    const inPack = new Set(built.manifest.parts.flatMap((part) => part.files.map(({ name }) => name)));
    const others = [
      ...taken.filter((name) => !inPack.has(name)),
      ...[...inPack].filter((name) => !taken.includes(name)),
    ];
    if (others.length > 0) throw new Error(`picture pack ${pack}: not the files of the build: ${others.join(', ')}`);
    files.splice(0, files.length, ...files.filter((file) => !isPicture(file)));
  }
}

/** In the package of `bundled-and-saved`: what the service worker reads to save the pictures. */
export const SAVED_PACKS_FILE = 'picture-packs.json';

export const savedPacksText = (packs: Partial<Record<PackId, BuiltPack>>): string =>
  JSON.stringify(
    PACK_IDS.flatMap((pack) => {
      const built = packs[pack];
      return built ? [{ version: built.facts.version, manifest: built.manifest }] : [];
    }),
  );

/** Text that a build holds only when it downloads pictures: the messages of the pages, and the server. */
export const PICTURE_DOWNLOAD_MARKS: Readonly<Record<string, RegExp>> = {
  'pictures.overclock.page': /pictures\.overclock\.page/,
  'oc-picture-packs': /oc-picture-packs/,
  'pictures.invalid': /pictures\.invalid/,
};
