import { describe, expect, it } from 'vitest';

import { escapeNoncharacters } from './escape-noncharacters';

describe('escapeNoncharacters', () => {
  it('escapes the noncharacters Chrome refuses and keeps their meaning', () => {
    const code = 'const a = `\uffff\uffff`; const b = "x\ufdd0"; const c = /[\ufffe]/;';
    const escaped = escapeNoncharacters(code);
    expect(escaped).toBe('const a = `\\uffff\\uffff`; const b = "x\\ufdd0"; const c = /[\\ufffe]/;');
    expect(JSON.parse(escapeNoncharacters('"x\ufdd0\uffff"'))).toBe('x\ufdd0\uffff');
    expect(new RegExp(escapeNoncharacters('[\ufffe]')).test('\ufffe')).toBe(true);
  });

  it('leaves other text alone, including emoji and non-Latin letters', () => {
    const code = 'const s = "Привет 🚀 é";';
    expect(escapeNoncharacters(code)).toBe(code);
  });
});
