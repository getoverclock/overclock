import '@@/tools/test-setup/popover-methods';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { el } from '@/core/dom/create-element';

import { openLayer } from './palette-layer';

function openOver(page: string) {
  document.body.innerHTML = page;
  const field = el('input');
  const chip = el('button', { tabindex: '-1' });
  const dialog = el('dialog', {}, [field, chip]);
  const close = vi.fn();
  return { field, chip, dialog, close, closeLayer: openLayer(dialog, field, close) };
}

const press = (target: HTMLElement, key: string): boolean =>
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

describe('the layer of the palette', () => {
  let closeLayer: (() => void) | undefined;

  afterEach(() => {
    closeLayer?.();
    document.body.replaceChildren();
  });

  it('leaves a screen reader one dialog and the messages, and gives the page back', () => {
    const opened = openOver(
      '<main>page</main><aside aria-hidden="true">shut</aside><p role="status">Saved</p><script></script>',
    );
    closeLayer = opened.closeLayer;
    const hidden = (selector: string): string | null | undefined =>
      document.querySelector(selector)?.getAttribute('aria-hidden');
    expect(opened.dialog.getAttribute('aria-modal')).toBe('true');
    expect(opened.dialog.hasAttribute('aria-hidden')).toBe(false);
    expect([hidden('main'), hidden('aside'), hidden('p')]).toEqual(['true', 'true', null]);
    opened.closeLayer();
    expect([hidden('main'), hidden('aside'), hidden('p')]).toEqual([null, 'true', null]);
  });

  it('lets go of the focus when it closes, before it is off the page', () => {
    const { field, closeLayer: closeIt } = openOver('<main>page</main>');
    expect(document.activeElement).toBe(field);
    closeIt();
    expect(field.isConnected).toBe(true);
    expect(document.activeElement).toBe(document.body);
  });

  it('keeps Tab and Escape of its buttons, and takes the focus back from the page', () => {
    const { field, chip, close, closeLayer: closeIt } = openOver('<a href="/">page</a>');
    closeLayer = closeIt;
    expect(document.activeElement).toBe(field);
    chip.focus();
    expect(press(chip, 'Tab')).toBe(false);
    expect(document.activeElement).toBe(field);
    document.querySelector('a')?.focus();
    expect(document.activeElement).toBe(field);
    expect(press(document.body, 'Escape')).toBe(false);
    expect(close).toHaveBeenCalledOnce();
  });
});
