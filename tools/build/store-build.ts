import { SHARE_LOGO_DIR } from '../../src/platforms/codeforces/features/share-card/share-logos';
import { isFreeLicense } from '../institutions/logo-license';
import { STORE_SHARE_LOGO_FILES } from './share-logos';

/**
 * Two builds come from one source. The full build (`pnpm build`, `pnpm zip`) is what people install from GitHub in
 * developer mode: it has every institution logo and the fixed extension ID. The store build (`pnpm build:store`,
 * `pnpm zip:store`, `OC_STORE=1`) is what goes to the Chrome Web Store: it ships only logos with a free license and
 * leaves the manifest `key` out, because the store assigns its own ID.
 */
export const STORE_BUILD = process.env.OC_STORE === '1';

/**
 * Submitting from VS Code connects to a program on the person's computer, which a store review can refuse, so only the
 * full build has it (`import.meta.env.OC_EDITOR_SUBMIT`).
 */
export const EDITOR_SUBMIT = !STORE_BUILD;

/** The files of `src/entrypoints` that only the full build holds. */
const FULL_BUILD_ENTRYPOINTS: ReadonlySet<string> = new Set(['editor-request-card']);

/** Takes the entrypoints of the full build out of the list WXT found, for a store build. */
export function leaveOutFullBuildEntrypoints(found: { readonly name: string }[]): void {
  const kept = found.filter(({ name }) => !FULL_BUILD_ENTRYPOINTS.has(name));
  if (found.length - kept.length !== FULL_BUILD_ENTRYPOINTS.size) {
    throw new Error(`store build: not every one of ${[...FULL_BUILD_ENTRYPOINTS].join(', ')} was found to leave out`);
  }
  found.splice(0, found.length, ...kept);
}

/**
 * Text that submitting from VS Code puts into a build, whatever the minifier does: an event and the port of cph-ng, its
 * name, the storage key and the class of the card. The store zip may hold none of them. The full zip must hold them
 * all, or a renamed one would leave the store check with nothing to find.
 */
export const EDITOR_SUBMIT_MARKS: Readonly<Record<string, RegExp>> = {
  submitRequest: /submitRequest/,
  '27121': /(?<![\d.])27121(?!\d)/,
  'cph-ng': /cph-ng/i,
  editorSubmit: /editorSubmit/,
  'oc-from-editor': /oc-from-editor/,
};

/** A file WXT copies from `public/`, as its `build:publicAssets` hook lists it. */
export type PublicFile = { relativeDest: string; absoluteSrc: string } | { relativeDest: string; contents: string };

const LOGO_DIR = 'institutions/logos/';
const ATTRIBUTION = 'institutions/logo-attribution.json';
const INSTITUTIONS = 'institutions/institutions.json';

interface LogoAttributionEntry {
  readonly file: string;
  readonly license: string | null;
}

interface InstitutionFile {
  readonly institutions: { logo: string | null }[];
}

/** Leaves out the logos of the share window that only the GitHub package shows (docs/share-logos.md). */
export function keepOnlyStoreShareLogos(files: PublicFile[]): void {
  const kept = files.filter(
    ({ relativeDest }) => !relativeDest.startsWith(SHARE_LOGO_DIR) || STORE_SHARE_LOGO_FILES.has(relativeDest),
  );
  if (
    kept.filter(({ relativeDest }) => STORE_SHARE_LOGO_FILES.has(relativeDest)).length !== STORE_SHARE_LOGO_FILES.size
  ) {
    throw new Error(`store build: a logo of the share window is missing in public/${SHARE_LOGO_DIR}`);
  }
  files.splice(0, files.length, ...kept);
}

/**
 * Leaves out every institution logo without a free license and clears it from the institution data, so the page
 * shows the building glyph for that institution. The attribution list keeps only the logos that ship. `read`
 * returns a file's text from its source path.
 */
export function keepOnlyFreeLogos(files: PublicFile[], read: (absoluteSrc: string) => string): void {
  const text = (dest: string): string | null => {
    const file = files.find((candidate) => candidate.relativeDest === dest);
    if (!file) return null;
    return 'contents' in file ? file.contents : read(file.absoluteSrc);
  };
  const attributionText = text(ATTRIBUTION);
  const institutionsText = text(INSTITUTIONS);
  if (attributionText === null || institutionsText === null) {
    throw new Error(`store build: ${ATTRIBUTION} or ${INSTITUTIONS} is missing, so logo licenses cannot be checked`);
  }

  const attribution = JSON.parse(attributionText) as LogoAttributionEntry[];
  const freeLogos = new Set(attribution.filter((entry) => isFreeLicense(entry.license)).map((entry) => entry.file));
  const data = JSON.parse(institutionsText) as InstitutionFile;
  for (const institution of data.institutions) {
    if (institution.logo !== null && !freeLogos.has(institution.logo)) institution.logo = null;
  }

  const kept = files.filter(
    (file) => !file.relativeDest.startsWith(LOGO_DIR) || freeLogos.has(file.relativeDest.slice(LOGO_DIR.length)),
  );
  const rewritten: Record<string, string> = {
    [ATTRIBUTION]: JSON.stringify(attribution.filter((entry) => freeLogos.has(entry.file))),
    [INSTITUTIONS]: JSON.stringify(data),
  };
  files.splice(
    0,
    files.length,
    ...kept.map((file) => {
      const contents = rewritten[file.relativeDest];
      return contents === undefined ? file : { relativeDest: file.relativeDest, contents };
    }),
  );
}
