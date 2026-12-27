import { browser } from 'wxt/browser';

import { deletePack, downloadPack, PackError, readPictures, savePackagedPack } from './pack-store';
import { packsAddress } from './packs-address';
import {
  downloadedPacks,
  PACK_FOLDERS,
  PACK_STATES_KEY,
  type PackId,
  type PackManifest,
  PACKS_MESSAGE,
  type PacksRequest,
  type PackState,
  PICTURES_MESSAGE,
  type PicturesAnswer,
  type PicturesRequest,
  readPackStates,
} from './picture-packs';

/** Rings while a download runs: Chrome may end the worker, and the next ring goes on where it stopped. */
const RESUME_ALARM = 'oc-picture-packs';
const RESUME_MINUTES = 0.5;
/** Each step of the progress is a write that every open page hears. */
const PROGRESS_STEP_MS = 400;

const running = new Map<PackId, AbortController>();
let lastChange: Promise<unknown> = Promise.resolve();

/** One change of the stored states at a time, so two packs never write over each other. */
function change(
  packs: PackId | readonly PackId[],
  next: (state: PackState | undefined) => PackState | undefined,
): Promise<void> {
  const changed = lastChange.then(async () => {
    const states: Partial<Record<PackId, PackState>> = { ...(await readPackStates()) };
    for (const pack of [packs].flat()) {
      const state = next(states[pack]);
      if (state) states[pack] = state;
      else Reflect.deleteProperty(states, pack);
    }
    await browser.storage.local.set({ [PACK_STATES_KEY]: states });
  });
  lastChange = changed.catch(() => undefined);
  return changed;
}

/** What was received counts on, except after the last version was complete: then a newer one starts at nothing. */
const loadingState = (state: PackState | undefined): PackState => ({
  status: 'loading',
  received: state && state.status !== 'ready' ? state.received : 0,
  shown: state?.shown ?? null,
});

async function stopAlarmWhenIdle(): Promise<void> {
  if (running.size === 0) await browser.alarms.clear(RESUME_ALARM);
}

/** Downloads a pack, or goes on with it. A second press, from this tab or another, joins the first. */
async function download(pack: PackId): Promise<void> {
  const facts = downloadedPacks()[pack];
  if (!facts || running.has(pack)) return;
  const control = new AbortController();
  running.set(pack, control);
  const isCurrent = (): boolean => running.get(pack) === control;
  let told = 0;
  try {
    await browser.alarms.create(RESUME_ALARM, { periodInMinutes: RESUME_MINUTES });
    await downloadPack(pack, facts, packsAddress(), control.signal, (received) => {
      if (Date.now() - told < PROGRESS_STEP_MS) return;
      told = Date.now();
      void change(pack, (state) => (isCurrent() && state ? { ...state, received } : state));
    });
    // The last byte may come with a pause, which it wins, or with a removal, which wins.
    if (isCurrent())
      await change(pack, (state) => state && { status: 'ready', received: facts.bytes, shown: facts.version });
  } catch (error) {
    // After a pause or a removal the state is already the one the person asked for.
    if (isCurrent()) {
      const fault = error instanceof PackError ? error.fault : 'server';
      console.warn('[Overclock] a picture pack did not load', error);
      await change(pack, (state) => state && { ...state, status: 'failed', fault });
    }
  } finally {
    if (isCurrent()) running.delete(pack);
    await stopAlarmWhenIdle();
  }
}

async function stop(packs: readonly PackId[]): Promise<void> {
  for (const pack of packs) {
    running.get(pack)?.abort();
    running.delete(pack);
  }
  await stopAlarmWhenIdle();
}

/** The states change before the first download stops: the end of one is what starts the next that still says loading. */
async function pause(packs: readonly PackId[]): Promise<void> {
  await change(packs, (state) => (state?.status === 'loading' ? { ...state, status: 'paused' } : state));
  await stop(packs);
}

async function remove(packs: readonly PackId[]): Promise<void> {
  await change(packs, () => undefined);
  await stop(packs);
  await Promise.all(packs.map((pack) => deletePack(pack)));
}

function base64(bytes: Uint8Array): string {
  let text = '';
  for (let at = 0; at < bytes.length; at += 8192) text += String.fromCharCode(...bytes.subarray(at, at + 8192));
  return btoa(text);
}

async function answerPictures({ pack, files }: PicturesRequest): Promise<PicturesAnswer> {
  const shown = (await readPackStates())[pack]?.shown;
  const pictures = shown ? await readPictures(pack, shown, files) : null;
  if (shown && !pictures) {
    await change(pack, (state) =>
      state?.status === 'ready'
        ? { status: 'failed', fault: 'removed', received: 0, shown: null }
        : state && { ...state, shown: null },
    );
  }
  return files.map((_, at) => {
    const picture = pictures?.[at];
    return picture ? base64(picture) : null;
  });
}

const packsAsked = (packs: readonly PackId[]): PackId[] =>
  packs.filter((pack) => downloadedPacks()[pack] !== undefined);

async function act({ act: asked, packs }: PacksRequest): Promise<void> {
  const known = packsAsked(packs);
  if (asked !== 'download') {
    await (asked === 'pause' ? pause(known) : remove(known));
    return;
  }
  // Every pack says so before the first one starts, or a worker that ends would forget the ones that wait.
  await change(known, loadingState);
  // One after the other: the first pictures are there sooner. A pause in between also stops the ones that wait.
  for (const pack of known) if ((await readPackStates())[pack]?.status === 'loading') await download(pack);
}

async function goOn(): Promise<void> {
  const states = await readPackStates();
  const loading = (Object.keys(states) as PackId[]).filter((pack) => states[pack]?.status === 'loading');
  await act({ type: PACKS_MESSAGE, act: 'download', packs: loading });
}

/** Service worker side of a build without its pictures: downloads them after a press and gives them to the pages. */
export function startPackKeeper(): void {
  const logFailure = (error: unknown): void => {
    console.error('[Overclock] the picture packs failed', error);
  };
  browser.runtime.onMessage.addListener(
    (message: PicturesRequest | PacksRequest | null, _sender, sendResponse: (answer: unknown) => void) => {
      if (message?.type === PICTURES_MESSAGE) {
        answerPictures(message).then(sendResponse, (error: unknown) => {
          logFailure(error);
          sendResponse(message.files.map(() => null));
        });
        return true;
      }
      if (message?.type === PACKS_MESSAGE) act(message).catch(logFailure);
      return undefined;
    },
  );
  browser.alarms.onAlarm.addListener(({ name }) => {
    if (name === RESUME_ALARM) goOn().catch(logFailure);
  });
  goOn().catch(logFailure);
}

/** Saves the pictures of the package in the browser once, so that a later version without them still shows them. */
export async function savePackagedPictures(): Promise<void> {
  const packs = (await (await fetch('/picture-packs.json')).json()) as {
    readonly version: string;
    readonly manifest: PackManifest;
  }[];
  const states = await readPackStates();
  for (const { version, manifest } of packs) {
    const { pack } = manifest;
    if (states[pack]?.shown === version) continue;
    await savePackagedPack(manifest, version, `/${PACK_FOLDERS[pack]}`);
    const received = manifest.parts.flatMap(({ files }) => files).reduce((sum, { bytes }) => sum + bytes, 0);
    await change(pack, () => ({ status: 'ready', received, shown: version }));
  }
}
