import { isTypingField } from '@/platforms/codeforces/shortcut-keys';

const OWN_KEYS_ELEMENT =
  'a[href], button, input, textarea, select, summary, [role=button], [role=link], [role=menuitem], [contenteditable=""], [contenteditable=true]';

/**
 * True when the focused element handles Enter, Space and letters itself, so the problem list keys (j, k, Space,
 * Enter) must leave the key to it: a button, link, field, summary or an element with a button or link role.
 */
export function focusOwnsListKeys(active: Element | null): boolean {
  if (!active || active === document.body || active === document.documentElement) return false;
  if (isTypingField(active)) return true;
  // What Codeforces' Copy buttons leave focused: a read-only text area off screen.
  if (active instanceof HTMLTextAreaElement) return false;
  return active.matches(OWN_KEYS_ELEMENT);
}
