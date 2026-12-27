/**
 * Service worker side of submitting from VS Code. It alone holds the connection, the one request that waits, and the
 * gaps between two tabs and two submissions, so several Codeforces tabs cannot get around them. It never sends code
 * to Codeforces: that is a press on the card and then the submit box of the page.
 */
import { type Browser, browser } from 'wxt/browser';

import { AVAILABILITY_KEYS, readAvailability } from '@/core/availability/availability';
import { sitePages } from '@/core/availability/pause-keeper';
import { featureFlag } from '@/core/availability/remote-flags';
import { logError } from '@/core/features/error-log';

import {
  answerEditorQuestions,
  type EditorLinkState,
  type EditorNews,
  type EditorQuestion,
  type TakeAnswer,
  tellTab,
  type WaitingRequest,
} from './messages';
import { EDITOR_SUBMIT_KEY, readEditorSubmitOptions } from './options';
import { type EditorRequest, isPageOfRequest, readEditorRequest } from './request';
import { connectToRouter, type RouterClient } from './router-client';

export const EDITOR_SUBMIT_FEATURE = 'editor-submit';
const SITE = 'https://codeforces.com';
const ALARM = 'oc-editor-submit';
/** In `storage.session`, which no page and no content script can read. */
const MEMORY_KEY = 'editorSubmitWaiting';

/** The times between the tries after a lost or refused connection. Later ones come from the alarm, every 30 s. */
const QUICK_RETRIES_MS = [5_000, 10_000];
const EXPIRES_MS = 10 * 60_000;
const TAB_GAP_MS = 10_000;
const SUBMIT_GAP_MS = 10_000;
/** One message is read in this time, the newest. A flood must leave the card time in which its Submit works. */
const RECEIVE_GAP_MS = 3_000;

interface Memory {
  readonly request: (WaitingRequest & { readonly tabId: number }) | null;
  /**
   * The tab of the last request until the person answers it with Submit, Cancel or by closing the tab. It outlives a
   * request that expired or found no submit box. While it is open, no request opens a tab or takes the focus.
   */
  readonly unansweredTab: number | null;
  readonly openedTabAt: number;
  readonly takenAt: number;
}
const NO_MEMORY: Memory = { request: null, unansweredTab: null, openedTabAt: 0, takenAt: 0 };

type SiteTab = Browser.tabs.Tab & { id: number };

const saveMemory = (memory: Memory): Promise<void> => browser.storage.session.set({ [MEMORY_KEY]: memory });

async function forgetRequest(memory: Memory): Promise<Memory> {
  const next = { ...memory, request: null };
  await saveMemory(next);
  return next;
}

async function readMemory(): Promise<Memory> {
  const memory =
    (await browser.storage.session.get<Record<string, Memory | undefined>>(MEMORY_KEY))[MEMORY_KEY] ?? NO_MEMORY;
  return memory.request && memory.request.expiresAt <= Date.now() ? forgetRequest(memory) : memory;
}

/** The open tabs of the site, the one used last in front. `closed` is a tab that is closing. */
async function siteTabs(closed?: number): Promise<SiteTab[]> {
  const tabs = await browser.tabs.query({ url: sitePages() });
  return tabs
    .filter((tab): tab is SiteTab => tab.id !== undefined && tab.id !== closed)
    .sort((a, b) => b.lastAccessed - a.lastAccessed);
}

const isTabOpen = (id: number): Promise<boolean> =>
  browser.tabs.get(id).then(
    () => true,
    () => false,
  );

const showsProblem = ({ url }: SiteTab, request: WaitingRequest | EditorRequest): boolean =>
  !!url && isPageOfRequest(new URL(url).pathname, request);

const isStopped = async (): Promise<boolean> => {
  const availability = await readAvailability();
  return availability.isStopped || availability.off.has(featureFlag(EDITOR_SUBMIT_FEATURE));
};

const isAllowed = async (): Promise<boolean> => (await readEditorSubmitOptions()).on && !(await isStopped());

export function startEditorSubmitKeeper(): void {
  let link: { readonly port: number; readonly client: RouterClient } | null = null;
  let state: EditorLinkState = 'off';
  let failures = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let newest: { readonly message: unknown } | null = null;
  let receivedAt = 0;
  let nextReceive: ReturnType<typeof setTimeout> | undefined;
  /** Counts the stops, so a request that is being read when the person switches off does nothing more. */
  let stops = 0;

  // One step at a time, so a press on Submit and a newer request cannot both use the same one.
  let steps: Promise<unknown> = Promise.resolve();
  const queue = <T>(step: () => Promise<T>): Promise<T> => {
    const done = steps.then(step);
    steps = done.catch((error: unknown) => {
      logError(EDITOR_SUBMIT_FEATURE, error);
    });
    return done;
  };
  const queueApply = (closedTab?: number): void => {
    queue(() => apply(closedTab)).catch(() => undefined);
  };

  const onTabRemoved = (tabId: number): void => {
    queueApply(tabId);
  };
  const onTabUpdated = (_tabId: number, change: { status?: string }): void => {
    if (change.status === 'complete') queueApply();
  };
  /** Followed only while connected, so without a connection no tab of another site wakes the worker. */
  const followTabs = (on: boolean): void => {
    browser.tabs.onRemoved.removeListener(onTabRemoved);
    browser.tabs.onUpdated.removeListener(onTabUpdated);
    if (!on) return;
    browser.tabs.onRemoved.addListener(onTabRemoved);
    browser.tabs.onUpdated.addListener(onTabUpdated);
  };

  function disconnect(): void {
    clearTimeout(retry);
    if (!link) return;
    link.client.close();
    link = null;
    followTabs(false);
  }

  /** Does not wait for the steps in the queue. The step that `apply` adds then clears what is stored. */
  function stopNow(): void {
    stops++;
    newest = null;
    clearTimeout(nextReceive);
    disconnect();
  }

  /** Keeps the newest message only, however many arrive before its turn. */
  function keepNewest(message: unknown): void {
    const hasTurn = newest !== null;
    newest = { message };
    if (hasTurn) return;
    nextReceive = setTimeout(
      () => {
        queue(async () => {
          const taken = newest;
          newest = null;
          if (!taken) return;
          receivedAt = Date.now();
          await receive(taken.message);
        }).catch(() => undefined);
      },
      Math.max(0, receivedAt + RECEIVE_GAP_MS - Date.now()),
    );
  }

  function connect(port: number): void {
    state = 'waiting';
    const client = connectToRouter(port, {
      onOpen: () => {
        state = 'connected';
        failures = 0;
        followTabs(true);
      },
      onStatus: (isActive) => {
        state = isActive ? 'connected' : 'elsewhere';
      },
      onSubmitRequest: keepNewest,
      onEnd: () => {
        link = null;
        state = 'waiting';
        followTabs(false);
        const delay = QUICK_RETRIES_MS[failures++];
        if (delay !== undefined) {
          retry = setTimeout(() => {
            queueApply();
          }, delay);
        }
      },
    });
    link = { port, client };
  }

  /** Connects or disconnects, as the switch, the pause and the open tabs say now. */
  async function apply(closedTab?: number): Promise<void> {
    const { on, port } = await readEditorSubmitOptions();
    const reason = !on
      ? 'off'
      : (await isStopped())
        ? 'stopped'
        : (await siteTabs(closedTab)).length === 0
          ? 'no-tab'
          : null;
    const memory = await readMemory();
    if (memory.unansweredTab !== null && (reason || memory.unansweredTab === closedTab))
      await forgetRequest({ ...memory, unansweredTab: null });
    if (reason) {
      disconnect();
      state = reason;
      await browser.alarms.clear(ALARM);
      return;
    }
    if (!(await browser.alarms.get(ALARM))) await browser.alarms.create(ALARM, { periodInMinutes: 0.5 });
    if (link?.port === port) return;
    disconnect();
    connect(port);
  }

  async function refuse(text: string): Promise<void> {
    const [tab] = await siteTabs();
    if (tab) await tellTab(tab.id, { news: 'refused', text });
  }

  /** For a person who looks at another Codeforces page than the one with the card. */
  async function pointAtCard(request: NonNullable<Memory['request']>): Promise<void> {
    const [tab] = await siteTabs();
    if (!tab || (tab.id === request.tabId && showsProblem(tab, request))) return;
    await refuse(`${request.key} from VS Code waits in another tab. Press Submit or Cancel there, or close that tab.`);
  }

  async function bringToFront(tab: SiteTab): Promise<void> {
    try {
      await browser.tabs.update(tab.id, { active: true });
      await browser.windows.update(tab.windowId, { focused: true });
    } catch {
      // The tab was closed meanwhile.
    }
  }

  /**
   * Puts a submission from the editor in the one waiting slot and shows it on its problem page. Whoever sends, a tab
   * opens and the browser comes to the front once for every answer of the person.
   */
  async function receive(message: unknown): Promise<void> {
    const stopsBefore = stops;
    if (!(await isAllowed())) return;
    const request = readEditorRequest(message);
    if ('refusal' in request) {
      await refuse(request.refusal);
      return;
    }
    const memory = await readMemory();
    const isUnanswered = memory.unansweredTab !== null && (await isTabOpen(memory.unansweredTab));
    const waits = isUnanswered ? memory.request : null;
    const pages = (await siteTabs()).filter((page) => showsProblem(page, request));
    if (stopsBefore !== stops) return;
    const changed: EditorNews = { news: 'changed' };

    if (waits && !isPageOfRequest(request.path, waits)) {
      if (waits.passedOver !== request.key) {
        await saveMemory({ ...memory, request: { ...waits, passedOver: request.key } });
        await tellTab(waits.tabId, changed);
      }
      await pointAtCard(waits);
      return;
    }

    let page = pages.find(({ id }) => id === waits?.tabId) ?? pages[0];
    let { openedTabAt } = memory;
    // The tab of a waiting request may still load, so it counts without its address.
    if (!page && !waits) {
      if (isUnanswered) {
        await refuse(
          `Your last submission from VS Code got no answer, so Overclock opens no other tab. Open ${request.key} and submit it from VS Code again.`,
        );
        return;
      }
      if (Date.now() - openedTabAt < TAB_GAP_MS) {
        await refuse(`Overclock opened a tab a moment ago. Submit ${request.key} from VS Code again in 10 seconds.`);
        return;
      }
      openedTabAt = Date.now();
      page = (await browser.tabs.create({ url: SITE + request.path })) as SiteTab;
    }
    const tabId = page?.id ?? waits?.tabId;
    if (tabId === undefined) return;
    const waiting = {
      ...request,
      id: crypto.randomUUID(),
      tabId,
      expiresAt: Date.now() + EXPIRES_MS,
      ...(waits?.passedOver && { passedOver: waits.passedOver }),
    };
    await saveMemory({ ...memory, openedTabAt, unansweredTab: tabId, request: waiting });
    if (waits && waits.tabId !== tabId) await tellTab(waits.tabId, changed);
    await tellTab(tabId, changed);
    if (isUnanswered) await pointAtCard(waiting);
    else if (page) await bringToFront(page);
  }

  /** Uses the request up before anything is sent, so no failure and no second press can send it twice. */
  async function take(id: string | undefined, tabId: number | undefined): Promise<TakeAnswer> {
    const memory = await readMemory();
    const { request } = memory;
    if (!request || request.id !== id || request.tabId !== tabId || !(await isAllowed()))
      return { taken: false, gone: true };
    const waitMs = memory.takenAt + SUBMIT_GAP_MS - Date.now();
    if (waitMs > 0) return { taken: false, waitMs };
    await forgetRequest({ ...memory, unansweredTab: null, takenAt: Date.now() });
    return { taken: true };
  }

  async function answer({ ask, id }: EditorQuestion, from: { tabId?: number | undefined; path: string }) {
    switch (ask) {
      case 'request': {
        failures = 0;
        await apply();
        const { request } = await readMemory();
        if (!request || request.tabId !== from.tabId || !isPageOfRequest(from.path, request)) return null;
        return request satisfies WaitingRequest;
      }
      case 'take':
        return take(id, from.tabId);
      case 'cancel':
      case 'no-box': {
        const memory = await readMemory();
        const { request } = memory;
        if (request && request.id === id && request.tabId === from.tabId)
          await forgetRequest(ask === 'cancel' ? { ...memory, unansweredTab: null } : memory);
        return null;
      }
      case 'state':
        return state;
      case 'use':
        link?.client.takeSubmissions();
        return null;
    }
  }

  answerEditorQuestions((question, from) => queue(() => answer(question, from)));
  browser.alarms.onAlarm.addListener(({ name }) => {
    if (name === ALARM) queueApply();
  });
  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || ![EDITOR_SUBMIT_KEY, ...AVAILABILITY_KEYS].some((key) => key in changes)) return;
    failures = 0;
    void isAllowed().then((allowed) => {
      if (!allowed) stopNow();
    });
    queueApply();
  });
  queueApply();
}
