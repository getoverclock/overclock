import { fakeBrowser } from 'wxt/testing/fake-browser';

import { el } from '@/core/dom/create-element';
import { emitPageEvent } from '@/platforms/codeforces/page-events';
import { supportLinks } from '@/platforms/codeforces/support-links';
import { getSettings, saveSettings } from '@/settings/settings';
import { DEFAULT_TOP_BAR } from '@/themes/bar-styles';
import { findPaletteTheme } from '@/themes/themes';
import { clickFromPageScript } from '@@/tools/test-setup/page-script-event';

import { settingsPanel } from '.';
import { themeCards, themeCardStylesheet } from './theme-cards';

const openPanel = (): HTMLDialogElement | null => document.querySelector('.oc-settings-panel[open]');
const card = (choice: string): HTMLElement => {
  const node = openPanel()?.querySelector<HTMLElement>(`.oc-theme-card[data-choice="${choice}"]`);
  if (!node) throw new Error(`no ${choice} card`);
  return node;
};
const switchOf = (label: string): HTMLInputElement => {
  const row = [...(openPanel()?.querySelectorAll('.oc-settings__row') ?? [])].find(
    (node) => node.querySelector('.oc-settings__text')?.textContent === label,
  );
  const input = row?.querySelector('input');
  if (!input) throw new Error(`no ${label} switch`);
  return input;
};
const press = (target: Element | null, key: string): void => {
  target?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
};

/** Waits for the state itself. Vitest gives up after 1 s, which a busy computer needs for one save. */
const until = (check: () => void | Promise<void>): Promise<void> => vi.waitFor(check, { timeout: 15_000 });

describe('Customize Overclock panel', () => {
  const entry = el('button', { type: 'button', 'data-oc-settings-entry': '' }, 'Customize Overclock');
  // No service worker answers here, so the row Home logo cannot load its picker.
  const errors: unknown[] = [];

  beforeAll(async () => {
    fakeBrowser.reset();
    vi.spyOn(console, 'error').mockImplementation((words) => errors.push(words));
    vi.spyOn(fakeBrowser.runtime, 'getManifest').mockReturnValue({ version: '1.0.3' } as never);
    Object.assign(fakeBrowser.storage.local, { getBytesInUse: () => Promise.resolve(0) });
    await saveSettings({ theme: 'overclock-light' });
    document.body.append(entry);
    await settingsPanel.start(new URL('https://codeforces.com/problemset'));
    entry.focus();
    emitPageEvent('oc-open-settings');
    await until(() => {
      expect(openPanel()).not.toBeNull();
    });
  });

  it('opens from the page event with every group of the popup in its order, and the top bar after the theme', () => {
    expect([...(openPanel()?.querySelectorAll('.oc-settings__label') ?? [])].map((node) => node.textContent)).toEqual([
      'Theme',
      'Top bar',
      'Spoilers',
      'Problem page',
      'Other pages',
      'Display',
      'Verdict alerts',
      'Sound',
      'Your data',
      'Storage',
      'Usage counts',
      'Credits',
    ]);
    expect(openPanel()?.getAttribute('aria-label')).toBe('Customize Overclock');
    expect(openPanel()?.querySelector('[data-backup="export"]')).not.toBeNull();
    expect(openPanel()?.querySelector('[data-backup="import"]')).not.toBeNull();
  });

  it('says so in the row Home logo when its picker does not load', async () => {
    await until(() => {
      expect(openPanel()?.querySelector('.oc-home-mark-region')?.textContent).toBe(
        'The logos could not be read. Reload the page and try again.',
      );
    });
    expect(errors).toEqual(['[Overclock] the home marks did not load']);
  });

  it('ends with the version, and with a link for each support address of the build', () => {
    const foot = openPanel()?.querySelector('.oc-settings-panel__foot');
    const { report, email, privacy } = supportLinks();
    const links = [report || email ? 'Report a problem' : [], privacy ? 'Privacy' : []].flat();
    expect(foot?.textContent).toBe(`v1.0.3${links.join('')}`);
    expect(foot?.nextElementSibling).toBeNull();
    expect(foot?.querySelectorAll('a')).toHaveLength(links.length);
  });

  it('has a button that opens the page where Chrome can be asked for notifications, and the switch once allowed', async () => {
    const send = vi.spyOn(fakeBrowser.runtime, 'sendMessage');
    const row = (): HTMLElement | null | undefined =>
      openPanel()?.querySelector<HTMLElement>('[data-setting="verdictNotifications"]');
    expect(row()?.textContent).toContain('Desktop notification');
    expect(row()?.querySelector('input')).toBeNull();
    const button = row()?.querySelector('button');
    expect(button?.textContent).toBe('Allow in Chrome');
    expect(button?.disabled).toBe(false);
    let isAllowed = false;
    send.mockImplementation(((message: { type: string }) =>
      Promise.resolve(message.type === 'oc-notifications-allowed' ? isAllowed : undefined)) as never);
    button?.click();
    expect(send).toHaveBeenCalledWith({ type: 'oc-data-page-open', action: 'notifications' });
    isAllowed = true;
    document.dispatchEvent(new Event('visibilitychange'));
    await until(() => {
      expect(row()?.querySelector('input')?.checked).toBe(true);
    });
    send.mockRestore();
  });

  it('changes nothing for a page script that clicks its controls', async () => {
    const before = await getSettings();
    clickFromPageScript(switchOf('Hide problem tags'));
    clickFromPageScript(card('overclock-dark'));
    clickFromPageScript(openPanel()?.querySelector('[data-value="narrow"]'));
    clickFromPageScript(openPanel()?.querySelector('[aria-label="Problem ratings"] [data-value="hidden"]'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(await getSettings()).toEqual(before);
    expect(switchOf('Hide problem tags').checked).toBe(before.hideTags);
  });

  it('saves the rating mode the person picks', async () => {
    openPanel()?.querySelector<HTMLElement>('[aria-label="Problem ratings"] [data-value="color"]')?.click();
    await until(async () => {
      expect((await getSettings()).ratingDisplay).toBe('color');
    });
  });

  it('saves a top bar option, then Undo brings back the bar from before the panel opened', async () => {
    const undo = (): HTMLButtonElement | undefined =>
      [...(openPanel()?.querySelectorAll('button') ?? [])].find((node) => node.textContent === 'Undo');
    expect(undo()?.hidden).toBe(true);
    openPanel()?.querySelector<HTMLElement>('[aria-label="Top bar stays in view"] [data-value="always"]')?.click();
    await until(() => {
      expect(undo()?.hidden).toBe(false);
    });
    expect((await getSettings()).topBar).toEqual({ ...DEFAULT_TOP_BAR, sticky: 'always' });
    undo()?.click();
    await until(() => {
      expect(undo()?.hidden).toBe(true);
    });
    expect((await getSettings()).topBar).toEqual(DEFAULT_TOP_BAR);
  });

  it('saves a switch, and shows a change saved in another place', async () => {
    switchOf('Solve counts on contest pages').click();
    await until(async () => {
      expect((await getSettings()).contestSolveCounts).toBe(false);
    });
    expect(switchOf('Hide problem tags').checked).toBe(false);
    await saveSettings({ hideTags: true });
    await until(() => {
      expect(switchOf('Hide problem tags').checked).toBe(true);
    });
    expect(switchOf('Solve counts on contest pages').checked).toBe(false);
  });

  it('applies a theme card on click and marks only that card as current', async () => {
    expect(card('overclock-light').getAttribute('aria-pressed')).toBe('true');
    card('tokyo-night').click();
    await until(async () => {
      expect((await getSettings()).theme).toBe('tokyo-night');
    });
    await until(() => {
      expect(card('tokyo-night').getAttribute('aria-pressed')).toBe('true');
    });
    const pressed = openPanel()?.querySelectorAll<HTMLElement>('.oc-theme-card[aria-pressed="true"]');
    expect([...(pressed ?? [])].map((node) => node.dataset.choice)).toEqual(['tokyo-night']);
  });

  it('switches to Match system with the last light and dark themes picked, and to Classic', async () => {
    card('auto').click();
    await until(async () => {
      expect(await getSettings()).toMatchObject({
        theme: 'auto',
        lightTheme: 'overclock-light',
        darkTheme: 'tokyo-night',
      });
    });
    await until(() => {
      expect(card('auto').getAttribute('aria-pressed')).toBe('true');
    });
    expect(card('tokyo-night').querySelector('.oc-theme-card__note')?.textContent).toBe('System dark');
    expect(card('auto').querySelectorAll('.oc-theme-card__page')).toHaveLength(2);
    card('classic').click();
    await until(async () => {
      expect((await getSettings()).theme).toBe('classic');
    });
  });

  it('closes on Escape and gives focus back to the entry that opened it', () => {
    press(card('classic'), 'Escape');
    expect(openPanel()).toBeNull();
    expect(document.activeElement).toBe(entry);
  });
});

describe('theme cards', () => {
  const choice = { theme: 'nord', lightTheme: 'github-light', darkTheme: 'nord' };

  it('give each small page the colors of its own theme, from the theme data', () => {
    const nord = findPaletteTheme('nord');
    if (!nord) throw new Error('no nord theme');
    const css = themeCardStylesheet([nord]);
    expect(css).toContain(".oc-theme-card__page[data-theme='nord'] {");
    expect(css).toContain(`--site-bg: ${nord.colors.bg};`);
    expect(css).toContain(`--site-accent: ${nord.colors.accent};`);
    expect(css).toContain('--rank-red: ');
  });

  it('are one tab stop: the current card, with the arrow keys, Home and End moving among them', () => {
    const picker = themeCards(choice, () => undefined);
    document.body.append(picker);
    const cards = [...picker.querySelectorAll<HTMLElement>('.oc-theme-card')];
    expect(cards.filter((node) => node.tabIndex === 0).map((node) => node.dataset.choice)).toEqual(['nord']);
    const nord = cards.find((node) => node.dataset.choice === 'nord');
    if (!nord) throw new Error('no nord card');
    nord.focus();
    press(nord, 'ArrowRight');
    expect(document.activeElement).toBe(cards[cards.indexOf(nord) + 1]);
    press(document.activeElement, 'Home');
    expect((document.activeElement as HTMLElement).dataset.choice).toBe('classic');
    press(document.activeElement, 'End');
    expect(document.activeElement).toBe(cards.at(-1));
    expect(cards.filter((node) => node.tabIndex === 0)).toEqual([cards.at(-1)]);
    picker.remove();
  });

  const choicesFor = (theme: string, ids: readonly string[]): unknown[] => {
    const chosen: unknown[] = [];
    const picker = themeCards({ ...choice, theme }, (next) => chosen.push(next));
    for (const id of ids) picker.querySelector<HTMLElement>(`.oc-theme-card[data-choice="${id}"]`)?.click();
    return chosen;
  };

  it('keep Match system on when a theme is chosen under it: the theme becomes its light or its dark one', () => {
    expect(choicesFor('auto', ['solarized-light', 'tokyo-night'])).toEqual([
      { theme: 'auto', lightTheme: 'solarized-light', darkTheme: 'nord' },
      { theme: 'auto', lightTheme: 'github-light', darkTheme: 'tokyo-night' },
    ]);
  });

  it('show the chosen theme itself while Match system is off', () => {
    expect(choicesFor('nord', ['tokyo-night'])).toEqual([
      { theme: 'tokyo-night', lightTheme: 'github-light', darkTheme: 'tokyo-night' },
    ]);
  });

  it('keep the light and the dark theme when Classic or Match system is chosen', () => {
    expect(choicesFor('auto', ['classic', 'auto'])).toEqual([
      { theme: 'classic', lightTheme: 'github-light', darkTheme: 'nord' },
      { theme: 'auto', lightTheme: 'github-light', darkTheme: 'nord' },
    ]);
  });
});
