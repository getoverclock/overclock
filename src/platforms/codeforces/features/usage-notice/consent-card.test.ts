import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { browser } from 'wxt/browser';

import type * as Consent from '@/telemetry/consent';
import { clickFromPageScript } from '@@/tools/test-setup/page-script-event';

import { showConsentCard } from './consent-card';
import { showNotice } from './notice';

const mode = vi.hoisted(() => ({ value: 'notice' }));
vi.mock('@/telemetry/consent', async (original) => ({
  ...(await original<typeof Consent>()),
  consentMode: () => mode.value,
}));
vi.stubEnv('OC_HANDLE_QUESTION', 'true');
vi.mock('@/core/features/extension-context', () => ({ isExtensionGone: () => false }));

const sendMessage = vi.spyOn(browser.runtime, 'sendMessage');

beforeEach(() => {
  document.body.replaceChildren();
  sendMessage.mockReset().mockResolvedValue(undefined);
  showConsentCard('tourist');
});

afterEach(() => {
  document.body.replaceChildren();
});

const answers = (): HTMLButtonElement[] => [
  ...document.querySelectorAll<HTMLButtonElement>('.oc-usage-card .oc-usage-answers button'),
];

describe('consent card', () => {
  it('says before the choice that the handle is sent, linked, kept encrypted apart, and can be deleted', () => {
    const text = document.querySelector('.oc-usage-card')?.textContent ?? '';
    expect(text).toContain('while you are signed in as tourist, and your handle until the server has it once');
    expect(text).toContain('The developer can then see who uses which feature');
    expect(text).toContain("Only the developer's private key can, and it is not on the server.");
    expect(text).toContain('Kept for 13 months after your last daily report.');
    expect(text).toContain('“Delete my data”');
  });

  it('has two equal buttons, a yes that names the act, and nothing chosen in advance', () => {
    expect(answers().map((button) => button.textContent)).toEqual(['No thanks', 'Share usage with my handle']);
    expect(new Set(answers().map((button) => button.className)).size).toBe(1);
    expect(document.querySelectorAll('.oc-usage-card input')).toHaveLength(0);
    expect(answers()).not.toContain(document.activeElement);
  });

  it('keeps the title, the close button and the answers out of the part that scrolls', () => {
    const body = document.querySelector('.oc-usage-card__body');
    expect(body?.querySelectorAll('.oc-usage-text')).toHaveLength(3);
    for (const part of ['h2', '[aria-label="Close without an answer"]', '.oc-usage-answers']) {
      expect(document.querySelector(`.oc-usage-card ${part}`)?.closest('.oc-usage-card__body')).toBeNull();
    }
  });

  it.each([
    [0, false],
    [1, true],
  ])('answer %i stores %s', async (index, on) => {
    answers()[index]?.click();
    await vi.waitFor(() => {
      expect(sendMessage).toHaveBeenLastCalledWith({ type: 'oc-usage-over-time', on, handle: 'tourist' });
    });
  });

  it.each([
    [0, 'No thanks'],
    [1, 'Share usage with my handle'],
  ])('answer %i, "%s", ignores a click of a page script', async (index, label) => {
    const button = answers()[index];
    expect(button?.textContent).toBe(label);
    if (button) clickFromPageScript(button);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(sendMessage).not.toHaveBeenCalled();
    expect(answers()).toHaveLength(2);
  });

  it('the first-run notice ignores a click of a page script', async () => {
    document.body.replaceChildren();
    const save = vi.spyOn(browser.storage.sync, 'set');
    showNotice();
    for (const button of answers()) clickFromPageScript(button);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(answers()).toHaveLength(2);
    expect(sendMessage).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });

  it.each([
    [0, 'Turn off', 'off'],
    [1, 'OK', 'on'],
  ])('answer %i of the notice, "%s", saves %s', async (index, label, usageCounts) => {
    document.body.replaceChildren();
    const save = vi.spyOn(browser.storage.sync, 'set');
    showNotice();
    expect(answers()[index]?.textContent).toBe(label);
    answers()[index]?.click();
    await vi.waitFor(() => {
      expect(save).toHaveBeenCalledWith({ settings: expect.objectContaining({ usageCounts }) as unknown });
    });
    expect(sendMessage).toHaveBeenCalledWith({ type: 'oc-usage-notice-shown' });
    await browser.storage.sync.clear();
    save.mockRestore();
  });

  it('a close without an answer stores only that the card was shown', async () => {
    document.querySelector<HTMLButtonElement>('[aria-label="Close without an answer"]')?.click();
    await vi.waitFor(() => {
      expect(sendMessage).toHaveBeenCalled();
    });
    expect(sendMessage.mock.calls).toEqual([[{ type: 'oc-usage-card-shown', handle: 'tourist' }]]);
  });
});

describe('keys of a card', () => {
  const press = (key: string, init: KeyboardEventInit = {}): boolean =>
    (document.activeElement ?? document.body).dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }),
    );
  const card = (): HTMLElement | null => document.querySelector('.oc-usage-card:not([hidden])');
  /** A page with a link in front of the card. */
  function pageWith(show: () => void): HTMLAnchorElement {
    document.body.innerHTML = '<a href="/">Codeforces</a><input>';
    show();
    const link = document.querySelector('a');
    if (!link) throw new Error('no link');
    link.focus();
    return link;
  }
  const question = (): void => {
    showConsentCard('tourist');
  };

  it.each([
    ['the handle question', question, true],
    ['the ask card', showNotice, true],
    ['the notice', showNotice, false],
  ] as const)('Escape on %s closes it without an answer: %s', async (name, show, closes) => {
    mode.value = name === 'the notice' ? 'notice' : 'ask';
    pageWith(show);
    const save = vi.spyOn(browser.storage.sync, 'set');
    press('Escape');
    expect(card() === null).toBe(closes);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(save).not.toHaveBeenCalled();
    expect(sendMessage.mock.calls.map(([message]) => (message as unknown as { type: string }).type)).toEqual(
      closes ? [name === 'the ask card' ? 'oc-usage-notice-shown' : 'oc-usage-card-shown'] : [],
    );
  });

  it.each([
    ['the handle question', question],
    ['the notice', showNotice],
  ] as const)('the first Tab goes to %s, and after its last control on from the page', (_name, show) => {
    const link = pageWith(show);
    expect(press('Tab')).toBe(false);
    expect(document.activeElement?.className).toBe('oc-usage-card__body');
    answers()[1]?.focus();
    // The browser moves on from the link, since the event is not prevented.
    expect(press('Tab')).toBe(true);
    expect(document.activeElement).toBe(link);
    expect(press('Tab')).toBe(true);
    expect(document.activeElement).toBe(link);
  });

  it('gives focus back when it closes, and then leaves the keys alone', () => {
    const link = pageWith(question);
    press('Tab');
    press('Escape');
    expect(document.activeElement).toBe(link);
    expect(press('Tab')).toBe(true);
    expect(press('Escape')).toBe(true);
  });

  it('leaves Escape to a field, an open layer and code that used the key', () => {
    pageWith(question);
    document.querySelector('input')?.focus();
    press('Escape');
    expect(card()).not.toBeNull();
    document.querySelector('a')?.focus();
    const used = (event: Event): void => {
      event.preventDefault();
    };
    document.addEventListener('keydown', used);
    press('Escape');
    document.removeEventListener('keydown', used);
    expect(card()).not.toBeNull();
    const layer = document.createElement('div');
    layer.setAttribute('role', 'dialog');
    document.body.append(layer);
    press('Escape');
    expect(card()).not.toBeNull();
  });
});
