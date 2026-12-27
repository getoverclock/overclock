import type { MockInstance } from 'vitest';

import { emitPageEvent } from '@/platforms/codeforces/page-events';
import {
  CARD_THUMB_ATTRIBUTE,
  CUSTOMIZE_POPOVER_ID,
  OPEN_CARD_STYLE_EVENT,
} from '@/platforms/codeforces/profile-contract';
import { CARD_VARIANTS, type CardVariantId } from '@/platforms/codeforces/profile-layout';
import { clickFromPageScript } from '@@/tools/test-setup/page-script-event';

import { cardPicker } from './card-picker';

let shown: CardVariantId;
let saved: CardVariantId[];
const restoreOriginal = vi.fn();
const showPopover = vi.fn();
const hidePopover = vi.fn();

const option = (id: string): HTMLButtonElement => {
  const button = document.querySelector<HTMLButtonElement>(`#oc-card-style [data-value="${id}"]`);
  if (!button) throw new Error(`missing ${id}`);
  return button;
};
const press = (key: string): void => {
  document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
};

let button: HTMLButtonElement;
let ownButton: HTMLButtonElement;
let onDocument: MockInstance<typeof document.addEventListener>;
let row: HTMLButtonElement;

beforeEach(() => {
  shown = 'standard';
  saved = [];
  vi.clearAllMocks();
  // happy-dom has no popovers
  Object.defineProperty(HTMLElement.prototype, 'showPopover', { configurable: true, value: showPopover });
  Object.defineProperty(HTMLElement.prototype, 'hidePopover', { configurable: true, value: hidePopover });
  document.documentElement.dataset.ocDs = 'overclock';
  document.body.innerHTML = `<div id="${CUSTOMIZE_POPOVER_ID}"><button>${CARD_VARIANTS.map((id) => `<span ${CARD_THUMB_ATTRIBUTE}="${id}"></span>`).join('')}</button></div>`;
  onDocument = vi.spyOn(document, 'addEventListener');
  const options = {
    current: () => shown,
    pick: (variant: CardVariantId) => {
      shown = variant;
      saved.push(variant);
    },
    restoreOriginal,
  };
  button = cardPicker({ ...options, isOwn: false });
  ownButton = cardPicker({ ...options, isOwn: true });
  document.body.append(button, ownButton);
  const found = document.querySelector<HTMLButtonElement>(`#${CUSTOMIZE_POPOVER_ID} button`);
  if (!found) throw new Error('missing row');
  row = found;
});

afterEach(() => {
  for (const [type, listener, options] of onDocument.mock.calls) {
    document.removeEventListener(type, listener, options);
  }
  onDocument.mockRestore();
  delete document.documentElement.dataset.ocDs;
  Reflect.deleteProperty(HTMLElement.prototype, 'showPopover');
  Reflect.deleteProperty(HTMLElement.prototype, 'hidePopover');
});

it('is built on first use, with the card on the page checked and focused', () => {
  expect(document.querySelector('#oc-card-style')).toBeNull();
  button.click();
  expect([...document.querySelectorAll('#oc-card-style [role="radio"]')].map((node) => node.textContent)).toEqual([
    'StandardDefault',
    'Compact',
    'Player',
    'Quiet',
  ]);
  expect(option('standard').getAttribute('aria-checked')).toBe('true');
  expect(document.activeElement).toBe(option('standard'));
});

it('moves with the arrow keys and saves only on a pick, with the sheet still open', () => {
  button.click();
  press('ArrowRight');
  expect(document.activeElement).toBe(option('compact'));
  press('ArrowDown');
  expect(document.activeElement).toBe(option('quiet'));
  expect(saved).toEqual([]);
  option('quiet').click();
  expect(saved).toEqual(['quiet']);
  expect(option('quiet').getAttribute('aria-checked')).toBe('true');
  expect(option('standard').getAttribute('aria-checked')).toBe('false');
  expect(hidePopover).not.toHaveBeenCalled();
});

it('ignores a press that a page script makes', () => {
  button.click();
  clickFromPageScript(option('player'));
  clickFromPageScript(document.querySelector('.oc-card-style-original'));
  expect(saved).toEqual([]);
  expect(restoreOriginal).not.toHaveBeenCalled();
  document.querySelector<HTMLButtonElement>('.oc-card-style-original')?.click();
  expect(restoreOriginal).toHaveBeenCalledTimes(1);
});

it('returns to its button on Escape, and to the row of Customize profile when it was opened there', () => {
  button.click();
  press('Escape');
  expect(document.activeElement).toBe(button);
  const lastShown = (): string => (showPopover.mock.contexts.at(-1) as HTMLElement).id;
  emitPageEvent(OPEN_CARD_STYLE_EVENT, { anchor: row });
  expect(lastShown()).toBe('oc-card-style');
  document.querySelector<HTMLButtonElement>('#oc-card-style .oc-button--sm')?.click();
  expect(lastShown()).toBe(CUSTOMIZE_POPOVER_ID);
  expect(document.activeElement).toBe(row);
});

it('opens below the card, stays below it after a pick, and goes above it at the end of the window', () => {
  const hero = document.createElement('header');
  hero.id = 'oc-profile-hero';
  document.body.append(hero);
  const bottomAt = (node: HTMLElement, bottom: number): void => {
    vi.spyOn(node, 'getBoundingClientRect').mockReturnValue(new DOMRect(400, bottom - 30, 30, 30));
  };
  bottomAt(button, 150);
  bottomAt(hero, 500);
  button.click();
  const sheet = document.querySelector<HTMLElement>('#oc-card-style');
  expect(sheet?.style.top).toBe('508px');
  bottomAt(hero, 300);
  option('compact').click();
  expect(sheet?.style.top).toBe('308px');
  expect(sheet?.textContent).toContain('Saved for every profile.');
  bottomAt(hero, window.innerHeight - 10);
  button.click();
  expect(sheet?.style.top).toBe('112px');
});

it('does not open in Classic, nor for an event a page script sends', () => {
  document.dispatchEvent(new CustomEvent(OPEN_CARD_STYLE_EVENT, { detail: { anchor: row } }));
  delete document.documentElement.dataset.ocDs;
  emitPageEvent(OPEN_CARD_STYLE_EVENT, { anchor: row });
  expect(document.querySelector('#oc-card-style')).toBeNull();
});

it('draws every card once into the row of Customize profile as that opens', () => {
  const event = Object.assign(new Event('toggle'), { newState: 'open' });
  document.querySelector(`#${CUSTOMIZE_POPOVER_ID}`)?.dispatchEvent(event);
  document.querySelector(`#${CUSTOMIZE_POPOVER_ID}`)?.dispatchEvent(event);
  const drawings = [...document.querySelectorAll(`[${CARD_THUMB_ATTRIBUTE}]`)].map((holder) => holder.innerHTML);
  expect(new Set(drawings).size).toBe(CARD_VARIANTS.length);
  expect(document.querySelectorAll(`[${CARD_THUMB_ATTRIBUTE}] > svg`)).toHaveLength(CARD_VARIANTS.length);
});

it('is a labelled door to Customize profile on the own card, and opens the card styles where that sheet is missing', () => {
  expect(ownButton.textContent).toBe('Customize');
  expect(ownButton.getAttribute('popovertarget')).toBe(CUSTOMIZE_POPOVER_ID);
  ownButton.click();
  expect(document.querySelector('#oc-card-style')).toBeNull();
  document.querySelector(`#${CUSTOMIZE_POPOVER_ID}`)?.remove();
  ownButton.click();
  expect(document.querySelector('#oc-card-style')).not.toBeNull();
});
