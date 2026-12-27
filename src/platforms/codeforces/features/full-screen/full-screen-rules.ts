/** What a key press happened in, for {@link isFullScreenKey}. */
export interface FullScreenKeyPress {
  readonly key: string;
  /** What `isSingleKeyPress` says: no modifier, no field takes the key, and single-key shortcuts are on. */
  readonly singleKey: boolean;
  /** A dialog, a popover or the command palette is open. */
  readonly overlayOpen: boolean;
  /** The press is the second key of a "g" shortcut, such as "g f" for friends standings. */
  readonly secondKeyOfShortcut: boolean;
  /** Another handler already used the press. */
  readonly handled: boolean;
}

/** True when the press is a plain F that should switch the window's full screen. */
export function isFullScreenKey(press: FullScreenKeyPress): boolean {
  return (
    (press.key === 'f' || press.key === 'F') &&
    press.singleKey &&
    !press.overlayOpen &&
    !press.secondKeyOfShortcut &&
    !press.handled
  );
}

/** What the full screen hints remember, in `storage.local`. */
export interface FullScreenHints {
  /** How many times the "Press F" hint showed on entering Zen. */
  readonly zenHints: number;
  /** The user switched full screen with F at least once. */
  readonly usedKey: boolean;
  /** The macOS toolbar note showed once. */
  readonly macNoteShown: boolean;
}

export const NO_FULL_SCREEN_HINTS: FullScreenHints = { zenHints: 0, usedKey: false, macNoteShown: false };

/** The "Press F" hint on entering Zen shows at most this many times. */
export const ZEN_HINT_LIMIT = 3;

export function shouldShowZenHint(hints: FullScreenHints, inFullScreen: boolean, singleKeysOn: boolean): boolean {
  return singleKeysOn && !inFullScreen && !hints.usedKey && hints.zenHints < ZEN_HINT_LIMIT;
}
