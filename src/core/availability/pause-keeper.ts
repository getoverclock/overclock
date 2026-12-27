/**
 * Service worker side of what runs. It is the only writer of the pause: it saves it, takes the look's stylesheets away
 * or registers them again, updates the copy that pages read at `document_start`, and ends a timed pause. New remote
 * flags take the same way to the pages.
 */
import { browser } from 'wxt/browser';

import { logError } from '@/core/features/error-log';

import { type Availability, AVAILABILITY_KEYS, availabilityFrom } from './availability';
import { pageCopyOf, writePageCopy } from './page-start';
import { PAUSE_KEY, pauseFrom, type PauseLength } from './pause';
import { FLAGS_KEY, type StoredFlags } from './remote-flags';

const END_ALARM = 'oc-pause-end';
const PAUSE_MESSAGE = 'oc-pause';
/** A frozen tab may never answer. Its next page load reads extension storage in any case. */
const TAB_COPY_LIMIT_MS = 1000;

interface PauseMessage {
  readonly type: typeof PAUSE_MESSAGE;
  /** Null turns Overclock on again. */
  readonly length: PauseLength | null;
  /** The tab to reload, or null for none. Without it the tab that asks is reloaded. */
  readonly tabId?: number | null | undefined;
}

/** Pauses Overclock, or turns it on with null, and reloads one tab, so the person sees the result there. */
export async function requestPause(length: PauseLength | null, tabId?: number | null): Promise<void> {
  await browser.runtime.sendMessage<PauseMessage>({ type: PAUSE_MESSAGE, length, tabId });
}

/** The pages Overclock runs on. Read from the manifest, so a lab build reaches the pages of its mirror. */
export function sitePages(): string[] {
  return (browser.runtime.getManifest().host_permissions as string[] | undefined) ?? [];
}

/** Writes the copy in the open tabs of the site. One tab is enough for all of them, since they share the storage. */
async function updatePageCopies(availability: Availability): Promise<void> {
  const tabs = await browser.tabs.query({ url: sitePages(), discarded: false });
  const copy = pageCopyOf(availability);
  const written = tabs.flatMap(({ id }) =>
    id === undefined
      ? []
      : browser.scripting.executeScript({
          target: { tabId: id },
          injectImmediately: true,
          func: writePageCopy,
          args: [copy],
        }),
  );
  await Promise.race([Promise.allSettled(written), new Promise((resolve) => setTimeout(resolve, TAB_COPY_LIMIT_MS))]);
}

/** Starts the keeper. `updateLook` registers or removes the stylesheets of the look for the saved pause. */
export function startPauseKeeper(updateLook: () => Promise<void>): void {
  const apply = async (): Promise<void> => {
    const stored = await browser.storage.local.get<Record<string, unknown>>(AVAILABILITY_KEYS);
    const availability = availabilityFrom(stored);
    const { pause, isStopped } = availability;
    if (!pause && PAUSE_KEY in stored) await browser.storage.local.remove(PAUSE_KEY);
    if (pause?.until) await browser.alarms.create(END_ALARM, { when: pause.until });
    else await browser.alarms.clear(END_ALARM);
    await browser.action.setTitle({
      title: pause ? 'Overclock is paused' : isStopped ? 'Overclock is switched off for now' : 'Overclock',
    });
    await updateLook();
    await updatePageCopies(availability);
  };
  // One change at a time, so a quick "Turn on" after a pause cannot end up under it.
  let changes = Promise.resolve();
  const queue = (change: () => Promise<void>): Promise<void> => {
    changes = changes.then(change).catch((error: unknown) => {
      logError('pause', error);
    });
    return changes;
  };
  browser.runtime.onInstalled.addListener(() => void queue(apply));
  browser.runtime.onStartup.addListener(() => void queue(apply));
  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === END_ALARM) void queue(apply);
  });
  browser.storage.onChanged.addListener((changes, area) => {
    const change = changes[FLAGS_KEY] as { oldValue?: StoredFlags; newValue?: StoredFlags } | undefined;
    if (area !== 'local' || !change) return;
    // Each request changes the time of the last one; only another file changes what runs.
    if (JSON.stringify(change.oldValue?.file) !== JSON.stringify(change.newValue?.file)) void queue(apply);
  });
  browser.runtime.onMessage.addListener((message: Partial<PauseMessage> | null, sender, sendResponse: () => void) => {
    const length = message?.type === PAUSE_MESSAGE ? message.length : undefined;
    if (length === undefined) return undefined;
    const tabId = message?.tabId === undefined ? sender.tab?.id : message.tabId;
    void queue(async () => {
      if (length === null) await browser.storage.local.remove(PAUSE_KEY);
      else await browser.storage.local.set({ [PAUSE_KEY]: pauseFrom(length, Date.now()) });
      await apply();
    }).then(() => {
      sendResponse();
      // A tab closed since it asked has nothing to reload.
      if (typeof tabId === 'number') browser.tabs.reload(tabId).catch(() => undefined);
    });
    return true;
  });
}
