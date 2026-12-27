import { browser } from 'wxt/browser';

import { el } from '@/core/dom/create-element';
import type { User } from '@/platforms/codeforces/api/types';
import type { PeoplePictures } from '@/platforms/codeforces/people/people-store';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';

const NO_PHOTO = /no-avatar|no-title/;
/** Codeforces' pages take the photos from `codeforces.com/userpic.codeforces.org/`, the API names the host itself. */
const PERSON_PHOTO = /^data:image\/|\/userpic\.codeforces\./;
const PROFILE_LINK = 'a[href*="/profile/"]';

const isPhoto = (address: string | undefined): address is string => !!address && !NO_PHOTO.test(address);

const handleOf = (link: Element): string =>
  (/\/profile\/([^/?#]+)/.exec(link.getAttribute('href') ?? '')?.[1] ?? '').toLowerCase();

/** The photo the page already shows beside `link`: the nearest one in a part of the page that names nobody else. */
export function photoBeside(link: Element, handle: string): string | null {
  const key = handle.toLowerCase();
  for (let part: Element | null = link; part && part !== document.body; part = part.parentElement) {
    if ([...part.querySelectorAll(PROFILE_LINK)].some((other) => handleOf(other) !== key)) return null;
    const photo = [...part.querySelectorAll('img')].find(({ src }) => PERSON_PHOTO.test(src) && isPhoto(src));
    if (photo) return photo.src;
  }
  return null;
}

/** The small photo of a friend that the people cache keeps. */
export async function storedPhoto(handle: string): Promise<string | null> {
  const key = STORAGE_KEYS.peoplePictures;
  const stored = (await browser.storage.local.get<Record<string, PeoplePictures | undefined>>(key))[key];
  return stored?.pictures[handle.toLowerCase()]?.data ?? null;
}

/** Shows `address` once it is loaded, unless a photo of the same or a higher `rank` shows by then. */
function showPhoto(avatar: HTMLElement, address: string, rank: number): void {
  const image = el('img', { src: address, alt: '', decoding: 'async' });
  image.addEventListener('load', () => {
    if (Number(avatar.dataset.photoRank ?? 0) >= rank) return;
    avatar.dataset.photoRank = String(rank);
    avatar.replaceChildren(image);
  });
}

/** A photo that is here already, at once. The letter stays only for a person without one. */
export function showKnownPhoto(avatar: HTMLElement, address: string): void {
  showPhoto(avatar, address, 1);
}

/** The photos of the account: the small one comes first, and the sharp one takes its place. */
export function showAccountPhotos(avatar: HTMLElement, { avatar: small, titlePhoto }: User): void {
  if (isPhoto(small)) showPhoto(avatar, small, 2);
  if (isPhoto(titlePhoto)) showPhoto(avatar, titlePhoto, 3);
}
