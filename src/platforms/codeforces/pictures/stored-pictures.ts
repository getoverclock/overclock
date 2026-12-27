import { browser } from 'wxt/browser';

import {
  onPackStatesChanged,
  type PackId,
  type PackStates,
  PICTURES_MESSAGE,
  type PicturesAnswer,
  type PicturesRequest,
  readPackStates,
} from './picture-packs';

/**
 * Page side of the downloaded pictures. A page of Codeforces cannot read the storage of the extension, so the service
 * worker sends each picture as text, and the page draws it from a `data:` address.
 */
const ATTRIBUTE = 'data-oc-picture';
/** In the site's own storage: the packs that are here. A page then draws its fallback at once and asks nobody. */
const HERE_KEY = 'oc-picture-packs';
/** The first pictures of a page are asked for at once. The ones after them, in a long list, wait until they are near. */
const ASKED_AT_ONCE = 60;
const NEAR = '300px';

interface Wanted {
  readonly pack: PackId;
  readonly file: string;
  readonly show: (address: string) => void;
}

const wanted = new WeakMap<Element, Wanted>();
/** Addresses of pictures that are decoded, by pack and file. */
const addresses = new Map<string, string>();
const loads = new Map<string, Promise<string | null>>();
let here: ReadonlySet<string> | null = null;
let nearScreen: IntersectionObserver | null = null;

const keyOf = (pack: PackId, file: string): string => `${pack}/${file}`;

type Waiting = readonly [file: string, answer: (picture: string | null) => void];
const waiting = new Map<PackId, Waiting[]>();

async function ask(pack: PackId): Promise<void> {
  const asked = waiting.get(pack) ?? [];
  waiting.delete(pack);
  const request: PicturesRequest = { type: PICTURES_MESSAGE, pack, files: asked.map(([file]) => file) };
  // No answer comes when the extension was updated under the page. The fallback then stays.
  const pictures = await browser.runtime
    .sendMessage<PicturesRequest, PicturesAnswer | undefined>(request)
    .catch(() => undefined);
  for (const [at, [, answer]] of asked.entries()) answer(pictures?.[at] ?? null);
}

/** The bytes of a picture. Everything the page wants in one step goes in one message. */
function askWithOthers(pack: PackId, file: string): Promise<string | null> {
  return new Promise((resolve) => {
    const others = waiting.get(pack);
    if (others) {
      others.push([file, resolve]);
      return;
    }
    waiting.set(pack, [[file, resolve]]);
    queueMicrotask(() => void ask(pack));
  });
}

async function loadAddress(pack: PackId, file: string): Promise<string | null> {
  const picture = await askWithOthers(pack, file);
  if (picture === null) return null;
  const address = `data:image/${file.endsWith('.avif') ? 'avif' : 'webp'};base64,${picture}`;
  const image = new Image();
  image.src = address;
  try {
    // Drawn only when decoded, or the place would be empty for a frame.
    await image.decode();
  } catch {
    return null;
  }
  addresses.set(keyOf(pack, file), address);
  return address;
}

function load(pack: PackId, file: string): Promise<string | null> {
  const key = keyOf(pack, file);
  const known = loads.get(key);
  if (known) return known;
  const loading = loadAddress(pack, file);
  loads.set(key, loading);
  void loading.then((address) => {
    if (address === null) loads.delete(key);
  });
  return loading;
}

function showIn(target: Element, { show }: Wanted, address: string): void {
  wanted.delete(target);
  target.removeAttribute(ATTRIBUTE);
  show(address);
}

async function fetchFor(target: Element, job: Wanted): Promise<void> {
  const address = await load(job.pack, job.file);
  // The same element may want another picture by now.
  if (wanted.get(target) !== job) return;
  if (address === null) {
    target.setAttribute(ATTRIBUTE, 'missing');
    return;
  }
  showIn(target, job, address);
  target.setAttribute(ATTRIBUTE, 'new');
}

function observer(): IntersectionObserver {
  nearScreen ??= new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        const job = wanted.get(target);
        if (!isIntersecting || !job) continue;
        nearScreen?.unobserve(target);
        void fetchFor(target, job);
      }
    },
    { rootMargin: NEAR },
  );
  return nearScreen;
}

function wait(target: Element, job: Wanted): void {
  const isHere = here?.has(job.pack) ?? false;
  target.setAttribute(ATTRIBUTE, isHere ? 'loading' : 'missing');
  if (!isHere) nearScreen?.unobserve(target);
  else if (loads.size < ASKED_AT_ONCE) void fetchFor(target, job);
  else observer().observe(target);
}

function follow(states: PackStates): void {
  const packs = (Object.keys(states) as PackId[]).filter((pack) => states[pack]?.shown);
  const isSame = here?.size === packs.length && packs.every((pack) => here?.has(pack));
  here = new Set(packs);
  try {
    if (packs.length > 0) localStorage.setItem(HERE_KEY, packs.join(' '));
    else localStorage.removeItem(HERE_KEY);
  } catch {
    // The site may block storage. The next page then draws its fallback first.
  }
  if (isSame) return;
  for (const target of document.querySelectorAll(`[${ATTRIBUTE}]`)) {
    const job = wanted.get(target);
    if (job) wait(target, job);
  }
}

function start(): void {
  if (here) return;
  try {
    here = new Set(localStorage.getItem(HERE_KEY)?.split(' ') ?? []);
  } catch {
    here = new Set();
  }
  onPackStatesChanged(follow);
  void readPackStates().then(follow);
}

/** The download side of `drawPicture`. */
export function drawStoredPicture(target: Element, pack: PackId, file: string, show: (address: string) => void): void {
  start();
  const job: Wanted = { pack, file, show };
  const address = addresses.get(keyOf(pack, file));
  if (address !== undefined) {
    showIn(target, job, address);
    return;
  }
  wanted.set(target, job);
  wait(target, job);
}

export function expectStoredPicture(pack: PackId, file: string): void {
  start();
  if (here?.has(pack)) void load(pack, file);
}
