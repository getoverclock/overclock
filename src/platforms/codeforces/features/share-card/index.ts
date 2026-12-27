import { browser } from 'wxt/browser';

import { isExtensionGone } from '@/core/features/extension-context';
import type { ShareCardRequest } from '@/platforms/codeforces/promotion/share-api';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';

import { type Answers, askForFacts, cardFacts, photoAddress } from './card-facts';
import type { CardFacts, CardPart } from './card-model';
import { profilePhoto } from './card-pictures';
import { POSTERS } from './posters';
import { isTooSmallToBlend } from './posters/drawing/photo';
import { createShareState, type ShareChoices } from './share-state';
import { openShareWindow } from './share-window';

async function readChoices(handle: string): Promise<{ choices?: ShareChoices; turnedOn?: readonly CardPart[] }> {
  const [ofBrowser, ofAccount] = [STORAGE_KEYS.shareCard, STORAGE_KEYS.shareCardTurnedOn(handle)];
  const stored = await browser.storage.local.get([ofBrowser, ofAccount]);
  return {
    choices: stored[ofBrowser] as ShareChoices | undefined,
    turnedOn: stored[ofAccount] as readonly CardPart[] | undefined,
  };
}

/**
 * Opens the share window over the page and resolves when the person closes it. The window never waits for Codeforces,
 * which is slow just when new ratings come out: it opens with what the promotion says, and the rest comes in later.
 */
export async function openShareCard({ promotion, handle }: ShareCardRequest): Promise<void> {
  let answers: Answers = { history: null, user: null };
  let show = (): void => undefined;
  const { quick } = askForFacts(handle, (answer) => {
    answers = { ...answers, ...answer };
    show();
  });
  const [stored] = await Promise.all([readChoices(handle), quick]);
  const facts = (): CardFacts => cardFacts(promotion, handle, answers.history ?? [], answers.user);
  const state = createShareState(facts(), POSTERS, {
    ...stored,
    isHistoryComing: answers.history === null,
    language: navigator.language,
    pageTone: document.documentElement.dataset.ocMode === 'dark' ? 'dark' : 'light',
  });
  const photo: { current: HTMLCanvasElement | null } = { current: null };
  const { closed, refresh, tell } = openShareWindow({
    state,
    photo,
    remember() {
      if (isExtensionGone()) return;
      void browser.storage.local.set({
        [STORAGE_KEYS.shareCard]: state.choices(),
        [STORAGE_KEYS.shareCardTurnedOn(handle)]: state.turnedOn(),
      });
    },
  });
  let photoUrl: string | null = null;
  const askForPhoto = (): void => {
    if (photoUrl) return;
    photoUrl = photoAddress(answers.user?.titlePhoto, location.href);
    if (!photoUrl) return;
    profilePhoto(photoUrl).then(
      (picture) => {
        // A photo that the person chose in the meantime stays.
        if (photo.current) return;
        photo.current = picture;
        state.photoCame('codeforces', isTooSmallToBlend(picture));
        refresh();
      },
      () => {
        // Without a place for a photo on the poster the window has no button that adds one.
        if (!photo.current && state.poster().parts.includes('photo'))
          tell('Your Codeforces photo did not load. You can add one from your computer.');
      },
    );
  };
  let isOpen = true;
  void closed.then(() => {
    isOpen = false;
  });
  show = () => {
    if (!isOpen) return;
    state.learn(facts(), answers.history === null);
    refresh();
    askForPhoto();
  };
  askForPhoto();
  return closed;
}
