import { PAUSE_KEY } from '@/core/availability/pause';
import { FLAGS_KEY } from '@/core/availability/remote-flags';
import { OFFER_CLOSED_KEY, PACK_STATES_KEY } from '@/platforms/codeforces/pictures/picture-packs';
import { TELEMETRY_KEY } from '@/telemetry/state';

/**
 * What each key holds and what ends it is in `stored-data.ts`; a new key needs a row there.
 *
 * The keys Overclock writes to `chrome.storage.local`, except the user themes key (`themes/user-themes.ts`) and cache
 * entries (`cache:` prefix, see `core/storage/cache.ts`), which may change freely. User data (notes, timers, drafts,
 * kept tests, unposted comments) must keep its key across versions. `backup.test.ts` fails for a key the backup neither carries nor
 * names as left out.
 */
export const STORAGE_KEYS = {
  /** What the usage counts keep, written by the service worker only (`src/telemetry/state.ts`). */
  telemetry: TELEMETRY_KEY,
  /** The pause of this browser, written by the service worker only (`src/core/availability/pause-keeper.ts`). */
  pause: PAUSE_KEY,
  /** The last good remote flags file, written by the service worker only (`src/core/availability/flags-keeper.ts`). */
  remoteFlags: FLAGS_KEY,
  /** The picture packs that are here or on their way, written by the service worker only (`pictures/pack-keeper.ts`). */
  picturePacks: PACK_STATES_KEY,
  /** True once the person closed the offer of the picture packs on a page. */
  pictureOfferClosed: OFFER_CLOSED_KEY,
  /** The chosen home mark as finished markup, so the first frame of a page draws it without a message. */
  homeMarkDrawing: 'homeMarkDrawing',
  /** Pages the user opened, for the command palette. */
  recentVisits: 'recent',
  /** The newest failed submission, for the failed-test hint. */
  lastFail: 'lastFail',
  /** Times of the submission reads of the last hour, so Overclock stays under the rate Codeforces restricts. */
  submissionReads: 'submissionReads',
  /** Submissions the live verdict pill is following. */
  liveVerdicts: 'live',
  /** Verdict sounds already played, by submission id, so only one tab plays each. */
  verdictSounds: 'verdictSounds',
  /** Contest sounds already played, by contest and moment, so only one tab plays each. */
  contestSounds: 'contestSounds',
  /** When the daily cleanup last ran, or first waited for a quiet moment, in milliseconds. */
  cleanedAt: 'cleanedAt',
  /** How often the full screen hints showed, and whether the user has used F. */
  fullScreenHints: 'fullScreenHints',
  /** True once the user has left Zen with Z or a Zen button: the way out needs no more explaining. */
  leftZen: 'leftZen',
  /** The user's fitted ability, written by the profile panel and read by every solve-chance badge. */
  ability: (handle: string) => `ability:${handle.toLowerCase()}`,
  /** Practice timer of one account on one problem; the handle is empty when signed out. */
  timer: (problemKey: string, handle: string) => `timer:${problemKey}:${handle.toLowerCase()}`,
  /** A problem the user asked to save or remove just before leaving its page, which the next page tells. */
  unsentFavourite: 'unsentFavourite',
  /** In `storage.sync`: the highest rank of one handle that was celebrated, and the last promotion to watch again. */
  rankRecord: (handle: string) => `rankRecord:${handle.toLowerCase()}`,
  /** What the person chose the last time in the share window of a new rank: the place, the shape, the poster and what is off. */
  shareCard: 'shareCard',
  /** The private parts of the share card, the real name and the place, that one account turned on. */
  shareCardTurnedOn: (handle: string) => `shareCardTurnedOn:${handle.toLowerCase()}`,
  /** Private note on one problem. */
  note: (problemKey: string) => `note:${problemKey}`,
  /** Problems whose rendered note is folded away, each with the time in milliseconds the fold ends. */
  noteFolds: 'noteFolds',
  /** When each note was last reviewed in the Notes view, by problem key. */
  noteReviews: 'noteReviews',
  /** The filter My practice opens on. */
  practiceUi: 'practiceUi',
  /** The groups of the Friends page that are closed, by what the page is grouped by. */
  closedFriendGroups: 'closedFriendGroups',
  /** Problems left open that the user skipped or plans to retry on a day, by problem key. */
  practiceChoices: 'practiceChoices',
  /** Code of the submit box, by `draftRecord` (`drafts.ts`). Versions 1 and 2 stored it by the problem key alone. */
  draft: (record: string) => `draft:${record}`,
  /** Which submission of a draft was accepted, and whose it is. The box opens empty then and offers the code. */
  acceptedDraft: (record: string) => `acceptedDraft:${record}`,
  /** Handle of the person who opened a draft of version 1 or 2 first, by problem key. */
  draftOwner: (problemKey: string) => `draftOwner:${problemKey}`,
  /** A press of Submit whose answer nobody knows, by `draftRecord` (`open-submit.ts`). */
  openSubmit: (record: string) => `openSubmit:${record}`,
  /** One comment or reply that was written and not posted, by the tab and the place, for 30 days (`kept-comments.ts`). */
  keptComment: (tab: string, id: string) => `keptComment:${tab}:${id}`,
  /** An earlier text of a comment that was not posted, for 30 days. */
  olderComment: (record: string) => `olderComment:${record}`,
  /** Tests the user kept from failed submissions, rerun before submit. */
  keptTests: (problemKey: string) => `kept:${problemKey}`,
  /** People the command palette finds by handle or name: friends, the user's organization, visited and well-known profiles. */
  people: 'people',
  /** Small pictures of the user's friends, so their palette rows draw without a request. */
  peoplePictures: 'peoplePictures',
  /** Ids of the posts home showed on the last visits and when it was last on screen, for its "Here on your last visit" line. */
  seenPosts: 'seenPosts',
  /** When home was last on screen and when the visit before that ended, for the counts of new comments. */
  homeVisit: 'homeVisit',
  /** Names and picture addresses of contest writers, so a second visit to the contest list asks Codeforces nothing. */
  writerCards: 'writerCards',
  /** Organizations with 10 or more people, for the command palette. */
  organizationIndex: 'organizationIndex',
  /** The command palette's plan of one account for one local day. */
  todayPlan: (date: Date, handle: string) =>
    `today2:${date.getFullYear().toString()}-${(date.getMonth() + 1).toString()}-${date.getDate().toString()}:${handle.toLowerCase()}`,
} as const;

/** Where versions 1 and 2 kept a timer, before it had an account. See `claimValuesWithoutHandle`. */
export const oldTimerKey = (problemKey: string): string => `timer:${problemKey}`;
