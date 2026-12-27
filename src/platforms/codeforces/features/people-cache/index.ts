import { sleep } from '@/core/async/sleep';
import { whenDocumentReady } from '@/core/dom/document-ready';
import type { ContentFeature } from '@/core/features/content-feature';
import { OutsideTextError } from '@/core/features/error-log';
import { cached } from '@/core/storage/cache';
import { updateStoredValue } from '@/core/storage/stored-value';
import { getUsersInfo, peekFriendCards, peekUserInfo, userInfoBatches } from '@/platforms/codeforces/api/queries';
import { friendStore } from '@/platforms/codeforces/components/user-handle/friend-store';
import { profilePath } from '@/platforms/codeforces/components/user-handle/user-handle';
import { isAnyContestRunning } from '@/platforms/codeforces/contest-clock';
import { readCodeforcesPage } from '@/platforms/codeforces/page-read';
import { loadFriendCards } from '@/platforms/codeforces/people/friend-cards';
import {
  type OrganizationMember,
  organizationOfProfile,
  parseOrganizationPage,
} from '@/platforms/codeforces/people/organization-page';
import {
  deleteBackgroundPeople,
  deletePeople,
  detailsOf,
  loadPeople,
  ORGANIZATION_INDEX_MIN_PEOPLE,
  type PeopleDocument,
  type PeoplePictures,
  type PersonCard,
  type StoredOrganizations,
  updatePeople,
  withFriendHandles,
  withLookedUp,
  withSourceMembers,
  withVisit,
} from '@/platforms/codeforces/people/people-store';
import { photoAddress } from '@/platforms/codeforces/people/photo-address';
import topPeople from '@/platforms/codeforces/people/top-people.json' with { type: 'json' };
import { loadInstitutions } from '@/platforms/codeforces/ratings/institution-data';
import { mergeOrganizations } from '@/platforms/codeforces/ratings/organizations';
import { askCodeforces } from '@/platforms/codeforces/request-pace';
import { currentHandle } from '@/platforms/codeforces/session';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import { getSettings, onSettingsChanged, type Settings } from '@/settings/settings';

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;
/** The page that just opened makes its own requests first. */
const START_AFTER_MS = 3000;
/** The largest single organization has 12 pages; every spelling of one organization together stays under this. */
const MAX_ORGANIZATION_PAGES = 30;
const PICTURE_SIZE = 64;

/** A contest started or the user switched the search off; the refresh goes on later from where it stopped. */
class RefreshStopped extends Error {}

/** The palette finds friends and visited people as it is; everybody else of this cache comes with people search. */
const wantsPeople = ({ palette }: Settings): boolean => palette;
const wantsPeopleSearch = ({ palette, peopleSearch }: Settings): boolean => palette && peopleSearch;

const mayRead = async (wanted: (settings: Settings) => boolean): Promise<boolean> =>
  wanted(await getSettings()) && !(await isAnyContestRunning());

/** How every request of a refresh is asked: in turn with the other background requests, and only while it may. */
const inTurnWhile = (wanted: (settings: Settings) => boolean) =>
  ({
    askedBy: 'background',
    beforeSend: async () => {
      if (!(await mayRead(wanted))) throw new RefreshStopped();
    },
  }) as const;

/** Markup only the page itself has, by the page a refresh reads. */
const PROFILE_MARKER = 'class="userbox';
const ORGANIZATION_MARKER = 'name="organizationId"';
/** After this many pictures in a row that fail, the rest wait for the next daily refresh. */
const PICTURE_FAILURES_IN_A_ROW = 3;
const PICTURES_PER_SAVE = 10;

/**
 * Cards of `handles` from batched `user.info` requests; a handle Codeforces no longer knows is left out. Rejects when
 * it knows none of them, so a broken answer never empties the cache.
 */
async function cardsOf(handles: readonly string[]): Promise<PersonCard[]> {
  const cards: PersonCard[] = [];
  for (const batch of userInfoBatches(handles)) {
    const users = await getUsersInfo(batch, undefined, inTurnWhile(wantsPeopleSearch));
    const readAt = Date.now();
    cards.push(...users.map((user) => detailsOf(user, readAt)));
  }
  if (handles.length > 0 && cards.length === 0) throw new Error('user.info knew none of the handles');
  return cards;
}

const keyOfFriends = (): string => friendStore.handles.toSorted().join(';');

/** Makes the friends of the people cache those of the friend list, with no request. */
async function takeFriendList(owner: string): Promise<void> {
  if (!friendStore.known || friendStore.ownerHandle !== owner) return;
  const friendsKey = keyOfFriends();
  if ((await loadPeople(owner)).friendsKey === friendsKey) return;
  const handles = friendStore.writtenHandles;
  await updatePeople(owner, (doc) => ({ ...withFriendHandles(doc, handles), friendsKey }));
}

/** The avatar downscaled to a 64 px WebP data URL, about 1 to 2 KB. */
async function smallPicture(avatar: string): Promise<string> {
  const url = photoAddress(avatar, location.href);
  if (!url) throw new Error('no photo');
  const picture = await askCodeforces(
    url,
    { ...inTurnWhile(wantsPeopleSearch), credentials: 'omit', part: 'picture' },
    async (response) => {
      if (response.status !== 200) throw new OutsideTextError(`${url} answered ${String(response.status)}`);
      return response.blob();
    },
  );
  const bitmap = await createImageBitmap(picture);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = new OffscreenCanvas(PICTURE_SIZE, PICTURE_SIZE);
  canvas
    .getContext('2d')
    ?.drawImage(
      bitmap,
      (bitmap.width - side) / 2,
      (bitmap.height - side) / 2,
      side,
      side,
      0,
      0,
      PICTURE_SIZE,
      PICTURE_SIZE,
    );
  const blob = await canvas.convertToBlob({ type: 'image/webp', quality: 0.8 });
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(reader.result as string);
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error('picture not read'));
    };
    reader.readAsDataURL(blob);
  });
}

/**
 * The details of every friend, once a day with one request for about 450 friends. The Friends page and this refresh
 * share one answer: whichever asked in the last day asked for both.
 */
async function refreshFriends(owner: string, doc: PeopleDocument, now: number): Promise<void> {
  if (!friendsDue(doc, now)) return;
  const handles = friendStore.writtenHandles;
  const kept = await peekFriendCards(owner);
  const isFresh = kept !== null && now - kept.at < DAY_MS;
  const found =
    isFresh || handles.length === 0
      ? (kept?.value ?? {})
      : await loadFriendCards(owner, handles, inTurnWhile(wantsPeople));
  const readAt = isFresh ? kept.at : now;
  const cards = handles.flatMap((handle): PersonCard[] => {
    const card = found[handle.toLowerCase()];
    if (!card) return [];
    const { name, rating, picture } = card;
    return [{ handle, name, rating, ...(picture ? { avatar: picture } : {}), readAt }];
  });
  await updatePeople(owner, (latest) => ({
    ...withLookedUp(withFriendHandles(latest, friendStore.writtenHandles), cards),
    friendsAt: now,
    friendsKey: keyOfFriends(),
  }));
}

/**
 * Reads the pictures of new friends and changed pictures. All pictures are one stored value, so ten new ones go in
 * together; a page that closes loses 30 seconds of work at most.
 */
async function refreshFriendPictures(owner: string): Promise<void> {
  const doc = await loadPeople(owner);
  if (!picturesDue(doc)) return;
  const friends = Object.values(doc.people).filter((person) => person.sources.includes('friend') && person.avatar);
  const savePictures = (added: PeoplePictures['pictures']): Promise<PeoplePictures> =>
    updateStoredValue<PeoplePictures>(STORAGE_KEYS.peoplePictures, (stored) => {
      const before = { ...(stored?.owner === owner ? stored.pictures : {}), ...added };
      const pictures: Record<string, { from: string; data: string }> = {};
      for (const { handle, avatar } of friends) {
        const kept = before[handle.toLowerCase()];
        if (kept && kept.from === avatar) pictures[handle.toLowerCase()] = kept;
      }
      return { owner, pictures };
    });
  const { pictures: kept } = await savePictures({});
  let failures = 0;
  let unsaved: Record<string, { from: string; data: string }> = {};
  const saveUnsaved = async (): Promise<void> => {
    const added = unsaved;
    unsaved = {};
    if (Object.keys(added).length > 0) await savePictures(added);
  };
  for (const { handle, avatar = '' } of friends) {
    if (kept[handle.toLowerCase()]) continue;
    if (failures >= PICTURE_FAILURES_IN_A_ROW) break;
    try {
      unsaved[handle.toLowerCase()] = { from: avatar, data: await smallPicture(avatar) };
      failures = 0;
      if (Object.keys(unsaved).length >= PICTURES_PER_SAVE) await saveUnsaved();
    } catch (error) {
      if (error instanceof RefreshStopped) {
        await saveUnsaved();
        throw error;
      }
      // A picture that fails to load leaves the monogram in its row until the next daily refresh.
      failures++;
    }
  }
  await saveUnsaved();
  await updatePeople(owner, (latest) => ({ ...latest, picturesAt: doc.friendsAt }));
}

/**
 * `load`, kept for a day so an interrupted refresh goes on from there. Rejects when the reload of an older copy fails:
 * the cache would serve that copy, and the refresh would go on to ask for every other page.
 */
async function keptForDay<T>(key: string, load: () => Promise<T>): Promise<T> {
  const { value, stale } = await cached(key, DAY_MS, load);
  if (stale) throw new OutsideTextError(`${key} was not read again`);
  return value;
}

/** The part of the first organization page a refresh needs again when it goes on after an interruption. */
interface OrganizationStart {
  readonly pageCount: number;
  readonly members: readonly OrganizationMember[];
  /** Every spelling of the organization, with its number of people. */
  readonly spellings: readonly { readonly value: string; readonly count: number }[];
}

async function readOrganizationStart(id: string): Promise<OrganizationStart> {
  const { organizations: options, pageCount, members } = parseOrganizationPage(await readOrganizationPage(id, 1));
  const organizations = mergeOrganizations(options, await loadInstitutions());
  await updateStoredValue<StoredOrganizations>(STORAGE_KEYS.organizationIndex, () => ({
    at: Date.now(),
    organizations: organizations
      .filter((entry) => entry.count >= ORGANIZATION_INDEX_MIN_PEOPLE)
      .flatMap((entry) => entry.variants.map((variant) => [variant.value, variant.name, variant.count] as const)),
  }));
  const own = organizations.find((entry) => entry.variants.some((variant) => variant.value === id));
  const spellings = own?.variants.map(({ value, count }) => ({ value, count })) ?? [{ value: id, count: 0 }];
  return { pageCount, members, spellings };
}

const readOrganizationPage = (id: string, page: number): Promise<string> =>
  readCodeforcesPage(
    `/ratings/organization/${id}${page > 1 ? `/page/${String(page)}` : ''}`,
    ORGANIZATION_MARKER,
    inTurnWhile(wantsPeopleSearch),
  );

/**
 * Reads every person of the user's organization under each of its spellings, which the Ratings page groups as one
 * organization, and keeps the organizations of 10 or more people for the palette's organization search. The pages are
 * cached for a day: a refresh that a page change interrupts goes on from there, and reads no page twice.
 */
async function refreshOrganization(owner: string, doc: PeopleDocument, now: number, url: URL): Promise<void> {
  if (now - doc.organizationAt < WEEK_MS) return;
  const onOwnProfile = decodeURIComponent(url.pathname).toLowerCase() === decodeURIComponent(profilePath(owner));
  const userBox = onOwnProfile ? document.querySelector('.userbox') : null;
  const id = userBox
    ? organizationOfProfile(userBox.outerHTML)
    : await keptForDay(`peopleOrganization:${owner}`, async () =>
        organizationOfProfile(
          await readCodeforcesPage(profilePath(owner), PROFILE_MARKER, inTurnWhile(wantsPeopleSearch)),
        ),
      );
  if (!id) {
    await updatePeople(owner, (latest) => ({
      ...withSourceMembers(latest, 'organization', []),
      organizationId: 0,
      organizationAt: now,
    }));
    return;
  }
  const first = await keptForDay(`peoplePage:${id}:1`, () => readOrganizationStart(id));
  const members = new Map(first.members.map((member) => [member.handle.toLowerCase(), member]));
  let pagesRead = 1;
  for (const spelling of first.spellings) {
    const pageCount = spelling.value === id ? first.pageCount : Math.ceil(spelling.count / 200);
    for (let page = spelling.value === id ? 2 : 1; page <= pageCount && pagesRead < MAX_ORGANIZATION_PAGES; page++) {
      pagesRead++;
      const pageMembers = await keptForDay(
        `peoplePage:${spelling.value}:${String(page)}`,
        async () => parseOrganizationPage(await readOrganizationPage(spelling.value, page)).members,
      );
      for (const member of pageMembers) members.set(member.handle.toLowerCase(), member);
    }
  }
  const cards = new Map(
    [...members.values()].map((member): [string, PersonCard] => [
      member.handle.toLowerCase(),
      { handle: member.handle, name: doc.people[member.handle.toLowerCase()]?.name ?? '', rating: member.rating },
    ]),
  );
  for (const card of await cardsOf([...members.values()].map((member) => member.handle))) {
    cards.set(card.handle.toLowerCase(), card);
  }
  await updatePeople(owner, (latest) => ({
    ...withSourceMembers(latest, 'organization', [...cards.values()]),
    organizationId: Number(id),
    organizationAt: now,
  }));
}

async function refreshTopPeople(owner: string, doc: PeopleDocument, now: number): Promise<void> {
  if (now - doc.topAt < WEEK_MS) return;
  const top = await cardsOf(topPeople.map(([handle]) => String(handle)));
  await updatePeople(owner, (latest) => ({ ...withSourceMembers(latest, 'top', top), topAt: now }));
}

const friendsDue = (doc: PeopleDocument, now: number): boolean => friendStore.known && now - doc.friendsAt >= DAY_MS;

const picturesDue = (doc: PeopleDocument): boolean => (doc.picturesAt ?? 0) < doc.friendsAt;

const peopleSearchDue = (doc: PeopleDocument, now: number): boolean =>
  picturesDue(doc) || now - doc.organizationAt >= WEEK_MS || now - doc.topAt >= WEEK_MS;

async function refreshDue(doc: PeopleDocument, now: number): Promise<boolean> {
  const settings = await getSettings();
  return wantsPeople(settings) && (friendsDue(doc, now) || (wantsPeopleSearch(settings) && peopleSearchDue(doc, now)));
}

async function runRefresh(owner: string, url: URL): Promise<void> {
  const now = Date.now();
  // Another tab may have finished a refresh since this page read the cache.
  const doc = await updatePeople(owner, (latest) => latest);
  if (!(await refreshDue(doc, now)) || !(await mayRead(wantsPeople))) return;
  await sleep(START_AFTER_MS);
  // A step that fails (Codeforces down, a bot check) waits a day before it tries again, instead of every page view.
  const retryTomorrow =
    (change: Partial<PeopleDocument>) =>
    async (error: unknown): Promise<void> => {
      if (error instanceof RefreshStopped) throw error;
      await updatePeople(owner, (latest) => ({ ...latest, ...change }));
    };
  await refreshFriends(owner, doc, now).catch(retryTomorrow({ friendsAt: now }));
  if (!wantsPeopleSearch(await getSettings())) return;
  await refreshOrganization(owner, doc, now, url).catch(retryTomorrow({ organizationAt: now - WEEK_MS + DAY_MS }));
  await refreshTopPeople(owner, doc, now).catch(retryTomorrow({ topAt: now - WEEK_MS + DAY_MS }));
  await refreshFriendPictures(owner);
}

/**
 * The friends at most daily. With people search on, also their pictures, and the organization and the well-known users
 * at most weekly.
 */
export async function refreshPeople(owner: string, url: URL): Promise<void> {
  if (!owner || !(await refreshDue(await loadPeople(owner), Date.now()))) return;
  // One tab refreshes at a time. The lock ends with its page, so the next page goes on at once.
  const locks = (navigator as { locks?: LockManager | null }).locks;
  if (!locks) return runRefresh(owner, url);
  await locks.request('overclock-people-refresh', { ifAvailable: true }, (lock) =>
    lock ? runRefresh(owner, url) : undefined,
  );
}

/** A profile the user opened, with no request: the `user.info` answer of the last day when there is one, else the user box. */
async function recordProfileVisit(owner: string): Promise<void> {
  const link = document.querySelector<HTMLAnchorElement>('.main-info a.rated-user');
  const handle = link?.textContent.trim();
  if (!handle) return;
  const info = await peekUserInfo(handle);
  const at = Date.now();
  let card: PersonCard;
  if (info?.value && at - info.at < DAY_MS) card = detailsOf(info.value, info.at);
  else {
    const nameLine = document.querySelector('.main-info > div:last-of-type > div');
    const lead = nameLine?.firstChild;
    const name =
      lead?.nodeType === Node.TEXT_NODE && !nameLine?.querySelector('a[href^="/ratings/organization/"]')
        ? (lead.textContent ?? '').replace(/,\s*$/, '').trim()
        : '';
    const photo = document.querySelector<HTMLImageElement>('.title-photo img')?.src;
    const known = (await loadPeople(owner)).people[handle.toLowerCase()];
    card = {
      handle,
      name,
      rating: Number(document.querySelector('.info li span[class^="user-"]')?.textContent.trim()) || 0,
      // The small picture an answer named before is the better one for a row.
      ...(photo && !photo.includes('no-title') ? { avatar: known?.avatar ?? photo } : {}),
      readAt: at,
    };
  }
  await updatePeople(owner, (doc) => withVisit(doc, card, at));
}

/** Saves the profile the page shows, then refreshes what is due, once the page is idle. */
async function fillPeople(url: URL): Promise<void> {
  await whenDocumentReady();
  await new Promise((resolve) => {
    if ('requestIdleCallback' in window) window.requestIdleCallback(resolve, { timeout: 5000 });
    else setTimeout(resolve, 1000);
  });
  const owner = currentHandle().toLowerCase();
  if (!owner) return;
  if (/^\/profile\/[^/]+\/?$/.test(url.pathname)) await recordProfileVisit(owner);
  await takeFriendList(owner);
  await refreshPeople(owner, url).catch(() => undefined);
}

/**
 * Keeps the people the command palette finds: friends and visited profiles, and with people search on also the user's
 * organization and well-known profiles.
 */
export const peopleCache: ContentFeature = {
  name: 'people-cache',
  topFrameOnly: true,
  matches: () => true,
  start: async (url) => {
    let settings = await getSettings();
    onSettingsChanged((changed) => {
      const before = settings;
      settings = changed;
      if (!wantsPeople(settings)) void deletePeople();
      else if (!wantsPeopleSearch(settings) && wantsPeopleSearch(before))
        void deleteBackgroundPeople(currentHandle().toLowerCase());
      else if (!wantsPeople(before) || (wantsPeopleSearch(settings) && !wantsPeopleSearch(before)))
        void fillPeople(url);
    });
    friendStore.subscribe(() => {
      const owner = currentHandle().toLowerCase();
      if (!wantsPeople(settings) || !owner) return;
      void takeFriendList(owner)
        .then(() => refreshPeople(owner, url))
        .catch(() => undefined);
    });
    if (wantsPeople(settings)) await fillPeople(url);
  },
};
