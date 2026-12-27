import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing/fake-browser';

import { FLAGS_KEY, type StoredFlags } from '@/core/availability/remote-flags';
import { DEFAULT_SETTINGS } from '@/settings/settings';
import { isNoticeDue } from '@/telemetry/consent';
import { dayAfter, utcDay } from '@/telemetry/days';
import { readState, TELEMETRY_KEY, type TelemetryState } from '@/telemetry/state';
import { ASK } from '@/telemetry/texts';
import { PALETTE_THEMES } from '@/themes/palette-themes';

const HTML = readFileSync(join(import.meta.dirname, 'index.html'), 'utf8');
const TODAY = utcDay(new Date());

const find = (selector: string): HTMLElement => {
  const node = document.querySelector<HTMLElement>(selector);
  if (!node) throw new Error(`no ${selector}`);
  return node;
};
const checkedValue = (name: string): string | undefined =>
  document.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)?.value;
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 20));
const press = async (selector: string): Promise<void> => {
  find(selector).click();
  await settle();
};
const storedSettings = async (): Promise<Record<string, unknown> | undefined> =>
  (await browser.storage.sync.get<Record<string, Record<string, unknown>>>('settings')).settings;
const usageState = async (): Promise<TelemetryState> =>
  readState((await browser.storage.local.get<Record<string, TelemetryState>>(TELEMETRY_KEY))[TELEMETRY_KEY], TODAY);
/** Whether Codeforces would ask `days` days from now. */
const asksAfter = async (days: number): Promise<boolean> => {
  const usage = ((await storedSettings())?.usageCounts ?? 'unset') as 'unset' | 'on' | 'off';
  return isNoticeDue(usage, 'ask', await usageState(), Date.parse(dayAfter(TODAY, days)));
};

const leave = vi.fn<() => void>();
const contains = vi.fn().mockResolvedValue(false);
const request = vi.fn().mockResolvedValue(true);

/** Opens the page as a new document, with the real service worker side of the usage counts behind it. */
async function openPage(): Promise<void> {
  vi.resetModules();
  // Nothing has a size here, so nothing is ever under the foot (`pnpm lab welcome` holds that part).
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = (): void => undefined;
    },
  );
  // A new body, so no listener of the page before it hears the keys.
  document.body.replaceWith(document.createElement('body'));
  document.body.innerHTML =
    /<body[^>]*>([\s\S]*)<\/body>/.exec(HTML)?.[1]?.replace(/<script[\s\S]*<\/script>/, '') ?? '';
  const { startUsageCounts } = await import('@/telemetry/usage-counts');
  startUsageCounts();
  const { startWelcome } = await import('./page');
  await startWelcome(leave);
}

async function switchOff(...off: string[]): Promise<void> {
  vi.stubEnv('OC_FLAGS_ADDRESS', 'https://flags.example/flags.json');
  await browser.storage.local.set({
    [FLAGS_KEY]: { askedAt: 1, file: { notice: '', rules: [{ off, upTo: null }] } } satisfies StoredFlags,
  });
}

beforeEach(() => {
  history.replaceState(null, '');
  fakeBrowser.reset();
  leave.mockReset();
  contains.mockReset().mockResolvedValue(false);
  request.mockReset().mockResolvedValue(true);
  browser.permissions.contains = contains as typeof browser.permissions.contains;
  browser.permissions.request = request as typeof browser.permissions.request;
  browser.runtime.getManifest = () => ({ manifest_version: 3, name: 'Overclock', version: '1.0.0' });
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: { request: (_name: string, run: () => Promise<unknown>) => run() },
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('skip', () => {
  it('saves nothing, asks for no permission and leaves the question to Codeforces', async () => {
    await openPage();
    await press('#skip');
    expect(leave).toHaveBeenCalledOnce();
    expect(await storedSettings()).toBeUndefined();
    expect(request).not.toHaveBeenCalled();
    expect((await usageState()).noticeDays).toEqual([]);
    expect(await asksAfter(0)).toBe(true);
  });

  it('counts no use before the person answered the question', async () => {
    const { tellUsage } = await import('@/telemetry/messages');
    const use = { type: 'oc-usage-counts', counts: { 'palette.open': 1 }, errors: [], facts: {} } as const;
    await openPage();
    await press('#skip');
    await tellUsage(use);
    await settle();
    expect((await usageState()).days).toEqual([]);
    // The same use counts after a yes, so the empty list above is the work of the question.
    await browser.storage.sync.set({ settings: { usageCounts: 'on' } });
    await settle();
    await tellUsage(use);
    await vi.waitFor(async () => {
      expect((await usageState()).days).toMatchObject([{ counts: { 'palette.open': 1 } }]);
    });
  });

  it('keeps a look that the person clicked, and nothing else', async () => {
    await openPage();
    expect(find('#skip').textContent).toBe('Start with defaults');
    await press('input[name="look"][value="overclock-dark"]');
    // The words follow: with a choice made, this is no start with the defaults any more.
    expect(find('#skip').textContent).toBe('Start with my choices');
    await press('#skip');
    const saved = await storedSettings();
    expect(saved?.theme).toBe('overclock-dark');
    expect({ ...saved, theme: 'classic' }).toEqual({ ...DEFAULT_SETTINGS });
  });

  it('leaves only after the last choice is saved', async () => {
    await openPage();
    const set = browser.storage.sync.set.bind(browser.storage.sync);
    let store = (): void => undefined;
    vi.spyOn(browser.storage.sync, 'set').mockImplementationOnce(async (items) => {
      await new Promise<void>((resolve) => (store = resolve));
      await set(items);
    });
    await press('input[name="look"][value="overclock-light"]');
    await press('#skip');
    expect(leave).not.toHaveBeenCalled();
    store();
    await vi.waitFor(() => {
      expect(leave).toHaveBeenCalledOnce();
    });
    expect((await storedSettings())?.theme).toBe('overclock-light');
  });
});

describe('the logo over the preview (D255)', () => {
  it('fills with every step, and its needle lights up only at the last one', async () => {
    await openPage();
    const seen: [string, boolean][] = [];
    for (const step of ['look', 'practice', 'counts', 'ready', 'look']) {
      await press(`[data-go="${step}"]`);
      const gauge = find('#gauge');
      seen.push([gauge.style.getPropertyValue('--turn'), gauge.classList.contains('is-lit')]);
    }
    expect(seen).toEqual([
      ['0.25', false],
      ['0.5', false],
      ['0.75', false],
      ['1', true],
      ['0.25', false],
    ]);
  });
});

describe('the question about usage counts', () => {
  beforeEach(async () => {
    await openPage();
    await press('[data-go="counts"]');
  });

  it('shows the whole approved text with two answers and none of them chosen', () => {
    expect(find('#h-counts').textContent).toBe(ASK.title);
    expect([...document.querySelectorAll('#counts dd')].map((node) => node.textContent)).toEqual([...ASK.text]);
    const answers = [...document.querySelectorAll<HTMLElement>('[data-answer]')];
    expect(answers.map((node) => node.textContent)).toEqual([ASK.no, ASK.yes]);
    expect(answers.map((node) => node.getAttribute('aria-pressed'))).toEqual(['false', 'false']);
    expect(answers.every((node) => node.className === '')).toBe(true);
    expect(find('#go').textContent).toBe('Skip question');
  });

  it.each(['on', 'off'] as const)('keeps the answer "%s", and Codeforces never asks again', async (value) => {
    await press(`[data-answer="${value}"]`);
    expect((await storedSettings())?.usageCounts).toBe(value);
    expect(find('#go').textContent).toBe('Next');
    for (const days of [0, 7, 30]) expect(await asksAfter(days)).toBe(false);
  });

  it('keeps the last answer when a person changes it at once', async () => {
    find('[data-answer="on"]').click();
    find('[data-answer="off"]').click();
    await settle();
    expect((await storedSettings())?.usageCounts).toBe('off');
  });

  it.each([
    ['Skip question', '#go'],
    ['Skip', '#skip'],
  ])('%s uses one of the 3 times, so Codeforces asks again a week later', async (_name, button) => {
    await press(button);
    if (button === '#go') await press('#go');
    expect(leave).toHaveBeenCalledOnce();
    expect(await storedSettings()).toBeUndefined();
    expect((await usageState()).noticeDays).toEqual([TODAY]);
    expect((await usageState()).noticeAt).toBe(0);
    expect(await asksAfter(0)).toBe(false);
    expect(await asksAfter(6)).toBe(false);
    expect(await asksAfter(7)).toBe(true);
  });
});

describe('the desktop notification', () => {
  const notification = '[data-switch="verdictNotifications"]';

  it('asks Chrome only on the press of the person, and turns on after a yes', async () => {
    await openPage();
    await press('#go');
    expect(request).not.toHaveBeenCalled();
    expect(find(notification).getAttribute('aria-checked')).toBe('false');
    find(notification).click();
    expect(request).toHaveBeenCalledExactlyOnceWith({ permissions: ['notifications'] });
    await settle();
    expect(find(notification).getAttribute('aria-checked')).toBe('true');
    expect((await storedSettings())?.verdictNotifications).toBe(true);
  });

  it('stays off after a refusal and says so', async () => {
    request.mockResolvedValue(false);
    await openPage();
    await press('#go');
    await press(notification);
    expect(find(notification).getAttribute('aria-checked')).toBe('false');
    expect(find('#rows').textContent).toContain('Chrome did not allow it, so this stays off.');
  });
});

describe('the choices', () => {
  it('save the same settings as the settings window', async () => {
    await openPage();
    await press('input[name="look"][value="overclock-dark"]');
    await press('#go');
    await press('[name="hideTags"][value="true"]');
    await press('[name="ratingDisplay"][value="color"]');
    await press('[name="problemLayout"][value="desk"]');
    await press('[data-switch="problemRowColours"]');
    expect(await storedSettings()).toMatchObject({
      theme: 'overclock-dark',
      hideTags: true,
      ratingDisplay: 'color',
      problemLayout: 'desk',
      problemLastSplit: 'desk',
      problemRowColours: false,
    });
  });

  it('offer the rows of a theme only in a theme', async () => {
    await openPage();
    await press('#go');
    expect(document.querySelector('[name="problemLayout"]')).toBeNull();
    await press('.lnk');
    expect((await storedSettings())?.theme).toMatch(/^overclock-(light|dark)$/);
    expect(document.querySelector('[name="problemLayout"]')).not.toBeNull();
  });

  it('show what is saved when a person opens the page again, and a look of the list ends Match my system', async () => {
    await browser.storage.sync.set({ settings: { theme: 'auto', hideTags: true, usageCounts: 'on' } });
    await openPage();
    expect(checkedValue('look')).toBe('auto');
    await press('#more-themes');
    await press('input[value="nord"]');
    expect(await storedSettings()).toMatchObject({ theme: 'nord', darkTheme: 'nord' });
    await press('[data-go="practice"]');
    expect(checkedValue('hideTags')).toBe('true');
    await press('[data-go="counts"]');
    expect(find('[data-answer="on"]').getAttribute('aria-pressed')).toBe('true');
    await press('#skip');
    expect((await usageState()).noticeDays).toEqual([]);
  });

  it('follow a change that arrives while the page is open', async () => {
    await openPage();
    await browser.storage.sync.set({ settings: { theme: 'overclock-dark' } });
    await vi.waitFor(() => {
      expect(checkedValue('look')).toBe('overclock-dark');
    });
  });

  it('list every theme of the product', async () => {
    await openPage();
    const main = [...document.querySelectorAll<HTMLInputElement>('input[name="look"]')].map(({ value }) => value);
    expect(main).toEqual(['classic', 'overclock-light', 'overclock-dark', 'auto']);
    await press('#more-themes');
    const listed = [...document.querySelectorAll<HTMLInputElement>('input[name="look"]')].map(({ value }) => value);
    const others = PALETTE_THEMES.map(({ id }) => id).filter((id) => !id.startsWith('overclock-'));
    expect(listed.toSorted()).toEqual(others.toSorted());
  });
});

describe('a part that a remote flag keeps off', () => {
  it('is not offered: themes', async () => {
    await switchOff('skin');
    await openPage();
    expect([...document.querySelectorAll<HTMLInputElement>('input[name="look"]')].map(({ value }) => value)).toEqual([
      'classic',
    ]);
    await press('#go');
    expect(document.querySelector('[name="problemLayout"], [data-switch="problemRowColours"], .lnk')).toBeNull();
  });

  it('is not offered: single settings and the question', async () => {
    await switchOff('setting:hideTags', 'setting:verdictNotifications', 'feature:usage-notice');
    await openPage();
    expect([...document.querySelectorAll('#steps button')].map((node) => node.textContent)).toEqual([
      'Look',
      'Practice',
      'Ready',
    ]);
    await press('#go');
    expect(document.querySelector('[name="hideTags"], [data-switch="verdictNotifications"]')).toBeNull();
    expect(document.querySelector('[name="ratingDisplay"]')).not.toBeNull();
    await press('#go');
    expect(find('#go').textContent).toBe('Open Codeforces');
    await press('#go');
    expect((await usageState()).noticeDays).toEqual([]);
  });
});

it('moves with the steps, the keys and the focus', async () => {
  await openPage();
  expect(find('#back').hidden).toBe(true);
  for (const name of ['practice', 'counts', 'ready']) {
    await press('#go');
    expect(document.activeElement).toBe(find(`#h-${name}`));
    expect(find('[aria-current="step"]').dataset.go).toBe(name);
  }
  expect(find('#skip').hidden).toBe(true);
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 's', bubbles: true }));
  expect(find('[data-tip="submit"]').getAttribute('aria-pressed')).toBe('true');
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
  expect(find('[data-tip="search"]').getAttribute('aria-pressed')).toBe('true');
  await press('#back');
  expect(find('[aria-current="step"]').dataset.go).toBe('counts');
});

describe('Enter', () => {
  const pressEnter = async (target: Element, repeat = false): Promise<void> => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, repeat }));
    await settle();
  };
  const currentStep = (): string | undefined => find('[aria-current="step"]').dataset.go;

  it('goes on from the page and from a choice, and leads to Codeforces without an answer', async () => {
    await openPage();
    await pressEnter(find('input[name="look"]:checked'));
    expect(currentStep()).toBe('practice');
    for (const name of ['counts', 'ready']) {
      await pressEnter(document.activeElement ?? document.body);
      expect(currentStep()).toBe(name);
    }
    expect(leave).not.toHaveBeenCalled();
    await pressEnter(document.body);
    expect(leave).toHaveBeenCalledOnce();
    expect(await storedSettings()).toBeUndefined();
  });

  it('only presses a button that has the focus, and a held key does not run through the steps', async () => {
    await openPage();
    await pressEnter(find('#more-themes'));
    await pressEnter(document.body, true);
    expect(currentStep()).toBe('look');
  });
});

it('opens again at the step of the history entry, so Back from Codeforces and a reload lose nothing', async () => {
  history.replaceState({ step: 'practice' }, '');
  await openPage();
  expect(find('[aria-current="step"]').dataset.go).toBe('practice');
});
