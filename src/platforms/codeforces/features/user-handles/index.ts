import { whenDocumentReady, whenElementParsed } from '@/core/dom/document-ready';
import type { ContentFeature } from '@/core/features/content-feature';
import { refreshEveryHandle, setFriendMarksOn } from '@/platforms/codeforces/components/user-handle/friend-marks';
import { followStarClicks, takeProfileStar } from '@/platforms/codeforces/components/user-handle/friend-star';
import { friendHandlesOf, friendStore } from '@/platforms/codeforces/components/user-handle/friend-store';
import { currentHandle } from '@/platforms/codeforces/session';
import { getSettings, onSettingsChanged } from '@/settings/settings';

const FRIENDS_TABLE = '#pageContent > .datatable';

/**
 * The friends the open friends page lists; null on another page. Read the moment the table is complete, because the
 * Friends page of Overclock then takes its rows out and puts them back in parts.
 */
async function friendsOfOpenPage({ pathname }: URL): Promise<readonly string[] | null> {
  if (!/^\/friends\/?$/.test(pathname)) return null;
  await whenElementParsed(`${FRIENDS_TABLE} ~ *, #pageContent ~ *, #footer`);
  return document.querySelector(FRIENDS_TABLE) && friendHandlesOf(document);
}

/** Keeps the friend list fresh and every handle's friend star in step with it and with the "Friend marks" setting. */
export const userHandles: ContentFeature = {
  name: 'user-handles',
  matches: () => true,
  async start(url) {
    const shownFriends = friendsOfOpenPage(url);
    followStarClicks(friendStore, document);
    onSettingsChanged((settings) => {
      setFriendMarksOn(settings.friendMarks);
    });
    friendStore.subscribe(() => {
      refreshEveryHandle();
    });
    window.addEventListener('storage', (event) => {
      friendStore.readOtherTab(event.key);
    });
    const [settings] = await Promise.all([getSettings(), whenDocumentReady()]);
    setFriendMarksOn(settings.friendMarks);
    const started = friendStore.start(currentHandle(), await shownFriends);
    takeProfileStar(friendStore, document);
    await started;
  },
};
