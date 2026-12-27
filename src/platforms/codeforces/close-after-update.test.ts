import '@@/tools/test-setup/popover-methods';

import { ContentScriptContext } from 'wxt/utils/content-script-context';

import { watchExtensionContext } from '@/core/features/extension-context';

import { openLayer } from './features/command-palette/palette-layer';
import { createHead } from './features/practice-view/head';
import { openSolutionViewer } from './features/problem-page/code-viewer';
import { pictureOverlayClose } from './skin/adapters/codeforces-popups';
import { openSideSheet } from './ui/side-sheet';

const button = (name: string): HTMLButtonElement => {
  const found = document.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`);
  if (!found) throw new Error(`No button "${name}"`);
  return found;
};
const pressEscape = (on: Element): void => {
  on.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
};

/** Each opens a layer over the page and returns whether it is still there. */
const openSheet = (): (() => boolean) => {
  const { element } = openSideSheet({ title: 'Customize Overclock', body: 'settings', modal: true });
  return () => element.hasAttribute('open');
};
const openViewer = (): (() => boolean) => {
  vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
  void openSolutionViewer('/contest/4', [{ id: 1, handle: 'me', verdict: 'OK' }] as never, 0).catch(() => undefined);
  const viewer = document.querySelector<HTMLDialogElement>('.oc-solview');
  return () => !!viewer?.open;
};
const openPalette = (): (() => boolean) => {
  const dialog = document.createElement('dialog');
  const field = document.createElement('input');
  dialog.className = 'oc oc-palette';
  dialog.append(field);
  const closeLayer = openLayer(dialog, field, () => {
    closeLayer();
  });
  return () => dialog.hasAttribute('open');
};

describe('a layer over the page after the extension was updated', () => {
  beforeAll(() => {
    const ctx = new ContentScriptContext('test');
    watchExtensionContext(ctx, '.message.written');
    ctx.notifyInvalidated();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it.each([
    ['a side sheet', openSheet],
    ['the solution viewer', openViewer],
  ])('closes by its cross and by a press beside it: %s', (_, open) => {
    const isOpen = open();
    expect(isOpen()).toBe(true);
    button('Close').click();
    expect(isOpen()).toBe(false);
    document.body.replaceChildren();
    const isOpenAgain = open();
    document.querySelector('dialog')?.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: -1 }));
    expect(isOpenAgain()).toBe(false);
  });

  it('closes by Esc from a control of its own', () => {
    const isOpen = openSheet();
    pressEscape(button('Close'));
    expect(isOpen()).toBe(false);
  });

  it('gives the page back when the palette was open', () => {
    let isOpen = openPalette();
    document.querySelector<HTMLElement>('.oc-palette-shield')?.click();
    expect(isOpen()).toBe(false);
    document.body.replaceChildren();
    isOpen = openPalette();
    pressEscape(document.body);
    expect(isOpen()).toBe(false);
  });

  it('closes My practice and the large picture of a post by their cross', () => {
    const pressed: string[] = [];
    const nothing = (): void => undefined;
    const close = (): void => void pressed.push('practice');
    document.body.append(createHead({ reload: nothing, close, openKeys: () => [], showDay: nothing }).element);
    button('Close').click();
    const overlay = document.createElement('div');
    overlay.id = 'imagePopup';
    overlay.addEventListener('click', ({ target }) => target === overlay && pressed.push('picture'));
    document.body.replaceChildren(overlay);
    pictureOverlayClose.adapt(overlay);
    button('Close').click();
    expect(pressed).toEqual(['practice', 'picture']);
  });
});
