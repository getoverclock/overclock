import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { fakeBrowser } from 'wxt/testing/fake-browser';

import { getSettings, saveSettings } from '@/settings/settings';

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
const appearance = (): HTMLElement => document.querySelector<HTMLElement>('#appearance')!;
const find = (selector: string): HTMLElement => {
  const node = document.querySelector<HTMLElement>(selector);
  if (!node) throw new Error(`no ${selector}`);
  return node;
};
const press = (target: HTMLElement, key: string): void => {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
};
const clickFocused = (target: HTMLElement): void => {
  target.focus();
  target.click();
};

describe('popup', () => {
  beforeAll(async () => {
    fakeBrowser.reset();
    vi.spyOn(fakeBrowser.runtime, 'getManifest').mockReturnValue({ version: '0.0.0' } as never);
    vi.spyOn(fakeBrowser.tabs, 'query').mockResolvedValue([] as never);
    vi.spyOn(fakeBrowser.permissions, 'contains').mockResolvedValue(false as never);
    Object.assign(fakeBrowser.storage.local, { getBytesInUse: () => Promise.resolve(0) });
    Object.defineProperty(document, 'fonts', { value: { ready: Promise.resolve() }, configurable: true });
    const appendToHead = document.head.append.bind(document.head);
    vi.spyOn(document.head, 'append').mockImplementation((...nodes) => {
      for (const node of nodes) {
        if (node instanceof HTMLLinkElement) node.dispatchEvent(new Event('load'));
        else appendToHead(node);
      }
    });
    const html = readFileSync(join(import.meta.dirname, 'index.html'), 'utf8');
    document.body.innerHTML =
      /<body[^>]*>([\s\S]*)<\/body>/.exec(html)?.[1]?.replace(/<script[\s\S]*<\/script>/, '') ?? '';
    await saveSettings({ theme: 'overclock-light' });
    await import('./main');
    await vi.waitFor(() => find('.oc-themes__add'));
  });

  it('keeps the pasted text and focus when the pasted theme is not valid JSON, and says why in plain words', async () => {
    clickFocused(find('.oc-themes__add'));
    const textarea = find('#add-theme textarea') as HTMLTextAreaElement;
    textarea.value = '{not json';
    const add = find('[data-add="paste"]');
    clickFocused(add);
    await vi.waitFor(() => {
      expect(find('.oc-addtheme__error').textContent).not.toBe('');
    });
    expect(find('.oc-addtheme__error').textContent).toBe(
      "The pasted text is not valid theme JSON: Expected property name or '}' at line 1 column 2",
    );
    expect(find('#add-theme textarea')).toBe(textarea);
    expect(textarea.value).toBe('{not json');
    expect(document.activeElement).toBe(add);
  });

  it('closes the Add theme panel on Escape and returns focus to its button', () => {
    press(find('#add-theme textarea'), 'Escape');
    expect(document.querySelector('#add-theme')).toBeNull();
    expect(find('.oc-themes__add').getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(find('.oc-themes__add'));
  });

  it('closes an open theme picker on Escape, ending the preview, and returns focus to its button', async () => {
    find('[data-mode="system"]').click();
    await vi.waitFor(() => find('.oc-themepicks .oc-themes'));
    const list = find('.oc-themepicks .oc-themes');
    const kind = list.dataset.kind;
    list.focus();
    press(list, 'ArrowDown');
    expect(document.documentElement.dataset.ocTheme).not.toBe(find(`.oc-themes [aria-selected="true"]`).dataset.id);
    press(list, 'Escape');
    const picker = find(`.oc-themepick[data-kind="${kind}"]`);
    expect(picker.getAttribute('aria-expanded')).toBe('false');
    expect(appearance().querySelector('.oc-themes')).toBeNull();
    expect(document.activeElement).toBe(picker);
    expect(document.documentElement.dataset.ocTheme).toBe((await getSettings())[`${kind}Theme` as 'lightTheme']);
  });

  it('closes the picker when a row is chosen', async () => {
    const picker = find('.oc-themepick[aria-expanded="false"]');
    picker.click();
    const row = find('.oc-themepicks .oc-themes .oc-theme[aria-selected="false"]');
    row.click();
    const closed = `.oc-themepick[data-kind="${picker.dataset.kind}"][aria-expanded="false"]`;
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(find(closed));
    });
    expect(appearance().querySelector('.oc-themes')).toBeNull();
  });

  it('has a switch for solve counts on contest pages that saves the setting', async () => {
    find('#all-settings').click();
    await vi.waitFor(() => {
      expect(find('#more').hidden).toBe(false);
    });
    const row = [...document.querySelectorAll<HTMLElement>('#more .oc-settings__row')].find(
      (node) => node.querySelector('.oc-settings__text')?.textContent === 'Solve counts on contest pages',
    );
    const input = row?.querySelector('input');
    expect(input?.checked).toBe(true);
    input?.click();
    await settle();
    await vi.waitFor(async () => {
      expect((await getSettings()).contestSolveCounts).toBe(false);
    });
  });

  it('starts with the theme and ends with the pause, over the foot', () => {
    const shown = [...document.querySelectorAll<HTMLElement>('main > section, body > section, footer')].filter(
      (node) => !node.hidden,
    );
    expect(shown.map((node) => node.querySelector('h2')?.textContent ?? node.id)).toEqual([
      'Theme',
      'Spoilers',
      'welcome',
      'pause',
      '',
    ]);
  });

  it('opens the welcome page again from its row', async () => {
    const create = vi.spyOn(fakeBrowser.tabs, 'create').mockResolvedValue({} as never);
    const close = vi.spyOn(window, 'close').mockImplementation(() => undefined);
    find('#open-welcome').click();
    await vi.waitFor(() => {
      expect(close).toHaveBeenCalledOnce();
    });
    expect(create.mock.calls[0]?.[0]?.url).toMatch(/\/welcome\.html$/);
  });

  it('says why Export or Clear failed instead of doing nothing', async () => {
    const failing = vi.spyOn(fakeBrowser.storage.local, 'get').mockRejectedValue(new Error('Storage is unavailable'));
    const row = (label: string): HTMLElement => {
      const found = [...document.querySelectorAll<HTMLElement>('#more .oc-settings__row')].find((node) =>
        node.querySelector('span')?.textContent.startsWith(label),
      );
      if (!found) throw new Error(`no ${label} row`);
      return found;
    };
    find('[data-backup="export"]').click();
    await vi.waitFor(() => {
      expect(row('Back up your data').querySelector('small')?.textContent).toBe('Storage is unavailable');
    });
    row('Cached data').querySelector('button')?.click();
    await vi.waitFor(() => {
      expect(row('Cached data').querySelector('small')?.textContent).toBe('Storage is unavailable');
    });
    failing.mockRestore();
  });
});
