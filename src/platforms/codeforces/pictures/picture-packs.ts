import { browser } from 'wxt/browser';

/**
 * Pictures that a build holds in its package, or leaves out for the person to download. The
 * switch is `PICTURE_MODES` in `tools/build/picture-packs.ts`.
 */
export type PackId = 'places' | 'logos';

/** What a build knows of a pack that is not in its package. */
export interface PackFacts {
  /** The first 16 characters of `manifestSha256`: a changed picture gives another version and another address. */
  readonly version: string;
  readonly files: number;
  readonly bytes: number;
  /** The server cannot change a picture: every file is checked against the manifest, and the manifest against this. */
  readonly manifestSha256: string;
}

/** The list of the files of a pack, the same bytes on the server and in the browser. */
export interface PackManifest {
  readonly pack: PackId;
  readonly parts: readonly PackPart[];
}

/** One download: its files, one after the other. */
export interface PackPart {
  /** Under the folder of the pack on the server. */
  readonly path: string;
  readonly files: readonly PackFile[];
}

export interface PackFile {
  readonly name: string;
  readonly bytes: number;
  readonly sha256: string;
}

/** The packs of this build that are not in its package (`wxt.config.ts`). Empty when every picture is in it. */
declare const OC_DOWNLOADED_PACKS: Partial<Record<PackId, PackFacts>>;

export const downloadedPacks = (): Partial<Record<PackId, PackFacts>> => OC_DOWNLOADED_PACKS;

/** Folder of a pack in the package, under `public/`. */
export const PACK_FOLDERS: Readonly<Record<PackId, string>> = { places: 'places/', logos: 'institutions/logos/' };

export type PackFault = 'offline' | 'server' | 'changed' | 'full' | 'removed';

export interface PackState {
  readonly status: 'loading' | 'paused' | 'failed' | 'ready';
  readonly fault?: PackFault;
  /** Bytes of the wanted version that are checked and stored, with those of the part on its way. */
  readonly received: number;
  /** The version whose pictures the pages show, also while a newer one loads. */
  readonly shown: string | null;
}

export type PackStates = Partial<Record<PackId, PackState>>;

/** In `storage.local`, written by the service worker only. */
export const PACK_STATES_KEY = 'picturePacks';
/** In `storage.local`: true once the person closed the offer on a page. */
export const OFFER_CLOSED_KEY = 'pictureOfferClosed';

export const PICTURES_MESSAGE = 'oc-pictures';
export const PACKS_MESSAGE = 'oc-picture-packs';

/** Asks for stored pictures. The answer has one entry a file, base64, or null for one that is not stored. */
export interface PicturesRequest {
  readonly type: typeof PICTURES_MESSAGE;
  readonly pack: PackId;
  readonly files: readonly string[];
}
export type PicturesAnswer = readonly (string | null)[];

/** What a press on a button of the offer asks for. */
export interface PacksRequest {
  readonly type: typeof PACKS_MESSAGE;
  readonly act: 'download' | 'pause' | 'remove';
  readonly packs: readonly PackId[];
}

export async function readPackStates(): Promise<PackStates> {
  const stored = await browser.storage.local.get<Record<string, PackStates | undefined>>(PACK_STATES_KEY);
  return stored[PACK_STATES_KEY] ?? {};
}

export function onPackStatesChanged(listener: (states: PackStates) => void): void {
  browser.storage.local.onChanged.addListener((changes) => {
    const change = changes[PACK_STATES_KEY];
    if (change) listener((change.newValue as PackStates | undefined) ?? {});
  });
}
