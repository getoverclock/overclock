import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { browser } from 'wxt/browser';

import { focusedElement, isKeyboardOverlayOpen, isSingleKeyPress, isTypingField } from './shortcut-keys';

/** An open popover. happy-dom has no popover support, so the element answers `:popover-open` itself. */
function openPopover(kind: 'auto' | 'manual', role?: string): { close: () => void } {
  const node = document.createElement('div');
  node.setAttribute('popover', kind);
  if (role) node.setAttribute('role', role);
  node.textContent = 'surface';
  document.body.append(node);
  let open = true;
  const matches = node.matches.bind(node);
  Object.defineProperty(node, 'matches', {
    value: (selector: string) => (selector === ':popover-open' ? open : matches(selector)),
  });
  return {
    close: () => {
      open = false;
    },
  };
}

describe('isKeyboardOverlayOpen', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('is false on a page with no surface open', () => {
    expect(isKeyboardOverlayOpen()).toBe(false);
  });

  it('is true while a menu popover is open, and false once it closes', () => {
    const menu = openPopover('auto');
    expect(isKeyboardOverlayOpen()).toBe(true);
    menu.close();
    expect(isKeyboardOverlayOpen()).toBe(false);
  });

  it('is true while a dialog is open', () => {
    const dialog = document.createElement('dialog');
    dialog.textContent = 'dialog';
    document.body.append(dialog);
    dialog.show();
    expect(isKeyboardOverlayOpen()).toBe(true);
  });

  it('is false for a popup that lies inert under a view', () => {
    document.body.innerHTML = '<div id="facebox">question</div>';
    expect(isKeyboardOverlayOpen()).toBe(true);
    document.querySelector('#facebox')?.setAttribute('inert', '');
    expect(isKeyboardOverlayOpen()).toBe(false);
  });

  it("is false while only a hover card or a tooltip shows, the user card's dialog role included", () => {
    openPopover('manual', 'dialog');
    openPopover('manual', 'tooltip');
    expect(isKeyboardOverlayOpen()).toBe(false);
  });

  it("leaves out the caller's own surface", () => {
    const sheet = document.createElement('dialog');
    sheet.textContent = 'sheet';
    document.body.append(sheet);
    sheet.show();
    expect(isKeyboardOverlayOpen(sheet)).toBe(false);
  });
});

describe('isSingleKeyPress', () => {
  const root = document.documentElement;
  const press = (focused: string): boolean => {
    document.querySelector<HTMLElement>(focused)?.focus();
    expect(document.activeElement).toBe(document.querySelector(focused));
    return isSingleKeyPress(new KeyboardEvent('keydown', { key: 's' }));
  };

  afterEach(() => {
    root.removeAttribute('data-oc-zen');
  });

  it('is false on a button of a note that is written, and true on one of a note that is read', () => {
    document.body.innerHTML = `<button id="page"></button>
      <div class="oc-note"><div contenteditable="true"></div><div role="toolbar"><button id="bold"></button></div></div>`;
    expect(press('#page')).toBe(true);
    expect(press('#bold')).toBe(false);
    document.querySelector('.oc-note')?.classList.add('oc-note--glance');
    expect(press('#bold')).toBe(true);
  });

  it('is false on a button of the submit card, and true on the section around it, where Esc goes', () => {
    document.body.innerHTML = `<section class="oc-submit" tabindex="-1"><div class="oc-editor-card">
      <textarea></textarea><button id="submit"></button></div></section>`;
    expect(press('#submit')).toBe(false);
    expect(press('.oc-submit')).toBe(true);
    document.querySelector('textarea')?.remove();
    expect(press('#submit')).toBe(true);
  });

  it('is true on the strip of Zen, so Z leaves Zen after a paste, until the strip opens the editor', () => {
    document.body.innerHTML = `<section class="oc-submit"><div class="oc-editor-card">
      <textarea></textarea><button id="submit"></button></div></section>`;
    root.setAttribute('data-oc-zen', 'on strip');
    expect(press('#submit')).toBe(true);
    document.querySelector('.oc-submit')?.setAttribute('data-oc-sheet', '');
    expect(press('#submit')).toBe(false);
  });
});

describe('isTypingField', () => {
  it('is true for fields and editable elements, false for the rest', () => {
    const editable = document.createElement('div');
    editable.contentEditable = 'true';
    document.body.append(editable);
    expect(isTypingField(document.createElement('textarea'))).toBe(true);
    expect(isTypingField(editable)).toBe(true);
    expect(isTypingField(document.createElement('button'))).toBe(false);
    expect(isTypingField(null)).toBe(false);
  });

  it("is false for a field that takes no typing, such as the text area Codeforces' Copy buttons leave focused", () => {
    const copied = document.createElement('textarea');
    copied.readOnly = true;
    expect(isTypingField(copied)).toBe(false);
    const field = document.createElement('input');
    expect(isTypingField(field)).toBe(true);
    field.disabled = true;
    expect(isTypingField(field)).toBe(false);
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    expect(isTypingField(checkbox)).toBe(false);
  });
});

describe('a field of another extension in a shadow root', () => {
  /** A focused text field, `depth` shadow roots down. */
  function focusField(mode: ShadowRootMode, depth = 1): { field: HTMLInputElement; roots: Map<Element, ShadowRoot> } {
    document.body.replaceChildren();
    const roots = new Map<Element, ShadowRoot>();
    let place: ParentNode = document.body;
    for (let i = 0; i < depth; i++) {
      const host = document.createElement('div');
      place.append(host);
      place = host.attachShadow({ mode });
      roots.set(host, place as ShadowRoot);
    }
    const field = document.createElement('input');
    place.append(field);
    field.focus();
    // The browser names the host in each scope above the field; happy-dom knows only the innermost one.
    const hosts = [...roots.keys()];
    vi.spyOn(document, 'activeElement', 'get').mockReturnValue(hosts[0] ?? null);
    [...roots.values()].forEach((root, i) => {
      Object.defineProperty(root, 'activeElement', { configurable: true, value: hosts[i + 1] ?? field });
    });
    return { field, roots };
  }
  const isShortcut = (): boolean => isSingleKeyPress(new KeyboardEvent('keydown', { key: 'g' }));

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('takes its letters itself, also two roots down', () => {
    for (const depth of [1, 2]) {
      const { field } = focusField('open', depth);
      expect(focusedElement()).toBe(field);
      expect(isShortcut()).toBe(false);
    }
  });

  it('is found in a closed root through the call that the browser gives to extensions', () => {
    const { field, roots } = focusField('closed');
    expect(isShortcut()).toBe(true);
    vi.spyOn(browser.dom, 'openOrClosedShadowRoot').mockImplementation((host) => roots.get(host) ?? null);
    expect(focusedElement()).toBe(field);
    expect(isShortcut()).toBe(false);
  });

  it('leaves the shortcuts on when a button in the root has the focus', () => {
    const { field } = focusField('open');
    field.type = 'button';
    expect(isShortcut()).toBe(true);
  });
});

describe('the question whether a person types', () => {
  it('starts at focusedElement, never at the active element of the page, which can be a host', () => {
    const asks = /(isTypingField|focusOwnsListKeys|pasteBelongsToStrip|editingSurfaceOf)\([^;]*document\.activeElement/;
    expect('isTypingField(document.activeElement)').toMatch(asks);
    const askers = readdirSync(import.meta.dirname, { recursive: true, encoding: 'utf8' })
      .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
      .filter((name) => asks.test(readFileSync(join(import.meta.dirname, name), 'utf8')));
    expect(askers).toEqual([]);
  });
});
