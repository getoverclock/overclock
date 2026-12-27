import { browser } from 'wxt/browser';

import { featureFlag } from '@/core/availability/remote-flags';
import { el } from '@/core/dom/create-element';
import { createLivePreview } from '@/core/dom/live-preview';
import { byUser } from '@/core/dom/user-gesture';
import { markdownToPlainText } from '@/core/format/markdown-text';
import { playSound } from '@/core/sound/sound-player';
import { onStorageChanged } from '@/core/storage/storage-changes';
import { isStoredAbility } from '@/platforms/codeforces/analytics/skill-model';
import {
  getContestInfo,
  getProblemset,
  peekContestInfo,
  peekProblemset,
  peekRatingHistory,
  peekUserSummary,
} from '@/platforms/codeforces/api/queries';
import { friendStore } from '@/platforms/codeforces/components/user-handle/friend-store';
import { isSentBy, type LiveState } from '@/platforms/codeforces/live-submissions';
import { notesAmong, noteStorageKeys } from '@/platforms/codeforces/notes/saved-notes';
import { knownOwnRating } from '@/platforms/codeforces/own-rating';
import { emitPageEvent } from '@/platforms/codeforces/page-events';
import { answerFromShorterText, type LiveHandle, lookupHandles } from '@/platforms/codeforces/people/handle-lookup';
import { readPeopleDetails } from '@/platforms/codeforces/people/people-details';
import { forgetLoadedPeople, type PersonCard } from '@/platforms/codeforces/people/people-store';
import { isVisitOf, type RecentVisit } from '@/platforms/codeforces/recent-visits';
import { currentHandle } from '@/platforms/codeforces/session';
import { hasAccountChanged, onAccountChanged, showAccountNotice } from '@/platforms/codeforces/signed-in-account';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import { isGymContest } from '@/platforms/codeforces/submission-summary';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';
import { showMessageToast } from '@/platforms/codeforces/ui/toast-stack';
import {
  DEFAULT_SETTINGS,
  getSavedSettings,
  getSettings,
  saveSettings,
  type Settings,
  switchedOffParts,
} from '@/settings/settings';
import { count } from '@/telemetry/count';
import { previewTheme } from '@/themes/theme-controller';

import { searchPreparations } from './close-matches';
import { commands } from './commands';
import { loadUpcomingContests, msToNewWords, pickNextContest, startsIn, type UpcomingContest } from './next-contest';
import { pageActions } from './page-actions';
import { editorialHref, stepProblem } from './page-navigation';
import { createKindBar, footHints, gearButton, type KindBar, tryRow } from './palette-bar';
import type { LateList, LiveAnswer, PaletteData, ResultContext } from './palette-data';
import { type CloseLayer, openLayer } from './palette-layer';
import { type PaletteItem, renderItems } from './palette-list';
import { type PageContext, parseFilters } from './palette-query';
import { buildItems } from './palette-results';
import {
  indexLateDetails,
  loadKnownPeople,
  loadOrganizations,
  ownWordOf,
  withDetails,
  withOrganizations,
} from './people-rows';
import type { AskedQuestion } from './reveal-question';
import { parseScope, scopedQuery } from './search-kinds';
import { initialThemeRow, themeQuery } from './theme-picker';
import { buildTodayPlan, type TodayPlan, type TodayPlanEntry } from './today-plan';
import { typeIntoPalette } from './type-into-palette';
import { upsolveQueue } from './upsolve-queue';

/** The command palette dialog of one page. */
export interface CommandPalette {
  readonly isOpen: () => boolean;
  readonly toggle: () => void;
  /** Opens the palette, or puts `initial` into the open one. Resolves once everything it reads is read. */
  readonly show: (initial?: string) => Promise<void>;
  /** Loads upcoming contests and returns the next one for the user, or null when loading fails. */
  readonly nextContest: () => Promise<UpcomingContest | null>;
}

const LIST_ID = 'oc-palette-list';
/** The list shows about 9 rows. The rest of up to 200 is drawn once the user scrolls or moves there, not for every key. */
const FIRST_ROWS = 14;
const MORE_ROWS = 40;
/** How near the end of the drawn rows, in pixels, a scroll draws more. */
const NEAR_END_PX = 400;
/** Codeforces' own search box asks its handle autocomplete after 200 ms without typing. */
const LIVE_LOOKUP_IDLE_MS = 200;
/** The people rows ask for missing names, ratings and pictures this long after the last key. */
const DETAILS_IDLE_MS = 250;
/** The handle search is still on its way: its people go into the same request when it answers within this time. */
const DETAILS_WAIT_FOR_LIVE_MS = 2500;
/** After a request that failed, its people are asked for again no sooner than this. */
const DETAILS_RETRY_MS = 60_000;
/** A hidden tab paints no frame, so the wait for one ends after this long. */
const LONGEST_FRAME_WAIT_MS = 100;

const SEARCH_ICON = ['M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z', 'm20 20-4-4'];

/** A text that lists one thing: "organizations: iit", "problem layout: ", "theme nord". */
const isListText = (text: string): boolean => text.includes(':') || themeQuery(text) !== null;

/** Resolves after the browser has painted the changes made so far. */
/** Runs each step in idle time of its own, so a key never waits for more than one of them. */
function prepareWhenIdle([step, ...rest]: readonly (() => void)[]): void {
  if (!step) return;
  window.requestIdleCallback(() => {
    step();
    prepareWhenIdle(rest);
  });
}

function afterNextPaint(): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, LONGEST_FRAME_WAIT_MS);
    requestAnimationFrame(() => {
      clearTimeout(timer);
      setTimeout(resolve, 0);
    });
  });
}

/** Creates the palette for `page`. Nothing is shown until {@link CommandPalette.show}. */
export function createCommandPalette(page: PageContext): CommandPalette {
  let open = false;
  let root: HTMLDialogElement | null = null;
  let input: HTMLInputElement | null = null;
  let closeLayer: CloseLayer | null = null;
  let list: HTMLElement | null = null;
  let foot: HTMLElement | null = null;
  let kindBar: KindBar | null = null;
  /** The texts that opened the list on screen, newest last. Esc goes back to them before it closes. */
  let textsBefore: string[] = [];
  let items: PaletteItem[] = [];
  let active = 0;
  let drawnRows = FIRST_ROWS;
  let redraw = 0;
  /** The user moved the selection, so rows that arrive late keep it where it is. */
  let selectionIsChosen = false;
  /** Everything this browser has stored is in `data`. Until then the rows of a text are not complete. */
  let storageIsRead = false;
  /** Enter was pressed before {@link storageIsRead}: it opens the first row of the complete list. */
  let waitingEnter: KeyboardEvent | null = null;
  let question: AskedQuestion | null = null;
  /** What the commands change. `data.settings` is what the page works with: a virtual contest can hide more. */
  let saved: Settings = DEFAULT_SETTINGS;
  let showAll = '';
  /** The actions and commands, built for the first key that needs them and kept until something they show changes. */
  let actionRows: readonly PaletteItem[] | null = null;
  let commandRows: readonly PaletteItem[] | null = null;
  let tickTimer = 0;
  let opener: HTMLElement | null = null;
  const livePreview = createLivePreview();
  let previewFrame = 0;
  let peopleLoad: Promise<void> | null = null;
  /** The people cache changed since it was read, here or in another tab. */
  let peopleAreOld = false;
  let lastKeyAt = 0;
  let detailsTimer = 0;
  let detailsAbort: AbortController | null = null;
  /** When each person was asked for on this page, by lower-case handle, so no request repeats another. */
  const detailsAskedAt = new Map<string, number>();
  /** The upcoming contests were asked for on this page. */
  let hasUpcoming = false;
  /** Answers of Codeforces' handle search for this page, by lower-case text; null while one is on its way. */
  const liveAnswers = new Map<string, readonly LiveHandle[] | null>();
  /** The text the handle search did not answer. The next key asks again. */
  let liveFailed = '';
  let liveAsked = '';
  let liveWanted = '';
  let liveTimer = 0;
  let liveAbort: AbortController | null = null;
  const data: PaletteData = {
    settings: DEFAULT_SETTINGS,
    problems: null,
    contests: null,
    upcoming: null,
    submissions: 'reading',
    solved: new Set(),
    tried: new Set(),
    upsolve: [],
    touched: new Set(),
    rating: 0,
    savedRead: false,
    ownRating: null,
    ability: null,
    lastFail: null,
    todayEntries: null,
    recent: [],
    notes: [],
    problemsByContest: null,
    people: null,
  };

  function cancelLiveLookup(): void {
    clearTimeout(liveTimer);
    liveAbort?.abort();
    if (liveAnswers.get(liveAsked) === null) liveAnswers.delete(liveAsked);
    liveAsked = '';
  }

  function liveHandles(asked: string): LiveAnswer {
    const text = asked.toLowerCase();
    liveWanted = text;
    if (liveFailed === text) return 'failed';
    const answer = liveAnswers.get(text) ?? answerFromShorterText(liveAnswers, text);
    if (answer) return answer;
    if (liveAnswers.has(text)) return null;
    cancelLiveLookup();
    liveAsked = text;
    liveAnswers.set(text, null);
    liveTimer = window.setTimeout(() => {
      const abort = new AbortController();
      liveAbort = abort;
      void lookupHandles(text, abort.signal)
        .catch(() => null)
        .then((found) => {
          if (abort.signal.aborted) return;
          if (found) liveAnswers.set(text, found);
          else {
            // A failed search is no answer: kept as an empty one, it would say "nobody" for every longer text too.
            liveAnswers.delete(text);
            liveFailed = text;
          }
          liveAsked = '';
          if (open && liveWanted === text) update();
        });
    }, LIVE_LOOKUP_IDLE_MS);
    return null;
  }

  function dropDetailsRequest(): void {
    clearTimeout(detailsTimer);
    detailsAbort?.abort();
    detailsAbort = null;
  }

  function askForDetailsWhenIdle(): void {
    clearTimeout(detailsTimer);
    detailsTimer = window.setTimeout(askForDetails, Math.max(0, lastKeyAt + DETAILS_IDLE_MS - Date.now()));
  }

  /** One request for everybody on screen who lacks details. The rows are there already and wait for nothing. */
  function askForDetails(): void {
    const now = Date.now();
    const handles = items
      .slice(0, drawnRows)
      .filter((item) => item.needsDetails)
      .map((item) => item.title)
      .filter((handle) => now - (detailsAskedAt.get(handle.toLowerCase()) ?? 0) >= DETAILS_RETRY_MS);
    const liveWait = lastKeyAt + DETAILS_IDLE_MS + DETAILS_WAIT_FOR_LIVE_MS - now;
    if (liveAsked && liveWait > 0) {
      detailsTimer = window.setTimeout(askForDetails, liveWait);
      return;
    }
    if (!open || handles.length === 0) return;
    for (const handle of handles) detailsAskedAt.set(handle.toLowerCase(), now);
    const abort = new AbortController();
    detailsAbort = abort;
    readPeopleDetails(currentHandle().toLowerCase(), handles, abort.signal, showDetails).catch(() => {
      if (abort.signal.aborted) for (const handle of handles) detailsAskedAt.delete(handle.toLowerCase());
    });
  }

  /** Puts the details into the rows they were asked for. No row comes, goes or moves. */
  function showDetails(cards: readonly PersonCard[]): void {
    const byHandle = new Map(cards.map((card) => [card.handle.toLowerCase(), card]));
    for (const [key, card] of byHandle) data.people?.details.set(key, card);
    if (!open) return;
    items = items.map((item) => {
      const card = item.needsDetails ? byHandle.get(item.title.toLowerCase()) : undefined;
      return card ? withDetails(item, card, data.people) : item;
    });
    paint();
  }

  async function nextContest(): Promise<UpcomingContest | null> {
    try {
      data.upcoming = await loadUpcomingContests();
      markLoad('upcoming', false);
    } catch {
      markLoad('upcoming', true);
      return null;
    }
    data.ownRating = await ownRating();
    return pickNextContest(data.upcoming, data.ownRating);
  }

  async function ownRating(): Promise<number | null> {
    const known = knownOwnRating();
    const handle = currentHandle();
    if (known !== null || !handle) return known;
    const history = (await peekRatingHistory(handle))?.value;
    return history ? (history.at(-1)?.newRating ?? 0) : null;
  }

  const isOpen = (): boolean => open;

  function forgetRows(): void {
    actionRows = null;
    commandRows = null;
  }

  function markLoad(list: LateList, hasFailed: boolean): void {
    const failed = new Set(data.failed);
    if (hasFailed) failed.add(list);
    else failed.delete(list);
    data.failed = failed;
  }

  /**
   * `take` puts a list that came from Codeforces into `data`. Under a typed text the rows on screen stay where they are:
   * the row that said "Loading" offers the list, and the next key takes it. A search with nothing to choose takes it now.
   */
  function takeLateList(list: LateList, take: () => void): void {
    markLoad(list, false);
    if (open && input?.value.trim() && items.some((item) => !item.info && !item.isFallback)) {
      const lists = new Map(data.arrived?.lists).set(list, take);
      data.arrived = {
        lists,
        show: () => {
          update(true);
        },
      };
    } else take();
    showLoadState();
  }

  function takeArrivedLists(): void {
    if (!data.arrived) return;
    for (const take of data.arrived.lists.values()) take();
    delete data.arrived;
    forgetRows();
  }

  function showLoadState(): void {
    forgetRows();
    if (open) update();
  }

  function updateIfOpen(): void {
    forgetRows();
    // Up to 6 reads end close together after an open; one redraw a frame shows them all.
    if (!open || redraw) return;
    redraw = requestAnimationFrame(redrawNow);
  }

  function redrawNow(): void {
    cancelAnimationFrame(redraw);
    redraw = 0;
    if (!open) return;
    // Rows that came late never move what the user already walks through. The next key shows them.
    const selected = items[active];
    if (selectionIsChosen && input?.value.trim() && selected && !selected.info) return;
    update();
  }

  /** The small entries: recent pages, notes, the last failed run, today's plan, the ability and the rating. */
  async function readSaved(): Promise<void> {
    const handle = currentHandle();
    const planKey = STORAGE_KEYS.todayPlan(new Date(), handle);
    const namedKeys = [
      ...(handle ? [STORAGE_KEYS.ability(handle), planKey] : []),
      STORAGE_KEYS.liveVerdicts,
      STORAGE_KEYS.recentVisits,
    ];
    // Chrome before 130 cannot list keys, so it reads the whole area to find the notes.
    const noteKeys = await noteStorageKeys();
    const [local, history] = await Promise.all([
      browser.storage.local.get<Record<string, unknown>>(noteKeys ? [...namedKeys, ...noteKeys] : null),
      handle ? peekRatingHistory(handle) : null,
    ]);
    data.rating = history?.value.at(-1)?.newRating ?? 0;
    if (handle) {
      const ability: unknown = local[STORAGE_KEYS.ability(handle)];
      data.ability = isStoredAbility(ability) ? ability : null;
    }
    data.lastFail = null;
    if (page.kind === 'problem') {
      const key = `${page.cid}${page.idx}`;
      const live = local[STORAGE_KEYS.liveVerdicts] as LiveState | undefined;
      data.lastFail =
        Object.values(live?.subs ?? {})
          .filter((x) => isSentBy(x, handle) && x.key === key && x.doneAt && x.verdict && x.verdict !== 'OK')
          .filter((x) => (x.roundEndsAt ?? 0) <= Date.now())
          .sort((a, b) => b.t - a.t)[0] ?? null;
    }
    data.todayEntries = (local[planKey] as TodayPlanEntry[] | undefined) ?? null;
    data.recent = ((local[STORAGE_KEYS.recentVisits] as RecentVisit[] | undefined) ?? []).filter(
      (r) => isVisitOf(r, handle) && r.href !== location.pathname,
    );
    data.notes = notesAmong(local).map((note) => ({ ...note, text: markdownToPlainText(note.text) }));
    data.savedRead = true;
    updateIfOpen();
  }

  /** Reads the submissions a page of Codeforces loaded lately. It never asks Codeforces for them. */
  async function readSubmissions(): Promise<void> {
    const handle = currentHandle();
    const summary = handle ? (await peekUserSummary(handle))?.value : undefined;
    const progress = summary?.problems ?? [];
    data.solved = new Set(progress.filter((p) => p.solvedAt).map((p) => p.key));
    data.tried = new Set(progress.map((p) => p.key));
    data.upsolve = upsolveQueue(progress, data.settings);
    data.touched = new Set(progress.map((p) => p.contestId));
    data.submissions = summary ? 'ready' : 'none';
    updateIfOpen();
  }

  async function readProblems(): Promise<void> {
    if (data.problems) return;
    data.problems = (await peekProblemset())?.value ?? null;
    if (!data.problems) {
      getProblemset()
        .then((result) => {
          takeLateList('problems', () => {
            data.problems = result.value;
          });
        })
        .catch(() => {
          markLoad('problems', true);
          showLoadState();
        });
    }
    updateIfOpen();
  }

  async function readContests(): Promise<void> {
    if (data.contests) return;
    data.contests = (await peekContestInfo())?.value ?? null;
    if (!data.contests) {
      getContestInfo()
        .then((result) => {
          takeLateList('contests', () => {
            data.contests = result.value;
          });
        })
        .catch(() => {
          markLoad('contests', true);
          showLoadState();
        });
    }
    updateIfOpen();
  }

  /** Reads the people once, and again after they changed. The people read before stay in the search until then. */
  function readPeople(): void {
    if (peopleAreOld) {
      peopleAreOld = false;
      peopleLoad = null;
      forgetLoadedPeople();
    }
    if (peopleLoad) return;
    const organizations = afterNextPaint().then(loadOrganizations);
    const load = loadKnownPeople(currentHandle().toLowerCase())
      .then(async (people) => {
        if (peopleLoad !== load) return;
        const known = data.people;
        for (const [handle, card] of known?.details ?? []) people.details.set(handle, card);
        data.people = known ? withOrganizations(people, known.organizations) : people;
        updateIfOpen();
        const index = await organizations;
        if (peopleLoad !== load) return;
        data.people = withOrganizations(data.people, index);
        commandRows = null;
        updateIfOpen();
      })
      .catch(() => undefined);
    peopleLoad = load;
  }

  friendStore.subscribe(() => {
    peopleLoad = null;
    if (open) readPeople();
  });
  // The next open reads the change. An open list keeps its rows where they are.
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && STORAGE_KEYS.people in changes) peopleAreOld = true;
  });

  /** The rows are complete, so an Enter that came too early opens the first of them. */
  function finishStorageRead(): void {
    if (redraw) redrawNow();
    storageIsRead = true;
    const enter = waitingEnter;
    waitingEnter = null;
    if (open && enter) go(items[active], enter.metaKey || enter.ctrlKey, enter);
  }

  /** Fills `data` behind the open dialog: what the empty palette shows first, the megabytes after the first paint. */
  async function readAll(): Promise<void> {
    const saved = readSaved();
    await afterNextPaint();
    readPeople();
    // Codeforces allows one API call every 2 s, so without a cache the problem list is asked for first.
    const lists = readProblems()
      .then(readContests)
      .then(() => {
        if (hasUpcoming) return;
        hasUpcoming = true;
        markLoad('upcoming', false);
        void nextContest().then(() => {
          hasUpcoming = data.upcoming !== null;
          if (open && input && !input.value.trim()) update();
        });
      });
    try {
      await Promise.all([saved, readSubmissions(), lists, peopleLoad]);
    } finally {
      finishStorageRead();
    }
    if ('requestIdleCallback' in window) prepareWhenIdle(searchPreparations(data));
  }

  // A page that loads the submissions while the palette is open (a problem page after a submit) fills the rows at once.
  const readWhenSubmissionsArrive = (changes: Record<string, unknown>, area: string): void => {
    const handle = currentHandle().toLowerCase();
    if (area !== 'local' || !handle || data.submissions !== 'none') return;
    if (Object.keys(changes).some((key) => key.toLowerCase().endsWith(`:${handle}`))) void readSubmissions();
  };
  let stopWaitingForSubmissions: (() => void) | null = null;

  function todayPlan(): TodayPlan | null {
    if (!data.ability || !data.problems) return null;
    const plan = buildTodayPlan({
      ability: data.ability,
      problems: data.problems,
      savedEntries: data.todayEntries,
      upsolve: data.upsolve.filter((p) => p.contestId !== undefined && !isGymContest(p.contestId)),
      solved: data.solved,
      tried: data.tried,
      hideTags: data.settings.hideTags,
      date: new Date(),
    });
    if (plan.isNew) {
      const entries = plan.rows.map((r): TodayPlanEntry => [r.problem.key, r.why]);
      data.todayEntries = entries;
      void browser.storage.local.set({ [STORAGE_KEYS.todayPlan(new Date(), currentHandle())]: entries });
    }
    return plan;
  }

  function resultContext(): ResultContext {
    const handle = currentHandle();
    return {
      data,
      handle,
      question,
      showAll,
      showAllResults: (query) => {
        showAll = query;
        update();
        list?.querySelector('.is-active')?.scrollIntoView({ block: 'nearest' });
      },
      pageActions: () =>
        (actionRows ??= pageActions({
          page,
          lastFail: data.lastFail,
          switchedOff: switchedOffParts(),
          editorialHref: page.kind === 'problem' ? editorialHref() : null,
          stepProblem: (direction) => {
            if (page.kind === 'problem') void stepProblem(page, direction);
          },
        })),
      todayPlan,
      commands: () =>
        (commandRows ??= commands({
          settings: saved,
          switchedOff: switchedOffParts(),
          ratingsHeld: saved.ratingDisplay !== data.settings.ratingDisplay,
          handle,
          ownWord: ownWordOf(data.people, handle),
          rating: data.rating,
          problems: data.problems,
          solved: data.solved,
          openThemes: (filter) => {
            if (!input) return;
            input.value = `theme ${filter}`;
            active = 0;
            update(true);
          },
        })),
      liveHandles,
      turnOnPeopleSearch: () => {
        void saveSettings({ peopleSearch: true }).then(() => {
          peopleLoad = null;
          showMessageToast('People search is on. Names fill in soon.');
        });
      },
      chooseTheme: (next, message) => {
        data.settings = { ...data.settings, ...next };
        saved = { ...saved, ...next };
        forgetRows();
        void saveSettings(next).then(() => {
          previewTheme(null);
          playSound('theme-changed');
          showMessageToast(message);
        });
      },
    };
  }

  /** Rebuilds the rows. `fresh` is true after the query changed, so a theme list can start on the current theme. */
  function update(fresh = false): void {
    if (!input) return;
    const query = input.value.trim();
    if (fresh) {
      takeArrivedLists();
      lastKeyAt = Date.now();
      dropDetailsRequest();
      if (data.people) indexLateDetails(data.people);
      drawnRows = FIRST_ROWS;
      if (list) list.scrollTop = 0;
    }
    liveWanted = '';
    const selected = fresh ? undefined : items[active];
    items = buildItems(query, resultContext());
    // What storage holds belongs to the first list, so its rows take the selection. An answer of the network does not.
    const isShown = storageIsRead && query && !selected?.isFallback;
    if (selected && (selectionIsChosen || isShown)) {
      const kept = items.findIndex((item) =>
        // The title of a switch names its state, which the choice just changed.
        selected.setting && !selected.isOption
          ? item.setting === selected.setting && item.name === selected.name && !item.isOption
          : item.kind === selected.kind && item.title === selected.title && item.href === selected.href,
      );
      if (kept >= 0) active = kept;
    } else if (!fresh) active = 0;
    if (!liveWanted) cancelLiveLookup();
    askForDetailsWhenIdle();
    const themeFilter = themeQuery(query);
    const startsOnCurrentTheme = fresh && themeFilter !== null;
    if (startsOnCurrentTheme) active = initialThemeRow(items, themeFilter, data.settings.theme);
    const startsOnCurrentChoice = fresh && query.endsWith(':') && items.some(({ isChoice }) => isChoice);
    if (startsOnCurrentChoice)
      active = Math.max(
        0,
        items.findIndex(({ kept }) => kept),
      );
    kindBar?.update(query, items);
    paint();
    // In the frame that draws the rows: at once it would lay the page out twice for one key.
    if ((startsOnCurrentTheme || startsOnCurrentChoice) && active > 0)
      requestAnimationFrame(() => list?.querySelector('.is-active')?.scrollIntoView({ block: 'center' }));
  }

  function paint(): void {
    if (!list || !input) return;
    if (!items.length) {
      previewSelected();
      input.removeAttribute('aria-activedescendant');
      const isLoading = !data.problems || !data.savedRead;
      list.replaceChildren(
        el(
          'div',
          { class: 'oc-palette__empty' },
          isLoading ? 'Loading the problem list…' : 'No match. Try fewer letters, or > for commands.',
        ),
      );
      return;
    }
    if (items[active]?.info) {
      const firstSelectable = items.findIndex((x) => !x.info);
      active = firstSelectable < 0 ? 0 : firstSelectable;
    }
    drawnRows = Math.max(drawnRows, active + FIRST_ROWS);
    list.replaceChildren(
      ...renderItems({
        items,
        limit: drawnRows,
        active,
        settings: data.settings,
        typed: typedWords(),
        onHover: (index) => {
          selectionIsChosen = true;
          if (active !== index) select(index);
        },
        onChoose: (item, newTab) => {
          go(item, newTab);
        },
        onShowAll: openList,
      }),
    );
    if (!input.value.trim()) list.prepend(tryRow(textsToTry(), openList));
    tickWhenWordsChange();
    showSelection();
  }

  /** Nothing runs while no drawn countdown says something new. */
  function tickWhenWordsChange(): void {
    clearTimeout(tickTimer);
    const nodes = [...(list?.querySelectorAll<HTMLElement>('[data-start]') ?? [])];
    const waits = nodes.flatMap(({ dataset }) => msToNewWords(Number(dataset.start)) ?? []);
    if (!waits.length) return;
    tickTimer = window.setTimeout(
      () => {
        for (const node of nodes) node.textContent = startsIn(Number(node.dataset.start));
        tickWhenWordsChange();
      },
      Math.min(...waits),
    );
  }

  /** The letters to mark in the titles of a search; commands and lists mark nothing. */
  function typedWords(): string {
    const query = input?.value.trim() ?? '';
    const scope = parseScope(query);
    return scope ? scope.text : /[:>?]/.test(query) ? '' : query;
  }

  function textsToTry(): string[] {
    return [
      'iit bombay',
      data.settings.ratingDisplay === 'shown' ? 'dp 1600' : 'dp',
      'theme',
      '4A',
      'dark mode',
      ...(data.notes.length ? ['my notes'] : ['shortcuts']),
    ];
  }

  function showSelection(): void {
    const item = items[active];
    if (!item || item.info) input?.removeAttribute('aria-activedescendant');
    else input?.setAttribute('aria-activedescendant', `oc-palette-item-${String(active)}`);
    foot?.replaceChildren(...footHints(item, textsBefore.length > 0));
    previewSelected();
  }

  /**
   * Shows the look of the selected row after the frame that marks the row. A new look styles the whole page again, so
   * a held arrow key passes the looks it does not stop at.
   */
  function previewSelected(): void {
    cancelAnimationFrame(previewFrame);
    previewFrame = requestAnimationFrame(() => {
      previewFrame = requestAnimationFrame(showPreview);
    });
  }

  function showPreview(): void {
    cancelAnimationFrame(previewFrame);
    if (open) livePreview.select(items[active]?.preview ?? null);
  }

  /** Moves the selection to a row that is drawn already, without drawing the list again. */
  function select(index: number): void {
    const before = list?.querySelector('.oc-palette__item.is-active');
    const next = list?.querySelector(`#oc-palette-item-${String(index)}`);
    active = index;
    if (!before || !next || items[index]?.themeId) {
      paint();
      return;
    }
    before.classList.remove('is-active');
    before.setAttribute('aria-selected', 'false');
    next.classList.add('is-active');
    next.setAttribute('aria-selected', 'true');
    showSelection();
  }

  /** Puts `text` into the field as a step that Esc takes back. */
  function openList(text: string): void {
    if (!input) return;
    const before = input.value;
    typeIntoPalette(text);
    if (before !== text) textsBefore.push(before);
    input.focus();
    showSelection();
  }

  /** The list, the search of one kind or the theme list closes, and the text that opened it is back. */
  function stepBack(): boolean {
    const text = textsBefore.pop();
    if (text === undefined) return false;
    const rest = textsBefore;
    typeIntoPalette(text);
    textsBefore = rest;
    showSelection();
    return true;
  }

  /** Turns a switch over in its row, so several can be changed in one visit. */
  function turnOver({ turnedOver }: PaletteItem): void {
    if (!turnedOver) return;
    playSound('item-chosen');
    count('palette.pick');
    count('settings.change');
    selectionIsChosen = true;
    void saveSettings(turnedOver)
      .then(() => Promise.all([getSettings(), getSavedSettings()]))
      .then(([settings, savedSettings]) => {
        data.settings = settings;
        saved = savedSettings;
        forgetRows();
        if (open) update();
      });
  }

  function move(direction: number): void {
    const n = items.length;
    if (!n) return;
    selectionIsChosen = true;
    let j = active;
    for (let k = 0; k < n; k++) {
      j = (j + direction + n) % n;
      if (!items[j]?.info) break;
    }
    const audition = items[j]?.audition;
    if (audition) audition();
    else playSound('selection-moved');
    select(j);
    list?.querySelector('.is-active')?.scrollIntoView({ block: 'nearest' });
  }

  function go(item: PaletteItem | undefined, newTab: boolean, event?: KeyboardEvent): void {
    if (!item || item.info) return;
    if (item.asks && item.run) {
      question = { ...item.asks, run: item.run };
      active = 0;
      update(true);
      return;
    }
    if (item.isOn !== undefined && item.of) {
      turnOver(item);
      return;
    }
    if (item.preview) {
      livePreview.select(item.preview);
      livePreview.commit();
      if (item.themeId) count('theme.change');
    }
    playSound('item-chosen');
    count('palette.pick');
    if (parseFilters(input?.value ?? '').any) count('palette.filter_query');
    if (item.stay) {
      const before = input?.value ?? '';
      const rest = textsBefore;
      item.run?.();
      if (input && input.value !== before) {
        textsBefore = [...rest, before];
        showSelection();
      }
      return;
    }
    close(false);
    if (item.run) {
      item.run();
      return;
    }
    const href =
      event?.shiftKey && item.shiftHref ? item.shiftHref : event?.altKey && item.altHref ? item.altHref : item.href;
    if (!href) return;
    if (newTab) window.open(href, '_blank');
    else location.href = href;
  }

  /** Closes the palette; `dismissed` is false after a choice, which plays its own sound. */
  function close(dismissed = true): void {
    if (open && dismissed) playSound('palette-closed');
    open = false;
    question = null;
    cancelLiveLookup();
    dropDetailsRequest();
    cancelAnimationFrame(previewFrame);
    livePreview.end();
    clearTimeout(tickTimer);
    const closing = root;
    root = null;
    if (closing) {
      const exitMs = Math.max(
        0,
        ...getComputedStyle(closing)
          .transitionDuration.split(',')
          .map((d) => (parseFloat(d) || 0) * 1000),
      );
      closeLayer?.();
      closeLayer = null;
      setTimeout(() => {
        closing.remove();
      }, exitMs + 50);
    }
    if (opener?.isConnected) opener.focus({ preventScroll: true });
    opener = null;
    stopWaitingForSubmissions?.();
    stopWaitingForSubmissions = null;
  }

  function onFieldKey(event: KeyboardEvent): void {
    // The key belongs to an input method: its Enter only accepts a word.
    // eslint-disable-next-line @typescript-eslint/no-deprecated -- some input methods mark their last key by the code only
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      // Codeforces closes its own popup on the same key, and with it a question that is half written.
      event.stopPropagation();
      if (!stepBack()) close();
    }
    if (event.key === 'ArrowRight' && !event.shiftKey && !event.altKey && !event.metaKey && !event.ctrlKey) {
      const { value = '', selectionStart, selectionEnd } = input ?? {};
      const kind = items[active]?.of;
      if (kind && value && !parseScope(value) && selectionStart === value.length && selectionEnd === value.length) {
        event.preventDefault();
        openList(scopedQuery(kind, value.trim()));
      }
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      move(1);
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      move(-1);
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (storageIsRead || selectionIsChosen) go(items[active], event.metaKey || event.ctrlKey, event);
      else waitingEnter = event;
    }
    if (event.key === 'Tab') {
      event.preventDefault();
      move(event.shiftKey ? -1 : 1);
    }
  }

  function buildDialog(initial: string): { dialog: HTMLDialogElement; field: HTMLInputElement } {
    const field = el('input', {
      placeholder: 'Search anything\u2026',
      spellcheck: 'false',
      autocomplete: 'off',
      role: 'combobox',
      'aria-label': 'Jump to',
      'aria-expanded': 'true',
      'aria-controls': LIST_ID,
      value: initial,
    });
    field.addEventListener('input', () => {
      active = 0;
      showAll = '';
      question = null;
      liveFailed = '';
      selectionIsChosen = false;
      waitingEnter = null;
      textsBefore = field.value ? textsBefore.filter((text) => isListText(field.value) && text !== field.value) : [];
      update(true);
    });
    field.addEventListener('keydown', byUser(onFieldKey));
    const rows = el('div', { class: 'oc-palette__list', role: 'listbox', id: LIST_ID });
    list = rows;
    rows.addEventListener(
      'scroll',
      () => {
        if (drawnRows >= items.length || rows.scrollTop + rows.clientHeight < rows.scrollHeight - NEAR_END_PX) return;
        drawnRows += MORE_ROWS;
        paint();
      },
      { passive: true },
    );
    foot = el('div', { class: 'oc-palette__foot' });
    kindBar = createKindBar(openList);
    const dialog = el(
      'dialog',
      {
        class: 'oc oc-palette',
        'aria-label': 'Jump to',
        onclick: (event) => {
          if (event.target === root) close();
        },
        oncancel: (event) => {
          event.preventDefault();
          close();
        },
      },
      [
        el('div', { class: 'oc-palette__input' }, [
          lineIcon(SEARCH_ICON, 18),
          field,
          switchedOffParts().has(featureFlag('settings-panel'))
            ? null
            : gearButton(() => {
                close(false);
                emitPageEvent('oc-open-settings');
              }),
          el('kbd', { class: 'oc-kbd' }, 'Esc'),
        ]),
        kindBar.node,
        list,
        foot,
      ],
    );
    return { dialog, field };
  }

  onAccountChanged(() => {
    if (open) close(false);
  });

  async function show(initial = ''): Promise<void> {
    if (hasAccountChanged()) {
      showAccountNotice();
      return;
    }
    if (!open) {
      playSound('palette-opened');
      count('palette.open');
    }
    open = true;
    if (!root) {
      const focused = document.activeElement;
      opener = focused instanceof HTMLElement && focused !== document.body ? focused : null;
    }
    showAll = '';
    question = null;
    textsBefore = [];
    liveFailed = '';
    selectionIsChosen = false;
    storageIsRead = false;
    waitingEnter = null;
    active = 0;
    data.upcomingIsLate = data.upcoming === null;
    // The page holds one copy of the settings, so this waits for no storage; the rows need it to hide ratings.
    [data.settings, saved] = await Promise.all([getSettings(), getSavedSettings()]);
    forgetRows();
    // A second press can close the palette while the settings are on their way.
    if (!isOpen()) return;
    closeLayer?.();
    root?.remove();
    const { dialog, field } = buildDialog(initial);
    root = dialog;
    input = field;
    takeArrivedLists();
    closeLayer = openLayer(dialog, field, () => {
      close();
    });
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
    update(true);
    stopWaitingForSubmissions ??= onStorageChanged(readWhenSubmissionsArrive);
    await readAll();
  }

  return {
    isOpen,
    toggle: () => {
      if (open) close();
      else void show();
    },
    show,
    nextContest,
  };
}
