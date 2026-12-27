import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { COUNTRIES_WITHOUT_FLAG, countryCode, flaggedCountryCodes } from './countries';

const root = join(import.meta.dirname, '..', '..', '..', '..');
const fixture = join(root, '..', '..', 'codeforces-extension', '.local', 'lab', 'fixtures', 'ratings.html');

function fixtureCountries(): string[] {
  const html = readFileSync(fixture, 'utf8');
  const select = /<select name="countryName"[\s\S]*?<\/select>/u.exec(html)?.[0] ?? '';
  return [...select.matchAll(/<option value="([^"]+)"/gu)].map((match) => match[1] ?? '');
}

describe('country table', () => {
  it.runIf(existsSync(fixture))(
    'maps every country of the saved ratings page to a code or lists it as having no flag',
    () => {
      const countries = fixtureCountries();
      expect(countries.length).toBeGreaterThan(200);
      expect(countries.filter((name) => !countryCode(name) && !COUNTRIES_WITHOUT_FLAG.has(name.trim()))).toEqual([]);
    },
  );

  it('ships a flag file for every code it can return', () => {
    const missing = flaggedCountryCodes().filter((code) => !existsSync(join(root, 'public', 'flags', `${code}.svg`)));
    expect(missing).toEqual([]);
    expect(countryCode('Ivory Coast')).toBe('CI');
    expect(countryCode('Bonaire, Saint Eustatius and Saba ')).toBe('BQ');
  });
});
