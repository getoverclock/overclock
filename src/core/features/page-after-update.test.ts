import { fakeBrowser } from 'wxt/testing/fake-browser';
import { ContentScriptContext } from 'wxt/utils/content-script-context';

import * as extensionContext from './extension-context';
import * as reloadText from './reload-text';

const { onExtensionGone, reloadUnlessTextIsLost, watchExtensionContext } = extensionContext;
const notice = (): HTMLElement | null => document.querySelector('.oc-reload-notice');
const reloadButton = (): HTMLButtonElement => notice()!.querySelector('button')!;
const { id } = fakeBrowser.runtime;
const loseExtension = (): void => void Object.assign(fakeBrowser.runtime, { id: undefined });
const show = (state: DocumentVisibilityState): void => {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
};

describe('an open page once the extension was updated', () => {
  const reload = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(location, 'reload').mockImplementation(reload);
    reload.mockClear();
    sessionStorage.clear();
    watchExtensionContext(new ContentScriptContext('test'), 'form[data-written]');
  });

  afterEach(() => {
    loseExtension();
    vi.advanceTimersByTime(5000);
    notice()?.querySelector<HTMLElement>('.oc-reload-notice-close')?.click();
    Object.assign(fakeBrowser.runtime, { id });
    document.body.replaceChildren();
    document.documentElement.removeAttribute('data-oc-unkept-text');
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('asks for a reload by itself within 2 seconds', () => {
    vi.advanceTimersByTime(10_000);
    expect(notice()).toBeNull();
    loseExtension();
    vi.advanceTimersByTime(2000);
    expect(notice()?.textContent).toContain('Reload the page to go on');
  });

  it('stops looking once it has asked', () => {
    const looks = (): number => vi.getTimerCount();
    expect(looks()).toBe(1);
    loseExtension();
    vi.advanceTimersByTime(2000);
    expect(notice()).not.toBeNull();
    expect(looks()).toBe(0);
  });

  it('waits in a hidden tab, and asks as soon as the person comes back', () => {
    show('hidden');
    loseExtension();
    vi.advanceTimersByTime(60_000);
    expect(notice()).toBeNull();
    show('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(notice()).not.toBeNull();
  });

  it('tells every script of the tab once, also one with its own copy of this module', async () => {
    vi.resetModules();
    const copy = await import('./extension-context');
    const heard: string[] = [];
    onExtensionGone(() => heard.push('first'));
    copy.onExtensionGone(() => heard.push('copy'));
    onExtensionGone(() => heard.push('stopped'))();
    document.dispatchEvent(new Event('oc-extension-gone'));
    expect(heard).toEqual([]);
    loseExtension();
    vi.advanceTimersByTime(2000);
    document.dispatchEvent(new Event('oc-extension-gone'));
    expect(heard).toEqual(['first', 'copy']);
  });

  describe('a reload that Overclock offers', () => {
    const editor = (text: string): (() => void) =>
      reloadText.onKeepTextsNow(() => void reloadText.keepForReload('code', '4A', text));

    beforeEach(() => {
      loseExtension();
      vi.advanceTimersByTime(2000);
    });

    it('first lets each open editor keep its text', () => {
      const stop = editor('int main() {}');
      reloadButton().click();
      stop();
      expect(sessionStorage.getItem('oc-code-for-reload:4A')).toBe('int main() {}');
      expect(reload).toHaveBeenCalledOnce();
    });

    const failing: [string, Partial<Storage>][] = [
      [
        'refuses',
        {
          setItem: () => {
            throw new DOMException('denied', 'SecurityError');
          },
        },
      ],
      [
        'is full',
        {
          setItem: () => {
            throw new DOMException('full', 'QuotaExceededError');
          },
        },
      ],
      ['gives back another text', { setItem: () => undefined, getItem: () => 'int main() {' }],
    ];
    it.each(failing)('does not load the page when the storage %s', (_, storage) => {
      const stop = editor('int main() {}');
      vi.stubGlobal('sessionStorage', storage);
      expect(reloadUnlessTextIsLost()).toBe(false);
      stop();
      expect(reload).not.toHaveBeenCalled();
      expect(notice()?.textContent).toContain('Copy your text first');
      reloadButton().click();
      expect(reload).toHaveBeenCalledOnce();
    });

    it('does not drop a message, which is never kept', () => {
      const form = document.createElement('form');
      form.setAttribute('data-written', '');
      document.body.append(form);
      reloadButton().click();
      expect(reload).not.toHaveBeenCalled();
      expect(notice()?.textContent).toContain('Copy your message first');
      form.remove();
    });

    it('does not drop what stands in a form of Codeforces, unless this tab keeps it', () => {
      const field = document.createElement('textarea');
      document.body.append(field);
      field.value = 'My "question"\nabout A';
      field.dispatchEvent(new Event('input', { bubbles: true }));
      expect(reloadUnlessTextIsLost()).toBe(false);
      expect(notice()?.textContent).toContain('form of Codeforces');
      reloadText.keepForReload('comment', 'x', JSON.stringify({ text: field.value }));
      expect(reloadUnlessTextIsLost()).toBe(true);
      expect(reload).toHaveBeenCalledOnce();
    });
  });
});
