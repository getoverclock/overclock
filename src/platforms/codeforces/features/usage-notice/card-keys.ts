import { focusedElement, isKeyboardOverlayOpen, isTypingField } from '@/platforms/codeforces/shortcut-keys';

const FOCUSABLE = 'a[href], button:not([disabled])';

/**
 * Keys of a card that waits for an answer. The card stands last in the page, so without help the keyboard reaches it
 * after every link of Codeforces: the first Tab goes to `body`, the text of the card, where the arrow keys scroll, and
 * after the last control Tab goes on where the person was. Escape runs `onEscape`, when the card has one. Returns a
 * function that ends this and gives focus back.
 */
export function followCardKeys(card: HTMLElement, body: HTMLElement, onEscape?: () => void): () => void {
  let visited = false;
  let cameFrom: HTMLElement | null = null;

  const onKeyDown = (event: KeyboardEvent): void => {
    // An editor that uses the key for itself, for example Tab for an indent, has already said so.
    if (event.defaultPrevented || !event.isTrusted || event.altKey || event.ctrlKey || event.metaKey) return;
    const active = document.activeElement;
    const inside = card.contains(active);
    if (!card.checkVisibility() || (!inside && isKeyboardOverlayOpen())) return;
    if (event.key === 'Escape') {
      if (!onEscape || (!inside && isTypingField(focusedElement()))) return;
      event.preventDefault();
      onEscape();
    } else if (event.key === 'Tab') {
      if (inside) leave(event, active);
      else if (!visited && !event.shiftKey) enter(event, active);
    }
  };

  function enter(event: KeyboardEvent, active: Element | null): void {
    event.preventDefault();
    visited = true;
    cameFrom = active instanceof HTMLElement && active !== document.body ? active : null;
    body.focus();
  }

  function leave(event: KeyboardEvent, active: Element | null): void {
    if (!cameFrom?.isConnected) return;
    const controls = card.querySelectorAll<HTMLElement>(FOCUSABLE);
    const first = controls[0];
    if (event.shiftKey && (active === first || (active === body && body.contains(first ?? null)))) {
      event.preventDefault();
      cameFrom.focus();
    } else if (!event.shiftKey && active === controls[controls.length - 1]) {
      // Not prevented: the browser then moves on from the place the person came from.
      cameFrom.focus();
    }
  }

  window.addEventListener('keydown', onKeyDown);
  return () => {
    window.removeEventListener('keydown', onKeyDown);
    if (card.contains(document.activeElement)) cameFrom?.focus();
  };
}
