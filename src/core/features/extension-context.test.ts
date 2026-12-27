import { fakeBrowser } from 'wxt/testing/fake-browser';
import { ContentScriptContext } from 'wxt/utils/content-script-context';

import { isExtensionGone, onExtensionGone, showReloadNotice, watchExtensionContext } from './extension-context';
import { keepForReload } from './reload-text';

describe('extension context', () => {
  const ctx = new ContentScriptContext('test');
  const ownButton = document.createElement('button');
  const pageLink = document.createElement('a');
  const pageField = document.createElement('textarea');
  const codeField = document.createElement('textarea');
  const handled: string[] = [];
  let timesLost = 0;

  beforeAll(() => {
    watchExtensionContext(ctx, '.message.written');
    const panel = document.createElement('div');
    panel.className = 'oc oc-quickbar';
    ownButton.className = 'oc-btn';
    codeField.setAttribute('data-oc-works-alone', '');
    codeField.addEventListener('input', () => handled.push('input'));
    panel.append(ownButton, codeField);
    onExtensionGone(() => timesLost++);
    pageLink.href = '#native';
    document.body.append(panel, pageLink, pageField);
    for (const node of [ownButton, pageLink, pageField])
      node.addEventListener('click', () => handled.push(node.tagName));
    document.addEventListener('keydown', (event) => handled.push(`key:${(event.target as Element).tagName}`));
  });

  beforeEach(() => {
    handled.length = 0;
  });

  it('lets every click through while the extension is there', () => {
    ownButton.click();
    expect(isExtensionGone()).toBe(false);
    expect(handled).toEqual(['BUTTON']);
    expect(document.querySelector('.oc-reload-notice')).toBeNull();
  });

  it('stops Overclock controls and shows one reload notice once the extension is gone', () => {
    ctx.notifyInvalidated();
    ownButton.click();
    ownButton.click();
    expect(isExtensionGone()).toBe(true);
    expect(handled).toEqual([]);
    expect(document.querySelectorAll('.oc-reload-notice')).toHaveLength(1);
  });

  it('promises a text back only while the tab holds it, and else asks to copy it', () => {
    const notice = (): string => document.querySelector('.oc-reload-notice')?.textContent ?? '';
    expect(notice()).not.toContain('are back');
    expect(keepForReload('note', '4A', 'Even')).toBe(true);
    expect(notice()).toContain('the code, notes and comments you wrote here are back');
    vi.stubGlobal('sessionStorage', {
      setItem: () => {
        throw new Error('full');
      },
    });
    expect(keepForReload('note', '4A', 'Even and over 2')).toBe(false);
    vi.unstubAllGlobals();
    expect(notice()).toContain('Copy your text first');
    expect(notice()).not.toContain('are back');
    keepForReload('note', '4A', '');
    expect(notice()).not.toMatch(/are back|Copy/);
  });

  it('asks to copy a message, which is never kept', () => {
    const notice = (): string => document.querySelector('.oc-reload-notice')?.textContent ?? '';
    document.querySelector<HTMLButtonElement>('.oc-reload-notice-close')?.click();
    const message = document.createElement('form');
    message.className = 'message written';
    document.body.append(message);
    ownButton.click();
    expect(notice()).toContain('Copy your message first');
    message.remove();
  });

  it('tells the features, and lets the code field go on', () => {
    expect(timesLost).toBe(1);
    codeField.dispatchEvent(new Event('input', { bubbles: true }));
    expect(handled).toEqual(['input']);
  });

  it('keeps Codeforces links and typing in its own fields working', () => {
    pageLink.click();
    pageField.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
    expect(handled).toEqual(['A', 'key:TEXTAREA']);
  });

  it('keeps the notice buttons working', () => {
    document.querySelector<HTMLButtonElement>('.oc-reload-notice-close')?.click();
    expect(document.querySelector('.oc-reload-notice')).toBeNull();
  });

  it('shows a closed notice again when a control that does nothing is pressed', () => {
    ownButton.click();
    expect(document.querySelectorAll('.oc-reload-notice')).toHaveLength(1);
  });
});

describe('the reload notice beside dialogs', () => {
  const notices = (): Element[] => [...document.querySelectorAll('.oc-reload-notice')];
  const closeNotice = (): void => document.querySelector<HTMLButtonElement>('.oc-reload-notice-close')?.click();
  const openDialog = (className = 'oc oc-sheet'): HTMLDialogElement => {
    const dialog = document.createElement('dialog');
    dialog.className = className;
    document.body.append(dialog);
    dialog.showModal();
    return dialog;
  };
  const placed = async (place: Element): Promise<void> => {
    await vi.waitFor(() => {
      expect(notices().map((notice) => notice.parentElement)).toEqual([place]);
    });
  };

  beforeEach(() => {
    closeNotice();
    // happy-dom does not know `:modal`.
    const matches = Reflect.get(Element.prototype, 'matches') as (this: Element, selector: string) => boolean;
    vi.spyOn(HTMLDialogElement.prototype, 'matches').mockImplementation(function (this: Element, selector: string) {
      return selector.includes(':modal') ? this.hasAttribute('open') : matches.call(this, selector);
    });
  });

  afterEach(() => {
    closeNotice();
    vi.restoreAllMocks();
    for (const dialog of document.querySelectorAll('dialog')) dialog.remove();
  });

  it('opens inside our open dialog, which makes the rest of the page dead', async () => {
    const sheet = openDialog();
    showReloadNotice();
    await placed(sheet);
    expect(notices()[0]?.getAttribute('role')).toBe('status');
  });

  it('goes into a dialog that opens later, and a screen reader does not read it again', async () => {
    showReloadNotice();
    await placed(document.body);
    const sheet = openDialog();
    await placed(sheet);
    sheet.close();
    await placed(document.body);
    expect(notices()[0]?.hasAttribute('role')).toBe(false);
    keepForReload('note', '5B', 'New words');
    expect(notices()[0]?.getAttribute('role')).toBe('status');
    keepForReload('note', '5B', '');
  });

  it('follows two dialogs on top of each other', async () => {
    const lower = openDialog();
    showReloadNotice();
    const upper = openDialog('oc oc-dialog');
    await placed(upper);
    lower.close();
    await placed(upper);
    lower.showModal();
    await placed(lower);
    lower.close();
    await placed(upper);
    upper.close();
    await placed(document.body);
  });

  it('comes back when the dialog is taken out of the page', async () => {
    const sheet = openDialog();
    showReloadNotice();
    await placed(sheet);
    sheet.remove();
    await placed(document.body);
  });

  it('never goes into a dialog of the site', async () => {
    const ours = openDialog();
    showReloadNotice();
    await placed(ours);
    const theirs = openDialog('site-dialog');
    await placed(document.body);
    theirs.close();
    await placed(ours);
  });

  it('leaves the focus and the caret in the field', async () => {
    showReloadNotice();
    const sheet = openDialog();
    const field = document.createElement('textarea');
    sheet.append(field);
    field.value = 'my note';
    field.focus();
    field.setSelectionRange(3, 3);
    await placed(sheet);
    expect(document.activeElement).toBe(field);
    expect([field.selectionStart, field.selectionEnd, field.value]).toEqual([3, 3, 'my note']);
  });

  it('stays closed when a dialog opens after the person dismissed it', async () => {
    showReloadNotice();
    closeNotice();
    openDialog();
    await new Promise((resolve) => setTimeout(resolve));
    expect(notices()).toHaveLength(0);
  });
});

describe('a script that the tab loads later, with its own copy of the module', () => {
  it('sees by the browser that the extension is gone', async () => {
    vi.resetModules();
    const copy = await import('./extension-context');
    const { id } = fakeBrowser.runtime;
    expect(copy.isExtensionGone()).toBe(false);
    Object.assign(fakeBrowser.runtime, { id: undefined });
    try {
      expect(copy.isExtensionGone()).toBe(true);
    } finally {
      Object.assign(fakeBrowser.runtime, { id });
    }
  });
});
