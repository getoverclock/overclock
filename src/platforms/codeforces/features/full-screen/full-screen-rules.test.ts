import { describe, expect, it } from 'vitest';

import {
  type FullScreenKeyPress,
  isFullScreenKey,
  NO_FULL_SCREEN_HINTS,
  shouldShowZenHint,
  ZEN_HINT_LIMIT,
} from './full-screen-rules';

const press = (change: Partial<FullScreenKeyPress> = {}): FullScreenKeyPress => ({
  key: 'f',
  singleKey: true,
  overlayOpen: false,
  secondKeyOfShortcut: false,
  handled: false,
  ...change,
});

describe('isFullScreenKey', () => {
  it('takes a plain f or F', () => {
    expect(isFullScreenKey(press())).toBe(true);
    expect(isFullScreenKey(press({ key: 'F' }))).toBe(true);
  });

  it('never fires when the press is no single-key shortcut', () => {
    expect(isFullScreenKey(press({ singleKey: false }))).toBe(false);
  });

  it('never fires as the second key of "g f"', () => {
    expect(isFullScreenKey(press({ secondKeyOfShortcut: true }))).toBe(false);
  });

  it('never fires while a dialog, popover or the palette is open, or after another handler used the key', () => {
    expect(isFullScreenKey(press({ overlayOpen: true }))).toBe(false);
    expect(isFullScreenKey(press({ handled: true }))).toBe(false);
  });

  it('ignores other keys', () => {
    expect(isFullScreenKey(press({ key: 'g' }))).toBe(false);
  });
});

describe('shouldShowZenHint', () => {
  it('shows at most three times in total', () => {
    expect(shouldShowZenHint({ ...NO_FULL_SCREEN_HINTS, zenHints: ZEN_HINT_LIMIT - 1 }, false, true)).toBe(true);
    expect(shouldShowZenHint({ ...NO_FULL_SCREEN_HINTS, zenHints: ZEN_HINT_LIMIT }, false, true)).toBe(false);
  });

  it('never shows after the user used F once', () => {
    expect(shouldShowZenHint({ ...NO_FULL_SCREEN_HINTS, usedKey: true }, false, true)).toBe(false);
  });

  it('never shows when the window is already in full screen', () => {
    expect(shouldShowZenHint(NO_FULL_SCREEN_HINTS, true, true)).toBe(false);
  });

  it('never names F while single-key shortcuts are off', () => {
    expect(shouldShowZenHint(NO_FULL_SCREEN_HINTS, false, false)).toBe(false);
  });
});
