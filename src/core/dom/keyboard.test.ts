import { describe, expect, it } from 'vitest';

import { ariaKeyShortcuts, shortcutKey, shortcutKeys, shortcutLabel } from './keyboard';

describe('shortcut labels', () => {
  it('uses Mac symbols on a Mac and key names on Windows and Linux', () => {
    expect(shortcutLabel('Mod-Shift-x', true)).toBe('⌘⇧X');
    expect(shortcutLabel('Mod-Shift-x', false)).toBe('Ctrl+Shift+X');
    expect(shortcutLabel('Mod-Alt-1', false)).toBe('Ctrl+Alt+1');
    expect(shortcutLabel("Mod-'", true)).toBe("⌘'");
  });

  it('shows Enter as the ↵ keycap everywhere and spells it out in text on Windows and Linux', () => {
    expect(shortcutKeys('Mod-Enter', true)).toEqual(['⌘', '↵']);
    expect(shortcutKeys('Mod-Enter', false)).toEqual(['Ctrl', '↵']);
    expect(shortcutLabel('Mod-Enter', true)).toBe('⌘↵');
    expect(shortcutLabel('Alt-Enter', false)).toBe('Alt+Enter');
  });

  it('writes aria-keyshortcuts with the real modifier', () => {
    expect(ariaKeyShortcuts('Mod-Shift-x', true)).toBe('Meta+Shift+x');
    expect(ariaKeyShortcuts('Mod-b', false)).toBe('Control+b');
  });
});

describe('shortcutKey', () => {
  const press = (key: string, code: string, shiftKey = false): string =>
    shortcutKey(new KeyboardEvent('keydown', { key, code, shiftKey }));

  it.each([
    ['Russian', 'л', 'KeyK', 'k'],
    ['Russian', 'х', 'BracketLeft', '['],
    ['Russian', 'ъ', 'BracketRight', ']'],
    ['Russian', 'э', 'Quote', "'"],
    ['Greek', 'κ', 'KeyK', 'k'],
    ['Hebrew', 'ל', 'KeyK', 'k'],
    ['Arabic', 'ن', 'KeyK', 'k'],
    ['Arabic, two letters on one key', 'لا', 'KeyB', 'b'],
    ['Hindi, a vowel sign', 'ि', 'KeyF', 'f'],
    ['Thai', 'ๅ', 'Digit1', '1'],
  ])('%s: %s on %s is %s', (_layout, key, code, wanted) => {
    expect(press(key, code)).toBe(wanted);
  });

  it('keeps capital letters apart, with Shift or Caps Lock', () => {
    expect(press('Я', 'KeyZ', true)).toBe('Z');
    expect(press('Ы', 'KeyS')).toBe('S');
    expect(press('Ъ', 'BracketRight', true)).toBe('Ъ');
  });

  it.each([
    ['French', 'z', 'KeyW'],
    ['French', 'é', 'Digit2'],
    ['German', 'z', 'KeyY'],
    ['German', 'ö', 'Semicolon'],
    ['Dvorak', 'k', 'KeyV'],
    ['Dvorak', "'", 'KeyQ'],
    ['English', '?', 'Slash'],
    ['every layout', 'Escape', 'Escape'],
  ])('%s: keeps %s of %s', (_layout, key, code) => {
    expect(press(key, code)).toBe(key);
  });
});
