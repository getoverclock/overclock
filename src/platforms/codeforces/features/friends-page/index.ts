import { flagsOnPage } from '@/core/availability/page-start';
import { settingFlag } from '@/core/availability/remote-flags';
import { el } from '@/core/dom/create-element';
import { whenElementParsed } from '@/core/dom/document-ready';
import type { ContentFeature } from '@/core/features/content-feature';
import type { CacheResult } from '@/core/storage/cache';
import { peekFriendCards } from '@/platforms/codeforces/api/queries';
import type { FriendCards } from '@/platforms/codeforces/people/friend-cards';
import { currentHandle } from '@/platforms/codeforces/session';
import { DEFAULT_SETTINGS, getSettings, onSettingsChanged, type Settings } from '@/settings/settings';

import { type ClosedGroups, FriendsList, readClosedGroups } from './friends-list';
import { readLastVisit } from './last-visit';
import type { Choices } from './toolbar';

const TABLE = '#pageContent > .datatable';
/** The parser wrote something after the table, so the table is complete. The footer comes later. */
const AFTER_TABLE = `${TABLE} ~ *, #pageContent ~ *, #footer`;
/** A grouped or sorted list waits this long for the stored cards, then draws from the page alone. */
const STORED_CARDS_WAIT_MS = 300;

const choicesOf = ({
  friendsView,
  friendsGroup,
  friendsSort,
  friendsSortReversed,
  friendsPictures,
}: Settings): Choices => ({ friendsView, friendsGroup, friendsSort, friendsSortReversed, friendsPictures });

/** The choices to start from before extension storage answers. That answer leaves out what a remote flag switched off. */
function earlyChoices(kept: Choices | undefined): Choices {
  const choices = kept ?? choicesOf(DEFAULT_SETTINGS);
  const flags = flagsOnPage();
  return {
    ...choices,
    friendsSortReversed: choices.friendsSortReversed && !flags.has(settingFlag('friendsSortReversed')),
    friendsPictures: choices.friendsPictures && !flags.has(settingFlag('friendsPictures')),
  };
}

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** What extension storage knows. Each part is there from the moment it is read. */
interface Stored {
  choices?: Choices;
  closed?: ClosedGroups;
  cards?: CacheResult<FriendCards> | null;
}

/** Draws the page in an Overclock look. The returned function gives it back to Codeforces. */
function openFriendsPage(): { readonly drawn: Promise<void>; readonly close: () => void } {
  const root = document.documentElement;
  // Hides the list until the first draw; the look and the choices are not needed for that.
  root.dataset.ocFriendsView = 'grid';
  const closings: (() => void)[] = [];
  let isClosed = false;
  /** Draws as soon as the table is complete: before the first frame with the footer, and before the site's scripts. */
  const draw = async (): Promise<void> => {
    const stored: Stored = {};
    const choicesRead = getSettings().then((settings) => {
      stored.choices = choicesOf(settings);
    });
    const closedRead = readClosedGroups().then((closed) => {
      stored.closed = closed;
    });
    // The header with the handle stands before the page content.
    await whenElementParsed('#pageContent');
    const owner = currentHandle();
    if (!owner) return;
    const cardsRead = peekFriendCards(owner).then((cards) => {
      stored.cards = cards;
    });
    const allRead = Promise.all([choicesRead, closedRead, cardsRead]);
    await whenElementParsed(AFTER_TABLE);
    const frame = document.querySelector<HTMLElement>(TABLE);
    const body = frame?.querySelector('tbody');
    const content = frame?.parentElement;
    if (isClosed || !frame || !body || !content) return;
    if (!body.querySelector('a.rated-user')) {
      const nobody = el(
        'p',
        { class: 'oc oc-friends-none' },
        'You follow no one yet. Open a profile and press its star.',
      );
      frame.before(nobody);
      frame.hidden = true;
      closings.push(() => {
        nobody.remove();
        frame.hidden = false;
      });
      return;
    }
    const last = readLastVisit();
    const expected = stored.choices ?? earlyChoices(last?.choices);
    const needsCards = expected.friendsGroup !== 'none' || expected.friendsSort !== 'site';
    if (needsCards && (!stored.choices || !stored.closed || stored.cards === undefined)) {
      // An exact height, since the hidden table is often taller than the list that takes its place.
      if (last)
        Object.assign(content.style, { boxSizing: 'border-box', height: `${String(last.height)}px`, overflow: 'clip' });
      await Promise.race([allRead, wait(STORED_CARDS_WAIT_MS)]);
      for (const name of ['box-sizing', 'height', 'overflow']) content.style.removeProperty(name);
      if (content.getAttribute('style') === '') content.removeAttribute('style');
      if (isClosed as boolean) return;
    }
    const list = new FriendsList(
      frame,
      body,
      owner,
      stored.choices ?? expected,
      stored.closed ?? {},
      stored.cards ?? null,
    );
    closings.push(() => {
      list.close();
    });
    list.open();
    closings.push(
      onSettingsChanged((changed) => {
        list.follow(choicesOf(changed));
      }),
    );
    // The person may have chosen something since the first read, so the choices are read again.
    void allRead
      .then(() => getSettings())
      .then((settings) => list.catchUp(choicesOf(settings), stored.closed ?? {}, stored.cards ?? null));
  };
  return {
    drawn: draw().finally(() => {
      if (!isClosed) root.dataset.ocFriendsDrawn = '';
    }),
    close() {
      isClosed = true;
      for (const close of closings) close();
      delete root.dataset.ocFriendsView;
      delete root.dataset.ocFriendsGroup;
      delete root.dataset.ocFriendsDrawn;
    },
  };
}

/**
 * The list of the people you follow as people: picture, handle, rating and real name in cells or rows, grouped and
 * sorted as the person likes. Only in an Overclock look; Classic keeps Codeforces' table and asks for nothing.
 */
export const friendsPage: ContentFeature = {
  name: 'friends-page',
  topFrameOnly: true,
  matches: (url) => /^\/friends\/?$/.test(url.pathname),
  async start() {
    const root = document.documentElement;
    let page: ReturnType<typeof openFriendsPage> | null = null;
    const followLook = (): void => {
      if (root.hasAttribute('data-oc-ds')) page ??= openFriendsPage();
      else {
        page?.close();
        page = null;
      }
    };
    new MutationObserver(followLook).observe(root, { attributes: true, attributeFilter: ['data-oc-ds'] });
    followLook();
    await (page as ReturnType<typeof openFriendsPage> | null)?.drawn;
  },
};
