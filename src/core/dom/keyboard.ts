/** True on macOS, iPadOS and iOS, where shortcuts use Command. Windows, Linux and ChromeOS use Control. */
export const IS_MAC = /mac|iphone|ipad/i.test(
  `${(navigator as Navigator & { userAgentData?: { platform: string } }).userAgentData?.platform ?? ''} ${navigator.platform}`,
);

const MAC_KEY_NAMES: Readonly<Record<string, string>> = { Mod: '⌘', Shift: '⇧', Alt: '⌥', Enter: '↵' };
const OTHER_KEY_NAMES: Readonly<Record<string, string>> = { Mod: 'Ctrl' };

function keyName(part: string, mac: boolean): string {
  return (mac ? MAC_KEY_NAMES : OTHER_KEY_NAMES)[part] ?? (part.length === 1 ? part.toUpperCase() : part);
}

/**
 * The keycaps of a shortcut written the CodeMirror way ("Mod-Shift-x", where Mod is Command on a Mac and Control
 * elsewhere): ⌘ ⇧ X on a Mac, Ctrl Shift X on Windows and Linux. Enter is the ↵ keycap on every platform, as on
 * most PC Enter keys, so a row of keycaps stays short.
 */
export function shortcutKeys(shortcut: string, mac = IS_MAC): string[] {
  return shortcut.split('-').map((part) => (part === 'Enter' ? '↵' : keyName(part, mac)));
}

/** A shortcut as one label in running text: "⌘⇧X" or "⌘↵" on a Mac, "Ctrl+Shift+X" or "Ctrl+Enter" elsewhere. */
export function shortcutLabel(shortcut: string, mac = IS_MAC): string {
  return shortcut
    .split('-')
    .map((part) => keyName(part, mac))
    .join(mac ? '' : '+');
}

/** The `aria-keyshortcuts` value: "Meta+Shift+X" on a Mac, "Control+Shift+X" on Windows and Linux. */
export function ariaKeyShortcuts(shortcut: string, mac = IS_MAC): string {
  return shortcut
    .split('-')
    .map((part) => (part === 'Mod' ? (mac ? 'Meta' : 'Control') : part))
    .join('+');
}

const OTHER_SCRIPT = /^(?!\p{Script=Latin})[\p{L}\p{M}]+$/u;
const PUNCTUATION_CODES: Readonly<Record<string, string>> = {
  BracketLeft: '[',
  BracketRight: ']',
  Comma: ',',
  Period: '.',
  Quote: "'",
  Semicolon: ';',
  Slash: '/',
};

/**
 * The key of a shortcut: what the layout types, such as "k", "K" or "Escape". A letter of another script, as on a
 * Russian, Greek, Hebrew or Arabic layout, becomes the sign that an English layout has on that key. Latin layouts such
 * as French, German and Dvorak keep their own letters. Every shortcut asks here and never reads `event.key` for a
 * letter; `shortcut-letters.test.ts` checks it.
 */
export function shortcutKey({ key, code, shiftKey }: KeyboardEvent): string {
  if (!OTHER_SCRIPT.test(key)) return key;
  const letter = /^Key([A-Z])$/.exec(code)?.[1];
  if (letter) return shiftKey || key !== key.toLowerCase() ? letter : letter.toLowerCase();
  if (shiftKey) return key;
  return /^Digit(\d)$/.exec(code)?.[1] ?? PUNCTUATION_CODES[code] ?? key;
}
