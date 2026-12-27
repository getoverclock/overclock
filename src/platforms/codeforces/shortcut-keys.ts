import { browser } from 'wxt/browser';

import { shortcutKeys } from '@/core/dom/keyboard';
import { getSettings, onSettingsChanged, type Settings } from '@/settings/settings';

/** A "g" press waits this long for the second key of a "g" shortcut. */
export const G_SHORTCUT_MS = 1200;

/** Inputs that take a press, not text. */
const PRESSED_INPUT = /^(button|checkbox|color|file|hidden|image|radio|range|reset|submit)$/;

/** The shadow root of `host`, also a closed one, which only the browser's own call for extensions reaches. */
function shadowRootOf(host: Element): ShadowRoot | null {
  // Not in every browser and not in a script of the page.
  const { dom } = browser as { dom?: typeof browser.dom };
  return host instanceof HTMLElement && dom ? dom.openOrClosedShadowRoot(host) : host.shadowRoot;
}

/**
 * The element that really has the focus. Another extension often draws its fields in a shadow root, and
 * `document.activeElement` then names only the host. Everything that asks whether a person types starts here.
 */
export function focusedElement(): Element | null {
  let focused = document.activeElement;
  for (;;) {
    const inside: Element | null = (focused && shadowRootOf(focused)?.activeElement) ?? null;
    if (!inside) return focused;
    focused = inside;
  }
}

/**
 * True for an element that takes typed text, where a key or a paste belongs to the field. A read-only or disabled
 * field takes none: Codeforces' Copy buttons leave the focus in a read-only text area far off screen.
 */
export function isTypingField(element: Element | null): boolean {
  if (element instanceof HTMLTextAreaElement) return !element.readOnly && !element.disabled;
  if (element instanceof HTMLInputElement)
    return !element.readOnly && !element.disabled && !PRESSED_INPUT.test(element.type);
  if (element instanceof HTMLSelectElement) return !element.disabled;
  return element instanceof HTMLElement && element.isContentEditable;
}

/** A note while it is written, and the card of the solution, which has no field while submissions are closed. */
const EDITING_SURFACES = '.oc-note:not(.oc-note--glance), .oc-editor-card:has(textarea)';
/** Zen shows the card as a strip of buttons with no text field, until the person opens the editor. */
const CARD_WITHOUT_EDITOR = ':root[data-oc-zen~=strip] .oc-submit:not([data-oc-sheet]) > .oc-editor-card';

/**
 * The Overclock surface with a text field of its own that holds `element`, or null. A person who writes there and
 * presses Tab or a button still writes: the next letter is a slip, not a shortcut of the page. Esc leaves the surface.
 */
export function editingSurfaceOf(element: Element | null): Element | null {
  const surface = element?.closest(EDITING_SURFACES) ?? null;
  return surface?.matches(CARD_WITHOUT_EDITOR) ? null : surface;
}

/** The keys of My practice, for hints outside the command palette. `key-hints.test.ts` holds them to its list. */
export const PRACTICE_KEYS = ['g', 'r'] as const;

type KeySetting = Pick<Settings, 'singleKeyShortcuts'>;

let current: KeySetting = { singleKeyShortcuts: true };
const hintPainters = new Set<(shown: boolean) => void>();
let stopFollowingSetting: (() => void) | null = null;

const applySingleKeySetting = (settings: Settings): void => {
  current = settings;
  // Overclock's stylesheets hide the key hints that would do nothing.
  if (areSingleKeysOn()) delete document.documentElement.dataset.ocSingleKeys;
  else document.documentElement.dataset.ocSingleKeys = 'off';
  for (const paint of hintPainters) paint(areSingleKeysOn());
};

/** Keeps {@link isSingleKeyPress} on the setting "Single-key shortcuts". Every feature with such a key calls it. */
export function followSingleKeySetting(): void {
  stopFollowingSetting?.();
  stopFollowingSetting = onSettingsChanged(applySingleKeySetting);
  void getSettings().then(applySingleKeySetting);
}

/**
 * False while the user has the single-key shortcuts off. Every hint that names such a key asks here, directly or
 * through {@link hintedKeys} and {@link followKeyHints}. Pass `settings` where no page follows the setting, as in the
 * toolbar popup.
 */
export function areSingleKeysOn(settings: KeySetting = current): boolean {
  return settings.singleKeyShortcuts;
}

const MODIFIER_KEYS: ReadonlySet<string> = new Set(shortcutKeys('Mod-Shift-Alt'));

/** The keycaps to show for a page shortcut: none when its keys do nothing now. One that starts with a modifier stays. */
export function hintedKeys(keys: readonly string[]): readonly string[] | null {
  return areSingleKeysOn() || MODIFIER_KEYS.has(keys[0] ?? '') ? keys : null;
}

/** Runs `paint` now and after every change of the setting, for a hint that stays on the page. */
export function followKeyHints(paint: (shown: boolean) => void): void {
  paint(areSingleKeysOn());
  hintPainters.add(paint);
}

/**
 * The one check before a shortcut without Ctrl or Cmd: such shortcuts are on, no modifier is down, no field takes the
 * key and the focus is not on a button of a surface where the person writes. `single-key-listeners.test.ts` fails for a
 * page listener that skips it.
 */
export function isSingleKeyPress(event: KeyboardEvent): boolean {
  const focused = focusedElement();
  return (
    areSingleKeysOn() &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.altKey &&
    !isTypingField(focused) &&
    !editingSurfaceOf(focused)
  );
}

const KEYBOARD_OVERLAY = 'dialog[open], [role="dialog"], [aria-modal="true"], [popover], #facebox';

/**
 * True while a surface that owns the keyboard shows: an open dialog, an open menu popover (`popover="auto"`) or
 * Codeforces' facebox. Manual popovers are hints that do not count: the hover card (even with a dialog role) and the
 * tooltip. One that is `aria-modal`, the palette, counts. A surface made inert lies under another one, such as a popup
 * under My practice, and owns no key. `except` is the caller's own surface, whose keys the caller handles.
 */
export function isKeyboardOverlayOpen(except: Element | null = null): boolean {
  return [...document.querySelectorAll(KEYBOARD_OVERLAY)].some((node) => {
    const popover = node.getAttribute('popover');
    const isModal = node.getAttribute('aria-modal') === 'true';
    if (popover !== null && !isModal && ((popover !== '' && popover !== 'auto') || !node.matches(':popover-open')))
      return false;
    return node !== except && !node.closest('[inert]') && node.checkVisibility();
  });
}
