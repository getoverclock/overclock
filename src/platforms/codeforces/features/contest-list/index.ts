import { el } from '@/core/dom/create-element';
import { whenDocumentReady } from '@/core/dom/document-ready';
import type { ContentFeature } from '@/core/features/content-feature';
import { getRatingHistory, peekUserSummary } from '@/platforms/codeforces/api/queries';
import type { RatingChange } from '@/platforms/codeforces/api/types';
import { onContestCardsDrawn } from '@/platforms/codeforces/components/contest-card/contest-cards';
import {
  removeWriterPhotos,
  showWriterCards,
  writersOnPage,
} from '@/platforms/codeforces/components/contest-card/writers';
import { pastContests } from '@/platforms/codeforces/components/contest-grid';
import { contestsLayout, isContestListPage } from '@/platforms/codeforces/contests-layout';
import { knownOwnRating, rememberOwnRating } from '@/platforms/codeforces/own-rating';
import type { PersonCard } from '@/platforms/codeforces/people/people-store';
import { loadWriterCards } from '@/platforms/codeforces/people/writer-cards';
import { currentHandle } from '@/platforms/codeforces/session';
import { attachHoverTooltip } from '@/platforms/codeforces/ui/hover-tooltip';
import { isInVirtualRun } from '@/platforms/codeforces/virtual-contest';
import { getSettings, onSettingsChanged, type Settings } from '@/settings/settings';

import { type OwnProblems, ownProblems } from './own-problems';
import { followLetterKeys, outcome, ownLetters, type ResultSettings } from './own-result';

/** The signed-in user's own results: the rated contests, the ones taken as a virtual run, and the problems of each. */
interface OwnResults {
  readonly changes: ReadonlyMap<number, RatingChange>;
  readonly virtualRuns: ReadonlySet<number>;
  readonly problems: ReadonlyMap<number, OwnProblems>;
}

/** The registered user has the round's Enter button and no way left to register. */
const OWN_RUNNING_ROUND =
  '[data-oc-contest-actions]:not(:has(> a[href^="/contestRegistration/"])) > [data-oc-contest-act="enter-primary"]';

/** The results a cell was filled from. Rows are announced again while the user scrolls, and a letter may have the focus. */
const filledFrom = new WeakMap<Element, object>();

/**
 * Fills the "You" cell of every past contest the user has a part in: the letters of its problems, then the rating
 * change, the new rating and the rank, or "Virtual". `look` is a new object after each change of the settings.
 */
function showOwnResults({ changes, virtualRuns, problems }: OwnResults, look: { readonly by: ResultSettings }): void {
  const isInContest = isInVirtualRun() || document.querySelector(OWN_RUNNING_ROUND) !== null;
  for (const cell of document.querySelectorAll<HTMLElement>('.oc-contest-result[data-contest]')) {
    if (cell.firstChild && filledFrom.get(cell) === look) continue;
    filledFrom.set(cell, look);
    const id = Number(cell.dataset.contest);
    const own = isInContest ? undefined : problems.get(id);
    const result = (): HTMLElement[] =>
      outcome(id, changes.get(id), virtualRuns.has(id), look.by.ratingDisplay === 'hidden');
    const line = result();
    cell.replaceChildren(
      ...(own ? [ownLetters(id, own, look.by)] : []),
      ...(line.length ? [el('div', { class: 'oc-contest-outcome' }, line)] : []),
    );
    cell.dataset.lines = String(cell.childElementCount);
    // On a phone the letters fill the cell, and the result joins the line of facts.
    cell
      .closest('tr')
      ?.querySelector('.oc-contest-meta__rank')
      ?.replaceChildren(
        ...result().map((part) =>
          el('span', { class: 'oc-contest-meta__part' }, [el('span', { class: 'oc-contest-meta__dot' }, ' · '), part]),
        ),
      );
  }
}

/** What is stored of the user's submissions. Nothing is asked for: without a stored copy nothing is said. */
async function storedSubmissions(handle: string): Promise<Pick<OwnResults, 'virtualRuns' | 'problems'>> {
  const summary = (await peekUserSummary(handle))?.value;
  if (!summary) return { virtualRuns: new Set(), problems: new Map() };
  // A contest pairs with one further down the page, so every row has to be there.
  await whenDocumentReady();
  return {
    virtualRuns: new Set(summary.log.filter((entry) => entry[5] === 'V').map(([contestId]) => contestId)),
    problems: await ownProblems(summary, pastContests()).catch(() => new Map<number, OwnProblems>()),
  };
}

const whenIdle = (work: () => void): void => {
  if ('requestIdleCallback' in window) window.requestIdleCallback(work, { timeout: 1000 });
  else setTimeout(work, 200);
};

/** Fills the contest list with what the page does not hold: the user's results and the writers' names and photos. */
export const contestList: ContentFeature = {
  name: 'contest-list',
  topFrameOnly: true,
  matches: (url) => isContestListPage(url.pathname),
  start: () => {
    let drawn = false;
    let results: OwnResults | null = null;
    let look: { readonly by: ResultSettings } | null = null;
    let cards: ReadonlyMap<string, PersonCard> | null = null;

    const fillWriters = async (settings: Pick<Settings, 'writerPhotos'>): Promise<void> => {
      if (!settings.writerPhotos) return;
      await loadWriterCards(currentHandle().toLowerCase(), writersOnPage(), (loaded) => {
        cards = loaded;
        showWriterCards(loaded);
      });
    };

    const fillOwn = async (handle: string): Promise<void> => {
      const history = getRatingHistory(handle).then(
        ({ value }) => {
          rememberOwnRating(handle, value.at(-1)?.newRating ?? 0);
          return value;
        },
        () => [],
      );
      const [changes, submissions, settings] = await Promise.all([history, storedSubmissions(handle), getSettings()]);
      results = { changes: new Map(changes.map((change) => [change.contestId, change])), ...submissions };
      look = { by: settings };
      showOwnResults(results, look);
    };

    onContestCardsDrawn(() => {
      if (drawn) {
        // Rows further down are drawn while the user scrolls; what they need is here already.
        if (results && look) showOwnResults(results, look);
        if (cards) showWriterCards(cards);
        return;
      }
      const own = (): void => {
        const handle = currentHandle();
        if (handle) void fillOwn(handle).catch(() => undefined);
      };
      // Grid shows no result and no writer, so it asks only for a rating that nothing has told yet, once.
      if (contestsLayout() === 'grid') {
        if (knownOwnRating() === null && !results) own();
        return;
      }
      drawn = true;
      const list = document.querySelector<HTMLElement>('.contestList');
      if (list) {
        attachHoverTooltip(list);
        followLetterKeys(list);
      }
      // The hero waits for a rating it does not know, so that read does not wait for a quiet moment.
      if (knownOwnRating() === null) own();
      else whenIdle(own);
      whenIdle(
        () =>
          void getSettings()
            .then(fillWriters)
            .catch(() => undefined),
      );
    });
    onSettingsChanged((settings) => {
      if (!settings.writerPhotos) {
        cards = null;
        removeWriterPhotos();
      } else if (drawn) void fillWriters(settings).catch(() => undefined);
      if (!results) return;
      look = { by: settings };
      showOwnResults(results, look);
    });
  },
};
