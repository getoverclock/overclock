import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing/fake-browser';

import { saveSettings } from '@/settings/settings';

import type * as Consent from './consent';
import { type UsageMessage, type UsageView } from './messages';
import type { Ping } from './ping';
import { TELEMETRY_KEY, type TelemetryState } from './state';
import { sendPing, sendPopupReport, startUsageCounts } from './usage-counts';

const mode = vi.hoisted(() => ({ value: 'notice', server: 'http://127.0.0.1:9' }));
vi.mock('./consent', async (original) => ({
  ...(await original<typeof Consent>()),
  consentMode: () => mode.value,
}));
vi.stubEnv('OC_HANDLE_QUESTION', 'true');
vi.mock('./server', () => ({ sendingServer: () => mode.server }));

const request = vi.fn<typeof fetch>();
const sentBodies = (): Ping[] => request.mock.calls.map(([, init]) => JSON.parse(init?.body as string) as Ping);
const storedState = async (): Promise<TelemetryState | undefined> =>
  (await browser.storage.local.get<Record<string, TelemetryState>>(TELEMETRY_KEY))[TELEMETRY_KEY];

function ask(message: UsageMessage): Promise<unknown> {
  return new Promise((resolve) => {
    void fakeBrowser.runtime.onMessage.trigger(message, {}, resolve);
  });
}

const use = (): Promise<unknown> => ask({ type: 'oc-usage-counts', counts: { 'peek.open': 1 }, errors: [], facts: {} });
const onDay = (day: string): void => void vi.setSystemTime(new Date(`${day}T12:00:00Z`));
/** Rings the alarm if one waits, as Chrome does. */
async function ringAlarm(): Promise<void> {
  if (!(await browser.alarms.get('telemetry-send'))) return;
  await browser.alarms.clear('telemetry-send');
  await sendPing();
}

/** Web Locks as the service worker has them: writes of the state run one after the other. */
let lastLock: Promise<unknown> = Promise.resolve();
const locks = {
  request: (_name: string, run: () => Promise<unknown>): Promise<unknown> => {
    const next = lastLock.then(run, run);
    lastLock = next;
    return next;
  },
};

beforeEach(() => {
  lastLock = Promise.resolve();
  Object.defineProperty(navigator, 'locks', { configurable: true, value: locks });
  fakeBrowser.reset();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.stubGlobal('fetch', request);
  browser.permissions.contains = vi.fn().mockResolvedValue(false) as typeof browser.permissions.contains;
  browser.runtime.getManifest = () => ({ manifest_version: 3, name: 'Overclock', version: '0.1.0' });
  request.mockReset().mockResolvedValue(new Response(null, { status: 204 }));
  mode.value = 'notice';
  mode.server = 'http://127.0.0.1:9';
  onDay('2027-02-01');
  startUsageCounts();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe.each(['notice', 'ask'])('a first run in %s mode', (consent) => {
  it('counts nothing before the person was told or agreed, and sends nothing in the 24 hours after', async () => {
    mode.value = consent;
    await use();
    await ask({ type: 'oc-usage-active-day', facts: {} });
    expect((await storedState())?.days ?? []).toEqual([]);

    vi.setSystemTime(new Date('2027-02-01T23:50:00Z'));
    await ask({ type: 'oc-usage-notice-shown' });
    await use();
    expect((await storedState())?.days).toHaveLength(consent === 'notice' ? 1 : 0);
    if (consent === 'ask') await saveSettings({ usageCounts: 'on' });
    await vi.waitFor(async () => {
      expect((await storedState())?.noticeAt).toBe(Date.parse('2027-02-01T23:50:00Z'));
    });
    await use();
    vi.setSystemTime(new Date('2027-02-02T00:01:00Z'));
    await use();
    await ringAlarm();
    vi.setSystemTime(new Date('2027-02-02T23:49:00Z'));
    await use();
    await ringAlarm();
    expect(request).not.toHaveBeenCalled();
    vi.setSystemTime(new Date('2027-02-02T23:50:00Z'));
    await ringAlarm();
    expect(request).toHaveBeenCalledOnce();
  });
});

it('a yes from another browser starts its own 24 hours here', async () => {
  await saveSettings({ usageCounts: 'on' });
  await use();
  await ringAlarm();
  expect(request).not.toHaveBeenCalled();
  onDay('2027-02-02');
  await use();
  await ringAlarm();
  expect(request).toHaveBeenCalledOnce();
});

it('each new yes after a no starts 24 hours of its own, and a repeated yes does not', async () => {
  mode.value = 'ask';
  await saveSettings({ usageCounts: 'on' });
  await use();
  onDay('2027-02-05');
  await saveSettings({ usageCounts: 'on', theme: 'nord' });
  await use();
  await ringAlarm();
  expect(request).toHaveBeenCalledOnce();

  await saveSettings({ usageCounts: 'off' });
  await vi.waitFor(async () => {
    expect((await storedState())?.days).toEqual([]);
  });
  onDay('2027-02-08');
  await saveSettings({ usageCounts: 'on' });
  await use();
  await ringAlarm();
  vi.setSystemTime(new Date('2027-02-09T11:59:00Z'));
  await use();
  await ringAlarm();
  expect(request).toHaveBeenCalledOnce();
  vi.setSystemTime(new Date('2027-02-09T12:00:00Z'));
  await use();
  await ringAlarm();
  expect(request).toHaveBeenCalledTimes(2);
});

describe('the daily ping', () => {
  it('sends nothing on the notice day, then one ping a day with the counts of the day before', async () => {
    await ask({ type: 'oc-usage-notice-shown' });
    await use();
    await saveSettings({ usageCounts: 'on' });
    await use();
    await ringAlarm();
    expect(request).not.toHaveBeenCalled();

    onDay('2027-02-02');
    await use();
    await ringAlarm();
    await use();
    await ringAlarm();
    expect(sentBodies()).toMatchObject([{ new: 1, fw: 1, fm: 1, c: { 'peek.open': 2 } }]);

    onDay('2027-02-03');
    await use();
    await ringAlarm();
    expect(sentBodies()[1]).toMatchObject({ new: 0, fw: 0, fm: 0, c: { 'peek.open': 2 } });
    expect(sentBodies()).toHaveLength(2);
  });

  const openPage = (): Promise<unknown> => ask({ type: 'oc-usage-active-day', facts: { look: 'dark' } });

  it('a day with an open page and no use of a control still sends one ping, with no counts', async () => {
    await ask({ type: 'oc-usage-notice-shown' });
    await openPage();
    await ringAlarm();
    expect(request).not.toHaveBeenCalled();
    onDay('2027-02-02');
    await openPage();
    await openPage();
    await ringAlarm();
    await openPage();
    await ringAlarm();
    expect(sentBodies()).toMatchObject([{ new: 1, look: 'dark' }]);
    expect(sentBodies()[0]?.c).toEqual({});
    expect((await storedState())?.activeDays).toBe(2);
  });

  it('an open page keeps the counts of today and makes no active day while the counts are off', async () => {
    await ask({ type: 'oc-usage-notice-shown' });
    await use();
    await openPage();
    expect((await storedState())?.days).toEqual([{ day: '2027-02-01', counts: { 'peek.open': 1 } }]);
    await saveSettings({ usageCounts: 'off' });
    await vi.waitFor(async () => {
      expect((await storedState())?.days).toEqual([]);
    });
    await openPage();
    expect((await storedState())?.days).toEqual([]);
  });

  it('sends the body only: no cookie, no referrer, plain text', async () => {
    await ask({ type: 'oc-usage-notice-shown' });
    onDay('2027-02-02');
    await use();
    await ringAlarm();
    expect(request).toHaveBeenCalledExactlyOnceWith(
      'http://127.0.0.1:9/v1/ping',
      expect.objectContaining({
        method: 'POST',
        headers: { 'content-type': 'text/plain' },
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
      }),
    );
  });

  it('sends nothing before any notice, nothing in ask mode without a yes, nothing without a server', async () => {
    onDay('2027-02-02');
    await use();
    await ringAlarm();
    mode.value = 'ask';
    await ask({ type: 'oc-usage-notice-shown' });
    onDay('2027-02-03');
    await use();
    await ringAlarm();
    mode.value = 'notice';
    mode.server = '';
    await use();
    await ringAlarm();
    expect(request).not.toHaveBeenCalled();
  });

  it('off deletes the counts and clears the alarm, also when it comes from another browser', async () => {
    await ask({ type: 'oc-usage-notice-shown' });
    onDay('2027-02-02');
    await use();
    expect(await browser.alarms.get('telemetry-send')).toBeTruthy();
    await saveSettings({ usageCounts: 'off' });
    await vi.waitFor(async () => {
      expect((await storedState())?.days).toEqual([]);
    });
    expect(await browser.alarms.get('telemetry-send')).toBeFalsy();
    await use();
    await sendPing();
    expect((await storedState())?.days).toEqual([]);
    expect(request).not.toHaveBeenCalled();
  });

  it('tries a failed ping again after an hour, three times a day, and keeps the counts', async () => {
    await ask({ type: 'oc-usage-notice-shown' });
    await use();
    onDay('2027-02-02');
    request.mockRejectedValue(new TypeError('offline'));
    await use();
    for (let i = 0; i < 5; i++) await ringAlarm();
    expect(request).toHaveBeenCalledTimes(3);
    request.mockResolvedValue(new Response(null, { status: 204 }));
    onDay('2027-02-03');
    await use();
    await ringAlarm();
    expect(sentBodies().at(-1)).toMatchObject({ new: 1, c: { 'peek.open': 2 } });
  });

  it.each([400, 403, 429, 500, 503])('keeps every count after a %i answer until a 2xx', async (status) => {
    await ask({ type: 'oc-usage-notice-shown' });
    await use();
    request.mockImplementation(() => Promise.resolve(new Response(null, { status })));
    for (const day of ['2027-02-02', '2027-02-03', '2027-02-04']) {
      onDay(day);
      await use();
      await ringAlarm();
    }
    expect(sentBodies().at(-1)).toMatchObject({ new: 1, c: { 'peek.open': 3 } });
    request.mockResolvedValue(new Response(null, { status: 204 }));
    await ringAlarm();
    expect(sentBodies().at(-1)).toMatchObject({ c: { 'peek.open': 3 } });
    expect((await storedState())?.days).toEqual([{ day: '2027-02-04', counts: { 'peek.open': 1 } }]);
  });

  it('waits as long as Retry-After asks, also when the alarm is lost', async () => {
    await ask({ type: 'oc-usage-notice-shown' });
    await use();
    onDay('2027-02-02');
    const midnight = Date.UTC(2027, 1, 3);
    request.mockResolvedValue(new Response(null, { status: 503, headers: { 'retry-after': '43200' } }));
    await use();
    await ringAlarm();
    expect(request).toHaveBeenCalledTimes(1);
    const waitUntil = async (): Promise<number> => (await browser.alarms.get('telemetry-send'))?.scheduledTime ?? 0;
    expect(await waitUntil()).toBeGreaterThanOrEqual(midnight);

    await browser.alarms.clear('telemetry-send');
    await use();
    expect(await waitUntil()).toBeGreaterThanOrEqual(midnight);
    await ringAlarm();
    expect(request).toHaveBeenCalledTimes(1);

    request.mockResolvedValue(new Response(null, { status: 204 }));
    onDay('2027-02-03');
    await use();
    await ringAlarm();
    expect(request).toHaveBeenCalledTimes(2);
    expect(sentBodies().at(-1)).toMatchObject({ c: { 'peek.open': 3 } });
  });

  it('ignores a counter it does not know', async () => {
    await ask({ type: 'oc-usage-counts', counts: { 'x.handle': 1 } as never, errors: [], facts: {} });
    expect((await storedState())?.days ?? []).toEqual([]);
  });

  it('shows the body it will send', async () => {
    await ask({ type: 'oc-usage-notice-shown' });
    await use();
    const view = (await ask({ type: 'oc-usage-view' })) as UsageView;
    expect(view).toMatchObject({ usage: 'unset', last: null, server: '127.0.0.1:9', told: true });
    expect(view.next.at).toBe(Date.parse('2027-02-02T12:00:00Z'));
    onDay('2027-02-02');
    await use();
    request.mockRejectedValueOnce(new TypeError('offline'));
    await ringAlarm();
    expect(request.mock.calls[0]?.[1]?.body).toBe(view.next.body);
    const last = async () => ((await ask({ type: 'oc-usage-view' })) as UsageView).last;
    expect(await last()).toEqual({ at: Date.now(), body: view.next.body, taken: false });
    await ringAlarm();
    expect(await last()).toMatchObject({ taken: true });
  });

  it.each([
    ['hidden', true],
    ['color', false],
    ['shown', false],
  ] as const)('with ratings %s, says that ratings are hidden: %s', async (ratingDisplay, named) => {
    await saveSettings({ ratingDisplay });
    const view = (await ask({ type: 'oc-usage-view' })) as UsageView;
    expect((JSON.parse(view.next.body) as Ping).s.includes('on.hide_rating')).toBe(named);
  });

  it('sends errors inside the ping only, once, and an error alone is no activity', async () => {
    const error = { f: 'zen-mode', n: 'TypeError', m: 'no node', at: ['background.js:1:2'], k: 1 };
    const fail = (): Promise<unknown> => ask({ type: 'oc-usage-counts', counts: {}, errors: [error], facts: {} });
    await ask({ type: 'oc-usage-notice-shown' });
    onDay('2027-02-02');
    await fail();
    await fail();
    expect(await browser.alarms.get('telemetry-send')).toBeFalsy();
    await use();
    await ringAlarm();
    expect(sentBodies()).toMatchObject([{ e: [{ ...error, k: 2 }] }]);
    expect((await storedState())?.errors).toEqual([]);
    await fail();
    await saveSettings({ usageCounts: 'off' });
    await vi.waitFor(async () => {
      expect((await storedState())?.errors).toEqual([]);
    });
    await fail();
    expect((await storedState())?.errors).toEqual([]);
  });

  describe('usage with a handle', () => {
    const agree = (handle = 'tourist'): Promise<unknown> => ask({ type: 'oc-usage-over-time', on: true, handle });
    const useAs = (handle: string): Promise<unknown> =>
      ask({ type: 'oc-usage-counts', counts: { 'peek.open': 1 }, errors: [], facts: { handle } });
    const personOnDisk = async (handle = 'tourist') =>
      (await storedState())?.overTime.people.find((person) => person.handle === handle);
    const idOnDisk = async (handle?: string): Promise<string> => (await personOnDisk(handle))?.id ?? '';
    const pingOn = async (day: string, handle = 'tourist'): Promise<Ping | undefined> => {
      onDay(day);
      await useAs(handle);
      await ringAlarm();
      return sentBodies().at(-1);
    };

    beforeEach(async () => {
      await ask({ type: 'oc-usage-notice-shown' });
      await saveSettings({ usageCounts: 'on' });
    });

    const popupUse = (): Promise<unknown> =>
      ask({ type: 'oc-usage-counts', counts: { 'settings.open': 1 }, errors: [], facts: {} });
    const popupAlarm = async (): Promise<number> => (await browser.alarms.get('telemetry-popup'))?.scheduledTime ?? 0;
    /** Rings the alarm of the popup report at the time it is set to. */
    async function ringPopupAlarm(): Promise<void> {
      const at = await popupAlarm();
      if (!at) return;
      vi.setSystemTime(at);
      await browser.alarms.clear('telemetry-popup');
      await sendPopupReport();
    }

    it('a day with use of the popup sends two reports: the number with everything else, and the popup alone', async () => {
      await agree();
      const id = await idOnDisk();
      await useAs('tourist');
      await popupUse();
      const first = await pingOn('2027-02-02');
      expect(first).toMatchObject({ id, h: 'tourist', c: { 'peek.open': 1 } });
      expect(first?.c).not.toHaveProperty('settings.open');
      expect(await popupAlarm()).toBeGreaterThanOrEqual(Date.parse('2027-02-03'));
      expect(sentBodies()).toHaveLength(1);

      await ringPopupAlarm();
      expect(sentBodies()).toHaveLength(2);
      const popup = sentBodies()[1];
      expect(popup).toEqual({ v: 1, kind: 'popup', ext: '0.1.0', c: { 'settings.open': 1 } });
      expect((await storedState())?.popupDays).toEqual([]);
      expect(await popupAlarm()).toBe(0);
    });

    it('a day without use of the popup sends one report', async () => {
      await agree();
      await useAs('tourist');
      await pingOn('2027-02-02');
      expect(await popupAlarm()).toBe(0);
      onDay('2027-02-04');
      await sendPopupReport();
      expect(sentBodies()).toHaveLength(1);
    });

    it('tries a refused popup report again until a 2xx, and it never gains a number', async () => {
      await agree();
      await popupUse();
      request.mockImplementation(() => Promise.resolve(new Response(null, { status: 429 })));
      for (let i = 0; i < 4; i++) await ringPopupAlarm();
      expect((await storedState())?.popupDays).toMatchObject([{ counts: { 'settings.open': 1 } }]);
      request.mockImplementation(() => Promise.resolve(new Response(null, { status: 204 })));
      await ringPopupAlarm();
      expect(sentBodies()).toHaveLength(5);
      // Three tries on the first day, then the next day.
      const days = request.mock.calls.length;
      expect(days).toBe(5);
      for (const body of sentBodies()) {
        expect(body).toEqual({ v: 1, kind: 'popup', ext: '0.1.0', c: { 'settings.open': 1 } });
      }
      expect((await storedState())?.popupDays).toEqual([]);
      expect(await popupAlarm()).toBe(0);
    });

    it('keeps the popup report and the ping at least 10 minutes apart', async () => {
      await agree();
      await popupUse();
      onDay('2027-02-03');
      await useAs('tourist');
      await ringAlarm();
      expect(sentBodies()).toHaveLength(1);
      await browser.alarms.clear('telemetry-popup');
      await sendPopupReport();
      expect(sentBodies()).toHaveLength(1);
      expect(await popupAlarm()).toBeGreaterThanOrEqual(Date.now() + 600_000);
      await ringPopupAlarm();
      expect(sentBodies()).toHaveLength(2);
      vi.setSystemTime(Date.parse('2027-02-04T12:00:00Z'));
      await popupUse();
      vi.setSystemTime(Date.parse('2027-02-06T12:00:00Z'));
      await sendPopupReport();
      expect(sentBodies()).toHaveLength(3);
      await useAs('tourist');
      expect((await browser.alarms.get('telemetry-send'))?.scheduledTime).toBeGreaterThanOrEqual(Date.now() + 600_000);
    });

    it('keeps an error of the popup in the daily report, for the popup report cannot carry it', async () => {
      await agree();
      const error = { f: 'popup', n: 'TypeError', m: 'no node', at: ['popup.js:1:2'], k: 1 };
      await ask({ type: 'oc-usage-counts', counts: { 'settings.open': 1 }, errors: [error], facts: {} });
      expect(await pingOn('2027-02-02')).toMatchObject({ e: [error] });
      await ringPopupAlarm();
      expect(sentBodies()[1]).toEqual({ v: 1, kind: 'popup', ext: '0.1.0', c: { 'settings.open': 1 } });
    });

    it('off and Delete my data empty the counts of the pages and of the popup', async () => {
      const fill = async (): Promise<void> => {
        await agree();
        await useAs('tourist');
        await popupUse();
        expect((await storedState())?.days).toHaveLength(1);
        expect((await storedState())?.popupDays).toHaveLength(1);
      };
      await fill();
      await ask({ type: 'oc-usage-delete' });
      expect(await storedState()).toMatchObject({ days: [], popupDays: [] });
      expect(await popupAlarm()).toBe(0);
      await fill();
      await saveSettings({ usageCounts: 'off' });
      await vi.waitFor(async () => {
        expect(await storedState()).toMatchObject({ days: [], popupDays: [] });
        expect(await popupAlarm()).toBe(0);
      });
    });

    it('shows the popup report it will send', async () => {
      await agree();
      expect(((await ask({ type: 'oc-usage-view' })) as UsageView).popup).toBe('');
      await popupUse();
      const { popup, next } = (await ask({ type: 'oc-usage-view' })) as UsageView;
      expect((JSON.parse(next.body) as Ping).c).toEqual({});
      await ringPopupAlarm();
      expect(request.mock.calls[0]?.[1]?.body).toBe(popup);
    });

    it('never sends or stores an id or a handle without a yes', async () => {
      const ping = await pingOn('2027-02-02');
      for (const field of ['id', 'cv', 'h']) expect(ping).not.toHaveProperty(field);
      expect(JSON.stringify(await browser.storage.local.get(null))).not.toContain('tourist');
      await ask({ type: 'oc-usage-over-time', on: false, handle: 'tourist' });
      for (const field of ['id', 'cv', 'h']) expect(await pingOn('2027-02-03')).not.toHaveProperty(field);
      expect(await personOnDisk()).toEqual({
        handle: 'tourist',
        answer: 'no',
        version: 1,
        id: '',
        delivered: false,
        cardDays: [],
      });
    });

    it('after a yes names only the handle that agreed, and nobody while another or no handle is signed in', async () => {
      await agree();
      const id = await idOnDisk();
      expect(await pingOn('2027-02-02')).toMatchObject({ id, cv: 1, h: 'tourist' });
      for (const [day, other] of [
        ['2027-02-03', 'jiangly'],
        ['2027-02-04', ''],
      ] as const) {
        const ping = await pingOn(day, other);
        for (const field of ['id', 'cv', 'h']) expect(ping).not.toHaveProperty(field);
      }
      expect(JSON.stringify(await browser.storage.local.get(null))).not.toContain('jiangly');
      // The counts of 4 February were made signed out, so the report of the 5th still names nobody.
      expect(await pingOn('2027-02-05')).not.toHaveProperty('id');
      expect(await pingOn('2027-02-06')).toMatchObject({ id, cv: 1 });
    });

    it('sends the handle until one report with it got a 2xx, then only the number, and again after a new yes', async () => {
      await agree();
      const id = await idOnDisk();
      request.mockImplementation(() => Promise.resolve(new Response(null, { status: 503 })));
      expect(await pingOn('2027-02-02')).toMatchObject({ id, h: 'tourist' });
      await ringAlarm();
      expect(sentBodies().at(-1)).toMatchObject({ id, h: 'tourist' });
      request.mockImplementation(() => Promise.resolve(new Response(null, { status: 204 })));
      expect(await pingOn('2027-02-03')).toMatchObject({ id, h: 'tourist' });
      for (const day of ['2027-02-04', '2027-02-05']) {
        const ping = await pingOn(day);
        expect(ping).toMatchObject({ id, cv: 1 });
        expect(ping).not.toHaveProperty('h');
      }
      await ask({ type: 'oc-usage-delete' });
      expect((await personOnDisk())?.delivered).toBe(false);
      await agree();
      // The counts of 5 February were made before this yes, and are deleted.
      expect(await pingOn('2027-02-06')).toMatchObject({ id: await idOnDisk(), h: 'tourist', c: {} });
      expect(await idOnDisk()).not.toBe(id);
    });

    it('gives a second handle its own answer and its own number', async () => {
      await agree();
      await ask({ type: 'oc-usage-over-time', on: true, handle: 'jiangly' });
      expect(await idOnDisk('jiangly')).toMatch(/^[0-9a-f-]{36}$/);
      expect(await idOnDisk('jiangly')).not.toBe(await idOnDisk());
      await ask({ type: 'oc-usage-over-time', on: false, handle: 'jiangly' });
      expect((await personOnDisk())?.answer).toBe('yes');
      expect((await personOnDisk('jiangly'))?.answer).toBe('no');
    });

    it('takes no yes without a handle, and a no without one for every handle', async () => {
      await agree('');
      expect((await storedState())?.overTime.people).toEqual([]);
      await agree();
      await ask({ type: 'oc-usage-over-time', on: false, handle: '' });
      expect((await personOnDisk())?.answer).toBe('no');
    });

    it('forgets the one yes for the whole browser that builds before the release kept', async () => {
      const state = await storedState();
      const old = { on: true, id: 'an-old-id', handle: 'tourist', answered: true, cardDays: [], toDelete: [] };
      await browser.storage.local.set({ [TELEMETRY_KEY]: { ...state, overTime: old } });
      expect(await pingOn('2027-02-02')).not.toHaveProperty('id');
      expect((await storedState())?.overTime).toEqual({ people: [], signedIn: '', pastIds: [], toDelete: [] });
    });

    it('cannot start while the counts are off, and ends when they go off', async () => {
      await agree();
      await saveSettings({ usageCounts: 'off' });
      await vi.waitFor(async () => {
        expect((await personOnDisk())?.answer).toBe('no');
      });
      await agree();
      expect((await personOnDisk())?.answer).toBe('no');
      await saveSettings({ usageCounts: 'on' });
      await vi.waitFor(async () => {
        expect((await storedState())?.noticeAt).toBeGreaterThan(0);
      });
      expect(await pingOn('2027-02-03')).not.toHaveProperty('id');
    });

    it('Delete my data ends sharing, asks the server and leaves no trace of the id', async () => {
      await agree();
      const id = await idOnDisk();
      await pingOn('2027-02-02');
      expect(await ask({ type: 'oc-usage-delete' })).toBe('deleted');
      const [url, init] = request.mock.calls.at(-1) ?? [];
      expect([url, init?.body]).toEqual(['http://127.0.0.1:9/v1/t2/delete', JSON.stringify({ id })]);
      const stored = JSON.stringify(await browser.storage.local.get(null));
      expect(stored).not.toContain(id);
      // The handle stays with its no, or the card would ask again.
      expect(await personOnDisk()).toMatchObject({ answer: 'no', id: '' });
      expect(await pingOn('2027-02-03')).not.toHaveProperty('id');
    });

    it('forgets the id before it asks the server, and a new yes makes a new id', async () => {
      await agree();
      const id = await idOnDisk();
      await pingOn('2027-02-02');
      let storedAtRequest = 'no request';
      request.mockImplementation(async () => {
        storedAtRequest = await idOnDisk();
        return new Response(null, { status: 204 });
      });
      await ask({ type: 'oc-usage-delete' });
      expect(request.mock.calls.at(-1)?.[0]).toBe('http://127.0.0.1:9/v1/t2/delete');
      expect(storedAtRequest).toBe('');
      await agree();
      const newId = await idOnDisk();
      expect(newId).toMatch(/^[0-9a-f-]{36}$/);
      expect(newId).not.toBe(id);
      await pingOn('2027-02-03');
      expect(await pingOn('2027-02-04')).toMatchObject({ id: newId });
      expect(JSON.stringify(sentBodies().slice(-2))).not.toContain(id);
    });

    it('a ping that is due while the data is deleted leaves no id behind', async () => {
      await agree();
      const id = await idOnDisk();
      onDay('2027-02-02');
      await useAs('tourist');
      await Promise.all([sendPing(), ask({ type: 'oc-usage-delete' })]);
      expect(JSON.stringify(await browser.storage.local.get(null))).not.toContain(id);
    });

    it('keeps asking the server each day when it does not answer', async () => {
      await agree();
      const id = await idOnDisk();
      request.mockRejectedValue(new TypeError('offline'));
      expect(await ask({ type: 'oc-usage-delete' })).toBe('waiting');
      expect((await browser.alarms.get('telemetry-delete'))?.name).toBe('telemetry-delete');
      expect((await storedState())?.overTime).toMatchObject({ people: [{ answer: 'no', id: '' }], toDelete: [{ id }] });
      expect(((await ask({ type: 'oc-usage-view' })) as UsageView).overTime.deleting).toBe(true);
      request.mockResolvedValue(new Response(null, { status: 204 }));
      await fakeBrowser.alarms.onAlarm.trigger({
        name: 'telemetry-delete',
        scheduledTime: 0,
        persistAcrossSessions: true,
      });
      await vi.waitFor(async () => {
        expect((await storedState())?.overTime.toDelete).toEqual([]);
      });
    });

    it('shows a preview of the ping without storing consent', async () => {
      const view = (await ask({ type: 'oc-usage-view', previewHandle: 'tourist' })) as UsageView;
      expect(JSON.parse(view.next.body)).toMatchObject({ cv: 1, h: 'tourist' });
      expect((await storedState())?.overTime.people).toEqual([]);
    });
  });
});
