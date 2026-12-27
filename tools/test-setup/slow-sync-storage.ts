import { fakeBrowser } from 'wxt/testing/fake-browser';

const STEP_MS = 2;

interface SlowStorage {
  /** Change events that are on their way, oldest first. */
  readonly events: (() => Promise<void>)[];
  /** Delivers every waiting event, in the given order. */
  readonly deliver: (order?: 'as written' | 'reversed') => Promise<void>;
  /** A write by another tab: it is saved now, and its event waits like the others. */
  readonly writeFromOtherTab: (change: Record<string, unknown>) => void;
  readonly saved: () => Record<string, unknown>;
  /** The next write of this page fails. */
  readonly failNextWrite: () => void;
}

/** Makes `storage.sync` answer late and hold back every change event, as a browser with a busy processor does. */
export function slowSyncStorage(settings: Record<string, unknown> = {}): SlowStorage {
  let value = settings;
  let isNextFailing = false;
  const events: (() => Promise<void>)[] = [];
  const wait = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, STEP_MS));
  const write = (next: Record<string, unknown>): void => {
    const change = { settings: { oldValue: value, newValue: structuredClone(next) } };
    if (JSON.stringify(value) === JSON.stringify(next)) return;
    value = structuredClone(next);
    events.push(async () => {
      await fakeBrowser.storage.onChanged.trigger(change, 'sync');
    });
  };
  vi.spyOn(fakeBrowser.storage.sync, 'get').mockImplementation(async () => {
    await wait();
    const read = structuredClone(value);
    await wait();
    return { settings: read };
  });
  vi.spyOn(fakeBrowser.storage.sync, 'set').mockImplementation((async (items: {
    settings: Record<string, unknown>;
  }) => {
    await wait();
    if (isNextFailing) {
      isNextFailing = false;
      throw new Error('MAX_WRITE_OPERATIONS_PER_MINUTE');
    }
    write(items.settings);
    await wait();
  }) as never);
  return {
    events,
    deliver: async (order = 'as written') => {
      const waiting = events.splice(0);
      if (order === 'reversed') waiting.reverse();
      for (const event of waiting) await event();
      // A listener may start a read, which answers late too.
      for (let i = 0; i < 8; i++) await wait();
    },
    writeFromOtherTab: (change) => {
      write({ ...value, ...change });
    },
    saved: () => value,
    failNextWrite: () => {
      isNextFailing = true;
    },
  };
}
