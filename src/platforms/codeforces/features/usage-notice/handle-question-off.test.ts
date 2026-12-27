import { beforeEach, expect, it, vi } from 'vitest';
import { browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing/fake-browser';

import { usageSection } from '@/platforms/codeforces/settings-ui/usage-section';
import { DEFAULT_SETTINGS, saveSettings } from '@/settings/settings';
import type { UsageMessage } from '@/telemetry/messages';
import { CONSENT_VERSION, isCardDue, NO_OVER_TIME, type OverTime } from '@/telemetry/over-time';
import { readState, TELEMETRY_KEY, type TelemetryState } from '@/telemetry/state';
import { sendPing, startUsageCounts } from '@/telemetry/usage-counts';

import { usageNotice } from './index';

vi.mock('@/telemetry/server', () => ({ sendingServer: () => 'http://127.0.0.1:9' }));
vi.mock('@/core/features/extension-context', () => ({ isExtensionGone: () => false }));

const ID = '62bb4ab4-78b5-4aed-be79-ef5352aa6d64';
const PAST_ID = '0d1f4c9e-1111-4aed-be79-ef5352aa6d64';
/** What a browser holds that said yes while the question was on, before the server took the handle. */
const SHARED: OverTime = {
  people: [{ handle: 'tourist', answer: 'yes', version: CONSENT_VERSION, id: ID, delivered: false, cardDays: [] }],
  signedIn: 'tourist',
  pastIds: [PAST_ID],
  toDelete: [],
};
const YESTERDAY = '2027-03-09';
const TODAY = '2027-03-10';

const request = vi.fn<typeof fetch>();
const bodies = (): string[] => request.mock.calls.map(([, init]) => init?.body as string);
const ask = (message: UsageMessage): Promise<unknown> =>
  new Promise((resolve) => {
    void fakeBrowser.runtime.onMessage.trigger(message, {}, resolve);
  });
const store = (overTime: OverTime): Promise<void> => {
  const state = readState(
    {
      installDay: '2027-01-01',
      noticeDays: ['2027-01-01'],
      noticeAt: Date.parse('2027-01-01'),
      activeDays: 20,
      days: [{ day: YESTERDAY, counts: { 'peek.open': 1 }, by: 'tourist' }],
      overTime,
    },
    TODAY,
  );
  return browser.storage.local.set({ [TELEMETRY_KEY]: state });
};
const stored = async (): Promise<TelemetryState | undefined> =>
  (await browser.storage.local.get<Record<string, TelemetryState>>(TELEMETRY_KEY))[TELEMETRY_KEY];

beforeEach(async () => {
  fakeBrowser.reset();
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${TODAY}T12:00:00Z`) });
  let last: Promise<unknown> = Promise.resolve();
  const locks = {
    request: (_name: string, run: () => Promise<unknown>) => (last = last.then(run, run)),
  };
  Object.defineProperty(navigator, 'locks', { configurable: true, value: locks });
  vi.stubGlobal('fetch', request);
  browser.permissions.contains = vi.fn().mockResolvedValue(false) as typeof browser.permissions.contains;
  browser.runtime.getManifest = () => ({ manifest_version: 3, name: 'Overclock', version: '1.0.0' });
  request.mockReset().mockResolvedValue(new Response(null, { status: 204 }));
  vi.spyOn(browser.runtime, 'sendMessage').mockImplementation(((message: UsageMessage) =>
    ask(message)) as typeof browser.runtime.sendMessage);
  document.body.innerHTML = '<div class="lang-chooser"><a href="/profile/tourist">tourist</a></div>';
  startUsageCounts();
  await saveSettings({ usageCounts: 'on' });
});

it('a stored yes and a signed-in handle give a report without handle, number and consent version', async () => {
  await store(SHARED);
  await ask({ type: 'oc-usage-counts', counts: { 'peek.open': 1 }, errors: [], facts: { handle: 'tourist' } });
  await ask({ type: 'oc-usage-counts', counts: { 'settings.open': 1 }, errors: [], facts: {} });
  await sendPing();
  expect(bodies()).toHaveLength(1);
  expect(JSON.parse(bodies()[0] ?? '{}')).toMatchObject({ c: { 'peek.open': 1 } });
  for (const field of ['id', 'cv', 'h']) expect(JSON.parse(bodies()[0] ?? '{}')).not.toHaveProperty(field);
  expect(bodies().join()).not.toMatch(new RegExp(`tourist|${ID}|${PAST_ID}`));
});

it('takes no new yes', async () => {
  await store(NO_OVER_TIME);
  await ask({ type: 'oc-usage-over-time', on: true, handle: 'tourist' });
  expect((await stored())?.overTime).toEqual(NO_OVER_TIME);
});

it('the card is never due', async () => {
  const facts = { installDay: '2027-01-01', activeDays: 20, noticeDays: ['2027-01-01'] };
  const oldYes = { ...SHARED, people: SHARED.people.map((person) => ({ ...person, version: CONSENT_VERSION - 1 })) };
  for (const overTime of [NO_OVER_TIME, SHARED, oldYes]) {
    expect(isCardDue({ ...facts, overTime }, 'on', TODAY, 'tourist')).toBe(false);
  }
  await store(NO_OVER_TIME);
  await usageNotice.start({} as never);
  expect(document.querySelector('.oc-usage-card')).toBeNull();
});

it('the settings have no switch for it, and Delete my data only where a number is left', async () => {
  const draw = async (overTime: OverTime): Promise<HTMLElement> => {
    await store(overTime);
    const section = usageSection({ ...DEFAULT_SETTINGS, usageCounts: 'on' }, () => Promise.resolve());
    document.body.append(section);
    section.querySelector<HTMLButtonElement>('[aria-controls="oc-usage-details"]')?.click();
    await vi.waitFor(() => {
      expect(section.querySelector('.oc-usage-view')).not.toBeNull();
    });
    return section;
  };
  const fresh = await draw(NO_OVER_TIME);
  expect(fresh.querySelectorAll('[role="switch"]')).toHaveLength(1);
  expect(fresh.textContent).not.toMatch(/with (my|your) handle|random number|your number|Delete my data/i);

  const shared = await draw(SHARED);
  expect(shared.querySelectorAll('[role="switch"]')).toHaveLength(1);
  expect(shared.textContent).toContain('Off for tourist.');
  const button = shared.querySelector<HTMLButtonElement>('[aria-label="Delete my data"]');
  expect(button).not.toBeNull();
  button?.click();
  await vi.waitFor(() => {
    expect(shared.querySelector('[role="status"]')?.textContent).toContain('Deleted.');
  });
  expect(bodies()).toEqual([ID, PAST_ID].map((id) => JSON.stringify({ id })));
  expect(request.mock.calls.every(([url]) => url === 'http://127.0.0.1:9/v1/t2/delete')).toBe(true);
  expect(JSON.stringify(await stored())).not.toMatch(new RegExp(`${ID}|${PAST_ID}`));
});
